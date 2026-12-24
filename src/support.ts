type Span = {left:number,right:number}

/** Estimate the diameter of a straight-sided object just inside either rim.
 * Only affect contiguous ends. A neck, hole, foot gap or continuously curved
 * wall is better left to the original per-row reconstruction. */
export function supportDiameter(rows:Span[][],width:number,top=false){
  const h=rows.length
  if(h<12||width<8)return 0
  const row=(d:number)=>rows[top?d:h-1-d]
  const depth=Math.ceil(.18*h)
  const walls:Span[]=[]
  for(let d=depth;d<Math.ceil(h*.55);d++){
    if(row(d).length===1)walls.push(row(d)[0])
  }
  if(walls.length<.31*h)return 0
  const sorted=(key:keyof Span)=>walls.map(span=>span[key]).sort((a,b)=>a-b)
  const left=sorted('left'),right=sorted('right')
  const n=walls.length,mid=Math.floor(n/2),trim=Math.floor(n*.1)
  const diameter=right[mid]-left[mid]
  const tolerance=Math.max(1,diameter*.042)
  if(diameter<width*.7||[left,right].some(xs=>xs[n-1-trim]-xs[trim]>tolerance))return 0
  // A view from above projects a circular base onto a short arc. Accept
  // narrowing along that arc, provided it stays centred on the same body.
  for(let d=0;d<=depth;d++){
    const end=row(d)
    if(end.length!==1)return 0
    const span=end[0],run=span.right-span.left
    if(Math.abs(span.left+span.right-left[mid]-right[mid])>diameter*.22+2)return 0
    if(run>diameter*1.15||run<diameter*Math.min(.78,Math.sqrt(d/depth)*.86))return 0
  }
  return diameter
}
