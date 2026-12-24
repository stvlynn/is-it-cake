package studio.slicelab.cake

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.os.SystemClock
import com.pico.spatial.ml.readback.readbackContent
import com.pico.spatial.ml.securemr.GlobalTensor
import com.pico.spatial.ml.securemr.Pipeline
import com.pico.spatial.ml.securemr.SpatialMLException
import com.pico.spatial.ml.securemr.SpatialMLInstance
import com.pico.spatial.ml.securemr.SpatialMLSession
import com.pico.spatial.ml.securemr.Tensor.DataType
import com.pico.spatial.ml.securemr.Tensor.MultiDimensionalInitInfo
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Space Pro / PICO OS 6 SpatialML Readback. Request CAMERA before start().
 *
 * onFrame owns each bitmap, runs serially on an IO worker, and should recycle it
 * once finished. onError runs on the main thread. No camera data is persisted.
 */
class VstCamera(
    context: Context,
    private val onFrame: (Bitmap) -> Unit,
    private val onError: (String) -> Unit,
) : AutoCloseable {
    private val app = context.applicationContext
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var worker: Job? = null

    @Synchronized
    fun start() {
        if (!scope.isActive || worker?.isActive == true) return
        val previous = worker
        worker = scope.launch {
            // A blocking tensor read may still be unwinding after a rapid pause/resume.
            previous?.join()
            try {
                stream()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: SecurityException) {
                report("请允许相机访问，再重新扫描。")
            } catch (error: LinkageError) {
                report("无法加载 SpatialML，请在 PICO Space Pro 真机上运行。")
            } catch (error: Exception) {
                report("相机已停止，请重新扫描。\n${error.message ?: error.javaClass.simpleName}")
            }
        }
    }

    @Synchronized
    fun stop() {
        worker?.cancel()
    }

    @Synchronized
    override fun close() {
        scope.cancel()
        worker = null
    }

    private suspend fun report(message: String) {
        withContext(Dispatchers.Main) { onError(message) }
    }

    private fun requireCameraPermission() {
        if (app.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            throw SecurityException("CAMERA")
        }
    }

    private suspend fun stream() {
        requireCameraPermission()
        val instance = SpatialMLInstance.create(app)
        check(withTimeoutOrNull(10_000L) {
            while (!instance.ready) delay(100L)
            true
        } == true) { "SpatialML 连接超时，请确认头显系统和相机状态。" }

        val session = checkNotNull(
            instance.createSession(
                SpatialMLSession.InitInfo(
                    imageWidth = SIZE,
                    imageHeight = SIZE,
                    containerWidth = 0,
                    containerHeight = 0,
                    containerDepth = 0,
                    containerType = SpatialMLSession.ContainerType.DISABLED,
                )
            )
        ) { "SpatialML 会话创建失败。" }
        val rgba = session.newGlobalTensor(
            MultiDimensionalInitInfo(DataType.Image.R8G8B8A8_U_DYNAMIC, intArrayOf(SIZE, SIZE))
        )
        val frames = session.newPipeline().apply {
            val rgb = newLocalTensor(
                MultiDimensionalInitInfo(DataType.Image.R8G8B8_U, intArrayOf(SIZE, SIZE))
            )
            rectifiedVSTAccess(
                rightImageResult = rgb,
                leftImageResult = null,
                timestampResult = null,
                cameraMatrixResult = null,
            )
            convertColor(Pipeline.ColorConversion.RGB_TO_RGBA, rgb, rgba)
        }

        // 6.3.4 manages the session and graph handles with its cleaner. Keep them
        // local to this job. Cancelling it ends submissions and drops the graph.
        val context = currentCoroutineContext()
        var failures = 0
        while (context.isActive) {
            val started = SystemClock.elapsedRealtime()
            requireCameraPermission()
            val bitmap = try {
                frames.submit(emptyMap(), null, null)
                context.ensureActive()
                snapshot(rgba)
            } catch (failure: SpatialMLException) {
                // The VST provider may take a moment to become available after launch.
                if (++failures >= 10) throw failure
                delay(180L)
                continue
            }
            failures = 0
            if (!context.isActive) {
                bitmap.recycle()
                break
            }
            onFrame(bitmap)
            // No unbounded bitmap queue when inference takes longer than a frame.
            val elapsed = SystemClock.elapsedRealtime() - started
            delay((INTERVAL_MS - elapsed).coerceAtLeast(1L))
        }
    }

    // Blocking read on the IO worker keeps acquisition and close in the same
    // cancellation-safe scope. Android ARGB_8888 stores bytes in RGBA order.
    private fun snapshot(output: GlobalTensor): Bitmap =
        output.readbackContent().use { content ->
            val bytes = content.buffer.duplicate()
            bytes.rewind()
            check(bytes.remaining() == SIZE * SIZE * 4) { "相机图像的像素格式不匹配。" }
            Bitmap.createBitmap(SIZE, SIZE, Bitmap.Config.ARGB_8888).apply {
                copyPixelsFromBuffer(bytes)
            }
        }

    private companion object {
        const val SIZE = 512
        const val INTERVAL_MS = 84L
    }
}
