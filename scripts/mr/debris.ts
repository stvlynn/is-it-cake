import * as T from 'three'

// Persistent debris settles on the desk after the initial burst from liveMesh.
export function debris(scene:T.Scene,origin:T.Vector3,metal:boolean){
  const count=metal?7:48
  const mesh=new T.InstancedMesh(metal?new T.CylinderGeometry(1,1,1,6):new T.DodecahedronGeometry(),
    new T.MeshStandardMaterial({metalness:metal?.88:0,roughness:metal?.26:.82,flatShading:true}),count)
  mesh.frustumCulled=false;mesh.castShadow=true;mesh.receiveShadow=true
  const node=new T.Object3D()
  const bits=Array.from({length:count},(_,i)=>{
    const a=(i%2===0?1:-1)*(.33+Math.random()*1.53)
    const r=metal?.0015+.0017*Math.random():.00048+.00105*Math.random()
    mesh.setColorAt(i,new T.Color(metal?[0xe1ac5f,0xad8264,0xc7c8c4][i%3]:[0xffca77,0xffe2ad,0xfff7d9,0xde1725][i%4]))
    const y=origin.y*Math.random()+.012,u=.21+Math.random()*.57
    const vy=.16+Math.random()*.5,end=(vy+Math.sqrt(vy*vy+19.62*y))/9.81
    return {a,r,y,u,vy,end,d:.06+Math.random()*.22}
  })
  scene.add(mesh)
  return (dt:number)=>{
    mesh.visible=dt>0
    if(!mesh.visible)return
    bits.forEach(({a,r,y,u,vy,end,d},i)=>{
      const t=Math.max(0,dt-d),after=Math.max(0,t-end)
      const b=(9.81*end-vy)*.22
      const h=t<end?y+vy*t-4.905*t*t:Math.max(0,after*b-4.905*after*after)
      const length=u*(Math.min(t,end)+.047*(1-Math.exp(-after*16)))
      node.position.set(origin.x+Math.sin(a)*length,h+r*.69,origin.z+Math.cos(a)*length)
      const roll=metal?Math.max(0,end-t)*27:i+Math.min(t,end)*21
      node.rotation.set(roll,a,roll*.4)
      node.scale.set(r,r*.8,r*1.13).multiplyScalar(Math.min(1,t*25))
      node.updateMatrix()
      mesh.setMatrixAt(i,node.matrix)
    })
    mesh.instanceMatrix.needsUpdate=true
  }
}
