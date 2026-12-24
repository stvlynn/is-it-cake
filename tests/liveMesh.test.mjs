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
