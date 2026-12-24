import * as T from 'three'
import {sectionFinish,machining,applyMetalFinish} from './pastry.ts'
import {fitRecess,mount} from './inset.ts'
import {crumbDetail} from './crumbDetail.ts'
import {supportDiameter} from './support.ts'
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
 * opaque boundaries both depths meet, except along inferred planar end caps.
 */
function reconstruct(cut:Cutout,slope:number,intercept:number,edible:boolean) {
  const {width:w,height:h}=cut.image
  const rows=opaqueRows(cut)
  const base=supportDiameter(rows,w),lid=supportDiameter(rows,w,true)
  const left=new Surface(), right=new Surface(), cap=new Surface()
  const light:number[]=[]
  // Use a square projection in the blade's own coordinates. Cropping the
  // sides of the map keeps berries and gears round on tall or tilted cuts.
  const stretch=Math.hypot(1,slope)
  const y0=slope===0 ? -h/2 : (-w/2-intercept)/slope
  const y1=slope===0 ? h/2 : (w/2-intercept)/slope
  const low=Math.max(-h/2,Math.min(y0,y1)),high=Math.min(h/2,Math.max(y0,y1))
  const mid=(low+high)/2, length=Math.max(.75*Math.min(w,h),(high-low)*stretch)
  const rim=[-1,-.985,-.957,-.884,0,.884,.957,.985,1]
  const brightness=[.09,.31,.8,.97,1,.97,.8,.31,.09]
  // Reserve the close-up tessellation for food; the hard backing is planar.
  if(edible){
    const cols=Math.min(24,Math.floor(9200/h))
    for(let j=0;j<cols;j++){
      const x=.884*(j+1)/(cols+1)
      rim.splice(rim.length-4,0,x)
      brightness.splice(brightness.length-4,0,1)
      rim.splice(4,0,-x)
      brightness.splice(4,0,1)
    }
  }
  const edges:Array<[number,number]>=[]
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
        const diameter=y<0?base:lid
        const end=diameter?T.MathUtils.smoothstep(Math.abs(y)/h,.29,.46):0
        // Preserve the photo's exact lateral extent. A short projected rim is
        // foreshortening, not evidence that the container narrows to a point.
        const radius=.375*Math.min(T.MathUtils.lerp(r-l,diameter,end),h)
        const relative=end?Math.min(1,(r-l)/diameter):1
        const add=(x:number)=>{
          const u=(2*x-l-r)/(r-l)
          const round=Math.sqrt(Math.max(0,1-u*u))
          const profile=end?Math.min(round*1.65,Math.sqrt(Math.max(0,1-(u*relative)**2))):round
          knots.push({x,y,z:radius*T.MathUtils.lerp(round,profile,end)})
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
    // Join front to back on the actual terminal scanline. These triangles
    // have zero projected area, use the original UVs and stop at the blade.
    function seal(row:Knot[],up:boolean) {
      for(let i=1;i<row.length;i++){
        const a=vertex(row[i-1]),b=vertex(row[i])
        if(up)surface.triangles.push(a,b,b+1,a,b+1,a+1)
        else surface.triangles.push(a,b+1,b,a,a+1,b+1)
      }
    }
    if(lid&&top[0].y===h/2)seal(top,true)
    if(base&&bottom[0].y===-h/2)seal(bottom,false)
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
      edges.push([p.y,p.z])
      for(let i=0;i<rim.length;i++) {
        const z=p.z*rim[i]
        const c=brightness[i]*(.84+.16*Math.min(1,p.z/(.14*length)))
        cap.push(p.x,p.y,z,.5+z/length,.5+(p.y-mid)*stretch/length)
        const edge=Math.max(0,(Math.abs(rim[i])-.95)*20)
        light.push(c,c*(1-edge*.18),c*(1-edge*.34))
      }
    }
    for(let i=0;i<rim.length-1;i++) {
      const a=start+i,b=a+rim.length
      cap.triangles.push(a,a+1,b,b,a+1,b+1)
    }
    samples.push(u.z>v.z?u:v)
  }

  let top=section(lid?rows[0]:[],rows[0],h/2)
  for(let i=0;i<h;i++) {
    const y=h/2-i
    const bottom=section(rows[i],rows[i+1]??(base?rows[i]:[]),y-1)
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
  face.computeVertexNormals()
  // Both sides of the cut share the same torn profile. The actual seam
  // remains pinned to the captured shell. Micro-pores use the finer normal map.
  function sculpt(field:Float32Array,n:number){
    const pos=face.getAttribute('position'),uv=face.getAttribute('uv')
    const step=Math.min(w,h)*.016/stretch
    for(let i=0;i<pos.count;i++){
      const fade=(1-T.MathUtils.smoothstep(Math.abs(rim[i%rim.length]),.8,1))*
        T.MathUtils.smoothstep(h/2-Math.abs(pos.getY(i)),0,step*2)
      const x=T.MathUtils.clamp(Math.round(uv.getX(i)*n),2,n-3)
      const y=T.MathUtils.clamp(Math.round((1-uv.getY(i))*n),2,n-3)
      const j=x+y*n
      const mean=(field[j]+field[j-2]+field[j+2]+field[j-n*2]+field[j+n*2])*.2
      const v=step*fade*(mean-.48)*Math.min(1,edges[Math.floor(i/rim.length)][1]/(step*8))
      pos.setXY(i,pos.getX(i)+v,pos.getY(i)-slope*v)
    }
    pos.needsUpdate=true
    face.computeVertexNormals()
  }
  return {shells:[left.geometry(),right.geometry()],face,samples,edges,sculpt}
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
  const material=new T.MeshStandardMaterial({flatShading:true,metalness:metallic?.8:0,roughness:metallic?.25:.83})
  const mesh=new T.InstancedMesh(geometry,material,samples.length?(metallic?14:82):0)
  mesh.name='crumbs'
  mesh.frustumCulled=false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const m=new T.Object3D()
  const bits=Array.from({length:mesh.count},(_,i)=>{
    mesh.setColorAt(i,new T.Color(palettes[flavour][i%4]))
    const x=(i%2?1:-1)*(.16+Math.random()*.64)
    const start=samples[Math.floor(Math.random()*samples.length)]
    return {start,x,y:.18+Math.random()*.98,z:.24+Math.random()*.29,
      r:(metallic ? .024 : .013)*(.25+Math.random()**2),phase:Math.random()*.1}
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
  const mechanical=flavour==='metal'||flavour==='chip'
  const {shells,face,samples,edges,sculpt}=reconstruct(cut,slope,intercept,!mechanical)
  const group=new T.Group()
  const photo=new T.DataTexture(new Uint8Array(data.buffer,data.byteOffset,data.byteLength),w,h)
  photo.colorSpace=T.SRGBColorSpace
  photo.generateMipmaps=true
  photo.magFilter=T.LinearFilter
  photo.minFilter=T.LinearMipmapLinearFilter
  photo.needsUpdate=true
  // Keep the captured pixels. Slight falloff along the curved silhouette
  // prevents the folded-back edges from reading as a flat sticker.
  for(const geometry of shells){
    const pos=geometry.getAttribute('position'),shade=new Float32Array(pos.count*3)
    for(let i=0;i<pos.count;i++){
      const t=T.MathUtils.smoothstep(Math.abs(pos.getZ(i)),0,size*.3)
      const c=.63+.37*t
      shade.fill(c,i*3,i*3+3)
    }
    geometry.setAttribute('color',new T.BufferAttribute(shade,3))
  }
  const skin=new T.MeshBasicMaterial({map:photo,vertexColors:true,toneMapped:false,alphaTest:.1})
  // Until the blade has passed, the photographed shell must match the image
  // underneath it exactly. Introduce edge shading only as it turns away.
  const shading={value:0}
  skin.onBeforeCompile=shader=>{
    shader.uniforms.edgeShade=shading
    shader.fragmentShader='uniform float edgeShade;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>','diffuseColor.rgb *= mix(vec3(1.),vColor.rgb,edgeShade);')
  }
  // Vary the small fibres and cream ridges on opposite sides without
  // moving the large fruit or changing the registered seam.
  const details:T.Group[]=[]
  const finish=sectionFinish(flavour,palettes[flavour][0],(field,n,rgba)=>{
    sculpt(field,n)
    for(const [i,{cross,part}] of halves.entries()){
      const detail=crumbDetail(face,rgba,n,size,i?439712:982063)
      detail.visible=cross.visible
      details.push(detail)
      part.add(detail)
    }
  })
  const {material:inside,ready}=finish
  let disposed=false
  const recess=mechanical?fitRecess(edges,slope):{diameter:0,y:0}
  const brush=mechanical&&typeof document!=='undefined'?machining():undefined
  const shadowMap=new Uint8Array(96*32*4)
  for(let y=0;y<32;y++)for(let x=0;x<96;x++){
    const r=((x-47.5)/47)**2+((y-15.5)/15)**2
    shadowMap.set([42,23,12,Math.round(135*Math.exp(-4.8*r)+110*Math.exp(-23*r))],4*(y*96+x))
  }
  const shade=new T.DataTexture(shadowMap,96,32)
  shade.magFilter=T.LinearFilter;shade.needsUpdate=true
  const ink=new T.MeshBasicMaterial({transparent:true,map:shade,depthWrite:false})
  const pad=new T.PlaneGeometry(w*1.08,size*.21)
  const halves=shells.map((geometry,i)=>{
    const part=new T.Group()
    part.name=i?'right':'left'
    const shell=new T.Mesh(geometry,skin), cross=new T.Mesh(face,inside)
    shell.name='photo'
    cross.name='filling'
    part.add(shell,cross)
    const shadow=new T.Mesh(pad,ink)
    const sign=i?1:-1
    const inset=mechanical&&recess.diameter>Math.max(7,size*.11)?mount(flavour,sign,slope,intercept,recess):undefined
    if(inset){
      cross.receiveShadow=true
      applyMetalFinish(inset.group,brush)
      part.add(inset.group)
    }
    group.add(part,shadow)
    return {part,cross,sign,inset,shadow}
  })
  const crumbs=confetti(flavour,samples,size)
  group.add(crumbs.mesh)
  const axis=new T.Vector3(slope,1,0).normalize()
  const normal=new T.Vector3(axis.y,-axis.x,0)
  const pivot=new T.Vector3(intercept,0,0)
  const maxDepth=samples.reduce((z,p)=>Math.max(z,p.z),0)
  // Absolute progress allows scrubbing, returning to the untouched projection,
  // and rate-independent playback even if the user pauses an XR session.
  function open(progress:number,seconds=progress*.91,macro=0) {
    const t=samples.length?T.MathUtils.clamp(progress,0,1):0
    // A monotone ease with zero velocity at contact and at rest. The edible
    // halves compress briefly against their support; rigid parts never deform.
    const p=T.MathUtils.clamp((t-.015)/.95,0,1)
    const v=1-(1-p)**4*(1+4*p)
    const squeeze=mechanical?0:.17*v*(1-v)**3
    const turn=.94*v
    const spread=Math.sin(turn)*maxDepth+size*.056*v
    for(const detail of details)detail.visible=v>.034
    for(const {part,cross,sign,inset,shadow} of halves) {
      cross.visible=t>0 && v>0
      if(inset){
        inset.group.visible=v>.15
        if(inset.group.visible)inset.update(seconds)
      }
      part.quaternion.setFromAxisAngle(axis,sign*turn)
      // Keep this transient pose on the parent only. The spatial exporter
      // consumes unmodified local meshes, including while scrubbing.
      part.scale.set(1,1-squeeze,1+squeeze*.4)
      part.position.copy(pivot).applyQuaternion(part.quaternion).negate().add(pivot)
      part.position.x+=sign*spread/normal.x
      part.position.y-=h*.5*squeeze
      if(sign>0)part.position.x+=macro*w*.46
      shadow.position.set(part.position.x+sign*w*.062,-h*.49,-size*.35)
      shadow.visible=v>.02
    }
    ink.opacity=.68*v
    shading.value=T.MathUtils.smoothstep(v,0,.32)
    skin.color.setScalar(1-.10*v)
    crumbs.update(t)
  }
  function dispose() {
    if(disposed) return
    disposed=true
    group.removeFromParent()
    for(const geometry of shells) geometry.dispose()
    for(const detail of details)detail.traverse(o=>{
      if(o instanceof T.Mesh){o.geometry.dispose();o.material.dispose()}
    })
    face.dispose()
    skin.dispose()
    finish.dispose();brush?.dispose()
    for(const {inset} of halves)inset?.dispose()
    ink.dispose();pad.dispose();shade.dispose()
    photo.dispose()
    crumbs.dispose()
    group.clear()
  }
  open(0)
  return {group,open,dispose,ready,recess,maxDepth,mechanical}
}
