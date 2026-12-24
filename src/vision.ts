/** Local, single-frame object extraction. All input coordinates are in camera pixels. */
export type Point = {x:number, y:number}
export type Bounds = Point & {width:number, height:number}
export type CaptureOptions = {
  background?: ImageData | null
  seed?: Point
  roi?: Bounds
  polygon?: readonly Point[]
}
export type Cutout = {
  image: ImageData
  bounds: Bounds
  /** Pixel spans in the cropped image, exclusive on the right. */
  rows: {left:number, right:number}[]
  /** Clockwise outer boundary in the cropped image, implicitly closed. */
  contour: Point[]
  method: 'difference' | 'automatic' | 'manual'
  /** Contrast/selection quality estimate, not an object recognition probability. */
  confidence: number
}

const clamp = (v:number, lo:number, hi:number) => Math.min(hi, Math.max(lo, v))
function median(values:number[]){
  values.sort((a,b)=>a-b)
  return values[values.length >> 1] ?? 0
}

function region(frame:ImageData, roi:Bounds):Bounds {
  const x = clamp(Math.floor(Math.min(roi.x, roi.x+roi.width)), 0, frame.width)
  const y = clamp(Math.floor(Math.min(roi.y, roi.y+roi.height)), 0, frame.height)
  const width = clamp(Math.ceil(Math.max(roi.x, roi.x+roi.width)), 0, frame.width) - x
  const height = clamp(Math.ceil(Math.max(roi.y, roi.y+roi.height)), 0, frame.height) - y
  return {x,y,width,height}
}

// Analysis uses a bounded grid. The final texture always comes from the original frame.
function sample(frame:ImageData, box:Bounds, step:number, w:number, h:number){
  if (step===1 && frame.width===w && frame.height===h) return frame.data
  const src = frame.data, out = new Uint8ClampedArray(w*h*4)
  for(let y=0;y<h;y++){
    const y0=box.y+y*step, y1=Math.min(y0+step, box.y+box.height)
    for(let x=0;x<w;x++){
      const x0=box.x+x*step, x1=Math.min(x0+step, box.x+box.width)
      let r=0,g=0,b=0,a=0
      for(let v=y0;v<y1;v++){
        for(let p=4*(v*frame.width+x0),end=p+4*(x1-x0);p<end;p+=4){
          r+=src[p]; g+=src[p+1]; b+=src[p+2]; a+=src[p+3]
        }
      }
      const n=(x1-x0)*(y1-y0), i=4*(y*w+x)
      out[i]=r/n; out[i+1]=g/n; out[i+2]=b/n; out[i+3]=a/n
    }
  }
  return out
}

// A weak, approximately proportional darkening on the desk is likely a cast
// shadow. Respect large luminance changes and changes of hue independently.
function measure(src:Uint8ClampedArray,p:number,r:number,g:number,b:number,
                 raw:Uint8ClampedArray,shadeCandidate:Uint8Array){
  const i=p*4
  const dr=src[i]-r, dg=src[i+1]-g, db=src[i+2]-b
  const shade=(dr+dg+db)/3, level=(r+g+b)/3
  const gain=shade/Math.max(30,level)
  const chroma=Math.max(Math.abs(dr-r*gain),Math.abs(dg-g*gain),Math.abs(db-b*gain))
  raw[p]=Math.max(chroma*1.4, shade, -shade-Math.min(40,level*.16))
  // Bounce light can tint a shadow, especially near the contact patch.
  shadeCandidate[p]=+(shade < -4 && chroma < 6-.29*shade)
}

function edges(w:number,h:number){
  const rim:number[]=[]
  for(let x=0;x<w;x++) rim.push(x,x+(h-1)*w)
  for(let y=1;y<h-1;y++) rim.push(y*w,y*w+w-1)
  return rim
}

// Robust affine background estimate in each channel. Opposite border pairs
// measure the desk's lighting gradient without sampling the object itself.
function tabletop(src:Uint8ClampedArray,w:number,h:number,rim:number[]){
  return [0,1,2].map(c=>{
    const dx:number[]=[],dy:number[]=[]
    for(let y=0;y<h;y++) dx.push(src[4*(y*w+w-1)+c]-src[4*y*w+c])
    for(let x=0;x<w;x++) dy.push(src[4*((h-1)*w+x)+c]-src[4*x+c])
    const a=median(dx)/(w-1), b=median(dy)/(h-1)
    const k=median(rim.map(i=>src[4*i+c]-a*(i%w)-b*Math.floor(i/w)))
    return {a,b,k}
  })
}

