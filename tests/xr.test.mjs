import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { all } from '../src/game.ts'
import { BladeSweep, CakeXR } from '../src/xr.ts'

function rig() {
  const sweep = new BladeSweep(), knife = new T.Group(), table = new T.Group()
  const box = new T.Mesh(new T.BoxGeometry(.1, .1, .1))
  box.position.set(0, .08, -.16)
  table.add(box, knife)
  function move(from, to, dy, dt = .01) {
    sweep.reset()
    const hits = []
    for (let y = from; dy > 0 ? y < to : y > to; y += dy) {
      knife.position.y = y
      const hit = sweep.step(knife, dt, [{ object: box, id: 'can' }])
      if (hit) hits.push(hit)
    }
    return hits
  }
  return { knife, table, box, move }
}

test('swept edge cuts once and catches a thin object between frames', () => {
  const { box, move } = rig()
  const hits = move(.2, 0, -.01)
  assert.equal(hits.length, 1)
  assert.equal(hits[0].id, 'can')
  assert.ok(Math.abs(hits[0].angle) < 1e-6)
  box.scale.y = .08
  assert.equal(move(.2, 0, -.05).length, 1)
})

test('lifting, resting, tracking discontinuities, hidden and missed items do not cut', () => {
  const { box, knife, move } = rig()
  assert.deepEqual(move(0, .2, .01), [])
  assert.deepEqual(move(.2, 0, -.001), [])
  assert.deepEqual(move(.23, -.2, -.18), [])
  assert.deepEqual(move(.23, -.2, -.02, .12), [])
  box.visible = false
  assert.deepEqual(move(.2, 0, -.01), [])
  box.visible = true
  knife.position.x = .13
  assert.deepEqual(move(.2, 0, -.01), [])
})

test('the selected cut angle follows the item, independent of table placement', () => {
  const { table, box, move } = rig()
  table.rotation.y = -.7
  table.position.set(-.78, .92, -.33)
  assert.equal(move(.2, 0, -.01).length, 1)
  box.rotation.y = -.47
  const [hit] = move(.2, 0, -.01)
  assert.ok(Math.abs(hit.angle - .47) < 1e-6)
})

test('the Blender knife intersects every exported shell at both supported angles', async () => {
  const loader = new GLTFLoader()
  async function model(id) {
    const bytes = await readFile(new URL(`../public/models/${id}.glb`, import.meta.url))
    const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    return (await loader.parseAsync(data, '')).scene
  }
  const knife = await model('knife')
  const blade = new T.Box3().setFromObject(knife)
  assert.ok(Math.abs(blade.min.z + .24) < .001)
  assert.ok(Math.abs(blade.min.y + .018) < .001)
  for (const id of all) {
    const object = await model(id)
    const size = new T.Box3().setFromObject(object).getSize(new T.Vector3())
    for (const child of object.children) child.visible = child.name.startsWith('shell') && child.name.includes('0')
    object.scale.setScalar(Math.min(1, .211 / size.x))
    object.position.set(.235, .001, -.014)
    object.rotation.y = .17
    const table = new T.Group()
    table.rotation.y = .3
    table.position.set(.14, -.45, -.54)
    table.add(object, knife)
    for (const angle of [0, T.MathUtils.degToRad(25)]) {
      const sweep = new BladeSweep(), hits = []
      knife.rotation.y = object.rotation.y + angle
      knife.position.copy(object.position)
      knife.translateZ(.157)
      for (let y = size.y + .09; y > 0; y -= .005) {
        knife.position.y = y
        const hit = sweep.step(knife, .01, [{ id, object }])
        if (hit) hits.push(hit)
      }
      assert.equal(hits.length, 1, id)
      assert.ok(Math.abs(hits[0].angle - angle) < 1e-5, id)
    }
  }
})

