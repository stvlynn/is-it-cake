import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import * as T from 'three'
import {liveMesh} from '../src/liveMesh.ts'

function fixture(width=48,height=32,opaque=()=>true) {
  const data=new Uint8ClampedArray(width*height*4), rows=[]
  let area=0
  for(let y=0;y<height;y++) {
    let left=width,right=0
    for(let x=0;x<width;x++) {
      if(!opaque(x,y))continue
      data.set([x,y,75,255],(x+y*width)*4)
      area++
      left=Math.min(x,left)
      right=x+1
    }
    rows.push({left:right?left:0,right})
  }
  const cut={image:{data,width,height},bounds:{x:170,y:235,width,height},
    rows,method:'manual',confidence:1,contour:[]}
  return {cut,area}
}
const close=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<=eps,`${a} ≠ ${b}`)

test('captured pixels project exactly and each half stays on its side of the blade',()=>{
  const {cut,area}=fixture(77,60,(x,y)=>
    (x-38)**2/38**2+(y-30)**2/30**2<1 && (x-38)**2+(y-24)**2>8**2)
  const original=cut.image.data.slice()
  for(const [slope,intercept] of [[0,0],[.682,-5.158],[-2,3],[.13,10],[4.34,-5]]) {
    const live=liveMesh(cut,'cream',slope,intercept)
    const {width,height}=cut.image
    let projectedArea=0
    for(const side of [-1,1]) {
      const part=live.group.getObjectByName(side<0?'left':'right')
      const shell=part.getObjectByName('photo')
      const {position:p,uv}=shell.geometry.attributes
      const index=shell.geometry.index.array
      assert.ok(index.length>0)
      assert.equal(shell.material.map.flipY,false)
      assert.equal(shell.material.map.colorSpace,T.SRGBColorSpace)
      assert.deepEqual(new Uint8ClampedArray(shell.material.map.image.data),original)
      for(let i=0;i<p.count;i++) {
        assert.ok(side*(p.getX(i)-slope*p.getY(i)-intercept)>=-1e-5)
        close(uv.getX(i)*width,p.getX(i)+width/2)
        close(uv.getY(i)*height,height/2-p.getY(i))
      }
      for(let i=0;i<index.length;i+=3) {
        const a=index[i],b=index[i+1],c=index[i+2]
        assert.ok(Math.max(a,b,c)<p.count)
        const det=(p.getX(b)-p.getX(a))*(p.getY(c)-p.getY(a))-
          (p.getX(c)-p.getX(a))*(p.getY(b)-p.getY(a))
        if(det>0) projectedArea+=det/2
      }
      const face=part.getObjectByName('filling')
      assert.equal(face.visible,false)
      const {position:points,uv:map}=face.geometry.attributes
      for(let i=0;i<points.count;i++) {
        close(points.getX(i),intercept+slope*points.getY(i))
        assert.ok(map.getX(i)>=0 && map.getX(i)<=1)
        assert.ok(map.getY(i)>=0 && map.getY(i)<=1)
      }
    }
    close(projectedArea,area,1e-3)
    live.dispose()
  }
  assert.deepEqual(cut.image.data,original)
})

test('the cut surface leaves a real opening empty and opens towards the viewer',()=>{
  const {cut}=fixture(48,36,(x,y)=>!(x>15 && x<30 && y>=13 && y<23))
  const live=liveMesh(cut,'metal',0,0)
  live.open(1)
  for(const side of [-1,1]) {
    const part=live.group.getObjectByName(side<0?'left':'right')
    const cap=part.getObjectByName('filling')
    assert.ok(cap.visible)
    const p=cap.geometry.attributes.position
    assert.ok(p.count>12)
    for(let i=0;i<p.count;i++) assert.ok(Math.abs(p.getY(i))>=5)
    assert.ok(new T.Vector3(-side,0,0).applyQuaternion(part.quaternion).z>.8)
    assert.ok(part.position.x*side>0)
  }
  live.dispose()
})

test('progress is reversible and deterministic, and GPU resources are released once',()=>{
  const {cut}=fixture()
  const live=liveMesh(cut,'chip',-.25,4)
  const host=new T.Group()
  host.add(live.group)
  const particles=live.group.getObjectByName('crumbs')
  const pane=live.group.getObjectByName('right')
  const skin=pane.getObjectByName('photo').material
  const resources=new Set([skin.map])
  live.group.traverse(o=>{ if(o.isMesh) {resources.add(o.geometry); resources.add(o.material)} })
  const counters=new Map()
  for(const resource of resources) resource.addEventListener('dispose',()=>counters.set(resource,(counters.get(resource)??0)+1))
  live.open(.45)
  assert.ok(particles.visible)
  const positions=particles.instanceMatrix.array.slice()
  const halfway=pane.position.clone()
  live.open(1)
  assert.ok(!particles.visible)
  live.open(.45)
  assert.deepEqual(particles.instanceMatrix.array,positions)
  assert.ok(halfway.equals(pane.position))
  live.open(0)
  assert.ok(!particles.visible)
  close(pane.position.length(),0)
  close(pane.quaternion.w,1)
  assert.equal(skin.color.getHex(),0xffffff)
  live.dispose()
  live.dispose()
  assert.equal(host.children.length,0)
  for(const resource of resources) assert.equal(counters.get(resource),1)
})