// Small camera translations between the empty and occupied shots. Search the
// outer band only, with a capped residual so a hand can't dominate registration.
function register(src:Uint8ClampedArray,ref:Uint8ClampedArray,w:number,h:number){
  const reach=Math.min(10, Math.floor(Math.min(w,h)*.06))
  const probes:number[]=[]
  for(let y=reach;y<h-reach;y+=Math.max(1,Math.floor(h/24))){
    for(let x=reach;x<w-reach;x+=Math.max(1,Math.floor(w/26))){
      if(x<w*.2 || x>w*.8 || y<h*.2 || y>h*.8) probes.push(4*(x+y*w))
    }
  }
  let error=Infinity, dx=0,dy=0
  for(let ty=-reach;ty<=reach;ty++){
    for(let tx=-reach;tx<=reach;tx++){
      const d=4*(tx+ty*w)
      let cost=probes.length*.08*(Math.abs(tx)+Math.abs(ty))
      for(const i of probes){
        const diff=Math.abs(src[i]-ref[i+d])+Math.abs(src[i+1]-ref[i+1+d])+Math.abs(src[i+2]-ref[i+2+d])
        cost+=Math.min(75,diff)
      }
      if(cost<error){ error=cost; dx=tx; dy=ty }
    }
  }
  const offset=4*(dx+dy*w)
  const shift=[0,1,2].map(c=>median(probes.map(i=>src[i+c]-ref[i+c+offset])))
  return {dx,dy,offset,shift}
}

function evidence(src:Uint8ClampedArray, ref:Uint8ClampedArray|null, w:number,h:number){
  const raw=new Uint8ClampedArray(w*h)
  const shadeCandidate=new Uint8Array(w*h)
  const rim=edges(w,h)
  if(ref){
    const {dx,dy,offset,shift}=register(src,ref,w,h)
    for(let y=Math.max(0,-dy);y<Math.min(h,h-dy);y++){
      for(let x=Math.max(0,-dx);x<Math.min(w,w-dx);x++){
        const p=y*w+x, j=4*p+offset
        measure(src,p,ref[j]+shift[0],ref[j+1]+shift[1],ref[j+2]+shift[2],raw,shadeCandidate)
      }
    }
  } else {
    const [r,g,b]=tabletop(src,w,h,rim)
    for(let y=0;y<h;y++){
      for(let x=0;x<w;x++){
        const p=y*w+x
        measure(src,p,r.k+r.a*x+r.b*y,g.k+g.a*x+g.b*y,b.k+b.a*x+b.b*y,raw,shadeCandidate)
      }
    }
  }
  const threshold=clamp(3.5*median(rim.map(i=>raw[i])),7,45)
  return {raw,threshold,shadeCandidate}
}

// A diffuse cast shadow has a continuous colour ramp from the desk, even
// when the contact patch is very dark. Grow only along that ramp. A sharp
// step or an abrupt change of hue keeps the original silhouette intact.
function trimShadows(src:Uint8ClampedArray, mask:Uint8Array, candidate:Uint8Array,
                     queue:Int32Array, w:number, seed:number, threshold:number){
  const limit=clamp(7+.18*threshold,8,14)
  let tail=0, foreground=0, removed=0
  function soft(a:number,b:number){
    a*=4; b*=4
    return Math.abs(src[a]-src[b])<=limit && Math.abs(src[a+1]-src[b+1])<=limit &&
      Math.abs(src[a+2]-src[b+2])<=limit
  }
  function grow(i:number,j:number){
    if(mask[j]===0 || (mask[j]===1 && candidate[j] && soft(i,j))){
      removed+=mask[j]
      mask[j]=mask[j]===0?3:2
      queue[tail++]=j
    }
  }
  // Start on the exterior only. A desk-coloured highlight on the subject
  // must never seed a second flood inside the object.
  for(let i=0;i<mask.length;i++){
    foreground+=mask[i]
    if(mask[i]===0 && (i<w || i>=mask.length-w || i%w===0 || i%w===w-1)){
      mask[i]=3
      queue[tail++]=i
    }
  }
  for(let k=0;k<tail;k++){
    const i=queue[k], x=i%w
    if(x) grow(i,i-1)
    if(x+1<w) grow(i,i+1)
    grow(i,i-w)
    grow(i,i+w)
  }
  // A matte grey subject can merge into a shadow through a reflection. Don't
  // erase the seed or accept a ramp that consumes most of the subject.
  const restore=mask[seed]===2 || removed>foreground*.6
  for(let k=0;k<tail;k++) mask[queue[k]]=+(restore && mask[queue[k]]===2)
}

// Close pinholes and very narrow scratches. Both passes ignore out-of-frame
// samples so an object reaching one side of the box keeps its actual boundary.
function close(mask:Uint8Array,w:number,h:number){
  const temp=new Uint8Array(mask.length)
  for(const value of [1,0]){
    const src=value?mask:temp, dst=value?temp:mask
    for(let i=0;i<src.length;i++){
      const x=i%w
      const match=src[i]===value || (x && src[i-1]===value) ||
        (x+1<w && src[i+1]===value) || src[i-w]===value || src[i+w]===value
      dst[i]=match?value:1-value
    }
  }
}

