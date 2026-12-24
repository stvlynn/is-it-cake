import {test} from 'node:test'
import assert from 'node:assert/strict'
import {startingFit,adjust,cleanPatch} from '../src/alignment.ts'

test('manual fit preserves angular position and scale when matching distance',()=>{
  const model=adjust(startingFit(),.16,.13)
  assert(model.x>0 && model.y<-.26)
  const moved=adjust(model,0,0,.2)
  for(const key of ['x','y','scale']) assert(Math.abs(moved[key]/moved.depth-model[key]/model.depth)<1e-9)
  const zoomed=adjust(moved,0,0,0,1.1)
  assert(zoomed.scale>moved.scale && zoomed.depth===moved.depth)
})
test('spatial placement stays inside native adjustment ranges',()=>{
  assert.deepEqual(adjust(startingFit(),100,100,100,100),{x:.7,y:-.95,depth:1.25,scale:2.5})
  assert.deepEqual(adjust(startingFit(),-100,-100,-100,.01),{x:-.7,y:.35,depth:.32,scale:.18})
})
test('occlusion patch contains only repaired pixels under the object, with transparent holes',()=>{
  const repaired={width:5,height:4,data:Uint8ClampedArray.from({length:80},(_,i)=>i)}
  const cut={bounds:{x:1,y:1,width:2,height:2},image:{data:new Uint8Array(16)}}
  cut.image.data[3]=cut.image.data[15]=255
  const patch=cleanPatch(cut,repaired)
  assert.deepEqual([...patch],[24,25,26,255,0,0,0,0,0,0,0,0,48,49,50,255])
})
