import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {escapement} from '../src/escapement.ts'

const tau=2*Math.PI
const teeth=[32,20,14]
const close=(a,b,epsilon=1e-7)=>assert.ok(Math.abs(a-b)<epsilon,`${a} ≠ ${b}`)

test('each watch movement stays inside its cut, with mobile geometry and PBR budgets',()=>{
  for(const side of ['L','R']){
    const {group,update,dispose}=escapement(side)
    assert.equal(group.name,side+'Drive')
    let calls=0,bytes=0,faces=0,disposed=0
    const components=[]
    group.traverse(m=>{
      if(!m.isMesh)return
      assert.equal(m.isInstancedMesh,undefined)
      assert.ok(m.material instanceof T.MeshStandardMaterial)
      assert.ok(m.material.vertexColors)
      const g=m.geometry
      calls+=Math.max(1,g.groups.length)
      for(const buffer of Object.values(g.attributes))bytes+=buffer.array.byteLength
      bytes+=g.index.array.byteLength
      faces+=g.index.count/3
      const {position,normal,color}=g.attributes
      assert.equal(position.count,normal.count)
      assert.equal(position.count,color.count)
      for(let i=0;i<position.count;i++){
        close(Math.hypot(normal.getX(i),normal.getY(i),normal.getZ(i)),1,1e-5)
        assert.ok(position.getZ(i)>=0 && position.getZ(i)<=.06)
      }
      components.push(m)
      m.material.addEventListener('dispose',()=>disposed++)
      g.addEventListener('dispose',()=>disposed++)
    })
    assert.ok(calls<=20 && faces<=20_000 && bytes<=1_800_000)
    for(const seconds of [0,.083,.2,.354,7.12]){
      update(seconds)
      group.updateMatrixWorld(true)
      const p=new T.Vector3()
      for(const m of components){
        const points=m.geometry.attributes.position
        for(let i=0;i<points.count;i++){
          p.fromBufferAttribute(points,i).applyMatrix4(m.matrixWorld)
          assert.ok(Math.hypot(p.x,p.y)<=.5)
        }
      }
    }
    dispose()
    dispose()
    assert.equal(disposed,components.length*2)
    assert.equal(group.children.length,0)
  }
})

// Recover the actual tooth outlines at the bevel's lower shoulder. Comparing
// geometry here catches accidental visual collisions despite correct gear ratios.
function profile(mesh,n) {
  const points=new Map()
  const data=mesh.geometry.attributes.position
  for(let i=0;i<data.count;i++){
    const x=data.getX(i),y=data.getY(i),r=Math.hypot(x,y)
    if(r>n*.0065-.016 && Math.abs(data.getZ(i)-.01805)<1e-6){
      points.set(x+' '+y,[Math.atan2(y,x),r])
    }
  }
  const polar=[...points.values()].sort(([a],[b])=>a-b)
  assert.equal(polar.length,n*8)
  const peaks=polar.filter(([,r])=>r>n*.0065+.01)
  assert.equal(peaks.length,2*n)
  // Distance to the line segment spanning an arbitrary polar angle.
  function radius(angle) {
    const t=Math.atan2(Math.sin(angle),Math.cos(angle))
    const i=Math.max(0,polar.findIndex(([a])=>a>t))
    let [a,r]=polar[(i-1+polar.length)%polar.length],[b,s]=polar[i]
    if(a>t)a-=tau
    if(b<t)b+=tau
    return r*s*Math.sin(b-a)/(s*Math.sin(b-t)+r*Math.sin(t-a))
  }
  return {mesh,polar,radius}
}

test('two full tooth cycles stay in mesh, with correct pitch, tooth counts, and opposite angular velocities',()=>{
  for(const side of ['L','R']){
    const sign=side==='L'?1:-1
    const {group,update,dispose}=escapement(side)
    const wheels=teeth.map((n,i)=>profile(group.getObjectByName(side+'Train'+i),n))
    const period=tau/(.68*32)
    for(let i=1;i<3;i++){
      const a=wheels[i-1].mesh,b=wheels[i].mesh
      close(a.position.distanceTo(b.position),(teeth[i-1]+teeth[i])*.0065)
    }
    for(let frame=0;frame<=80;frame++){
      const t=period*2*frame/80
      update(t)
      for(const [i,{mesh}] of wheels.entries()){
        close(mesh.rotation.z,t*sign*.68*(i===1?-1:1)*32/teeth[i])
        close(mesh.rotation.x,0)
        close(mesh.rotation.y,0)
      }
      close(group.getObjectByName(side+'Balance').rotation.z,sign*.8*Math.sin(t*tau*2.5))
      for(const [i,j] of [[0,1],[1,0],[1,2],[2,1]]){
        const a=wheels[i],b=wheels[j]
        const delta=a.mesh.position.clone().sub(b.mesh.position)
        let minimum=Infinity
        for(const [angle,r] of a.polar){
          const u=angle+a.mesh.rotation.z
          const x=delta.x+r*Math.cos(u), y=delta.y+r*Math.sin(u)
          const d=Math.hypot(x,y)
          if(d>teeth[j]*.0065+.02) continue
          minimum=Math.min(minimum,d-b.radius(Math.atan2(y,x)-b.mesh.rotation.z))
        }
        assert.ok(minimum>0 && minimum<.009,'tooth collision or excessive gap '+minimum)
      }
    }
    update(0)
    for(const {mesh} of wheels)close(mesh.quaternion.w,1)
    dispose()
  }
})

test('GLB round-trip preserves names, rest pose, pivot positions and PBR colours',async()=>{
  const reader=globalThis.FileReader
  // The exporter uses browser FileReader for the binary Blob only.
  if(!reader)globalThis.FileReader=class {
    async readAsArrayBuffer(blob){
      this.result=await blob.arrayBuffer()
      this.onloadend?.()
    }
  }
  const scene=new T.Scene()
  const movements=['L','R'].map(side=>escapement(side))
  try{
    for(const m of movements){m.update(0);scene.add(m.group)}
    const data=await new GLTFExporter().parseAsync(scene,{binary:true,trs:true})
    assert.ok(data.byteLength<3_600_000)
    const loaded=(await new GLTFLoader().parseAsync(data,'')).scene
    for(const side of ['L','R']){
      const drive=loaded.getObjectByName(side+'Drive')
      for(const name of ['Train0','Train1','Train2','Balance']){
        const part=drive.getObjectByName(side+name)
        assert.equal(part.parent,drive)
        close(part.position.distanceTo(scene.getObjectByName(side+name).position),0)
        close(part.quaternion.w,1)
        assert.ok(part.material.vertexColors)
        assert.ok(part.material.metalness>.45)
      }
    }
    loaded.traverse(obj=>{if(obj.isMesh){obj.geometry.dispose();obj.material.dispose()}})
  }finally{
    for(const m of movements)m.dispose()
    if(!reader)delete globalThis.FileReader
  }
})
