import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import * as T from 'three'
import {pastryFields} from '../src/pastry.ts'
import {fitRecess,mount} from '../src/inset.ts'

test('all four macro surfaces have full colour data and at least 1200px per edge',async()=>{
  for(const name of ['berry','cream','cocoa','matcha']){
    const src=await readFile(new URL('../public/pastry/'+name+'.png',import.meta.url))
    assert.equal(src.readUInt32BE(0),0x89504e47)
    assert.ok(src.readUInt32BE(16)>=1200)
    assert.equal(src.readUInt32BE(16),src.readUInt32BE(20))
    assert.equal(src[25],2)
  }
})

test('linear maps keep sponge matte, jam glossy, dairy in between and all nonmetallic',()=>{
  const n=48,source=new Uint8ClampedArray(n*n*4)
  for(let j=0;j<n*n;j++)source.set([[240,180,80,255],[250,245,238,255],[220,20,41,255]][Math.floor(j%n/16)],j*4)
  const {normal,orm,height}=pastryFields(source,n,'berry')
  const rough=x=>orm[x*4+1]
  assert(rough(8)>rough(24)&&rough(24)>rough(40))
  assert(rough(8)>185 && rough(40)<100)
  assert(normal[16*4]!==128)
  assert(height.every(Number.isFinite))
  for(let j=0;j<n*n;j++){
    assert.equal(orm[4*j+2],0)
    const xyz=normal.slice(j*4,j*4+3)
    assert(Math.abs(Math.hypot(...Array.from(xyz,c=>c/127.5-1))-1)<.012)
  }
})

test('mount stays in a connected region on either side of a real aperture',()=>{
  const edges=[]
  for(let i=80;i>-80;i--){
    if(i>10&&i<36)continue
    edges.push([i,i===36||i===10?0:48],[i-1,i===37||i===11?0:48])
  }
  for(const slope of [0,.47,-.58]){
    const seat=fitRecess(edges,slope)
    assert(seat.diameter>78)
    assert(seat.y+seat.diameter/2/Math.hypot(1,slope)<10)
    for(const sign of [-1,1]){
      const piece=mount('metal',sign,slope,4,seat)
      const front=new T.Vector3(0,0,1).applyQuaternion(piece.group.quaternion)
      assert(front.dot(new T.Vector3(-sign,slope*sign,0).normalize())>.999)
      const wheel=piece.group.getObjectByName(sign<0?'LTrain0':'RTrain0')
      piece.update(1)
      assert(Math.abs(wheel.rotation.z+.68*sign)<1e-7)
      piece.dispose()
    }
  }
  assert.equal(fitRecess([],0).diameter,0)
})
