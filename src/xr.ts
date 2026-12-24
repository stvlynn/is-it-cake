import * as T from 'three'

export type XRMode = 'immersive-ar' | 'immersive-vr'
export type XRAction = 'start' | 'pause' | 'resume' | 'restart' | 'recenter' | 'exit' | 'next' | 'free' | 'home'
export type XRItem = { object: T.Object3D; id: string }
export type XRTarget = { object: T.Object3D; action: XRAction }
export type CakeXROptions = {
  renderer: T.WebGLRenderer
  scene: T.Scene
  camera: T.PerspectiveCamera
  table: T.Object3D
  knife: T.Object3D
  items: () => ReadonlyArray<XRItem>
  targets: () => ReadonlyArray<XRTarget>
  phase: () => 'ready' | 'playing' | 'paused' | 'finished'
  onSlice: (id: string, angle: number) => boolean
  onAction: (action: XRAction) => void
  onSession: (active: boolean, mode: XRMode) => void
}

const { clamp } = T.MathUtils
const bounds = new WeakMap<T.Object3D, T.Box3>()
const transform = new T.Matrix4(), scratchBox = new T.Box3()

// Cache the intact model's local bounds. Ignore hidden alternative cut planes.
// Recompute the world-to-local transform every frame, even for a cached object.
function hitVolume(object: T.Object3D, inverse: T.Matrix4) {
  for (let p: T.Object3D | null = object; p; p = p.parent) if (!p.visible) return
  object.updateWorldMatrix(true, false)
  if (Math.abs(object.matrixWorld.determinant()) < 1e-10) return
  inverse.copy(object.matrixWorld).invert()
  let box = bounds.get(object)
  if (box) return box
  box = new T.Box3()
  object.updateWorldMatrix(false, true)
  object.traverseVisible(child => {
    if (!(child instanceof T.Mesh)) return
    const geo = child.geometry as T.BufferGeometry
    if (!geo.boundingBox) geo.computeBoundingBox()
    transform.multiplyMatrices(inverse, child.matrixWorld)
    box!.union(scratchBox.copy(geo.boundingBox!).applyMatrix4(transform))
  })
  if (box.isEmpty()) return
  bounds.set(object, box)
  return box
}

function yaw(v: T.Vector3) {
  return Math.atan2(-v.x, -v.z)
}

/** Two triangles cover the blade edge between frames, including fast swings across thin objects. */
export class BladeSweep {
  private previousHeel = new T.Vector3()
  private previousTip = new T.Vector3()
  private heel = new T.Vector3()
  private tip = new T.Vector3()
  private motion = new T.Vector3()
  private edge = new T.Vector3()
  private inverse = new T.Matrix4()
  private triangle = new T.Triangle()
  private tracking = false
  private travel = 0
  private spent = false

  reset() {
    this.tracking = false
    this.travel = 0
    this.spent = false
  }

  step(knife: T.Object3D, dt: number, items: ReadonlyArray<XRItem>) {
    const { heel, tip, previousHeel, previousTip, motion, edge, inverse, triangle } = this
    knife.updateWorldMatrix(true, false)
    heel.set(0, -.017, -.063).applyMatrix4(knife.matrixWorld)
    tip.set(0, -.012, -.24).applyMatrix4(knife.matrixWorld)
    motion.addVectors(heel, tip).sub(previousHeel).sub(previousTip).multiplyScalar(.5)
    edge.set(0, -1, 0).transformDirection(knife.matrixWorld)

    // Discard tracking jumps, idle jitter, lifting the knife and sideways brushing.
    const advance = motion.dot(edge)
    const moving = this.tracking && dt > 0 && dt <= .065 &&
      Math.max(tip.distanceTo(previousTip), heel.distanceTo(previousHeel)) < Math.min(.16, dt * 8) &&
      advance > Math.max(dt * .14, motion.length() * .32)
    let result = null
    if (!moving) {
      this.travel = 0
      this.spent = false
    } else if (!this.spent) {
      this.travel += advance
      if (this.travel >= .012) {
        for (const { object, id } of items) {
          const box = hitVolume(object, inverse)
          if (!box) continue
          triangle.a.copy(previousHeel).applyMatrix4(inverse)
          triangle.b.copy(previousTip).applyMatrix4(inverse)
          triangle.c.copy(tip).applyMatrix4(inverse)
          if (!box.intersectsTriangle(triangle)) {
            triangle.b.copy(heel).applyMatrix4(inverse)
            if (!box.intersectsTriangle(triangle)) continue
          }
          result = { id, angle: yaw(edge.subVectors(tip, heel).transformDirection(inverse)) }
          this.spent = true
          break
        }
      }
    }
    previousHeel.copy(heel)
    previousTip.copy(tip)
    this.tracking = true
    return result
  }
}

