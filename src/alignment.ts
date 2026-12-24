import type {Cutout} from './vision'

/** Position in metres relative to the room frame at launch. Depth is positive forward. */
export const startingFit=()=>({x:0,y:-.26,depth:.65,scale:.7})
export type Fit=ReturnType<typeof startingFit>
const clamp=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v))

/** dx/dy are fractions of the panel, with y positive downwards. */
export function adjust(fit:Fit,dx=0,dy=0,forward=0,zoom=1):Fit {
  const depth=clamp(fit.depth+forward,.32,1.25)
  // Changing depth moves the target along the sight line. Preserve the apparent
  // size so the user can match binocular distance and silhouette separately.
  const ratio=depth/fit.depth
  return {
    x:clamp(fit.x*ratio+dx*1.2*depth,-.7,.7),
    y:clamp(fit.y*ratio-dy*depth,-.95,.35),
    depth,scale:clamp(fit.scale*ratio*zoom,.18,2.5)
  }
}

/** Crop only the repaired pixels inside the selected outline. No room-sized plane. */
export function cleanPatch(cut:Cutout,repaired:ImageData){
  const {x,y,width:w,height:h}=cut.bounds
  const data=new Uint8Array(w*h*4)
  for(let j=0;j<h;j++){
    for(let i=0;i<w;i++){
      const dest=(j*w+i)*4
      if(!cut.image.data[dest+3])continue
      const src=((y+j)*repaired.width+x+i)*4
      data.set(repaired.data.subarray(src,src+3),dest)
      data[dest+3]=255
    }
  }
  return data
}
