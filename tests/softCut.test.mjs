import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {bisectMesh} from '../scripts/mr/bisect.ts'
import {strain,opening,bladeHeight} from '../scripts/mr/soft.ts'

test('the two shells preserve the same label registration, seam and support before and after cutting',()=>{
  const shell=new T.CylinderGeometry(.033,.033,.119,67,60).translate(0,.0595,0).rotateY(.13)
  const close=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3()
  function area(g){
    let sum=0
    const p=g.attributes.position,idx=g.index
    for(let i=0;i<idx.count;i+=3){
      close.fromBufferAttribute(p,idx.getX(i))
      u.fromBufferAttribute(p,idx.getX(i+1)).sub(close)
      v.fromBufferAttribute(p,idx.getX(i+2)).sub(close)
      sum+=u.cross(v).length()*.5
    }
    return sum
  }
  const pieces=[-1,1].map(sign=>bisectMesh(shell,sign))
  assert(Math.abs(area(shell)-area(pieces[0])-area(pieces[1]))<1e-8)
  function contour(g){
    const p=g.attributes.position,uv=g.attributes.uv
    const seam=[]
    for(let j=0;j<p.count;j++)if(!p.getX(j))seam.push([p.getY(j),p.getZ(j),uv.getX(j),uv.getY(j)])
    return seam.sort()
  }
  assert(contour(pieces[0]).length>120)
  assert.deepEqual(contour(pieces[0]),contour(pieces[1]))
})

test('blade motion compresses the centre, opens the seam from the top down, and never lifts the base',()=>{
  for(const [r,h] of [[.065,.086],[.033,.119]])for(const sign of [-1,1]){
    const half=new T.Group(),g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute([0,0,r,0,h,0,0,h*.25,r,sign*r,h,0],3))
    half.add(new T.Mesh(g))
    const p=g.attributes.position,rest=p.array.slice()
    const pose=strain(half,sign,h,r)
    let min=h,prior=h,travel=0
    for(let frame=-120;frame<=130;frame++){
      const t=frame/90
      pose(t)
      assert.equal(p.getY(0),0)
      assert(Math.abs(p.getZ(0)-r)<1e-7)
      assert(Math.abs(p.getY(1)-prior)<.0012)
      min=Math.min(min,p.getY(1));prior=p.getY(1)
      assert(p.getY(1)<=p.getY(3)+1e-7)
      const {yaw,gap}=opening(t,sign,r)
      assert(gap>=travel&&gap>=r*Math.abs(Math.sin(yaw))-1e-8)
      travel=gap
      if(t===-.5){
        assert(bladeHeight(t,h)>h*.25&&bladeHeight(t,h)<h)
        assert(sign*p.getX(1)>.002)
        assert.equal(p.getX(2),0)
      }
      if(frame===0)assert.equal(gap,0)
    }
    assert(min<h*.94)
    assert.deepEqual(p.array,rest)
    pose(-.6)
    pose(-2)
    assert.deepEqual(p.array,rest)
  }
})