function pulse(source: XRInputSource, strength = .32, duration = 22) {
  const gamepad = source.gamepad
  if (!gamepad) return
  try {
    const motor = gamepad.hapticActuators?.[0]
    const effect = motor?.pulse
      ? motor.pulse(strength, duration)
      : gamepad.vibrationActuator?.playEffect?.('dual-rumble', {
          duration, strongMagnitude: strength, weakMagnitude: strength / 2,
        })
    effect?.catch(() => {})
  } catch { /* Some browsers expose a motor but don't implement pulses. */ }
}

function makeGuide() {
  const guide = new T.Group()
  const canvas = document.createElement('canvas')
  canvas.width = 1100
  canvas.height = 360
  const c = canvas.getContext('2d')!
  const rect = (x: number, y: number, w: number, h: number, r: number, color: string) => {
    c.fillStyle = color
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.fill()
  }
  const label = (s: string, y: number, size: number, color = '#202341') => {
    c.font = `700 ${size}px "PingFang SC", "Noto Sans CJK SC", sans-serif`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = color
    c.fillText(s, canvas.width / 2, y)
  }
  rect(0, 0, 1100, 360, 56, '#202341')
  rect(7, 7, 1086, 338, 49, '#fff8e6')
  rect(69, 44, 74, 18, 9, '#ff5252')
  rect(957, 44, 74, 18, 9, '#ff5252')
  label('让绿框略高于桌面', 63, 60)
  label('摇杆上下调高度，左右调远近', 140, 43)
  label('按住侧握键，可拖动整个桌面', 198, 43)
  rect(95, 241, 910, 83, 42, '#71dfc5')
  label('用持刀手扣扳机或捏合确认', 284, 45)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const panel = new T.Mesh(
    new T.PlaneGeometry(.54, .54 * canvas.height / canvas.width),
    new T.MeshBasicMaterial({ map, transparent: true, toneMapped: false }),
  )
  panel.position.set(0, .34, -.18)
  guide.add(panel)

  // A physical footprint plus a contrasting edge remains visible on light and dark desks.
  for (const [color, width, height] of [[0x202341, .009, .002], [0x71dfc5, .005, .003]]) {
    const material = new T.MeshBasicMaterial({ color, toneMapped: false })
    for (const side of [-1, 1]) {
      const h = new T.Mesh(new T.BoxGeometry(.82 + width, .001, width), material)
      const v = new T.Mesh(new T.BoxGeometry(width, .001, .42), material)
      h.position.set(0, height, side * .21)
      v.position.set(side * .41, height, 0)
      guide.add(h, v)
    }
  }
  return guide
}

function makePointer() {
  const material = new T.MeshBasicMaterial({ color: 0x71dfc5, toneMapped: false, transparent: true })
  const beam = new T.Mesh(new T.CylinderGeometry(.0008, .0008, 1, 6), material)
  const dot = new T.Mesh(new T.SphereGeometry(.0055, 12, 8), material)
  beam.rotation.x = -Math.PI / 2
  const group = new T.Group()
  group.add(beam, dot)
  group.visible = false
  return { group, beam, dot, material }
}

