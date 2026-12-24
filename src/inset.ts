import * as T from 'three'
import {escapement} from './escapement.ts'
import {circuit} from './circuit.ts'

/** Maximum safe, centred circular recess in the real cut plane. Each strip is
 * convex and symmetrical across z=0. Test distances to its two sloping edges
 * and the ends of its connected component, including internal handle holes. */
export function fitRecess(edges: Array<[number,number]>,slope:number){
  const k=Math.hypot(1,slope)
  let radius=0,y=0
  for(let j=0;j<edges.length;j+=2*Math.max(1,Math.floor(edges.length/360))){
    const [center,z]=edges[j]
    if(z<=radius)continue
    let r2=z*z
    for(let i=0;i<edges.length;i+=2){
      const [a,za]=edges[i],[b,zb]=edges[i+1]
      const ay=(a-center)*k,by=(b-center)*k
      // Truncate the disk at open strip boundaries, even for a rectangular
      // component whose last sampled row still has nonzero thickness.
      if(i===0||Math.abs(edges[i-1][0]-a)>1e-5)r2=Math.min(r2,ay*ay)
      if(i+2===edges.length||Math.abs(edges[i+2][0]-b)>1e-5)r2=Math.min(r2,by*by)
      if(ay<-z||by>z)continue
      const dy=by-ay,dz=zb-za
      const t=Math.max(0,Math.min(1,-(ay*dy+za*dz)/(dy*dy+dz*dz||1)))
      r2=Math.min(r2,(ay+dy*t)**2+(za+dz*t)**2)
      if(r2<=radius*radius)break
    }
    if(r2>radius*radius){y=center;radius=Math.sqrt(r2)}
  }
  return {y,diameter:radius*1.91}
}
export function mount(kind:'metal'|'chip',sign:number,slope:number,intercept:number,recess:ReturnType<typeof fitRecess>){
  const side=sign<0?'L':'R'
  const unit=kind==='metal'?escapement(side):circuit(side)
  const up=new T.Vector3(slope,1,0).normalize()
  const out=new T.Vector3(-sign,slope*sign,0).normalize()
  const {diameter,y}=recess
  unit.group.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(0,0,sign),up,out))
  unit.group.position.set(slope*y+intercept,y,0).addScaledVector(out,diameter*.002)
  unit.group.scale.setScalar(diameter)
  return unit
}
