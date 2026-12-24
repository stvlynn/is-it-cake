import * as T from 'three'

/**
 * Skeleton movement. Dimensions below are thousandths of the dial diameter.
 * Nothing here needs a canvas, an environment texture or a custom shader.
 * Fixed parts batch by finish; every moving part has its own local spindle.
 */
type XY = [number,number]
type Stop = [radius:number,z:number,colour:number,light?:number]
const {sin,cos,atan2,PI}=Math
const TAU=PI*2, unit=.001
const gold=0xeca746, champagne=0xffdc87, honey=0x995027, copper=0xad5e36
const steel=0xb5c7d5, silver=0xedf5fc, slate=0x415469, gun=0x223142
const night=0x101723, deep=0x060b14, sapphire=0x224a91
const jewel=0xcc1540
const origin:XY=[0,0]
const paints=new Map<number,T.Color>()
const at=([x,y]:XY,r:number,a:number):XY=>[x+r*cos(a),y+r*sin(a)]

/** Triangle batch with linear vertex colours. Shading at recesses, on the
 * turned cuts and under the bridges is baked, including on mobile GLB viewers
 * without screen-space ambient occlusion. */
class Batch {
  private pos:number[]=[]
  private normals:number[]=[]
  private rgb:number[]=[]
  private index:number[]=[]

  private vertex(x:number,y:number,z:number,nx:number,ny:number,nz:number,paint:number,gain=1) {
    let c=paints.get(paint)
    if(!c){ c=new T.Color(paint); paints.set(paint,c) }
    this.pos.push(x*unit,y*unit,z*unit)
    this.normals.push(nx,ny,nz)
    this.rgb.push(Math.min(1,c.r*gain),Math.min(1,c.g*gain),Math.min(1,c.b*gain))
    return this.pos.length/3-1
  }

  // Sweep a radial profile. Traversing from the outer edge inwards gives a
  // front-facing annulus. Each bevel has its own normals and crisp light line.
  turn([cx,cy]:XY,profile:Stop[],segments=40) {
    for(let k=1;k<profile.length;k++){
      const [r,z,c,g=1]=profile[k-1],[r2,z2,c2,g2=1]=profile[k]
      const length=Math.hypot(r2-r,z2-z)
      const radial=(z2-z)/length,nz=(r-r2)/length
      const start=this.pos.length/3
      for(let i=0;i<segments;i++){
        const a=i*TAU/segments, x=cos(a),y=sin(a)
        const brush=.79+.21*cos(2*a-.58)+.10*cos(6*a+.16)+.05*sin(8*a)
        this.vertex(cx+x*r,cy+y*r,z,x*radial,y*radial,nz,c,g*brush)
        this.vertex(cx+x*r2,cy+y*r2,z2,x*radial,y*radial,nz,c2,g2*brush)
        const p=start+2*i,q=start+2*((i+1)%segments)
        if(r>0)this.index.push(p,q,q+1)
        if(r2>0)this.index.push(p,q+1,p+1)
      }
    }
  }

  // Flat inlay or engraved mark. Coordinates are centred around the local Z axis.
  mark([cx,cy]:XY,a:number,length:number,width:number,z:number,paint:number) {
    const dx=cos(a),dy=sin(a)
    const i=this.pos.length/3
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      this.vertex(cx+(dx*u*length-dy*v*width)/2,cy+(dy*u*length+dx*v*width)/2,
        z,0,0,1,paint)
    }
    this.index.push(i,i+1,i+2,i,i+2,i+3)
  }

  // A solid cut plate, including polished chamfers inside the openwork.
  plate(shape:T.Shape,z:number,top:number,bevel:number,paint:number) {
    const geom=new T.ExtrudeGeometry(shape,{depth:top-z-2*bevel,bevelThickness:bevel,
      bevelSize:bevel,bevelSegments:1,curveSegments:6,steps:1})
    const p=geom.attributes.position,n=geom.attributes.normal
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i),y=p.getY(i),nz=n.getZ(i),angle=atan2(y,x)
      const grain=.77+.27*cos(2*angle+.45)+.14*sin(5*angle)+.09*cos(8*angle-.27)
      const gain=nz>.99?grain:nz>.1?1.29:nz<-.1?.35:.48
      this.index.push(this.vertex(x,y,p.getZ(i)+z+bevel,n.getX(i),n.getY(i),nz,paint,gain))
    }
    geom.dispose()
  }

  mesh(name:string,metalness:number,roughness:number) {
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(this.pos,3))
    geo.setAttribute('normal',new T.Float32BufferAttribute(this.normals,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3))
    geo.setIndex(this.index)
    const mat=new T.MeshStandardMaterial({name:name+'Finish',vertexColors:true,metalness,roughness})
    const mesh=new T.Mesh(geo,mat)
    mesh.name=name
    return mesh
  }
}