export class CakeXR {
  private options: CakeXROptions
  private session: XRSession | null = null
  private space: XRReferenceSpace | null = null
  private entering = false
  private guide?: T.Group
  private pointer = makePointer()
  private sweep = new BladeSweep()
  private dominant: XRHandedness = 'right'
  private needsPose = true
  private guard = 0
  private resetHold = 0
  private lostTime = 0
  private drag: { source: XRInputSource; offset: T.Vector3 } | null = null
  private viewOrigin = new T.Vector3()
  private offset = new T.Vector3()
  private axis = new T.Vector3()
  private worldRay = new T.Ray()
  private localRay = new T.Ray()
  private hit = new T.Vector3()
  private inverse = new T.Matrix4()
  hovered: T.Object3D | null = null
  calibrating = false

  constructor(options: CakeXROptions) {
    this.options = options
    options.renderer.xr.enabled = true
    // The board is manually aligned in session space, so no floor or room scan is required.
    options.renderer.xr.setReferenceSpaceType('local')
    options.knife.visible = false
    options.scene.add(options.knife, this.pointer.group)
  }

  get active() { return this.session !== null }

  async support() {
    const check = async (mode: XRMode) => {
      try { return !!(await navigator.xr?.isSessionSupported(mode)) }
      catch { return false }
    }
    const [ar, vr] = await Promise.all([check('immersive-ar'), check('immersive-vr')])
    return { ar, vr }
  }

  async enter(mode: XRMode) {
    if (this.active || this.entering) return
    if (!navigator.xr) throw new Error('请使用头显浏览器，通过 HTTPS 或 localhost 打开。')
    this.entering = true
    const { scene, renderer, camera, table, onSession } = this.options
    try {
      const session = await navigator.xr.requestSession(mode, { optionalFeatures: ['hand-tracking'] })
      const savedCamera = camera.clone(false)
      const savedTable = new T.Matrix4().compose(table.position, table.quaternion, table.scale)
      const background = scene.background
      const alpha = renderer.getClearAlpha()
      const finish = () => {
        if (this.session !== session) return
        session.removeEventListener('visibilitychange', this.visibility)
        session.removeEventListener('selectstart', this.select)
        session.removeEventListener('squeezestart', this.squeeze)
        session.removeEventListener('squeezeend', this.release)
        this.space?.removeEventListener('reset', this.recenter)
        this.space = null
        this.session = null
        this.stopInput()
        this.calibrating = false
        if (this.guide) this.guide.visible = false
        savedTable.decompose(table.position, table.quaternion, table.scale)
        camera.copy(savedCamera, false)
        scene.background = background
        renderer.setClearAlpha(alpha)
        onSession(false, mode)
      }
      try {
        await renderer.xr.setSession(session)
        this.session = session
        session.addEventListener('end', finish, { once: true })
        session.addEventListener('visibilitychange', this.visibility)
        session.addEventListener('selectstart', this.select)
        session.addEventListener('squeezestart', this.squeeze)
        session.addEventListener('squeezeend', this.release)
        this.space = renderer.xr.getReferenceSpace()
        this.space?.addEventListener('reset', this.recenter)
        if (mode === 'immersive-ar') {
          scene.background = null
          renderer.setClearAlpha(0)
        }
        camera.near = .025
        if (!this.guide) {
          this.guide = makeGuide()
          table.add(this.guide)
        }
        this.recenter()
        onSession(true, mode)
      } catch (error) {
        await session.end().catch(() => {})
        finish()
        throw error
      }
    } finally {
      this.entering = false
    }
  }

  async exit() {
    await this.session?.end()
  }

  private stopInput() {
    this.sweep.reset()
    this.drag = null
    this.resetHold = 0
    this.lostTime = 0
    this.hovered = null
    this.pointer.group.visible = false
    this.options.knife.visible = false
    if (this.options.phase() === 'playing') this.options.onAction('pause')
  }

  private visibility = () => {
    if (this.session?.visibilityState !== 'visible') this.stopInput()
    this.guard = .25
  }

  recenter = () => {
    if (!this.active) return
    this.stopInput()
    this.calibrating = this.needsPose = true
    this.guard = .25
    if (this.guide) this.guide.visible = false
  }

