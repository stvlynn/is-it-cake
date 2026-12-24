package studio.slicelab.cake.content

import android.animation.ValueAnimator
import android.util.Base64
import android.view.animation.DecelerateInterpolator
import com.pico.spatial.core.ecs.Entity
import com.pico.spatial.core.ecs.ModelFormat
import com.pico.spatial.core.ecs.TransformComponent
import com.pico.spatial.core.math.EulerAngles
import com.pico.spatial.core.math.Quat
import com.pico.spatial.core.math.Vector3
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.atan2
import kotlin.math.hypot
import kotlin.math.sin

/** The two photographed halves are real stage entities, separate from the WebView panel. */
internal class SpatialCut(private val root: Entity) : AutoCloseable {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var load: Job? = null
    private var model: Entity? = null
    private var opening: ValueAnimator? = null
    private var turning: ValueAnimator? = null
    private var clockwork: Clockwork? = null
    private var manual = false
    private var progress = 0f
    private var updateHalves: (() -> Unit)? = null
    private var yaw = 0f
    private var targetYaw = 0f

    fun place(
        encoded: String,
        slope: Float,
        intercept: Float,
        halfThickness: Float,
        manual: Boolean = false,
        onResult: (error: String?) -> Unit,
    ) {
        dismiss()
        load = scope.launch {
            try {
                // All lengths here are in metres, in the GLB's right-handed coordinate frame.
                require(slope in -4f..4f && intercept in -0.25f..0.25f && halfThickness in 0f..0.15f)
                val bytes = withContext(Dispatchers.Default) { unpack(encoded) }
                val item = bytes.inputStream().use { Entity.loadSuspend(it, ModelFormat.GLTF) }
                model = item
                val left = checkNotNull(item.findEntity("CakeLeft")).transform()
                val right = checkNotNull(item.findEntity("CakeRight")).transform()
                val cut = CutLine(slope, intercept, halfThickness)
                // The launch origin already follows the player's initial position and yaw.
                // The plate remains fixed in the room when the wearer turns or leans closer.
                this@SpatialCut.manual = manual
                if (manual) Alignment.initial.applyTo(item)
                else item.transform().position = Vector3(0f, -.035f, -.65f)
                clockwork = Clockwork.bind(item)
                check(root.addChild(item))
                // The background patch is a sibling of these two nodes. Neither opening
                // nor turning the cut should move it away from the aligned real object.
                updateHalves = {
                    val spin = if (yaw == 0f) null else EulerAngles(yaw = yaw).toQuat()
                    cut.move(left, -progress, spin)
                    cut.move(right, progress, spin)
                }
                opening = ValueAnimator.ofFloat(0f, 1f).apply {
                    duration = 680L
                    startDelay = 140L
                    interpolator = DecelerateInterpolator(1.5f)
                    addUpdateListener {
                        progress = it.animatedValue as Float
                        updateHalves?.invoke()
                        clockwork?.setProgress(progress)
                    }
                }
                if (!manual) replay()
                onResult(null)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                clearModel()
                onResult("无法显示立体切面，请返回取景后重新切一次。")
            }
        }
    }

    fun fit(x: Float, y: Float, depth: Float, scale: Float, visible: Boolean) {
        if (!manual) return
        val item = model ?: return
        val placement = Alignment.from(x, y, depth, scale, visible) ?: return
        placement.applyTo(item)
        clockwork?.setVisible(visible)
    }

    fun replay() {
        opening?.cancel()
        progress = 0f
        clockwork?.setProgress(progress)
        clockwork?.setVisible(true)
        updateHalves?.invoke()
        if (manual) model?.enabled = true
        opening?.start()
    }

    fun rotate(degrees: Float) {
        if (model == null || !degrees.isFinite()) return
        turning?.cancel()
        targetYaw += degrees.coerceIn(-180f, 180f)
        turning = ValueAnimator.ofFloat(yaw, targetYaw).apply {
            duration = 190L
            interpolator = DecelerateInterpolator()
            addUpdateListener {
                yaw = it.animatedValue as Float
                updateHalves?.invoke()
            }
            start()
        }
    }

    fun dismiss() {
        load?.cancel()
        load = null
        clearModel()
    }