function path(points:XY[]) {
  const result=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)))
  result.closePath()
  return result
}

function beam(a:XY,b:XY,r:number,s:number) {
  const angle=atan2(b[1]-a[1],b[0]-a[0])
  const pts:XY[]=[]
  for(let i=0;i<=8;i++)pts.push(at(a,r,angle+PI/2+PI*i/8))
  for(let i=0;i<=8;i++)pts.push(at(b,s,angle-PI/2+PI*i/8))
  return path(pts)
}

const teeth=[32,20,14]
const pitch=6.5 // Radius per tooth. Equal module across all three wheels.
const speed=.68
const pressure=20*PI/180

function gear(n:number,phase:number,brass:boolean) {
  const batch=new Batch()
  const step=TAU/n,r=n*pitch,base=r*cos(pressure),root=r-15.7,tip=r+10.4
  const paint=brass?gold:steel,glint=brass?champagne:silver,dark=brass?honey:slate
  // Involute flanks, sampled at the base, pitch and addendum. Leave backlash
  // and dedendum clearance for the top-edge bevel and the low-tooth pinion.
  function halfWidth(radius:number) {
    const a=Math.acos(Math.min(1,base/radius))
    return step*.214+Math.tan(pressure)-pressure-(Math.tan(a)-a)
  }
  const contour:XY[]=[]
  for(let i=0;i<n;i++) {
    const t=phase+i*step
    for(const sign of [-1,1]){
      const flank:[number,number][]=[[root,step*.323],[base,halfWidth(base)],
        [r,halfWidth(r)],[tip,halfWidth(tip)]]
      for(const [radius,angle] of sign<0?flank:flank.reverse()) {
        contour.push(at(origin,radius,t+sign*angle))
      }
    }
  }
  const disc=path(contour)
  const count=n>24?6:5
  const outer=root-12
  const hub=Math.max(.249*r,31)
  const sweep=TAU/count
  for(let i=0;i<count;i++) {
    const t=i*sweep+phase
    const window:XY[]=[]
    for(let j=0;j<=5;j++)window.push(at(origin,outer,t+sweep*(.044+.869*j/5)))
    window.push(at(origin,outer-5,t+sweep*.937))
    for(let j=0;j<=3;j++)window.push(at(origin,hub,t+sweep*(.88-.69*j/3)))
    window.push(at(origin,outer-5,t+sweep*.017))
    disc.holes.push(path(window))
  }
  disc.holes.push(path(Array.from({length:12},(_,i)=>at(origin,13,i*TAU/12))))
  batch.plate(disc,17,30,1.05,paint)
  // Recessed lines at the roots, alternating polished and engraved bands.
  const l=outer+6
  batch.turn(origin,[[l+3,30.1,dark],[l+1.5,30.25,glint],[l,30.1,dark]],n*2)
  batch.turn(origin,[[hub-3,30.1,dark],[hub-5,30.8,glint],[18,31.5,paint],[13,32,dark]],20)
  for(let j=0;j<count;j++){
    const a=j*sweep+phase
    const p=at(origin,hub+1,a+.073),q=at(origin,outer-2,a-.03)
    batch.mark([(p[0]+q[0])/2,(p[1]+q[1])/2],atan2(q[1]-p[1],q[0]-p[0]),
      Math.hypot(q[1]-p[1],q[0]-p[0]),2.4,30.3,glint)
  }
  return batch
}

function balance() {
  const b=new Batch()
  b.turn(origin,[[152,17,honey],[152,27,gold],[149,30,champagne],[138,30,gold],
    [136,28,honey],[136,17,copper],[152,17,honey]],56)
  for(let i=0;i<3;i++){
    const angle=.23+i*TAU/3
    b.plate(beam(at(origin,14,angle),at(origin,139,angle),8,5),19,27,1.2,champagne)
  }
  for(let i=0;i<12;i++){
    const a=i*TAU/12
    const p=at(origin,144,a)
    b.turn(p,[[6,30,honey],[5,33,champagne],[0,33,gold]],9)
    b.mark(p,a+.22,8,1.8,33.3,honey)
  }
  b.turn(origin,[[29,18,honey],[29,29,gold],[27,31,champagne],[4,31,gold]],24)
  return b
}