const pose = (x, y, z) => ({
  transform: { position: { x, y, z }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
})
const controller = handedness => ({
  handedness, gripSpace: pose(0, 0, 0), targetRaySpace: pose(0, 0, 0),
  gamepad: { axes: [0, 0, 0, 0], buttons: [] },
})

// Use real Three.js geometry and transforms. Stub the browser's devices and frame source only.
function headset(t) {
  const canvas = { getContext: () => ({ beginPath() {}, roundRect() {}, fill() {}, fillText() {} }) }
  globalThis.document = { createElement: () => canvas }
  const left = controller('left'), right = controller('right')
  const frame = { getViewerPose: () => pose(.12, 1.4, -.05), getPose: space => space }
  const reference = new EventTarget()
  const session = Object.assign(new EventTarget(), {
    visibilityState: 'visible',
    inputSources: [right, left],
    end: async () => session.dispatchEvent(new Event('end')),
  })
  const api = { requestSession: async () => session, isSessionSupported: async () => true }
  Object.defineProperty(globalThis.navigator, 'xr', { value: api, configurable: true })
  t.after(() => { delete globalThis.document; delete globalThis.navigator.xr })
  const renderer = {
    alpha: 1,
    getClearAlpha() { return this.alpha },
    setClearAlpha(value) { this.alpha = value },
    xr: {
      setSession: async () => {}, getFrame: () => frame,
      getReferenceSpace: () => reference, setReferenceSpaceType() {},
    },
  }
  const scene = new T.Scene(), camera = new T.PerspectiveCamera()
  const table = new T.Group(), knife = new T.Group()
  scene.add(table, camera)
  const item = new T.Mesh(new T.BoxGeometry(.12, .12, .12))
  const start = new T.Mesh(new T.PlaneGeometry(.16, .06))
  item.position.y = .06
  start.position.y = .3
  table.add(start, item)
  const bg = scene.background = new T.Color(0x123456)
  const state = { cuts: 0, phase: 'ready', sessions: [] }
  const xr = new CakeXR({
    renderer, scene, camera, table, knife,
    items: () => [{ object: item, id: 'can' }],
    targets: () => state.phase === 'ready' ? [{ object: start, action: 'start' }] : [],
    phase: () => state.phase,
    onSlice: () => { state.cuts++; return true },
    onAction: a => { state.phase = { start: 'playing', pause: 'paused', resume: 'playing' }[a] },
    onSession: active => state.sessions.push(active),
  })
  const tick = (n = 1) => { for (let i = 0; i < n; i++) xr.update(1 / 90) }
  const send = (name, inputSource = left) => {
    session.dispatchEvent(Object.assign(new Event(name), { inputSource, frame }))
  }
  return {
    xr, renderer, api, session, reference, left, right, scene, camera, table, knife,
    item, start, bg, state, tick, send,
  }
}

test('MR placement, drag, button selection, trigger debounce and physical slicing', async t => {
  const { xr, renderer, scene, table, left, right, state, tick, send, item, start } = headset(t)
  assert.deepEqual(await xr.support(), { ar: true, vr: true })
  await xr.enter('immersive-ar')
  assert.ok(xr.active && xr.calibrating)
  assert.equal(scene.background, null)
  assert.equal(renderer.alpha, 0)
  tick(25)
  assert.ok(table.position.distanceTo(new T.Vector3(.12, .97, -.59)) < 1e-6)
  left.gamepad.axes[3] = -1
  tick(18)
  assert.ok(Math.abs(table.position.y - 1.034) < 1e-6)
  left.gamepad.axes[3] = 0
  send('squeezestart')
  left.gripSpace = pose(.12, .022, 0)
  tick()
  send('squeezeend')
  assert.ok(table.position.distanceTo(new T.Vector3(.24, 1.056, -.59)) < 1e-6)
  left.targetRaySpace = pose(.24, 1.356, -.11)
  send('selectstart')
  assert.ok(!xr.calibrating)
  tick(25)
  assert.equal(xr.hovered, start)
  send('selectstart')
  assert.equal(state.phase, 'playing')
  tick(25)
  left.targetRaySpace = pose(.24, 1.116, -.11)
  tick()
  assert.equal(xr.hovered, item)
  send('selectstart')
  send('selectstart')
  assert.equal(state.cuts, 1)
  left.gripSpace = pose(.24, 1.256, -.43)
  tick(25)
  for (let i = 1; i <= 20; i++) {
    left.gripSpace = pose(.24, 1.256 - .01 * i, -.43)
    tick()
  }
  assert.equal(state.cuts, 2)
  tick(25)
  right.targetRaySpace = left.targetRaySpace
  send('selectstart', right)
  assert.equal(state.cuts, 2, 'switching hands must not cut')
  tick(25)
  send('selectstart', right)
  assert.equal(state.cuts, 3)
  await xr.exit()
})

test('pause on interrupted tracking, reset, exit, and return to VR with restored desktop state', async t => {
  const {
    xr, session, reference, renderer, scene, bg, table, camera, left, right, knife, state, tick, send,
  } = headset(t)
  await xr.enter('immersive-ar')
  tick(25)
  send('selectstart')
  state.phase = 'playing'
  tick(25)
  send('squeezestart')
  assert.equal(state.phase, 'paused')
  tick(25)
  send('squeezestart')
  assert.equal(state.phase, 'playing')
  session.visibilityState = 'hidden'
  send('visibilitychange')
  assert.equal(state.phase, 'paused')
  assert.equal(knife.visible, false)
  session.visibilityState = 'visible'
  send('visibilitychange')
  tick(25)
  send('squeezestart', right)
  tick(25)
  send('squeezestart', right)
  assert.equal(state.phase, 'playing')
  session.inputSources = []
  tick(60)
  assert.equal(state.phase, 'paused')
  session.inputSources = [right, left]
  right.gamepad.buttons[5] = { pressed: true }
  tick(80)
  assert.ok(xr.calibrating)
  right.gamepad.buttons[5].pressed = false
  tick(25)
  send('selectstart', right)
  assert.ok(!xr.calibrating)
  reference.dispatchEvent(new Event('reset'))
  assert.ok(xr.calibrating)
  await xr.exit()
  assert.ok(!xr.active)
  assert.equal(scene.background, bg)
  assert.equal(renderer.alpha, 1)
  assert.equal(table.position.length(), 0)
  assert.equal(camera.near, .1)
  await xr.enter('immersive-vr')
  assert.equal(scene.background, bg)
  tick(25)
  await xr.exit()
  assert.deepEqual(state.sessions, [true, false, true, false])
})

test('permission denial still allows a subsequent VR session', async t => {
  const { xr, api, session, state } = headset(t)
  api.isSessionSupported = async mode => mode === 'immersive-vr'
  api.requestSession = async mode => {
    if (mode === 'immersive-ar') throw new Error('permission denied')
    return session
  }
  assert.deepEqual(await xr.support(), { ar: false, vr: true })
  await assert.rejects(xr.enter('immersive-ar'), /permission denied/)
  assert.ok(!xr.active)
  await xr.enter('immersive-vr')
  await xr.exit()
  assert.deepEqual(state.sessions, [true, false])
})