    private fun clearModel() {
        opening?.cancel()
        opening = null
        turning?.cancel()
        turning = null
        clockwork?.close()
        clockwork = null
        updateHalves = null
        manual = false
        progress = 0f
        model?.destroy(true)
        model = null
        yaw = 0f
        targetYaw = 0f
    }

    override fun close() {
        dismiss()
        scope.cancel()
    }

    private fun Entity.transform() = checkNotNull(components.get<TransformComponent>())

    // Absolute coordinates in the fixed launch frame. Keep the photographed front
    // facing the launch viewpoint as its position changes, with no head-locked motion.
    internal class Alignment private constructor(
        val position: Vector3, val scale: Float, val visible: Boolean,
    ) {
        val facing = EulerAngles(
            pitch = degrees(atan2(position.y, hypot(position.x, position.z))),
            yaw = degrees(atan2(-position.x, -position.z)),
        ).toQuat()

        fun applyTo(item: Entity) {
            val transform = checkNotNull(item.components.get<TransformComponent>())
            transform.position = position
            transform.quaternion = facing
            transform.scaleVector = Vector3(scale, scale, scale)
            item.enabled = visible
        }

        companion object {
            private fun degrees(angle: Float) = Math.toDegrees(angle.toDouble()).toFloat()

            val initial = Alignment(Vector3(0f, -.26f, -.65f), .7f, true)

            fun from(x: Float, y: Float, depth: Float, scale: Float, visible: Boolean): Alignment? {
                if (!x.isFinite() || !y.isFinite() || !depth.isFinite() || !scale.isFinite()) return null
                val point = Vector3(x.coerceIn(-.7f, .7f), y.coerceIn(-.95f, .35f), -depth.coerceIn(.32f, 1.25f))
                return Alignment(point, scale.coerceIn(.18f, 2.5f), visible)
            }
        }
    }

    // x = intercept + slope*y. Rotate around that exact line, not the object's centre.
    // Following sin(angle) also keeps the rear edges apart throughout the animation.
    internal class CutLine(slope: Float, intercept: Float, halfThickness: Float) {
        private val axis = Vector3(slope, 1f, 0f).normalize()
        private val normal = Vector3(1f, -slope, 0f).normalize()
        private val origin = Vector3(intercept, 0f, 0f)
        private val radians = Math.toRadians(54.0).toFloat()
        private val clearance = (halfThickness + .012f) / sin(radians)

        class Pose(val position: Vector3, val rotation: Quat)

        fun at(signedProgress: Float, spin: Quat? = null): Pose {
            val angle = radians * signedProgress
            val rotation = Quat(axis, angle)
            val offset = origin - rotation.rotateVector(origin) + normal * (clearance * sin(angle))
            return if (spin == null) Pose(offset, rotation) else Pose(spin.rotateVector(offset), spin * rotation)
        }

        fun move(half: TransformComponent, signedProgress: Float, spin: Quat?) {
            val pose = at(signedProgress, spin)
            half.position = pose.position
            half.quaternion = pose.rotation
        }
    }

    // Accept only the in-memory, self-contained GLB 2.0 package our page exports.
    // In particular a texture or buffer must never trigger filesystem or network I/O.
    private fun unpack(encoded: String): ByteArray {
        require(encoded.length in 1..(16 * 1024 * 1024))
        val bytes = Base64.decode(encoded, Base64.NO_WRAP)
        val glb = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
        require(glb.int == 0x46546C67 && glb.int == 2 && glb.int == bytes.size)
        val size = glb.int
        require(glb.int == 0x4E4F534A && size in 1..minOf(1024 * 1024, glb.remaining() - 8))
        val json = JSONObject(String(bytes, glb.position(), size, Charsets.UTF_8))
        glb.position(glb.position() + size)
        val binarySize = glb.int
        require(glb.int == 0x004E4942 && binarySize == glb.remaining())
        val buffers = json.getJSONArray("buffers")
        require(buffers.length() == 1 && !buffers.getJSONObject(0).has("uri"))
        val images = json.getJSONArray("images")
        for (i in 0 until images.length()) {
            val image = images.getJSONObject(i)
            require(image.has("bufferView") && !image.has("uri"))
            require(image.getString("mimeType") in listOf("image/jpeg", "image/png"))
        }
        return bytes
    }
}