function stud(b:Batch,p:XY,r:number,z:number,angle:number) {
  b.turn(p,[[r*1.28,z,gun],[r*1.02,z+.45,deep],[r*.96,z+1.5,silver],
    [r*.84,z+3.8,sapphire],[0,z+3.8,0x497eba]],12)
  b.mark(p,angle,r*1.54,3.6,z+3.96,night)
}

function bearing(b:Batch,crystal:Batch,p:XY,r:number) {
  b.turn(p,[[r,43,honey],[r,47,gold],[r*.92,50,champagne],[r*.74,50,gold],
    [r*.71,49,honey],[r*.64,50,champagne],[r*.58,49,deep]],20)
  crystal.turn(p,[[r*.6,48,0x60051b],[r*.51,54,jewel],[r*.32,56,0xfa2956],
    [r*.19,56,0x800820],[0,55,silver]],14)
  crystal.turn(at(p,r*.36,2.16),[[r*.105,56,0xff88a2],[0,56.9,0xfff3e5]],8)
}

function windingBarrel(casework:Batch,bridges:Batch,p:XY){
  // Fixed barrel with a machined sunburst cover and coin-edge milling.
  casework.turn(p,[[82,16,night],[82,24,copper],[79,27,champagne],
    [73,27,gold],[71,24,honey],[66,24,champagne],[63,25,gold],
    [31,25,copper],[29,27,champagne],[20,27,honey],[0,27,night]],34)
  for(let i=0;i<48;i++){
    const a=i*TAU/48
    casework.mark(at(p,76,a),a,6,2.1,27.5,honey)
    if(i%2===0)casework.mark(at(p,46,a),a+.16,30,1.8,25.5,champagne)
  }
  stud(bridges,p,18,27.1,.85)
}

/** Both instances use identity rest rotations so a native player can set an
 * absolute angle on LTrain0..2 / RTrain0..2 without knowing the tooth phase. */
