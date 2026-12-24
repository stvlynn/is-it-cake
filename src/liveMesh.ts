import * as T from 'three'
import type {Cutout} from './vision'

const palettes = {
  cream: [0xffd267,0xffefc5,0xfff7eb,0xe54159],
  berry: [0xff9eab,0xffc5c4,0xfff0d3,0xf83858],
  cocoa: [0x48221b,0x9f562d,0xfff1dc,0xae0d31],
  matcha: [0x678931,0xb7cd55,0xfff0c4,0x96b543],
  metal: [0xfcc357,0xa9c8e0,0xd87724,0x323945],
  chip: [0x175251,0x143638,0xced9eb,0xf8be55]
}
type Flavour = keyof typeof palettes
type Span = {left:number, right:number}
type Knot = {x:number, y:number, z:number, left?:number, right?:number}
const EPS = 1e-6

// A row may contain multiple runs (e.g. an opening inside a mug handle).
// Its bounding interval alone cannot distinguish a true hole from the body.
function opaqueRows(cut:Cutout) {
  const {width:w,data} = cut.image
  return cut.rows.map(({left,right},i)=>{
    const out:Span[]=[]
    for(let x=left;x<right;) {
      if (!data[4*(i*w+x)+3]) {x++; continue}
      const start=x++
      while (x<right && data[4*(i*w+x)+3]) x++
      out.push({left:start-w/2,right:x-w/2})
    }
    return out
  })
}

class Surface {
  points:number[]=[]
  uv:number[]=[]
  triangles:number[]=[]
  push(x:number,y:number,z:number,u:number,v:number) {
    this.uv.push(u,v)
    return this.points.push(x,y,z)/3-1
  }
  geometry() {
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(this.points,3))
    geo.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    geo.setIndex(this.triangles)
    return geo
  }
}

/**
 * Reconstruct a depth estimate from a single view. Depth is inferred, never
 * measured. Front and rear share the original orthographic projection. At
 * opaque boundaries both depths go to zero, closing even internal contours.
 */
