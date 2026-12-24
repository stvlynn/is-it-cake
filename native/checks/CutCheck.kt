package studio.slicelab.cake.checks

import com.pico.spatial.core.math.EulerAngles
import com.pico.spatial.core.math.Vector3
import studio.slicelab.cake.content.SpatialCut.Alignment
import studio.slicelab.cake.content.SpatialCut.CutLine
import kotlin.math.abs
import kotlin.math.sin

// JVM check against the actual PICO SDK math classes. No device or Android UI calls.
fun main() {
    checkBridge()
    val alignments = checkAlignments()
    val front = Vector3(0f, 0f, 1f)
    val panelNormal = EulerAngles(pitch = -15f).toQuat().rotateVector(front)
    check(Vector3.dot(panelNormal, Vector3(0f, .36f, 1.35f).normalize()) > .99999f)
    val depth = .073f
    var count = 0
    val turn = EulerAngles(yaw = -25f).toQuat()
    for (slope in listOf(-.72f, 0f, .72f)) {
        for (intercept in listOf(-.037f, 0f, .021f)) {
            val cut = CutLine(slope, intercept, depth)
            val right = Vector3(1f, -slope, 0f).normalize()
            val pivot = Vector3(intercept + slope * .04f, .04f, 0f)
            for (side in listOf(-1f, 1f)) {
                for (frame in 0..60) {
                    val pose = cut.at(side * frame / 60f)
                    val moved = pose.rotation.rotateVector(pivot) + pose.position
                    val spun = cut.at(side * frame / 60f, turn)
                    val afterTurn = spun.rotation.rotateVector(pivot) + spun.position
                    check(Vector3.distance(afterTurn, turn.rotateVector(moved)) < 1e-6f)
                    val offset = moved - pivot
                    val separation = Vector3.dot(offset, right) * side
                    val rearEdge = pose.rotation.rotateVector(pivot - front * depth) + pose.position
                    check(Vector3.dot(rearEdge - pivot, right) * side >= -1e-6f)
                    check(abs(offset.length() - separation) < 1e-6f)
                    if (frame == 0) check(offset.length() < 1e-6f)
                    if (frame == 60) {
                        check(abs(separation - depth - .012f) < 1e-6f)
                        val section = pose.rotation.rotateVector(right * -side)
                        check(abs(section.z - sin(Math.toRadians(54.0))) < 1e-6f)
                    }
                    count++
                }
            }
        }
    }
    println("PICO bridge and math passed for $alignments manual placements, tilted panel, and $count spatial cut poses")
}

private fun checkBridge() {
    val bridge = Class.forName("studio.slicelab.cake.content.GamePanel\$Commands")
    val f = Float::class.java
    val signatures = listOf(
        bridge.getDeclaredMethod("place", String::class.java, f, f, f),
        bridge.getDeclaredMethod("align", String::class.java, f, f, f),
        bridge.getDeclaredMethod("fit", f, f, f, f, Boolean::class.java),
        bridge.getDeclaredMethod("replay"),
    )
    for (method in signatures) {
        check(method.isAnnotationPresent(android.webkit.JavascriptInterface::class.java))
        check(method.returnType == Void.TYPE)
    }
}

private fun checkAlignments(): Int {
    val front = Vector3(0f, 0f, 1f)
    val initial = Alignment.initial
    check(initial.visible && initial.scale == .7f && initial.position == Vector3(0f, -.26f, -.65f))
    check(Alignment.from(Float.NaN, 0f, .5f, 1f, true) == null)
    check(Alignment.from(0f, 0f, Float.POSITIVE_INFINITY, 1f, true) == null)
    var count = 0
    for (x in listOf(-2f, 0f, .5f, 2f)) {
        for (y in listOf(-2f, -.26f, 0f, .15f, 2f)) {
            for (depth in listOf(.2f, .65f, 1.1f, 2f)) {
                for (scale in listOf(0f, .7f, 1.5f, 5f)) {
                    val shown = checkNotNull(Alignment.from(x, y, depth, scale, true))
                    val hidden = checkNotNull(Alignment.from(x, y, depth, scale, false))
                    check(shown.visible && !hidden.visible)
                    check(shown.position == hidden.position && shown.scale == hidden.scale)
                    check(shown.position.x == x.coerceIn(-.7f, .7f))
                    check(shown.position.y == y.coerceIn(-.95f, .35f))
                    check(shown.position.z == -depth.coerceIn(.32f, 1.25f))
                    check(shown.scale == scale.coerceIn(.18f, 2.5f))
                    val normal = shown.facing.rotateVector(front)
                    check(Vector3.dot(normal, -shown.position.normalize()) > .99999f)
                    count++
                }
            }
        }
    }
    return count
}
