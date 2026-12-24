import type {Cutout} from './vision.ts'

/** Sparse translation registration. Compare against a fixed keyframe so drift
 * cannot accumulate. Freeze on poor matches rather than jump to a new object. */
export function tracker(frame:ImageData,cut:Cutout) {
  const {x,y,width:w,height:h}=cut.bounds
  const {width:W,height:H}=frame
  const probes:number[]=[]
  const add=(i:number,j:number)=>{
    if(i>=0&&i<W&&j>=0&&j<H)probes.push(4*(i+j*W))
  }
  for(let r=0;r<14;r++){
    const j=Math.floor((r+.5)*h/14)
    const {left,right}=cut.rows[j]
    if(right<=left)continue
    // Include both sides of the silhouette and some texture from its interior.
    for(const i of [left-3,left+2,right-2,right+2])add(x+i,y+j)
    for(let t=1;t<=6;t++)add(x+Math.floor(left+(right-left)*t/7),y+j)
  }
  let dx=0,dy=0
  return (next:ImageData)=>{
    if(next.width!==W||next.height!==H||probes.length<10)return null
    let best=Infinity,tx=dx,ty=dy
    const a=frame.data,b=next.data
    function cost(u:number,v:number){
      if(x+u<0||y+v<0||x+w+u>W||y+h+v>H)return
      let error=(Math.abs(dx-u)+Math.abs(dy-v))*.06*probes.length
      const shift=4*(u+v*W)
      for(const i of probes){
        const k=i+shift
        if(k<0||k>=b.length){error+=180;continue}
        error+=Math.min(180,Math.abs(a[i]-b[k])+Math.abs(a[i+1]-b[k+1])+Math.abs(a[i+2]-b[k+2]))
        if(error>best)return
      }
      if(error<best){best=error;tx=u;ty=v}
    }
    cost(dx,dy)
    if(best>probes.length*1.5){
      for(let j=-32;j<=32;j+=4)for(let i=-32;i<=32;i+=4)cost(dx+i,dy+j)
      const x0=tx,y0=ty
      for(let j=-3;j<=3;j++)for(let i=-3;i<=3;i++)cost(x0+i,y0+j)
    }
    if(best>probes.length*60)return null
    dx=tx;dy=ty
    return {...cut.bounds,x:x+dx,y:y+dy}
  }
}