function reconstruct(cut:Cutout,slope:number,intercept:number) {
  const {width:w,height:h}=cut.image
  const rows=opaqueRows(cut)
  const left=new Surface(), right=new Surface(), cap=new Surface()
  const light:number[]=[]
  // Use a square projection in the blade's own coordinates. Cropping the
  // sides of the map keeps berries and gears round on tall or tilted cuts.
  const stretch=Math.hypot(1,slope)
  const y0=slope===0 ? -h/2 : (-w/2-intercept)/slope
  const y1=slope===0 ? h/2 : (w/2-intercept)/slope
  const low=Math.max(-h/2,Math.min(y0,y1)),high=Math.min(h/2,Math.max(y0,y1))
  const mid=(low+high)/2, length=Math.max(.75*Math.min(w,h),(high-low)*stretch)
  const rim=[-1,-.976,-.905,0,.905,.976,1]
  const brightness=[.31,.82,1,1.05,1,.82,.31]
  const samples:Knot[]=[]
  const line=(y:number)=>intercept+slope*y
  // The two rows adjacent to this boundary share these exact vertices.
  function section(above:Span[],below:Span[],y:number) {
    const knots:Knot[]=[]
    const cutX=line(y)
    for(const spans of [above,below]) for(const {left,right} of spans) {
      knots.push({x:left,y,z:0},{x:right,y,z:0})
    }
    let i=0,j=0
    while(i<above.length && j<below.length) {
      const a=above[i], b=below[j]
      const l=Math.max(a.left,b.left),r=Math.min(a.right,b.right)
      if(l<r) {
        const radius=.375*Math.min(r-l,h)
        const add=(x:number)=>{
          const u=(2*x-l-r)/(r-l)
          knots.push({x,y,z:radius*Math.sqrt(Math.max(0,1-u*u))})
        }
        const n=Math.min(16,Math.max(2,Math.ceil((r-l)*16/w)))
        for(let k=1;k<n;k++) add(l+(r-l)*(.5-.5*Math.cos(Math.PI*k/n)))
        if(cutX>l && cutX<r) add(cutX)
      }
      if(a.right<=b.right) i++
      if(b.right<=a.right) j++
    }
    // At a flat top, bottom, or step, the blade can cross a zero-depth edge.
    if(!knots.some(p=>Math.abs(p.x-cutX)<EPS)) knots.push({x:cutX,y,z:0})
    knots.sort((a,b)=>a.x-b.x)
    return knots.filter((p,i)=>!i || p.x-knots[i-1].x>EPS)
  }

  function stitch(surface:Surface,top:Knot[],bottom:Knot[]) {
    if(!top.length || !bottom.length) return
    const key=surface===left?'left':'right'
    // Interleaved front/back vertices have the same camera UV. DataTexture
    // starts with the *top* image row and is uploaded without a Y flip.
    function vertex(p:Knot) {
      if(p[key]!==undefined) return p[key]
      const u=.5+p.x/w,v=.5-p.y/h
      p[key]=surface.push(p.x,p.y,p.z,u,v)
      surface.push(p.x,p.y,-p.z,u,v)
      return p[key]
    }
    let a=0,b=0
    while(a+1<top.length || b+1<bottom.length) {
      const p=vertex(top[a]), q=vertex(bottom[b])
      const r=vertex((top[a+1]?.x??Infinity)<(bottom[b+1]?.x??Infinity)
        ? top[++a] : bottom[++b])
      surface.triangles.push(p,q,r,r+1,q+1,p+1)
    }
  }

  function band(span:Span,top:Knot[],bottom:Knot[]) {
    const within=(p:Knot)=>p.x>=span.left-EPS && p.x<=span.right+EPS
    const a=top.filter(within),b=bottom.filter(within)
    const side=(p:Knot)=>p.x-line(p.y)
    for(const sign of [-1,1]){
      const keep=(p:Knot)=>sign*side(p)>=-EPS
      const surface=sign<0?left:right
      stitch(surface,a.filter(keep),b.filter(keep))
    }
    const u=a.find(p=>Math.abs(side(p))<EPS)
    const v=b.find(p=>Math.abs(side(p))<EPS)
    if(!u || !v || u.z+v.z<EPS) return
    const start=cap.points.length/3
    for(const p of [u,v]) {
      for(let i=0;i<rim.length;i++) {
        const z=p.z*rim[i],c=brightness[i]
        cap.push(p.x,p.y,z,.5+z/length,.5+(p.y-mid)*stretch/length)
        light.push(c,c,c)
      }
    }
    for(let i=0;i<rim.length-1;i++) {
      const a=start+i,b=a+rim.length
      cap.triangles.push(a,a+1,b,b,a+1,b+1)
    }
    samples.push(u.z>v.z?u:v)
  }

  let top=section([],rows[0],h/2)
  for(let i=0;i<h;i++) {
    const y=h/2-i
    const bottom=section(rows[i],rows[i+1]??[],y-1)
    for(const span of rows[i]) {
      // Insert a band at an oblique plane's exact entry / exit point.
      let start=top
      if(slope!==0) {
        const crossings=[span.left,span.right].map(x=>(x-intercept)/slope)
        for(const t of crossings.sort((a,b)=>b-a)) {
          if(t<=y-1+EPS || t>=y-EPS) continue
          const middle=section([span],[span],t)
          band(span,start,middle)
          start=middle
        }
      }
      band(span,start,bottom)
    }
    top=bottom
  }
  const face=cap.geometry()
  face.setAttribute('color',new T.Float32BufferAttribute(light,3))
  return {shells:[left.geometry(),right.geometry()],face,samples}
}

function confetti(flavour:Flavour,samples:Knot[],size:number) {
  const metallic=flavour==='metal' || flavour==='chip'
  let geometry:T.BufferGeometry
  if(flavour==='metal') {
    const ring=new T.Shape()
    for(let i=0;i<32;i++) {
      const a=i*Math.PI/16,r=i%4<2?1:.72
      if(!i) ring.moveTo(r,0)
      else ring.lineTo(Math.cos(a)*r,Math.sin(a)*r)
    }
    ring.closePath()
    const hole=new T.Path()
    hole.absarc(0,0,.32,0,Math.PI*2,true)
    ring.holes.push(hole)
    geometry=new T.ExtrudeGeometry(ring,{bevelEnabled:false,depth:.32,curveSegments:5})
  } else geometry=metallic?new T.BoxGeometry(1.9,1.2,.7):new T.IcosahedronGeometry()
  const material=new T.MeshBasicMaterial({toneMapped:false})
  const mesh=new T.InstancedMesh(geometry,material,samples.length?36:0)
  mesh.name='crumbs'
  mesh.frustumCulled=false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const m=new T.Object3D()
  const bits=Array.from({length:mesh.count},(_,i)=>{
    mesh.setColorAt(i,new T.Color(palettes[flavour][i%4]))
    const x=(i%2?1:-1)*(.16+Math.random()*.64)
    const start=samples[Math.floor(Math.random()*samples.length)]
    return {start,x,y:.18+Math.random()*.98,z:.24+Math.random()*.29,
      r:(metallic ? .036 : .018)*(.42+Math.random()),phase:Math.random()*.1}
  })
  function update(t:number) {
    mesh.visible=bits.length>0 && t>0 && t<1
    if(!mesh.visible) return
    for(let i=0;i<bits.length;i++) {
      const b=bits[i],u=Math.max(0,(t-b.phase)/(1-b.phase))
      m.position.set(b.start.x+size*b.x*u,b.start.y+size*(b.y*u-1.33*u*u),b.start.z+size*b.z*u)
      m.rotation.set(i+u*10,i+u*6,u*16)
      m.scale.setScalar(size*b.r*Math.min(1,u*16,(1-u)*4))
      m.updateMatrix()
      mesh.setMatrixAt(i,m.matrix)
    }
    mesh.instanceMatrix.needsUpdate=true
  }
  return {mesh,update,dispose(){mesh.dispose();geometry.dispose();material.dispose()}}
}