test('a missed cut keeps the original capture intact',()=>{
  const mesh=liveMesh(fixture().cut,'berry',0,88)
  mesh.open(.55)
  assert.equal(mesh.group.getObjectByName('filling').visible,false)
  assert.equal(mesh.group.getObjectByName('crumbs').visible,false)
  close(mesh.group.getObjectByName('left').position.length(),0)
  mesh.dispose()
})

test('all six Blender maps are 512-pixel square RGBA PNGs',async()=>{
  for(const flavour of ['cream','cocoa','matcha','berry','metal','chip']) {
    const file=await readFile(new URL('../public/fillings/'+flavour+'.png',import.meta.url))
    assert.equal(file.readUInt32BE(0),0x89504e47)
    assert.equal(file.readUInt32BE(16),512)
    assert.equal(file.readUInt32BE(20),512)
    assert.equal(file[25],6)
  }
})

test('a foreshortened can holds depth to its actual footprint with planar ends',()=>{
  const w=96,h=160
  const {cut,area}=fixture(w,h,(x,y)=>{
    const d=Math.min(y+.5,h-y-.5)
    return ((x+.5-48)/48)**2+Math.max(0,1-d/22)**2<=1
  })
  for(const slope of [0,.22,-.22]){
    const mesh=liveMesh(cut,'cream',slope,slope*h/2)
    const cap=mesh.group.getObjectByName('filling').geometry.attributes.position
    const radius=new Map()
    for(let i=0;i<cap.count;i++){
      const y=cap.getY(i)
      radius.set(y,Math.max(radius.get(y)??0,cap.getZ(i)))
      close(cap.getX(i),slope*y+slope*h/2)
    }
    for(let y=-80;y<=-52;y++)assert.ok(radius.get(y)>35,`depth at ${y} was ${radius.get(y)}`)
    if(!slope)close(radius.get(80),36)
    let projected=0
    for(const side of ['left','right']){
      const geometry=mesh.group.getObjectByName(side).getObjectByName('photo').geometry
      const {position,uv}=geometry.attributes
      const index=geometry.index.array
      let bottom=0
      const point=i=>new T.Vector3().fromBufferAttribute(position,index[i])
      for(let i=0;i<position.count;i++){
        close(uv.getX(i)*w,position.getX(i)+w/2)
        close(uv.getY(i)*h,h/2-position.getY(i))
      }
      for(let i=0;i<index.length;i+=3){
        const a=point(i),b=point(i+1),c=point(i+2)
        const floor=[a,b,c].every(p=>p.y===-h/2)
        const normal=b.sub(a).cross(c.sub(a))
        projected+=Math.max(0,normal.z*.5)
        if(floor)bottom-=normal.y*.5
      }
      assert.ok(bottom>200)
    }
    close(projected,area,.002)
    mesh.dispose()
  }
})

test('organic ends and split feet are not bridged by an inferred base',()=>{
  for(const mask of [
    (x,y)=>(x-39.5)**2+(y-39.5)**2<40**2,
    (x,y)=>y<62||x<26||x>=54,
  ]){
    const mesh=liveMesh(fixture(80,80,mask).cut,'cream',0,0)
    const p=mesh.group.getObjectByName('filling').geometry.attributes.position
    for(let i=0;i<p.count;i++){
      if(p.getY(i)===-40)close(p.getZ(i),0)
      if(!mask(40,70))assert.ok(p.getY(i)>=-22)
      else if(p.getY(i)<-36)assert.ok(Math.abs(p.getZ(i))<16)
    }
    mesh.dispose()
  }
})

test('halves settle without lift, food compresses and exported local geometry stays at rest',()=>{
  for(const flavour of ['berry','metal']){
    const mesh=liveMesh(fixture(62,100).cut,flavour,0,0)
    const part=mesh.group.getObjectByName('right')
    const photo=part.getObjectByName('photo')
    const original=photo.geometry.attributes.position.array.slice()
    let previous=0,lowest=1
    for(let i=0;i<=100;i++){
      mesh.open(i/100)
      assert.ok(part.position.x>=previous-1e-6)
      previous=part.position.x
      lowest=Math.min(lowest,part.scale.y)
      close(part.position.y-50*part.scale.y,-50)
      if(i<=1||i===100)close(part.scale.y,1)
      if(i<=1)close(part.position.length(),0)
      if(flavour==='metal')assert.deepEqual(part.scale.toArray(),[1,1,1])
      assert.deepEqual(photo.scale.toArray(),[1,1,1])
    }
    if(flavour==='berry')assert.ok(lowest<.99&&lowest>.98)
    assert.deepEqual(photo.geometry.attributes.position.array,original)
    mesh.dispose()
  }
})
