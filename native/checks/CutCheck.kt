package studio.slicelab.cake.checks

import android.view.Choreographer.FrameCallback
import com.pico.spatial.core.math.EulerAngles
import com.pico.spatial.core.math.Quat
import com.pico.spatial.core.math.Vector3
import studio.slicelab.cake.content.Clockwork
import studio.slicelab.cake.content.SpatialCut.Alignment
import studio.slicelab.cake.content.SpatialCut.CutLine
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

// JVM check against the actual PICO SDK math classes. No device or Android UI calls.
fun main() {
    checkBridge()
    checkClockwork()
    checkCircuit()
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

private fun checkCircuit() {
    val pending = mutableListOf<FrameCallback>()
    val states = mutableListOf<Boolean>()
    val offsets = longArrayOf(0, 240, 480, 360, 600, 840)
    val lit = BooleanArray(6)
    var writes = 0
    val leds = List(6) { lamp ->
        Clockwork.Indicator(lamp % 3, lamp >= 3) {
            lit[lamp] = it
            writes++
        }
    }
    val board = Clockwork(emptyList(), { states.add(it) }, { pending.add(it) }, { pending.remove(it) }, leds)
    board.setProgress(.15f)
    check(states == listOf(false) && pending.isEmpty() && writes == 0)
    board.setProgress(.16f)
    check(states == listOf(false, true) && writes == 6)
    check(lit.contentEquals(booleanArrayOf(true, true, true, false, false, false)))
    val start = 2_000_000_000L
    fun frame(elapsed: Long) {
        check(pending.size == 1)
        pending.removeAt(0).doFrame(start + elapsed)
    }
    // Check the final nanosecond before every edge as well as the edge itself.
    frame(0L)
    for (millis in 1..2880) {
        val boundary = millis * 1_000_000L
        for (instant in (boundary - 1)..boundary) {
            frame(instant)
            for (lamp in lit.indices) {
                val phase = (instant + offsets[lamp] * 1_000_000L) % 1_440_000_000L
                val expected = phase < 320_000_000L || phase in 460_000_000L until 580_000_000L
                check(lit[lamp] == expected) { "Unexpected LED $lamp at $instant ns" }
            }
        }
    }
    check(writes == 6 * (1 + 2 * 4)) // Initial state and four changes per period, per lens.
    frame(3_200_000_000L)
    check(!lit[0])
    board.setVisible(false)
    check(!states.last() && pending.isEmpty())
    board.setVisible(true)
    frame(9_000_000_000L)
    check(!lit[0])
    board.setProgress(0f)
    check(!states.last() && pending.isEmpty())
    board.setProgress(1f)
    check(lit[0])
    board.close()
    check(!states.last() && pending.isEmpty())
    // A small static insert with no named light or gear nodes still follows the cut.
    Clockwork(emptyList(), { states.add(it) }, { error("Unexpected frame") }, {}).use {
        it.setProgress(1f)
        check(states.last())
    }
    check(!states.last())
    println("Circuit passed for six staggered LEDs, pulse edges, static inserts, comparison, and replay")
}

private fun checkClockwork() {
    val rest = EulerAngles(pitch = 31f, yaw = -54f, roll = 18f).toQuat()
    val shaft = Vector3(0f, 0f, 1f)
    val rotations = mutableMapOf<String, Quat>()
    var writes = 0
    val rotors = listOf("L", "R").flatMap { side ->
        Clockwork.Part.entries.map { part ->
            Clockwork.Rotor(part, side == "R", rest) {
                rotations[side + part.suffix] = it
                writes++
            }
        }
    }
    val pending = mutableListOf<FrameCallback>()
    val states = mutableListOf<Boolean>()
    val drive = Clockwork(rotors, { states.add(it) }, { pending.add(it) }, { pending.remove(it) })
    fun checkAt(seconds: Double) {
        // Independent tooth counts and the 400 ms balance period define the expected pose.
        val angles = mapOf(
            "Train0" to .68 * seconds,
            "Train1" to -1.088 * seconds,
            "Train2" to (21.76 / 14.0) * seconds,
            "Balance" to .8 * sin(2.0 * Math.PI * seconds / .4),
        )
        for ((name, angle) in angles) {
            for (side in listOf("L", "R")) {
                val theta = if (side == "L") angle else -angle
                val expected = rest.rotateVector(Vector3(cos(theta).toFloat(), sin(theta).toFloat(), 0f))
                val actual = rotations.getValue(side + name)
                check(Vector3.distance(expected, actual.rotateVector(Vector3.RIGHT)) < 2e-6f)
                check(Vector3.distance(rest.rotateVector(shaft), actual.rotateVector(shaft)) < 2e-6f)
            }
        }
    }
    fun frame(nanos: Long) {
        check(pending.size == 1)
        pending.removeAt(0).doFrame(nanos)
        check(pending.size == 1)
    }
    drive.setProgress(.15f)
    drive.setVisible(false)
    drive.setVisible(true)
    check(states == listOf(false) && writes == 0 && pending.isEmpty())
    drive.setProgress(.1501f)
    drive.setProgress(.6f)
    drive.setProgress(1f)
    check(states == listOf(false, true))
    checkAt(0.0)
    val start = 99_000_000_000L
    for (nanos in listOf(0L, 13_888_889L, 100_000_000L, 200_000_000L, 300_000_000L, 400_000_000L, 1_000_000_000L)) {
        frame(start + nanos)
        checkAt(nanos * 1e-9)
    }
    drive.setVisible(false)
    val pausedWrites = writes
    drive.doFrame(start + 2_000_000_000L)
    check(pending.isEmpty() && pausedWrites == writes && !states.last())
    drive.setVisible(true)
    frame(start + 5_000_000_000L)
    checkAt(1.0)
    frame(start + 5_125_000_000L)
    checkAt(1.125)
    drive.setProgress(0f)
    check(!states.last() && pending.isEmpty())
    drive.setProgress(1f)
    checkAt(0.0)
    frame(start + 6_000_000_000L)
    frame(start + 86_406_100_000_000L)
    checkAt(86_400.1)
    drive.close()
    val finalWrites = writes
    drive.close()
    drive.setProgress(1f)
    drive.doFrame(Long.MAX_VALUE)
    check(writes == finalWrites && pending.isEmpty())
    check(states == listOf(false, true, false, true, false, true, false))
    println("Clockwork passed for mirrored gears, balance wheels, comparison, replay, and disposal")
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
