package studio.slicelab.cake.content

import android.view.Choreographer
import android.view.Choreographer.FrameCallback
import com.pico.spatial.core.ecs.Entity
import com.pico.spatial.core.ecs.TransformComponent
import com.pico.spatial.core.math.Quat
import com.pico.spatial.core.math.Vector3
import kotlin.math.PI
import kotlin.math.sin

/** One display callback drives both mechanical or electronic halves on the main thread. */
internal class Clockwork(
    private val rotors: List<Rotor>,
    private val showAssemblies: (Boolean) -> Unit,
    private val request: (FrameCallback) -> Unit,
    private val remove: (FrameCallback) -> Unit,
    private val indicators: List<Indicator> = emptyList(),
) : FrameCallback, AutoCloseable {
    enum class Part(val suffix: String, private val rate: Double) {
        MAIN("Train0", .68),
        SECOND("Train1", -.68 * 32 / 20),
        THIRD("Train2", .68 * 32 / 14),
        BALANCE("Balance", 0.0);

        // Wrap after two revolutions to keep the quaternion sign continuous.
        fun angle(seconds: Double): Double = if (this == BALANCE) .8 * sin(5 * PI * seconds)
            else (rate * seconds) % (4 * PI)
    }

    class Rotor(
        private val part: Part,
        private val mirrored: Boolean,
        private val rest: Quat,
        private val write: (Quat) -> Unit,
    ) {
        fun turn(seconds: Double) {
            val angle = part.angle(seconds).toFloat()
            // Post-multiplication keeps local Z on the shaft even for a tilted cut.
            write(rest * Quat(shaft, if (mirrored) -angle else angle))
        }
    }

    /** Only the bright lens changes visibility. Its dark backing stays on the board. */
    class Indicator(index: Int, right: Boolean, private val write: (Boolean) -> Unit) {
        private val offsetMs = index * 240 + if (right) 360 else 0
        private var lit: Boolean? = null

        fun update(elapsedNanos: Long) {
            // Integer milliseconds preserve the exact inclusive/exclusive edges of both pulses.
            val phase = (elapsedNanos / 1_000_000L + offsetMs) % 1440L
            val next = phase < 320 || (phase >= 460 && phase < 580)
            if (next != lit) {
                write(next)
                lit = next
            }
        }
    }

    private var open = false
    private var visible = true
    private var running = false
    private var closed = false
    private var lastFrame: Long? = null
    private var elapsed = 0L

    init {
        // Hide before the GLB becomes a child of the stage, including manual alignment.
        showAssemblies(false)
    }

    fun setProgress(progress: Float) {
        open = progress > .15f
        if (!open) elapsed = 0L
        sync()
    }

    fun setVisible(value: Boolean) {
        visible = value
        sync()
    }

    private fun sync() {
        val next = open && visible && !closed
        if (next == running) return
        running = next
        lastFrame = null
        if (running) {
            // Reset to the GLB pose on replay, resume the same phase after a comparison.
            render()
            if (rotors.isNotEmpty() || indicators.isNotEmpty()) request(this)
        } else {
            remove(this)
        }
        showAssemblies(running)
    }

    override fun doFrame(frameTimeNanos: Long) {
        if (!running) return
        lastFrame?.let { elapsed += (frameTimeNanos - it).coerceAtLeast(0L) }
        lastFrame = frameTimeNanos
        render()
        request(this)
    }

    private fun render() {
        val seconds = elapsed * 1e-9
        for (rotor in rotors) rotor.turn(seconds)
        for (indicator in indicators) indicator.update(elapsed)
    }

    override fun close() {
        closed = true
        sync()
    }

    companion object {
        private val shaft = Vector3(0f, 0f, 1f)

        fun bind(model: Entity): Clockwork? {
            val assemblies = mutableListOf<Entity>()
            val rotors = mutableListOf<Rotor>()
            val indicators = mutableListOf<Indicator>()
            for (side in listOf("L", "R")) {
                val circuit = model.findEntity(side + "Circuit")
                if (circuit != null) {
                    assemblies.add(circuit)
                    for (index in 0..2) {
                        val lens = model.findEntity(side + "Status" + index) ?: continue
                        indicators.add(Indicator(index, side == "R") { lens.enabled = it })
                    }
                    continue
                }
                assemblies.add(model.findEntity(side + "Drive") ?: continue)
                for (part in Part.entries) {
                    val node = model.findEntity(side + part.suffix) ?: continue
                    val transform = node.components.get<TransformComponent>() ?: continue
                    rotors.add(Rotor(part, side == "R", Quat(transform.quaternion)) {
                        transform.quaternion = it
                    })
                }
            }
            if (assemblies.isEmpty()) return null
            val frames = Choreographer.getInstance()
            return Clockwork(
                rotors,
                { shown -> assemblies.forEach { it.enabled = shown } },
                frames::postFrameCallback,
                frames::removeFrameCallback,
                indicators,
            )
        }
    }
}