// Select a connected silhouette, not just pixels matching the label or colour
// under the seed. Nearest-component fallback tolerates a small targeting error.
function segment(src:Uint8ClampedArray,ref:Uint8ClampedArray|null,w:number,h:number,seed:Point){
  const {raw,threshold,shadeCandidate}=evidence(src,ref,w,h)
  const mask=new Uint8Array(w*h)
  for(let i=0;i<mask.length;i++) mask[i]=+(raw[i]>=threshold && src[4*i+3]>0)
  const queue=new Int32Array(w*h)
  trimShadows(src,mask,shadeCandidate,queue,w,seed.x+seed.y*w,threshold)
  close(mask,w,h)
  const minArea=Math.max(12,Math.round(w*h*.0006))
  let winner:Int32Array|null=null, best=0, confidence=0
  const reach=Math.max(3,Math.min(w,h)*.105)
  let tail=0
  function visit(i:number) {
    if(mask[i]===1){ mask[i]=0; queue[tail++]=i }
  }
  for(let p=0;p<mask.length;p++){
    if(!mask[p]) continue
    tail=0
    visit(p)
    let dist2=Infinity,total=0,left=w,right=0,top=h,bottom=0
    for(let k=0;k<tail;k++){
      const i=queue[k], x=i%w,y=Math.floor(i/w)
      dist2=Math.min(dist2,(x-seed.x)**2+(y-seed.y)**2)
      left=Math.min(left,x); right=Math.max(right,x)
      top=Math.min(top,y); bottom=Math.max(bottom,y); total+=raw[i]
      if(x) visit(i-1)
      if(x+1<w) visit(i+1)
      if(y) visit(i-w)
      if(y+1<h) visit(i+w)
    }
    if(tail<minArea || tail>w*h*.93 || right-left<2 || bottom-top<2) continue
    const contains=left<=seed.x && right>=seed.x && top<=seed.y && bottom>=seed.y
    const distance=Math.sqrt(dist2)
    if(!contains && distance>reach) continue
    const touches=+(left===0)+ +(right===w-1)+ +(top===0)+ +(bottom===h-1)
    if(touches===4 && tail>w*h*.45) continue
    const score=(dist2===0?10:contains?3:1)*(tail**.27)/(1+distance/reach*3)/(1+touches*.3)
    if(score>best){
      winner=queue.slice(0,tail); best=score
      confidence=clamp((total/tail-threshold*.6)/48,.2,1)*(1-.095*touches)*(1-.25*Math.min(1,distance/reach))
    }
  }
  if(!winner) return null
  let subjectLeft=w, subjectRight=0
  for(const p of winner){
    mask[p]=1
    subjectLeft=Math.min(subjectLeft,p%w)
    subjectRight=Math.max(subjectRight,p%w)
  }

  // Flood each background region. Fill small enclosed islands (print, glare,
  // desk-coloured buttons), leaving large real openings such as a handle intact.
  for(let p=0;p<mask.length;p++){
    if(mask[p]!==0) continue
    queue[0]=p; mask[p]=2
    tail=1
    let exterior=false, left=w, right=0
    for(let k=0;k<tail;k++){
      const i=queue[k], x=i%w
      left=Math.min(left,x); right=Math.max(right,x)
      if(!x || x===w-1 || i<w || i>=mask.length-w) exterior=true
      if(x && !mask[i-1]){ queue[tail++]=i-1; mask[i-1]=2 }
      if(x<w-1 && !mask[i+1]){ queue[tail++]=i+1; mask[i+1]=2 }
      if(i>=w && !mask[i-w]){ queue[tail++]=i-w; mask[i-w]=2 }
      if(i<mask.length-w && !mask[i+w]){ queue[tail++]=i+w; mask[i+w]=2 }
    }
    // An off-centre opening wider than the outer rim is often a handle.
    const rim=Math.min(left-subjectLeft,subjectRight-right)
    const handle=right-left>rim*1.5 && tail>winner.length*.035
    if(!exterior && !handle && tail<=winner.length*.16){
      for(let j=0;j<tail;j++) mask[queue[j]]=1
    }
  }
  return {mask,confidence}
}

