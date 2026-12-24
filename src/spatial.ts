import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'

function encode(data: ArrayBuffer){
  return new Promise<string>((resolve,reject)=>{
    const reader=new FileReader()
    reader.onerror=()=>reject(reader.error)
    reader.onload=()=>resolve(String(reader.result).split(',')[1])
    reader.readAsDataURL(new Blob([data],{type:'model/gltf-binary'}))
  })
}

/** Both halves have a common local origin, ready for rotation around the blade.
 * Only the manual alignment mode includes a masked background reconstruction. */
export async function packSubject(group:T.Group,w:number,h:number,slope:number,intercept:number,patch?:Uint8Array){
  const scene=new T.Scene()
  const scale=.2/Math.max(w,h)
  let depth=0
  const owned=new Set<T.BufferGeometry|T.Material|T.Texture>()
  try{
    const copies=new Map<T.BufferGeometry,T.BufferGeometry>()
    const finishes=new Map<T.Material,T.Material>()
    for(const [name,source] of [['CakeLeft','left'],['CakeRight','right']]){
      const part=new T.Group()
      part.name=name
      scene.add(part)
      const model=group.getObjectByName(source)
      for(const id of ['photo','filling']){
        const src=model?.getObjectByName(id)
        if(!(src instanceof T.Mesh)||!src.material.map)throw new Error('材质仍在加载，请稍后重试')
        let geo=copies.get(src.geometry)
        if(!geo){
          geo=(src.geometry as T.BufferGeometry).clone()
          copies.set(src.geometry,geo)
          owned.add(geo)
          if(!geo.index?.count)throw new Error('没有完整切面，请重新选取物品')
          geo.scale(scale,scale,scale)
          geo.computeVertexNormals()
          // At isolated zero-depth joins a shared vertex can receive two opposing normals.
          const normals=geo.getAttribute('normal')
          for(let j=0;j<normals.count;j++){
            if(Math.hypot(normals.getX(j),normals.getY(j),normals.getZ(j))<.0001)
              normals.setXYZ(j,0,0,j%2?-1:1)
          }
          if(id==='filling'){
            geo.computeBoundingBox()
            depth=Math.max(depth,geo.boundingBox!.max.z)
          }
        }
        let material=finishes.get(src.material)
        if(!material){
          const copy=src.material.clone() as T.MeshBasicMaterial|T.MeshStandardMaterial
          copy.color.set(0xffffff)
          owned.add(copy)
          material=copy;finishes.set(src.material,copy)
        }
        const piece=new T.Mesh(geo,material)
        piece.name=name+(id==='photo'?'Shell':'Section')
        part.add(piece)
      }
      // The small folds on either side have separate baked vertices, in
      // original camera pixels like the shell. Never export transient squash.
      const detail=model?.getObjectByName('Pastry relief')
      if(detail){
        const relief=detail.clone(true)
        relief.name=name+'Relief'
        relief.scale.setScalar(scale)
        relief.visible=true
        part.add(relief)
      }
      // The live renderer retains its GPU resources.
      // Bake the rest pose, then let the Stage clock animate the named local axes.
      const mechanism=model?.children.find(node=>/^[LR](Drive|Circuit)$/.test(node.name))
      if(mechanism){
        const copy=mechanism.clone(true)
        copy.scale.multiplyScalar(scale)
        copy.position.multiplyScalar(scale)
        copy.traverse(node=>{
          if(/^[LR](Train[012]|Balance)$/.test(node.name))node.quaternion.identity()
          node.visible=true
        })
        part.add(copy)
      }
    }
    if(patch){
      // The patch stays put as the halves rotate apart. A little overscan
      // compensates for its offset behind the silhouette at the default pose.
      const map=new T.DataTexture(patch,w,h)
      map.colorSpace=T.SRGBColorSpace
      map.needsUpdate=true
      const offset=depth+.009
      const k=scale*(1+offset*.7/.65+.045)
      const geo=new T.PlaneGeometry(w*k,h*k)
      const uv=geo.getAttribute('uv')
      for(let i=0;i<uv.count;i++)uv.setY(i,1-uv.getY(i))
      const material=new T.MeshBasicMaterial({map,alphaTest:.5,toneMapped:false})
      const plate=new T.Mesh(geo,material)
      plate.name='CakePatch'
      plate.position.z=-offset
      scene.add(plate)
      owned.add(geo);owned.add(material);owned.add(map)
    }
    const bytes=await new GLTFExporter().parseAsync(scene,{binary:true,trs:true,onlyVisible:false})
    if(!(bytes instanceof ArrayBuffer)||bytes.byteLength>12*1024*1024)throw new Error('轮廓太复杂，请缩小选区')
    return {data:await encode(bytes),slope,intercept:intercept*scale,depth}
  }finally{
    for(const entry of owned)entry.dispose()
    scene.clear()
  }
}
