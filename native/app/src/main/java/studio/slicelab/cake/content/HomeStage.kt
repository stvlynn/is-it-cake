package studio.slicelab.cake.content

import android.Manifest
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.pico.spatial.core.ecs.Entity
import com.pico.spatial.core.ecs.TransformComponent
import com.pico.spatial.core.math.EulerAngles
import com.pico.spatial.core.math.Vector3
import com.pico.spatial.tracking.hmd.HMDTrackingProvider
import com.pico.spatial.ui.foundation.content.SpatialView
import com.pico.spatial.ui.platform.containers.closeStage
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

private const val GAME_PANEL = "cake-game"

/** Mixed Stage. The Android view lives inside a spatial attachment, with the room around it. */
@Composable
fun HomeStage() {
    val app = LocalContext.current.applicationContext
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val root = remember { Entity() }
    DisposableEffect(root) { onDispose { root.destroy(true) } }
    val game = remember(lifecycle, root) { GamePanel(app, SpatialCut(root)) }
    val scope = rememberCoroutineScope()
    val permission = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted -> game.permissionResult(granted) }

    BackHandler {
        game.pause()
        scope.launch { closeStage() }
    }
    DisposableEffect(game, lifecycle) {
        game.requestPermission = { permission.launch(Manifest.permission.CAMERA) }
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> game.resume()
                Lifecycle.Event.ON_PAUSE -> game.pause()
                Lifecycle.Event.ON_STOP -> game.background()
                else -> Unit
            }
        }
        lifecycle.addObserver(observer)
        onDispose {
            lifecycle.removeObserver(observer)
            game.close()
        }
    }
    SpatialView(
        modifier = Modifier.fillMaxSize(),
        attachments = {
            AttachmentPanel(GAME_PANEL) {
                AndroidView(
                    factory = game::create,
                    modifier = Modifier.size(1100.dp, 850.dp),
                    onReset = null,
                    onRelease = game::release,
                )
            }
        },
        initial = { content, attachments ->
            content.addEntity(root)
            val panel = checkNotNull(attachments.entity(GAME_PANEL))
            // Keep the viewfinder 15 degrees below eye level and facing the wearer.
            // This leaves the middle of the view free for the cut, without head-lock jitter.
            panel.components.get<TransformComponent>()?.apply {
                position = Vector3(0f, -.36f, -1.35f)
                quaternion = EulerAngles(pitch = -15f).toQuat()
            }
            root.addChild(panel)
            alignAtLaunch(root)
        },
    )
}

// Match launch height and yaw once. The panel stays put while the player looks around.
private suspend fun alignAtLaunch(root: Entity) {
    val tracking = HMDTrackingProvider()
    try {
        tracking.start()
        val pose = withTimeoutOrNull(1_500L) { tracking.dataFlow.first() }?.hmdPose
            ?: tracking.latestData.hmdPose
        val parent = root.getParent() ?: return
        root.components.get<TransformComponent>()?.apply {
            position = parent.convertPositionFrom(pose.position, null)
            val yaw = pose.rotation.toEulerAngles().yaw
            quaternion = parent.convertRotationFrom(EulerAngles(yaw = yaw).toQuat(), null)
        }
    } finally {
        tracking.stop()
    }
}
