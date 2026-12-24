import * as T from 'three'
const fade=T.MathUtils.smoothstep
export function bladeHeight(t:number,h:number){
  // A short preload, a draw through the filling, then the edge clears the table.
  const press=fade(t,-1.32,-.91)
  const descent=fade(t,-.98,.055)
  return .0016+(1-descent)*(h-.0016+.043*(1-press)-.005*press)
}
export function pressure(t:number){
  const load=fade(t,-.98,-.70)
  // Fast springback and a small delayed recovery. The support never lifts.
  return load*(.54*(1-fade(t,-.76,.035))+.32*(1-fade(t,-.02,.37))+.14*(1-fade(t,.04,.88)))
}
export function opening(t:number,sign:number,r:number){
  const time=t-(sign>0?.048:0)
  const slow=fade(time,.035,1.2)
  const push=fade(time,.04,.83)
  const slide=fade(time,.05,1.08)
  const yaw=(r>.045?.86:.855)*(push*.51+slow*.49)*(sign<0?1.03:.966)
  const gap=r*Math.sin(yaw)+(.0094+.001*sign)*slide
  return {yaw:sign*yaw,shift:sign*gap,z:slide*(sign<0?.002:-.006),gap}
}

/** Local blade pressure and the two lips of the incision. Vertices are
 * evaluated from rest on every frame; no per-frame integration or drift. */
export function strain(half:T.Group,sign:number,h:number,r:number){
  const items:Array<{pos:T.BufferAttribute,rest:Float32Array,bend:Float32Array}>=[]
  half.traverse(m=>{
    if(!(m instanceof T.Mesh))return
    const pos=m.geometry.attributes.position as T.BufferAttribute
    const bend=new Float32Array(pos.count)
    for(let i=0;i<pos.count;i++){
      const u=pos.getX(i)/r
      bend[i]=Math.exp(-6*u*u)
    }
    items.push({pos,rest:new Float32Array(pos.array),bend})
    pos.setUsage(T.DynamicDrawUsage)
    m.frustumCulled=false
  })
  let last=-2
  return (t:number)=>{
    t=T.MathUtils.clamp(t,-1.17,1.05)
    if(t===last)return
    last=t
    const depth=bladeHeight(t,h)
    const load=Math.min(pressure(t)*(r>.04?.69:1),Math.max(0,(h-depth-.002)/(.101*h)))
    const clear=1-fade(t,.04,.45)
    for(const {pos,rest,bend} of items){
      const dst=pos.array
      for(let j=0,i=0;j<pos.count;j++,i+=3){
        const x=rest[i],y=rest[i+1],z=rest[i+2],u=y/h
        const w=bend[j]
        const touch=fade(y-depth,-.002,.016)*clear
        const press=load*(.033+.068*w)
        const swell=press*3.1*u*(1-u)
        dst[i]=x*(1+swell)+sign*touch*w*(.00185+.0024*u)
        dst[i+1]=y*(1-press)
        dst[i+2]=z*(1+.62*swell)
      }
      pos.needsUpdate=true
    }
  }
}

// Tiny bridges of cream cling to the freshly opened seam, narrow and part.
// Both ends follow their own half. All values are in metres.
export function creamPull(root:T.Group,halves:T.Group[],radius:number){
  const material=new T.MeshStandardMaterial({color:0xffedce,roughness:.44})
  const lines=radius>.04?[[.022,.052],[.027,.046],[.026,.053]]:[[.08,.027],[.082,.025],[.089,.029],[.039,.027],[.041,.029]]
  const threads=lines.map(([y,z],j)=>{
    const tube=new T.Mesh(new T.CylinderGeometry(1,1,1,9,10,true),material)
    tube.frustumCulled=false
    const p=tube.geometry.attributes.position
    root.add(tube)
    return {p,base:p.array.slice(),tube,y,z,j}
  })
  const point=new T.Vector3()
  return (t:number)=>{
    for(const side of halves)side.updateMatrix()
    for(const {p,base,tube,y,z,j} of threads){
      const f=fade(t,.08,.292+j*.016)
      tube.visible=t>.08&&f<1
      if(!tube.visible)continue
      const [a,b]=halves.map((side,k)=>new T.Vector3((k?1:-1)*.00019,y*(1-.1*pressure(t)),z).applyMatrix4(side.matrix))
      for(let i=0;i<p.count;i++){
        const u=base[i*3+1]+.5,waist=4*u*(1-u)
        const size=(.0017-.00013*j)*(1-.69*waist)*(1-f*f)
        point.lerpVectors(a,b,u)
        p.setXYZ(i,point.x,point.y+base[i*3]*size-.0013*f*waist,point.z+base[i*3+2]*size)
      }
      p.needsUpdate=true;tube.geometry.computeVertexNormals()
    }
  }
}
