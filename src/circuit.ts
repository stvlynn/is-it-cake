import * as T from 'three'

// Dimensions are thousandths of the board diameter. Geometry is batched by
// finish, with linear vertex colours for the individual parts and contact AO.
type XY = [number,number]
type XYZ = [number,number,number]
const turn = ([x,y]:XY,q:number):XY =>
  q===1?[-y,x]:q===2?[-x,-y]:q===3?[y,-x]:[x,y]
const at = ([x,y]:XY,z:number):XYZ => [x,y,z]
const circle = (x:number,y:number,r:number,n:number):XY[] =>
  Array.from({length:n},(_,i)=>[x+r*Math.cos(i*2*Math.PI/n), y+r*Math.sin(i*2*Math.PI/n)])

function rect(x:number,y:number,w:number,h:number,cut=0):XY[] {
  const a=x-w/2,b=x+w/2,d=y-h/2,t=y+h/2
  return cut ? [[a+cut,d],[b-cut,d],[b,d+cut],[b,t-cut],[b-cut,t],[a+cut,t],[a,t-cut],[a,d+cut]]
    : [[a,d],[b,d],[b,t],[a,t]]
}

class Batch {
  name:string
  finish:T.MeshStandardMaterial
  positions:number[]=[]
  normals:number[]=[]
  colors:number[]=[]
  indices:number[]=[]

  constructor(name:string,metalness:number,roughness:number,emissive=0){
    this.name=name
    this.finish=new T.MeshStandardMaterial({name,metalness,roughness,vertexColors:true,emissive})
  }

  // Faces are convex. Separate normals at bevels preserve the machining lines.
  face(points:XYZ[],color:number,end=color){
    const p=points[0], q=points[1], r=points[2]
    const a=new T.Vector3(q[0]-p[0],q[1]-p[1],q[2]-p[2])
    const n=a.cross(new T.Vector3(r[0]-p[0],r[1]-p[1],r[2]-p[2])).normalize()
    const start=this.positions.length/3
    const c=new T.Color(color)
    for(let i=0;i<points.length;i++){
      if(i===2 && end!==color) c.setHex(end)
      const [x,y,z]=points[i]
      this.positions.push(x*.001,y*.001,z*.001)
      this.normals.push(n.x,n.y,n.z)
      this.colors.push(c.r,c.g,c.b)
      if(i>1) this.indices.push(start,start+i-1,start+i)
    }
  }

  build(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3))
    g.setAttribute('normal',new T.Float32BufferAttribute(this.normals,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    g.setIndex(this.indices)
    const m=new T.Mesh(g,this.finish)
    m.name=this.name
    return m
  }
}

