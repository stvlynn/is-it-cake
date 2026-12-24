import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { circuit } from '../src/circuit.ts'

test('both PCB inserts fit the cut plane and the geometry and draw call budgets',()=>{
  for(const side of ['L','R']){
    const pcb=circuit(side)
    const {group}=pcb
    assert.equal(group.name,side+'Circuit')
    assert.ok(group.children.length<=12)
    let count=0
    const p=new T.Vector3(),n=new T.Vector3()
    const bounds=new T.Box3()
    for(const mesh of group.children){
      assert.ok(mesh.isMesh && !mesh.isInstancedMesh)
      assert.ok(mesh.material.isMeshStandardMaterial)
      assert.ok(mesh.material.vertexColors)
      const {geometry:g}=mesh
      assert.equal(g.groups.length,0)
      assert.ok(g.index && g.index.count%3===0)
      count+=g.index.count/3
      const {position,normal,color}=g.attributes
      assert.equal(position.count,normal.count)
      assert.equal(position.count,color.count)
      for(let i=0;i<position.count;i++){
        p.fromBufferAttribute(position,i)
        n.fromBufferAttribute(normal,i)
        assert.ok(Math.hypot(p.x,p.y)<=.5 && p.z>=0 && p.z<=.065)
        assert.ok(Math.abs(n.length()-1)<1e-5)
        bounds.expandByPoint(p)
      }
      for(const i of g.index.array) assert.ok(i<position.count)
    }
    assert.ok(count>0 && count<=12000)
    assert.equal(bounds.min.z,0)
    assert.ok(bounds.max.z>.045)
    pcb.dispose()
  }
})

test('the plated mounting holes remain open through both faces',()=>{
  for(const side of ['L','R']){
    const {group,dispose}=circuit(side)
    for(const sign of [-1,1]){
      const ray=new T.Raycaster(new T.Vector3(0,0,sign),new T.Vector3(0,0,-sign))
      assert.ok(ray.intersectObject(group).length)
      for(const x of [-.301,.301]) for(const y of [-.301,.301]){
        ray.ray.origin.set(x,y,sign)
        assert.equal(ray.intersectObject(group).length,0)
        ray.ray.origin.x+=.026
        assert.ok(ray.intersectObject(group).length)
      }
    }
    dispose()
  }
})

test('named status lenses export visible, pulse independently and support seeking',()=>{
  const a=circuit('L'),b=circuit('R')
  function read(board,side) {
    return [0,1,2].map(i=>{
      const led=board.group.getObjectByName(side+'Status'+i)
      assert.ok(led.material.emissive.getHex()!==0)
      return led.visible
    })
  }
  assert.deepEqual(read(a,'L'),[true,true,true])
  const states=[]
  for(const t of [0,.12,.28,.6,1,1.36]) {
    a.update(t);b.update(t)
    states.push([...read(a,'L'),...read(b,'R')])
  }
  for(let i=0;i<6;i++) assert.equal(new Set(states.map(row=>row[i])).size,2)
  assert.notDeepEqual(states[0].slice(0,3),states[0].slice(3))
  a.update(1.56);b.update(1.56)
  assert.deepEqual([...read(a,'L'),...read(b,'R')],states[1])
  a.update(0);b.update(0)
  assert.deepEqual([...read(a,'L'),...read(b,'R')],states[0])
  a.dispose();b.dispose()
})

test('each insert releases every batch exactly once, independently of its sibling',()=>{
  const left=circuit('L'), right=circuit('R')
  const root=new T.Group()
  root.add(left.group,right.group)
  const resources=left.group.children.flatMap(mesh=>[mesh.geometry,mesh.material])
  const seen=new Map(resources.map(resource=>[resource,0]))
  for(const r of resources) r.addEventListener('dispose',()=>seen.set(r,seen.get(r)+1))
  left.dispose()
  left.dispose()
  assert.ok([...seen.values()].every(count=>count===1))
  assert.deepEqual(root.children,[right.group])
  assert.equal(left.group.children.length,0)
  assert.ok(right.group.children.length)
  right.dispose()
})
