package studio.slicelab.cake.content

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebSettings
import android.webkit.WebView
import org.json.JSONObject
import studio.slicelab.cake.VstCamera
import java.io.ByteArrayOutputStream
import java.util.concurrent.atomic.AtomicBoolean

/** All state except JPEG compression and the in-flight flag is owned by the main thread. */
internal class GamePanel(private val app: Context, private val model: SpatialCut) : AutoCloseable {
    private val main = Handler(Looper.getMainLooper())
    private var page: WebView? = null
    private var capture: VstCamera? = null
    private var resumed = false
    private var requesting = false
    private var wanted = false
    var requestPermission: (() -> Unit)? = null

    @SuppressLint("SetJavaScriptEnabled")
    fun create(context: Context): WebView = WebView(context).apply {
        page = this
        setBackgroundColor(Color.TRANSPARENT)
        isSaveEnabled = false
        isHorizontalScrollBarEnabled = false
        isVerticalScrollBarEnabled = false
        settings.apply {
            javaScriptEnabled = true
            javaScriptCanOpenWindowsAutomatically = false
            allowFileAccess = false
            allowContentAccess = false
            blockNetworkLoads = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            cacheMode = WebSettings.LOAD_NO_CACHE
            domStorageEnabled = false
            setGeolocationEnabled(false)
        }
        webViewClient = LocalAssets(context.assets)
        addJavascriptInterface(Commands(this), "CakeCamera")
        loadUrl(GAME_URL)
    }

    // WebView invokes these methods on its bridge thread. Recheck the owning
    // WebView and fixed top-level origin on the main thread before doing any work.
    private inner class Commands(private val owner: WebView) {
        private fun whenActive(action: () -> Unit) {
            main.post {
                if (owner === page && owner.url == GAME_URL && resumed) action()
            }
        }

        @JavascriptInterface
        fun start() = whenActive {
            model.dismiss()
            requestCapture()
        }

        @JavascriptInterface
        fun stop() {
            main.post { if (owner === page) stopCapture() }
        }

        @JavascriptInterface
        fun place(data: String, slope: Float, intercept: Float, halfThickness: Float) =
            show(data, slope, intercept, halfThickness, manual = false)

        @JavascriptInterface
        fun align(data: String, slope: Float, intercept: Float, halfThickness: Float) =
            show(data, slope, intercept, halfThickness, manual = true)

        @JavascriptInterface
        fun fit(x: Float, y: Float, depth: Float, scale: Float, visible: Boolean) =
            whenActive { model.fit(x, y, depth, scale, visible) }

        private fun show(
            data: String, slope: Float, intercept: Float, halfThickness: Float, manual: Boolean,
        ) = whenActive {
            stopCapture()
            model.place(data, slope, intercept, halfThickness, manual) { error ->
                if (owner === page && resumed && owner.url == GAME_URL) {
                    val script = if (error == null) "window.cakePlaced?.()"
                        else "window.cakePlaceError?.(${JSONObject.quote(error)})"
                    owner.evaluateJavascript(script, null)
                }
            }
        }

        @JavascriptInterface
        fun rotate(degrees: Float) = whenActive { model.rotate(degrees) }

        @JavascriptInterface
        fun replay() = whenActive { model.replay() }

        @JavascriptInterface
        fun dismiss() = whenActive { model.dismiss() }
    }

    private fun requestCapture() {
        if (wanted || requesting) return
        wanted = true
        if (app.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            openCamera()
        } else {
            val ask = requestPermission ?: return fail("无法申请相机权限，请重新打开应用。")
            requesting = true
            ask()
        }
    }

    fun permissionResult(granted: Boolean) {
        requesting = false
        if (!wanted) return
        if (!granted) fail("未获得相机权限，请允许后再试。")
        else if (resumed) openCamera()
    }

    private fun openCamera() {
        if (capture != null || page == null) return
        val inFlight = AtomicBoolean(false)
        lateinit var camera: VstCamera
        camera = VstCamera(
            app,
            onFrame = { bitmap ->
                try {
                    if (inFlight.compareAndSet(false, true)) {
                        val jpeg = ByteArrayOutputStream(64 * 1024)
                        check(bitmap.compress(Bitmap.CompressFormat.JPEG, 86, jpeg))
                        val data = Base64.encodeToString(jpeg.toByteArray(), Base64.NO_WRAP)
                        main.postAtTime({
                            val view = page
                            if (capture === camera && resumed && view?.url == GAME_URL) {
                                view.evaluateJavascript(
                                    "window.cakeFrame?.('data:image/jpeg;base64,$data')",
                                ) { inFlight.set(false) }
                            }
                        }, camera, SystemClock.uptimeMillis())
                    }
                } finally {
                    bitmap.recycle()
                }
            },
            onError = { if (capture === camera) fail(it) },
        )
        capture = camera
        camera.start()
    }

    private fun fail(message: String) {
        stopCapture()
        page?.evaluateJavascript("window.cakeError?.(${JSONObject.quote(message)})", null)
    }

    private fun stopCapture() {
        wanted = false
        val camera = capture ?: return
        capture = null
        main.removeCallbacksAndMessages(camera)
        camera.close()
    }

    fun resume() {
        resumed = true
        page?.onResume()
        if (wanted && !requesting) openCamera()
    }

    fun pause() {
        resumed = false
        // Android's permission dialog may temporarily pause the Activity before
        // the first frame. No camera has been opened in that state.
        if (!requesting) background()
        page?.onPause()
    }

    fun background() {
        stopCapture()
        model.dismiss()
        page?.evaluateJavascript("window.cakeClear?.()", null)
    }

    fun release(view: WebView) {
        if (page === view) {
            stopCapture()
            model.dismiss()
            page = null
        }
        view.removeJavascriptInterface("CakeCamera")
        view.stopLoading()
        view.destroy()
    }

    override fun close() {
        requestPermission = null
        resumed = false
        stopCapture()
        model.close()
    }
}
