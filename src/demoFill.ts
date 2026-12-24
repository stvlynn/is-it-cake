import * as T from 'three'
import type {Food} from './game'
import {escapement} from './escapement.ts'
import {machining,applyMetalFinish,sectionFinish,type Flavour} from './pastry.ts'

const finishes:Partial<Record<Food,Flavour>>={
  strawberry:'metal',melon:'metal',can:'cream',camera:'cream',
  keyboard:'matcha',headset:'berry',shoe:'cocoa'
}

// art/fillings.py builds the exact silhouette first, 0.45 mm above the cut.
// Read only indexed triangles in that plane. All variants share the same GLB
// vertex accessor, so using the accessor's bounding box would include the shell.
function silhouette(source:T.Object3D,out:T.Vector3,across:T.Vector3,metal:boolean){
  const positions:number[]=[],uv:number[]=[],normals:number[]=[]
  const p=new T.Vector3()
  const bounds=new T.Box2()
  source.traverse(node=>{
    if(!(node instanceof T.Mesh))return
    const {index,attributes:{position}}=node.geometry as T.BufferGeometry
    if(!index)return
    for(let i=0;i<index.count;i+=3){
      let base=true
      for(let j=0;j<3;j++){
        p.fromBufferAttribute(position,index.getX(i+j))
        if(Math.abs(p.dot(out)-.00045)>1e-7){base=false;break}
      }
      if(!base)continue
      for(let j=0;j<3;j++){
        p.fromBufferAttribute(position,index.getX(i+j))
        const x=p.dot(across)
        bounds.expandByPoint(new T.Vector2(x,p.y))
        uv.push(x,p.y)
        positions.push(p.x,p.y,p.z)
        normals.push(out.x,out.y,out.z)
      }
    }
  })
  if(!positions.length)return
  const center=bounds.getCenter(new T.Vector2()),size=bounds.getSize(new T.Vector2())
  const span=metal?Math.max(size.x,size.y):size.y
  for(let k=0;k<uv.length;k+=2) {
    uv[k]=.5+(uv[k]-center.x)/span
    uv[k+1]=.5+(uv[k+1]-center.y)/span
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  return {geometry,center,size}
}

/** Only the current reveal owns dynamic resources. Retain the authored
 * interior until its replacement is ready or if a texture request fails. */
export function demoFill(object:T.Group,id:Food,variant:0|1){
  const flavour=finishes[id]
  if(!flavour)return
  const metal=flavour==='metal'
  const finish=sectionFinish(flavour,metal?0x25313e:0xffedcf)
  const surface=finish.material
  surface.vertexColors=false
  const brush=metal&&typeof document!=='undefined'?machining():undefined
  const a=variant*Math.PI/7.2
  const pieces:{baked:T.Object3D,face:T.Mesh,unit?:ReturnType<typeof escapement>}[]=[]
  for(const side of ['L','R'] as const){
    const shell=object.getObjectByName('shell'+variant+side)
    const baked=object.getObjectByName('fill'+variant+side)
    if(!shell||!baked)continue
    const s=side==='L'?-1:1
    const out=new T.Vector3(-s*Math.cos(a),0,s*Math.sin(a))
    const up=new T.Vector3(0,1,0)
    const across=new T.Vector3().crossVectors(up,out)
    const plane=silhouette(baked,out,across,metal)
    if(!plane)continue
    const {geometry,center,size}=plane
    const face=new T.Mesh(geometry,surface)
    face.name='Face'+variant+side
    face.receiveShadow=true
    face.visible=false
    shell.add(face)
    const unit=metal?escapement(side):undefined
    if(unit){
      const diameter=.956*Math.min(size.x,size.y)
      unit.group.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(across,up,out))
      unit.group.position.copy(across).multiplyScalar(center.x)
        .addScaledVector(up,center.y).addScaledVector(out,.00068)
      unit.group.scale.setScalar(diameter)
      applyMetalFinish(unit.group,brush)
      face.add(unit.group)
    }
    pieces.push({baked,face,unit})
  }
  let ready=metal,disposed=false
  void finish.ready.then(ok=>{
    if(disposed||!ok||metal)return
    // Mirror the extra width of long sections instead of stretching the fruit.
    for(const map of [surface.map,surface.normalMap,surface.roughnessMap]){
      if(map){map.wrapS=T.MirroredRepeatWrapping;map.needsUpdate=true}
    }
    ready=true
  })
  function update(t:number){
    for(const {baked,face,unit} of pieces){
      face.visible=ready&&t>.092
      if(face.visible){baked.visible=false;unit?.update(t-.092)}
    }
  }
  function dispose(){
    if(disposed)return
    disposed=true
    for(const {face,unit} of pieces){
      unit?.dispose()
      face.removeFromParent()
      face.geometry.dispose()
    }
    finish.dispose()
    brush?.dispose()
  }
  return {update,dispose}
}
