import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {crumbDetail} from '../src/crumbDetail.ts'

const n=128
function bitmap(){
  const data=new Uint8ClampedArray(4*n*n)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const c=y<n/3?[213,24,36]:y<2*n/3?[253,234,210]:[218+25*Math.sin(x+y),164,63]
    data.set([...c,255],4*(y*n+x))
  }
  return data
}

// Two disconnected strips with a central void. Tilt the section and scale
// the UVs as in the live subject. No artwork or DOM is needed in these tests.
function cut(){
  const g=new T.BufferGeometry(),p=[],uv=[],indices=[]
  for(const [left,right] of [[-.4,-.09],[.09,.4]]){
    const start=p.length/3
    for(const [z,y] of [[left,-.5],[right,-.5],[right,.5],[left,.5]]){
      p.push(y*.31+.015,y,z)
      uv.push(z+.5,y+.5)
    }
    indices.push(start,start+1,start+2,start,start+2,start+3)
  }
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(indices)
  return g
}

test('crumb relief conforms to the cut, preserves openings, and stays within the mobile budget',()=>{
  const detail=crumbDetail(cut(),bitmap(),n,1)
  assert.equal(detail.children.length,3)
  let tris=0
  for(const node of detail.children){
    assert.ok(node.isMesh&&!node.isInstancedMesh)
    assert.ok(node.material.isMeshStandardMaterial&&node.material.vertexColors&&!node.material.transparent)
    const {position,normal,color}=node.geometry.attributes
    assert.equal(position.count,color.count)
    tris+=node.geometry.index.count/3
    let far=0,near=0
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
      assert.ok(Math.abs(y)<.5 && Math.abs(z)<.4 && Math.abs(z)>.09)
      const offset=x-.31*y-.015
      near=Math.min(near,offset);far=Math.max(far,offset)
      assert.ok(Math.abs(offset)<.015)
      assert.ok(Math.abs(Math.hypot(normal.getX(i),normal.getY(i),normal.getZ(i))-1)<1e-4)
      if(node.name==='Fruit glaze')assert.ok(y>.14)
      if(node.name==='Brushed cream')assert.ok(Math.abs(y)<.2)
      if(node.name==='Toasted sponge')assert.ok(y<-.14)
    }
    assert.ok(near<-.0005 && far>.0005)
  }
  assert.ok(tris>1000 && tris<=16000)
})

test('the same surface always produces identical merged geometry and colours',()=>{
  const geo=cut(),rgba=bitmap()
  const a=crumbDetail(geo,rgba,n,1)
  const b=crumbDetail(geo.toNonIndexed(),rgba,n,1)
  for(const mesh of a.children){
    const other=b.getObjectByName(mesh.name)
    for(const attr of ['position','color','normal']){
      assert.deepEqual(mesh.geometry.attributes[attr].array,other.geometry.attributes[attr].array)
    }
  }
  assert.deepEqual(rgba,bitmap())
  assert.equal(crumbDetail(geo,new Uint8ClampedArray(rgba.length),n,1).children.length,0)
  assert.equal(crumbDetail(new T.BufferGeometry(),rgba,n,1).children.length,0)
})
