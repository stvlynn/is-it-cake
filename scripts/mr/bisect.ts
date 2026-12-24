import * as T from 'three'

// Split in object space once. Both pieces (labels, seams, droplets and all)
// are on screen from the first frame. No projection change at blade contact.
export function bisectMesh(geom:T.BufferGeometry,sign:number){
  const attrs=Object.entries(geom.attributes)
  const width=attrs.reduce((size,[,a])=>size+a.itemSize,0)
  const p=geom.attributes.position
  const output=attrs.map(()=>[] as number[]),index:number[]=[]
  const ids=new Map<number,number>(),cuts=new Map<number,number>()
  const x=(k:number)=>Math.abs(p.getX(k))<1e-8?0:p.getX(k)
  function put(a:number,b=a,r=0){
    const next=output[0].length/attrs[0][1].itemSize
    for(let i=0;i<attrs.length;i++){
      const [name,col]=attrs[i]
      for(let j=0;j<col.itemSize;j++){
        const v=col.getComponent(a,j)
        output[i].push(name==='position'&&j===0?(a===b?x(a):0):v+(col.getComponent(b,j)-v)*r)
      }
    }
    return next
  }
  function original(i:number){
    if(!ids.has(i))ids.set(i,put(i))
    return ids.get(i)!
  }
  function seam(a:number,b:number){
    if(a>b)[a,b]=[b,a]
    const key=a*p.count+b
    if(!cuts.has(key))cuts.set(key,put(a,b,x(a)/(x(a)-x(b))))
    return cuts.get(key)!
  }
  const src=geom.index?.array
  for(let t=0;t<(src?.length??p.count);t+=3){
    const face:number[]=[]
    for(let j=0;j<3;j++){
      const k=t+j,l=t+(j+1)%3
      const a=src?src[k]:k,b=src?src[l]:l
      if(sign*x(a)>=0)face.push(original(a))
      if(x(a)*x(b)<0)face.push(seam(a,b))
    }
    for(let i=1;i+1<face.length;i++)index.push(face[0],face[i],face[i+1])
  }
  if(!index.length||!width)return null
  const g=new T.BufferGeometry()
  attrs.forEach(([name,attribute],i)=>g.setAttribute(name,new T.Float32BufferAttribute(output[i],attribute.itemSize)))
  g.setIndex(index)
  return g
}

export function separate(src:T.Group){
  const halves=[new T.Group(),new T.Group()]
  // Collapse the transforms of the simulated scan into metric coordinates.
  const inverse=src.matrixWorld.clone()
  src.updateWorldMatrix(true,true)
  inverse.copy(src.matrixWorld).invert()
  src.traverse(m=>{
    if(!(m instanceof T.Mesh))return
    const matrix=new T.Matrix4().multiplyMatrices(inverse,m.matrixWorld)
    const instances=m instanceof T.InstancedMesh?m.count:1
    for(let j=0;j<instances;j++){
      const xform=matrix.clone()
      if(m instanceof T.InstancedMesh){
        const a=new T.Matrix4()
        m.getMatrixAt(j,a)
        xform.multiply(a)
      }
      const shape=m.geometry.clone().applyMatrix4(xform)
      shape.computeBoundingBox()
      for(const [i,half] of halves.entries()){
        const sign=i?1:-1,box=shape.boundingBox!
        if(sign*(i?box.max.x:box.min.x)<=0)continue
        const geo=sign*(i?box.min.x:box.max.x)>=0 ? shape : bisectMesh(shape,sign)
        if(!geo)continue
        const mesh=new T.Mesh(geo,m.material)
        mesh.name=m.name
        mesh.castShadow=m.castShadow;mesh.receiveShadow=m.receiveShadow
        half.add(mesh)
      }
    }
  })
  return halves
}