export function liveMesh(cut:Cutout,flavour:Flavour,slope:number,intercept:number) {
  const {width:w,height:h,data}=cut.image
  const size=Math.min(w,h)
  const {shells,face,samples}=reconstruct(cut,slope,intercept)
  const group=new T.Group()
  const photo=new T.DataTexture(new Uint8Array(data.buffer,data.byteOffset,data.byteLength),w,h)
  photo.colorSpace=T.SRGBColorSpace
  photo.needsUpdate=true
  const skin=new T.MeshBasicMaterial({map:photo,toneMapped:false,alphaTest:.1})
  const inside=new T.MeshBasicMaterial({color:palettes[flavour][0],side:T.DoubleSide,toneMapped:false,vertexColors:true})
  let disposed=false
  let loaded!:(success:boolean)=>void
  const ready=new Promise<boolean>(resolve=>{loaded=resolve})
  if(typeof document==='undefined')loaded(false)
  const texture=typeof document==='undefined'?null:new T.TextureLoader().load(
    (import.meta.env?.BASE_URL??'./')+'fillings/'+flavour+'.png',map=>{
      if(disposed){loaded(false);return}
      map.colorSpace=T.SRGBColorSpace
      inside.color.set(0xffffff)
      inside.map=map
      inside.needsUpdate=true
      loaded(true)
    },undefined,()=>loaded(false))
  const halves=shells.map((geometry,i)=>{
    const part=new T.Group()
    part.name=i?'right':'left'
    const shell=new T.Mesh(geometry,skin), cross=new T.Mesh(face,inside)
    shell.name='photo'
    cross.name='filling'
    part.add(shell,cross)
    group.add(part)
    return {part,cross,sign:i?1:-1}
  })
  const crumbs=confetti(flavour,samples,size)
  group.add(crumbs.mesh)
  const axis=new T.Vector3(slope,1,0).normalize()
  const normal=new T.Vector3(axis.y,-axis.x,0)
  const pivot=new T.Vector3(intercept,0,0)
  const maxDepth=samples.reduce((z,p)=>Math.max(z,p.z),0)
  // Absolute progress allows scrubbing, returning to the untouched projection,
  // and rate-independent playback even if the user pauses an XR session.
  function open(progress:number) {
    const t=samples.length?T.MathUtils.clamp(progress,0,1):0
    const v=T.MathUtils.smoothstep(t,.015,.87)
    const kick=Math.exp(-9*t)*Math.sin(47*t)*size*.035
    const turn=.94*v
    const spread=Math.sin(turn)*maxDepth+size*.056*v
    for(const {part,cross,sign} of halves) {
      cross.visible=t>0 && v>0
      part.quaternion.setFromAxisAngle(axis,sign*turn)
      part.position.copy(pivot).applyQuaternion(part.quaternion).negate().add(pivot)
      part.position.addScaledVector(normal,sign*spread+kick)
      part.position.y+=size*.049*Math.sin(v*Math.PI)
    }
    skin.color.setScalar(1-.12*v)
    crumbs.update(t)
  }
  function dispose() {
    if(disposed) return
    loaded(false)
    disposed=true
    group.removeFromParent()
    for(const geometry of shells) geometry.dispose()
    face.dispose()
    skin.dispose()
    inside.dispose()
    photo.dispose()
    texture?.dispose()
    crumbs.dispose()
    group.clear()
  }
  open(0)
  return {group,open,dispose,ready}
}
