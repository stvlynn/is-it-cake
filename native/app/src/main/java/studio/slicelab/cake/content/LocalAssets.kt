package studio.slicelab.cake.content

import android.content.res.AssetManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.ByteArrayInputStream
import java.io.IOException

internal const val GAME_URL = "https://cake.local/index.html"

/** The only web origin is the immutable Vite bundle in assets/web. No HTTP fallback. */
internal class LocalAssets(private val assets: AssetManager) : WebViewClient() {
    // Initial loadUrl is app-initiated. The game has no links or navigation.
    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

    override fun shouldInterceptRequest(
        view: WebView,
        request: WebResourceRequest,
    ): WebResourceResponse? {
        val uri = request.url
        if (request.method != "GET") return blocked()
        if (request.isForMainFrame && uri.toString() != GAME_URL) return blocked()
        // Inline camera frames and baked textures never issue network requests.
        if (uri.scheme == "data" && !request.isForMainFrame) {
            return if (INLINE_IMAGE.containsMatchIn(uri.toString())) null else blocked()
        }
        if (uri.scheme != "https" || uri.encodedAuthority != "cake.local") return blocked()
        val path = uri.encodedPath ?: return blocked()
        if (!ASSET_PATH.matches(path) || ".." in path) return blocked()
        val mime = MIME[path.substringAfterLast('.')] ?: return blocked()
        return try {
            val bytes = assets.open("web$path", AssetManager.ACCESS_STREAMING)
            val encoding = if (mime.startsWith("text/") || mime == "application/json") "UTF-8" else null
            WebResourceResponse(mime, encoding, 200, "OK", HEADERS, bytes)
        } catch (_: IOException) {
            blocked()
        }
    }

    private fun blocked() = WebResourceResponse(
        "text/plain", "UTF-8", 403, "Forbidden", HEADERS, ByteArrayInputStream(ByteArray(0)),
    )

    private companion object {
        val ASSET_PATH = Regex("/[a-zA-Z0-9_.-]+(?:/[a-zA-Z0-9_.-]+)*")
        val INLINE_IMAGE = Regex("^data:image/(?:jpeg|png|webp|gif);base64,")
        val MIME = mapOf(
            "html" to "text/html", "js" to "text/javascript", "css" to "text/css",
            "glb" to "model/gltf-binary", "json" to "application/json",
            "woff2" to "font/woff2", "woff" to "font/woff",
            "svg" to "image/svg+xml", "png" to "image/png", "webp" to "image/webp",
            "jpg" to "image/jpeg", "jpeg" to "image/jpeg",
        )
        val HEADERS = mapOf(
            "Cache-Control" to "no-store",
            "X-Content-Type-Options" to "nosniff",
            "Content-Security-Policy" to (
                "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
                "connect-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; " +
                "base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
            ),
        )
    }
}