// Even-odd scan conversion at pixel centres handles concave, hand-drawn paths.
function polygonMask(points:readonly Point[],box:Bounds){
  const mask=new Uint8Array(box.width*box.height)
  for(let y=0;y<box.height;y++){
    const line=box.y+y+.5
    const crossings:number[]=[]
    for(let i=0,j=points.length-1;i<points.length;j=i++){
      const a=points[i], b=points[j]
      if((a.y>line)!==(b.y>line)) crossings.push(a.x+(line-a.y)*(b.x-a.x)/(b.y-a.y))
    }
    crossings.sort((a,b)=>a-b)
    for(let j=1;j<crossings.length;j+=2){
      const from=clamp(Math.ceil(crossings[j-1]-box.x-.5),0,box.width)
      const to=clamp(Math.ceil(crossings[j]-box.x-.5),0,box.width)
      mask.fill(1,y*box.width+from,y*box.width+to)
    }
  }
  return mask
}

// Walk grid edges, keeping opaque pixels on the right. Turns alone suffice to
// represent the complete boundary, including overhangs and concavities.
function outline(image:ImageData,start:number){
  const {width:w,height:h,data}=image
  const path:Point[]=[{x:start,y:0}]
  const dx=[1,0,-1,0],dy=[0,1,0,-1]
  let x=start,y=0,d=0
  function opaque(dir:number){
    const u=x-(dir===1||dir===2?1:0), v=y-(dir>=2?1:0)
    return u>=0 && u<w && v>=0 && v<h && data[(u+v*w)*4+3]>0
  }
  for(let i=0;i<4*w*h;i++){
    x+=dx[d]; y+=dy[d]
    if(x===start && y===0) break
    const left=(d+3)%4
    const next=!opaque(d)?(d+1)%4:opaque(left)?left:d
    if(next!==d) path.push({x,y})
    d=next
  }
  return path
}

function crop(frame:ImageData, box:Bounds, mask:Uint8Array, w:number, step:number,
              method:Cutout['method'],confidence:number):Cutout|null {
  let x0=w,x1=-1,y0=mask.length,y1=-1
  for(let i=0;i<mask.length;i++){
    if(mask[i]!==1) continue
    x0=Math.min(x0,i%w); x1=Math.max(x1,i%w)
    y0=Math.min(y0,Math.floor(i/w)); y1=Math.max(y1,Math.floor(i/w))
  }
  if(x1<x0 || y1<y0) return null
  const width=Math.min(box.width,(x1+1)*step)-x0*step
  const height=Math.min(box.height,(y1+1)*step)-y0*step
  if(width<2 || height<2) return null
  const bounds={x:box.x+x0*step,y:box.y+y0*step,width,height}
  const image=typeof ImageData==='undefined'
    ? {width,height,colorSpace:'srgb',data:new Uint8ClampedArray(width*height*4)} as ImageData
    : new ImageData(width,height)
  const rows:Cutout['rows']=[]
  for(let y=0;y<height;y++){
    const line=(y0+Math.floor(y/step))*w+x0
    let left=width,right=0
    for(let x=0;x<width;x++){
      if(mask[line+Math.floor(x/step)]!==1) continue
      const i=4*(x+y*width), j=4*(x+bounds.x+(y+bounds.y)*frame.width)
      if(!frame.data[j+3]) continue
      image.data[i]=frame.data[j]; image.data[i+1]=frame.data[j+1]
      image.data[i+2]=frame.data[j+2]; image.data[i+3]=frame.data[j+3]
      left=Math.min(left,x); right=x+1
    }
    rows.push({left:right?left:0,right})
  }
  if(!rows[0].right) return null
  return {image,bounds,rows,contour:outline(image,rows[0].left),method,confidence}
}

/**
 * Snapshot the subject under the reticle or the supplied seed. Reuse a shot of
 * the empty surface as background for busy desks. The frame is never mutated.
 * A polygon takes precedence and needs neither a seed nor a reference shot.
 * Returns null when no plausible subject is distinguishable.
 */
export function extractObject(frame:ImageData, options:CaptureOptions={}):Cutout|null {
  const {background,polygon}=options
  const box=region(frame,options.roi??{x:0,y:0,width:frame.width,height:frame.height})
  if(!(box.width>=2 && box.height>=2)) return null
  if(polygon){
    if(polygon.length<3 || polygon.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y))) return null
    return crop(frame,box,polygonMask(polygon,box),box.width,1,'manual',1)
  }
  const step=Math.max(1,Math.ceil(Math.max(box.width,box.height)/768))
  const w=Math.ceil(box.width/step), h=Math.ceil(box.height/step)
  const seed=options.seed??{x:box.x+box.width/2,y:box.y+box.height/2}
  const at={x:Math.floor((seed.x-box.x)/step), y:Math.floor((seed.y-box.y)/step)}
  if(!(at.x>=0&&at.y>=0&&at.x<w&&at.y<h)) return null
  const src=sample(frame,box,step,w,h)
  const ref=background && background.width===frame.width && background.height===frame.height
    ? sample(background,box,step,w,h) : null
  const found=segment(src,ref,w,h,at)
  return found && crop(frame,box,found.mask,w,step,ref?'difference':'automatic',found.confidence)
}