export function escapement(side:'L'|'R') {
  const group=new T.Group()
  group.name=side+'Drive'
  const sign=side==='L'?1:-1
  const point=(x:number,y:number):XY=>[x*sign,y]
  const centres:XY[]=[point(-155,88)]
  const phases:number[]=[sign*.058]
  for(let i=0;i<2;i++) {
    const angle=[.2,-1.2][i]
    const heading=sign===1?angle:PI-angle
    centres.push(at(centres[i],pitch*(teeth[i]+teeth[i+1]),heading))
    // At each line of centres, the sum of both tooth phases must be pi.
    // One crest then enters a valley, including when the train is mirrored.
    const toothPhase=teeth[i]*(heading-phases[i])
    phases.push((heading+PI-(PI-toothPhase)/teeth[i+1])%(TAU/teeth[i+1]))
  }
  const regulator=point(15,-255)
  const base=new Batch(), casework=new Batch(), bridges=new Batch(), rubies=new Batch()
  base.turn(origin,[[0,0,night],[495,0,night],[497,3,gun],[497,6,gun],
    [451,6,night],[0,6,0x182337]],72)
  casework.turn(origin,[[497,5,copper],[497,14,gold],[492,19,champagne],
    [485,19,gold],[481,17,honey],[453,17,gun],[449,20,champagne],
    [444,20,gold],[442,14,honey],[442,6,night]],76)
  for(let i=0;i<60;i++){
    const a=TAU*i/60
    casework.mark(at(origin,467,a),a,i%5?10:19,i%5?2.3:5.7,17.45,i%5?steel:champagne)
  }
  for(let i=0;i<4;i++){
    const p=i===3?regulator:centres[i]
    const r=i===3?154:teeth[i]*pitch+11
    const z=6.2+i*.12
    base.turn(p,[[r+10,z,0x182337],[r-4,z,deep],[r*.77,z,deep],[r*.62,z,0x34475c],
      [r*.35,z,gun],[r*.29,z,night],[0,z,deep]],28)
    casework.turn(p,[[r*.68,7.4,slate],[r*.68-2,7.6,night]],32)
    casework.turn(p,[[r*.47,7.4,copper],[r*.47-1.8,7.6,night]],24)
  }
  windingBarrel(casework,bridges,point(-254,-203))
  // Fixed, scalloped bridge feet and inset countersunk blued screws.
  const anchors=[point(-85,367),point(330,194),point(330,-184),point(-215,-316)]
  for(let i=0;i<4;i++){
    const p=i===3?regulator:centres[i]
    const foot=anchors[i],end=i===2?26:32
    bridges.turn(foot,[[42,7,night],[42,37,slate],[37,40,silver],[0,40,gun]],18)
    bridges.plate(beam(p,foot,end,34),36,44,2,steel)
    bridges.plate(beam(p,foot,end-7,27),44.1,46,0.68,gun)
    const angle=atan2(foot[1]-p[1],foot[0]-p[0])
    const length=Math.hypot(foot[0]-p[0],foot[1]-p[1])
    const middle=at(p,length/2,angle)
    for(const s of [-1,1]){
      bridges.mark(at(middle,12*s,angle+PI/2),angle,length-65,1.7,46.3,steel)
    }
    for(let j=-3;j<=3;j++){
      bridges.mark(at(middle,6*j,angle),angle+PI/2,j===0?15:8,2.2,46.5,j===0?champagne:steel)
    }
    stud(bridges,foot,17,46.2,.7+i*1.1)
    bearing(casework,rubies,p,i===2?21:26)
  }
  // Blued flat hairspring under the balance cock, with a fixed outer stud.
  const spring=(t:number)=>at(regulator,24+t*104,(sign===1?0:PI)+sign*(TAU*4.25*t-.65))
  for(let i=0;i<160;i++) {
    const p=spring(i/160),q=spring((i+1)/160)
    bridges.mark([(p[0]+q[0])/2,(p[1]+q[1])/2],atan2(q[1]-p[1],q[0]-p[0]),
      Math.hypot(p[0]-q[0],p[1]-q[1])+.55,3.4,34,0x81abd4)
  }
  // The regulator and spring stud sit above the balance, clear of the rim.
  const fork=point(126,-93)
  casework.plate(beam(spring(1),fork,9,23),35,40,1.1,gold)
  bridges.plate(beam(fork,point(113,-12),15,12),36,43,1.1,steel)
  stud(bridges,point(113,-12),9,43.2,.32)
  bearing(casework,rubies,fork,16)
  // Skeleton peripheral plates fill the unused arcs without obscuring the
  // drive. Arc coordinates stay inside the rehaut and below the train.
  for(const [from,to,inner] of [[1.84,3.92,378],[.25,1.68,342],[3.98,4.57,374],[-1.32,.14,364]]){
    const arc:XY[]=[]
    for(let i=0;i<=16;i++){
      const a=from+(to-from)*i/16
      arc.push(point(431*cos(a),431*sin(a)))
    }
    for(let i=16;i>=0;i--){
      const a=from+(to-from)*i/16
      const r=inner+7*cos(2*PI*i/16)
      arc.push(point(r*cos(a),r*sin(a)))
    }
    bridges.plate(path(arc),7,14.8,1.6,slate)
    for(const t of [.15,.84]){
      const a=from+(to-from)*t
      stud(bridges,point(405*cos(a),405*sin(a)),11,15.1,a)
    }
  }
  group.add(base.mesh(side+'Mainplate',.78,.47),casework.mesh(side+'Case',.67,.27),
    bridges.mesh(side+'Bridges',.59,.32),rubies.mesh(side+'Jewels',.15,.16))
  const train=teeth.map((n,i)=>{
    const wheel=gear(n,phases[i],i!==1).mesh(side+'Train'+i,.62,i===1?.24:.29)
    wheel.position.set(centres[i][0]*unit,centres[i][1]*unit,0)
    group.add(wheel)
    return wheel
  })
  const wheel=balance().mesh(side+'Balance',.68,.26)
  wheel.position.set(regulator[0]*unit,regulator[1]*unit,0)
  group.add(wheel)

  function update(seconds:number) {
    for(let i=0;i<3;i++)train[i].rotation.z=sign*(i===1?-1:1)*speed*teeth[0]/teeth[i]*seconds
    wheel.rotation.z=sign*.8*sin(TAU*2.5*seconds)
  }
  function dispose() {
    group.removeFromParent()
    for(const m of group.children) if(m instanceof T.Mesh){
      m.geometry.dispose()
      m.material.dispose()
    }
    group.clear()
  }
  return {group,update,dispose}
}