export function circuit(side:'L'|'R') {
  const group=new T.Group()
  group.name=side+'Circuit'
  const board=new Batch(side+'SolderMask',.08,.43)
  const gold=new Batch(side+'Copper',.46,.29,0x281005)
  const tin=new Batch(side+'Contacts',.51,.26,0x0e1015)
  const parts=new Batch(side+'Packages',.04,.51)
  const glass=new Batch(side+'Silicon',.22,.18)
  const lights=[0x15fff0,0xff532b,0xffcc17].map((color,i)=>
    new Batch(side+'Status'+i,.04,.2,color))
  const ink=side==='L'?0x11675e:0x145775
  const cu=0xffb343, flash=0xffdf90, silver=0xe7eff4
  const print=0xc8e6d9, graphite=0x212434
  const holes:XY[][]=[]
  let q=0
  const xyz=(p:XY,z:number)=>at(turn(p,q),z)
  function flat(batch:Batch,points:XY[],z:number,c:number){
    batch.face(points.map(p=>xyz(p,z)),c)
  }
  function band(batch:Batch,base:XY[],z0:number,top:XY[],z1:number,c:number,c1=c){
    for(let i=0;i<base.length;i++){
      const j=(i+1)%base.length
      batch.face([xyz(base[i],z0),xyz(base[j],z0),xyz(top[j],z1),xyz(top[i],z1)],c,c1)
    }
  }
  function block(batch:Batch,x:number,y:number,w:number,h:number,z0:number,z1:number,
                 c:number,bevel=2,cut=0){
    const base=rect(x,y,w,h,cut)
    const top=rect(x,y,w-2*bevel,h-2*bevel,cut?cut-bevel*.5:0)
    band(batch,base,z0,base,z1-bevel,0x141d22,c)
    band(batch,base,z1-bevel,top,z1,c)
    flat(batch,top,z1,c)
  }
  function shadow(x:number,y:number,w:number,h:number,reach:number){
    // Baked soft contact darkening on the solder mask, below the raised tracks.
    const footprint=rect(x,y,w,h)
    band(board,rect(x,y,w+2*reach,h+2*reach),10.4,footprint,10.4,ink,0x061722)
    flat(board,footprint,10.4,0x061722)
  }

  // A ribbon with mitred 45-degree corners. Two copper tones along its width
  // suggest a rolled edge without giving each track its own draw call.
  function trace(path:XY[],width=5,via=false){
    if(via){
      // Stop underneath the land so no ribbon crosses the drilled opening.
      const i=path.length-1,[x,y]=path[i],[u,v]=path[i-1]
      const a=7.5/Math.hypot(u-x,v-y)
      drill(x,y)
      path[i]=[x+a*(u-x),y+a*(v-y)]
    }
    const normals=path.slice(1).map(([x,y],i):XY=>{
      const dx=x-path[i][0],dy=y-path[i][1],s=width*.5/Math.hypot(dx,dy)
      return [-dy*s,dx*s]
    })
    const rails=path.map(([x,y],i):[XYZ,XYZ]=>{
      const [a,b]=normals[Math.max(0,i-1)]
      const [d,e]=normals[Math.min(i,normals.length-1)]
      const f=1/(1+(a*d+b*e)*4/(width*width))
      const u=(a+d)*f,v=(b+e)*f
      return [xyz([x-u,y-v],12),xyz([x+u,y+v],12)]
    })
    for(let i=1;i<path.length;i++){
      const [a,b]=rails[i-1], [d,e]=rails[i]
      gold.face([a,d,e,b],cu,flash)
    }
  }

  // Drills perforate both board faces. The exposed barrel darkens toward the
  // underside. Larger mounting holes have a second, chamfered annular land.
  function drill(x:number,y:number,mount=false){
    const n=mount?16:7, r=mount?18:5, outer=mount?34:10
    const bore=circle(x,y,r,n), rim=circle(x,y,outer,n)
    holes.push(bore.map(p=>turn(p,q)))
    band(gold,rim,14,bore,14,cu,flash)
    band(gold,bore,14,bore,0,0xbf7535,0x291b18)
    if(mount){
      band(gold,circle(x,y,37,n),10,rim,14,0x744120,flash)
      band(tin,circle(x,y,23,n),14,bore,16,silver,0x82939e)
      band(gold,bore,16,bore,14,flash,cu)
      band(parts,circle(x,y,42,n),11,circle(x,y,40,n),11,print)
    }
  }

  // Bent gull-wing bond leads. The silver leg rises from the solder pad
  // into the package, with a flat toe, two bends and a rectangular section.
  function lead(x:number,y:number,sign:number,w:number,length:number){
    const sections:XY[]=[[0,35],[length*.21,35],[length*.58,19],[length,19]]
    flat(gold,rect(x,y+sign*length*.55,w+6,length+6),14,0xffc968)
    const strip=sections.map(([v,z])=>{
      const center=y+sign*v
      return [xyz([x-sign*w/2,center],z),xyz([x+sign*w/2,center],z),
        xyz([x+sign*w/2,center],z-5),xyz([x-sign*w/2,center],z-5)]
    })
    for(let j=1;j<strip.length;j++){
      const a=strip[j-1],b=strip[j]
      for(const i of [0,1,3]){
        const k=(i+1)%4
        tin.face([a[i],a[k],b[k],b[i]],i===0?silver:0x83909e)
      }
    }
    tin.face(strip[strip.length-1],0xd1d6dd)
  }

  function passive(x:number,y:number,vertical:boolean,resistor:boolean){
    const w=vertical?21:60, h=vertical?56:23
    shadow(x,y,w,h,4)
    block(parts,x,y,w,h,11,32,resistor?0x263349:0xe89b48,3)
    for(const s of [-1,1]){
      const dx=vertical?0:25*s,dy=vertical?23*s:0
      block(tin,x+dx,y+dy,vertical?23:13,vertical?12:25,11,33,silver,2)
      flat(gold,rect(x+dx,y+dy,vertical?24:19,vertical?18:26),14,cu)
    }
    if(resistor){
      for(const d of [-6,0,6]) flat(parts,rect(x+d,y,2.3,9),32.5,print)
    }
  }

  function controller(){
    shadow(0,0,246,246,24)
    block(parts,0,0,246,246,11,48,graphite,6,15)
    // Gold edge seal, blue carrier and the exposed silicon die.
    block(gold,0,0,166,166,48,54,cu,2,9)
    block(glass,0,0,150,150,54,59,0x17335c,2,6)
    const dies=side==='L'?[0x208bc2,0x4266ba,0x2ba5b6]:[0x6553af,0x487bb6,0x498dd5]
    for(let y=0;y<4;y++) for(let x=0;x<4;x++){
      const u=(x-1.5)*33,v=(y-1.5)*33
      flat(glass,rect(u,v,30,30),60,dies[(2*x+y+Math.floor(x/2))%3])
      for(let k=0;k<3;k++){
        flat(glass,rect(u-7+k*6,v+2,2.5,19),60.5,0x96c0dd)
      }
    }
    flat(parts,circle(-96,96,9,12),48.6,0x0c1420)
    flat(gold,circle(-96,96,5,12),49,flash)
    // Gold bond wires arch between the exposed die and the carrier. Every
    // wire is folded into two faces so it glints when a half swings open.
    for(q=0;q<4;q++) for(const u of [-50,-30,-10,10,30,50]){
      const x=u*1.32
      flat(gold,rect(x,106,9,12),49,cu)
      const wire:XYZ[]=[[x,106,49],[x,95,59],[u,81,64],[u,71,59]]
      const profile=wire.map(([a,b,z])=>[
        xyz([a-1.6,b],z),xyz([a,b],z+.8),xyz([a+1.6,b],z)])
      for(let j=1;j<profile.length;j++) for(let k=0;k<2;k++){
        const a=profile[j-1],b=profile[j]
        gold.face([a[k],b[k],b[k+1],a[k+1]],k===0?flash:cu)
      }
    }
  }

  function peripheral(){
    shadow(0,305,145,90,16)
    block(parts,0,305,145,90,11,43,0x242938,5,9)
    for(const u of [-54,-18,18,54]){
      lead(u,263,-1,15,36)
      lead(u,347,1,15,36)
      const end=Math.abs(u)>30?403:429
      trace([[u,377],[u,end]],5,true)
    }
    // Pin one, two laser-etched fields and a silkscreen orientation triangle.
    flat(parts,circle(-53,326,6,9),44,0x101521)
    for(const [x,y,l] of [[-11,314,28],[22,314,26],[-18,299,14],[14,299,42]]){
      flat(parts,rect(x,y,l,4),44,0x8fa7af)
    }
    flat(parts,[[-94,336],[-94,320],[-80,328]],13,print)
  }

  function capacitor(x:number,y:number){
    const ring=(r:number)=>circle(x,y,r,20)
    shadow(x,y,87,87,7)
    block(parts,x,y,87,87,11,21,graphite,2,11)
    band(glass,ring(41),21,ring(41),52,0x161e30,0x416180)
    band(tin,ring(41),52,ring(37),59,0x829aaa,silver)
    flat(tin,ring(37),59,silver)
    flat(parts,rect(x,y,5,62),60,0x4d6071)
    flat(parts,rect(x+23,y,5,34),60,0x8197a3)
    for(const [w,h] of [[15,3],[3,15]]) flat(parts,rect(x,y+57,w,h),13,print)
  }

  function indicator(x:number,y:number,i:number){
    shadow(x,y,45,64,6)
    block(parts,x,y,45,64,11,21,0xd6dbc9,2,6)
    for(const t of [-1,1]) block(tin,x,y+t*29,42,10,11,23,silver,1)
    block(parts,x,y,37,39,21,30,[0x0d6e65,0x8d211a,0x9b611b][i],2,6)
    block(lights[i],x,y,35,37,30,37,0xfff5d9,3,5)
    flat(parts,rect(x,y+41,40,4),13,print)
  }

  controller()
  for(let sector=0;sector<4;sector++){
    q=(sector+(side==='R'?1:0))%4
    drill(301,301,true)
    // Parallel fan-out from all 32 pins. The pin spacing increases as
    // the outer traces turn toward the test pads on the circular perimeter.
    for(const s of [-1,1]){
      for(let lane=0;lane<4;lane++){
        const x=s*(13+26*lane)
        lead(x,119,1,13,50)
        const u=lane===0?18:lane===1?54:lane===2?97:127
        const start=lane<2?196:184
        const path:XY[]=[[x,163],[x,start],[s*u,start+u-Math.abs(x)]]
        if(lane<2){
          path.push([s*u,sector%2===0?231:246])
        }else{
          const end=lane===2?132:168, height=lane===2?392:378
          const bend=lane===2?284:269
          path.push([s*u,bend],[s*end,bend+end-u],[s*end,height])
        }
        trace(path,lane===3?6:5,lane>=2)
      }
    }
    // A bypass capacitor and resistor bank in each corner.
    for(let i=0;i<3;i++){
      const v=163+i*37
      passive(202,v,false,i===(side==='L'?1:2))
      trace([[178,v],[154,v]],5,true)
      trace([[226,v],[246,v],[262,v+16]],5,true)
    }
    if(sector%2===0) peripheral()
    else {
      for(const u of [-54,-18,18,54]) passive(u,254,true,false)
      if(sector===1){
        for(const s of [-1,1]){
          trace([[s*18,277],[s*18,300],[s*37,319]])
          trace([[s*54,277],[s*54,305],[s*68,319]])
          capacitor(s*53,358)
        }
      }else{
        for(const s of [-1,1]){
          trace([[s*54,277],[s*54,313],[s*63,322],[s*63,341]])
          trace([[s*18,277],[s*18,298],[0,316]])
        }
        trace([[0,314],[0,340]])
        for(let i=0;i<3;i++){
          const u=(i-1)*63
          indicator(u,365,i)
          trace([[u,395],[u,425]],5,true)
        }
      }
    }
  }

  q=0
  // The disk and all the drill walls use the same contour vertices, including
  // the underside. This keeps the plated holes open from every viewing angle.
  const outer=circle(0,0,497,80), top=circle(0,0,491,80)
  const vec=([x,y]:XY)=>new T.Vector2(x,y)
  const faces=T.ShapeUtils.triangulateShape(top.map(vec),holes.map(h=>h.map(vec)))
  const points=top.concat(...holes)
  for(const [a,b,c] of faces){
    flat(board,[points[a],points[b],points[c]],10,ink)
    flat(board,[points[c],points[b],points[a]],0,0x10343d)
  }
  band(board,top,0,outer,3,0x102e34)
  band(gold,outer,3,outer,6,0xb16c2b,cu)
  band(board,outer,6,top,10,ink,0x389588)
  band(gold,circle(0,0,480,80),11,circle(0,0,475,80),11,cu,flash)
  // Short edge fingers stop before the screw bosses.
  for(let i=0;i<4;i++){
    q=i
    for(let k=-6;k<=6;k++){
      const a=k*.064
      const polar=(r:number,t:number):XY=>[Math.sin(t)*r,Math.cos(t)*r]
      flat(gold,[polar(449,a-.021),polar(449,a+.021),
        polar(467,a+.021),polar(467,a-.021)],11,cu)
    }
  }

  const meshes=[board,gold,tin,parts,glass,...lights].map(batch=>batch.build())
  group.add(...meshes)
  const leds=meshes.slice(-3)
  function update(seconds:number){
    leds.forEach((led,i)=>{
      const phase=(seconds+i*.24+(side==='R'?.36:0))%1.44
      led.visible=phase<.32 || (phase>=.46 && phase<.58)
    })
  }
  let disposed=false
  function dispose(){
    if(disposed) return
    disposed=true
    group.removeFromParent()
    for(const m of meshes){
      m.geometry.dispose()
      m.material.dispose()
    }
    group.clear()
  }
  return {group,update,dispose}
}