  private place(pose: XRViewerPose) {
    const { table } = this.options
    const { position, orientation } = pose.transform
    this.viewOrigin.set(position.x, position.y, position.z)
    const forward = this.axis.set(0, 0, -1).applyQuaternion(
      new T.Quaternion(orientation.x, orientation.y, orientation.z, orientation.w),
    )
    forward.y = 0
    if (forward.lengthSq() < .001) forward.set(0, 0, -1)
    table.rotation.set(0, yaw(forward), 0)
    table.position.copy(this.viewOrigin).addScaledVector(forward.normalize(), .54)
    table.position.y -= .43
    this.needsPose = false
    if (this.guide) this.guide.visible = true
  }

  private adjust(frame: XRFrame, dt: number) {
    const { table } = this.options
    if (this.drag) {
      const { source, offset } = this.drag
      const pose = frame.getPose(source.gripSpace ?? source.targetRaySpace, this.space!)
      if (!pose) this.drag = null
      else {
        const p = pose.transform.position
        table.position.set(p.x, p.y, p.z).add(offset)
      }
    } else {
      for (const source of this.session!.inputSources) {
        const axes = source.gamepad?.axes
        if (!axes || axes.length < 4) continue
        const adjust = (n: number) => Math.abs(n) < .2 ? 0 : n * .32 * dt
        table.translateZ(-adjust(axes[2]))
        table.position.y -= adjust(axes[3])
      }
    }
    const angle = table.rotation.y
    const offset = this.offset.subVectors(table.position, this.viewOrigin)
    offset.applyAxisAngle(this.axis.set(0, 1, 0), -angle)
    offset.x = clamp(offset.x, -.34, .34)
    offset.y = clamp(offset.y, -.98, -.22)
    offset.z = clamp(offset.z, -1.05, -.37)
    // Keep the text readable from a seated or standing viewpoint.
    const panel = this.guide!.children[0]
    panel.rotation.x = -Math.atan2(-offset.y - panel.position.y, -offset.z - panel.position.z)
    table.position.copy(offset).applyAxisAngle(this.axis, angle).add(this.viewOrigin)
  }

  private squeeze = ({ inputSource, frame }: XRInputSourceEvent) => {
    if (!this.space || this.session?.visibilityState !== 'visible' || this.guard > 0) return
    if (this.calibrating) {
      const pose = frame.getPose(inputSource.gripSpace ?? inputSource.targetRaySpace, this.space)
      if (!pose) return
      const p = pose.transform.position
      const offset = this.options.table.position.clone().sub(this.axis.set(p.x, p.y, p.z))
      this.drag = { source: inputSource, offset }
    } else {
      if (this.dominant === inputSource.handedness) {
        const phase = this.options.phase()
        if (phase === 'playing') this.options.onAction('pause')
        else if (phase === 'paused') this.options.onAction('resume')
      }
      this.dominant = inputSource.handedness
      this.guard = .23
      this.sweep.reset()
    }
    pulse(inputSource)
  }

  private release = ({ inputSource }: XRInputSourceEvent) => {
    if (inputSource === this.drag?.source) this.drag = null
  }

  private slice(source: XRInputSource, id: string, angle: number) {
    if (this.options.onSlice(id, angle)) {
      this.guard = .19
      pulse(source, .68, 45)
    }
  }

  private select = ({ inputSource, frame }: XRInputSourceEvent) => {
    if (!this.space || this.session?.visibilityState !== 'visible' || this.guard > 0 || this.needsPose) return
    if (this.calibrating) {
      this.dominant = inputSource.handedness
      this.calibrating = false
      this.guide!.visible = false
      this.drag = null
      this.guard = .25
      pulse(inputSource)
      return
    }
    // An unshown ray must never cut an object. First press changes the pointing hand.
    if (inputSource.handedness !== this.dominant && !inputSource.hand) {
      this.dominant = inputSource.handedness
      this.guard = .18
      this.sweep.reset()
      pulse(inputSource)
      return
    }
    const pose = frame.getPose(inputSource.targetRaySpace, this.space)
    if (!pose) return
    const result = this.aim(pose)
    if (!result) return
    const { candidate, angle } = result
    if ('id' in candidate) {
      this.slice(inputSource, candidate.id, angle)
      return
    }
    pulse(inputSource)
    this.sweep.reset()
    this.guard = .25
    if (candidate.action === 'exit') void this.exit()
    else if (candidate.action === 'recenter') this.recenter()
    else this.options.onAction(candidate.action)
  }

  private aim(pose: XRPose) {
    const { position, orientation } = pose.transform
    const { group, dot, beam, material } = this.pointer
    group.position.set(position.x, position.y, position.z)
    group.quaternion.set(orientation.x, orientation.y, orientation.z, orientation.w)
    this.worldRay.origin.copy(group.position)
    this.worldRay.direction.set(0, 0, -1).applyQuaternion(group.quaternion)

    let distance = 2.5
    let result: { candidate: XRTarget | XRItem; angle: number } | null = null
    const playing = this.options.phase() === 'playing'
    const candidates: (XRTarget | XRItem)[] = [...this.options.targets()]
    if (playing) candidates.push(...this.options.items())
    for (const candidate of candidates) {
      const { object } = candidate
      const box = hitVolume(object, this.inverse)
      if (!box) continue
      this.localRay.copy(this.worldRay).applyMatrix4(this.inverse)
      if (!this.localRay.intersectBox(box, this.hit)) continue
      const d = this.hit.applyMatrix4(object.matrixWorld).distanceTo(this.worldRay.origin)
      if (d >= distance) continue
      distance = d
      result = { candidate, angle: yaw(this.localRay.direction) }
    }
    this.hovered = result?.candidate.object ?? null
    group.visible = !!result || !playing
    material.color.set(result ? 0x71dfc5 : 0xfff8e6)
    material.opacity = result ? .98 : .55
    dot.visible = !!result
    dot.position.z = -distance + .004
    beam.scale.y = result ? distance : .4
    beam.position.z = -beam.scale.y / 2
    return result
  }

  /** Run once per renderer.setAnimationLoop frame, before rendering. dt is seconds. */
  update(dt: number) {
    const { space, session } = this
    if (!session || !space || session.visibilityState !== 'visible') return
    const { renderer, knife, items, phase } = this.options
    const frame = renderer.xr.getFrame()
    if (!frame) return
    this.guard = Math.max(0, this.guard - dt)
    const view = frame.getViewerPose(space)
    if (!view) {
      this.stopInput()
      return
    }
    let source: XRInputSource | undefined
    let resetPressed = false
    for (const input of session.inputSources) {
      if (input.gamepad?.buttons[5]?.pressed) resetPressed = true
      if (!source || input.handedness === this.dominant) source = input
    }
    const held = this.resetHold
    this.resetHold = resetPressed ? held + dt : 0
    if (held < .75 && this.resetHold >= .75) {
      this.recenter()
      this.resetHold = .75
    }
    if (this.needsPose) this.place(view)
    if (this.calibrating) {
      this.adjust(frame, Math.min(.05, dt))
      return
    }
    const pointerPose = source && frame.getPose(source.targetRaySpace, space)
    if (!source || !pointerPose) {
      this.hovered = null
      this.pointer.group.visible = false
      knife.visible = false
      this.sweep.reset()
      this.lostTime += dt
      if (this.lostTime >= .6 && phase() === 'playing') this.stopInput()
      return
    }
    this.lostTime = 0
    if (source.handedness !== this.dominant) {
      // Tracking switched hands. Drop the old swing and pause before assigning the blade.
      this.stopInput()
      this.dominant = source.handedness
      this.guard = .25
    }
    this.aim(pointerPose)
    const grip = source.gripSpace && !source.hand && frame.getPose(source.gripSpace, space)
    knife.visible = !!grip && phase() === 'playing'
    if (!grip || !knife.visible) {
      this.sweep.reset()
      return
    }
    const { position, orientation } = grip.transform
    knife.position.set(position.x, position.y, position.z)
    knife.quaternion.set(orientation.x, orientation.y, orientation.z, orientation.w)
    if (this.guard > 0 || grip.emulatedPosition) {
      this.sweep.reset()
      return
    }
    const cut = this.sweep.step(knife, dt, items())
    if (cut) this.slice(source, cut.id, cut.angle)
  }
}
