import * as T from 'three'
import {garnish} from './piping.ts'
export {berryProfile} from './piping.ts'

const tau=2*Math.PI
function draw(w:number,h:number,paint:(c:CanvasRenderingContext2D)=>void){
  const sheet=document.createElement('canvas')
  sheet.width=w;sheet.height=h
  paint(sheet.getContext('2d')!)
  const texture=new T.CanvasTexture(sheet)
  texture.colorSpace=T.SRGBColorSpace
  texture.anisotropy=8
  return texture
}
function add(parent:T.Object3D, geo:T.BufferGeometry, material:T.Material,x=0,y=0,z=0){
  const mesh=new T.Mesh(geo,material)
  mesh.castShadow=mesh.receiveShadow=true
  mesh.position.set(x,y,z);parent.add(mesh)
  return mesh
}
const surface=(color:number,roughness=.5,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness})
function spin(g:T.Group, profile:number[][], mat:T.Material){
  const rows:T.Vector2[]=[],v:number[]=[]
  for(let j=1;j<profile.length;j++){
    const [r0,y0]=profile[j-1],[r1,y1]=profile[j]
    const count=Math.max(1,Math.ceil(Math.abs(y1-y0)/.002))
    for(let k=0;k<count;k++){
      const t=k/count
      rows.push(new T.Vector2(r0+(r1-r0)*t,y0+(y1-y0)*t))
      v.push((j-1+t)/(profile.length-1))
    }
  }
  const end=profile[profile.length-1]
  rows.push(new T.Vector2(end[0],end[1]));v.push(1)
  const geo=new T.LatheGeometry(rows,128)
  for(let i=0;i<geo.attributes.uv.count;i++)geo.attributes.uv.setY(i,v[i%v.length])
  return add(g,geo,mat)
}
function ring(g:T.Group,r:number,t:number,h:number,m:T.Material){
  const mesh=add(g,new T.TorusGeometry(r,t,10,96),m,0,h)
  mesh.rotation.x=Math.PI/2;return mesh
}

export function soda(){
  const g=new T.Group()
  const alu=surface(0xf1f2f5,.24,.88),dark=surface(0x737277,.42,.84)
  const print=draw(2048,1152,c=>{
    c.fillStyle='#ca261c'; c.fillRect(0,0,2048,1152)
    const grad=c.createLinearGradient(0,0,0,1152)
    grad.addColorStop(0,'#ab0716');grad.addColorStop(.4,'#e22a20');grad.addColorStop(.96,'#b31218')
    c.fillStyle=grad;c.fillRect(0,0,2048,1152)
    for(const x of [0,1024,2048]){
      c.save(); c.translate(x,574);c.rotate(-.19)
      c.fillStyle='#ff882d';c.beginPath();c.arc(0,80,270,0,tau);c.fill()
      c.lineWidth=7;c.strokeStyle='#ffd491'
      for(let i=0;i<21;i++){c.beginPath();c.arc(0,80,10+12*i,0,tau);c.stroke()}
      c.textAlign='center';c.fillStyle='#fff2d9'
      c.font='bold 42px Arial';c.fillText('S U N D A Y',12,-292)
      c.font='italic 900 312px Georgia';c.lineWidth=25;c.strokeStyle='#ca2015';c.strokeText('Sola',-7,112)
      c.fillText('Sola',-7,112)
      c.font='bold 40px Arial';c.fillText('BLOOD ORANGE',0,421)
      c.font='26px Arial';c.fillText('SPARKLING   •   330 mL',0,470)
      c.restore()
    }
    c.fillStyle='#ffe3ca'
    for(let j=0;j<116;j++)c.fillRect(419+j*1.6,677,1+Math.random()*1.2,182)
    for(let j=0;j<10;j++)c.fillRect(432,150+32*j,120+Math.random()*60,6)
  })
  const enamel=new T.MeshStandardMaterial({map:print,roughness:.28,metalness:.26})
  const profile=[[.027,.005],[.029,.006],[.032,.009],[.033,.012],[.033,.107],[.0329,.109],[.032,.110],[.029,.114],[.027,.115],[.0265,.117]]
  const body=spin(g,profile,enamel)
  const uv=body.geometry.attributes.uv
  for(let i=0;i<uv.count;i++)uv.setY(i,(body.geometry.attributes.position.getY(i)-.005)/.112)
  body.rotation.y=Math.PI+.12
  spin(g,[[0,.001],[.024,.001],[.025,0],[.026,0],[.027,.005]],alu)
  ring(g,.0258,.00145,.0017,alu)
  ring(g,.026,.00155,.118,alu)
  ring(g,.024,.00062,.117,dark)
  spin(g,[[.0265,.117],[.025,.117],[.022,.1155],[0,.1155]],alu)
  ring(g,.021,.00055,.1159,alu)
  const score=ring(g,.0077,.00046,.1158,dark);score.scale.x=1.25;score.position.z=.0103
  const tab=ring(g,.0064,.00155,.1174,alu)
  tab.scale.y=1.39;tab.position.z=-.0068
  add(g,new T.CylinderGeometry(.006,.006,.001,28),alu,0,.1176,.003).scale.z=.75
  add(g,new T.CylinderGeometry(.002,.002,.001,28),dark,0,.1184,0)
  const drop=new T.InstancedMesh(new T.SphereGeometry(1,7,6),surface(0xc76046,.10,.38),195)
  const d=new T.Object3D()
  for(let i=0;i<drop.count;i++){
    const a=Math.random()*tau,s=.00014+.00061*Math.random()**3
    d.position.set(.03295*Math.sin(a),.013+Math.random()*.093,.03295*Math.cos(a))
    d.rotation.y=a; d.scale.set(s,s*1.17,s*.58); d.updateMatrix();drop.setMatrixAt(i,d.matrix)
  }
  g.add(drop);return g
}

/** Outer contour for the matching cut face. Bottom and top close horizontally. */
export function dessertProfile():[number,number][]{
  return [[0,.065],[.053,.065],[.054,.0654],[.056,.0652],[.0574,.0645],[.058,.063]]
}

export function dessert(){
  const g=new T.Group()
  let seed=83257
  const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
  // The cake rests on its full, flat base. Keep its normals separate from
  // the walls so lighting does not imply a roll under the edge.
  const vanilla=surface(0xfff4de,.66)
  add(g,new T.CircleGeometry(.065,144),vanilla).rotation.x=Math.PI/2
  const frosting=draw(2048,512,c=>{
    const grad=c.createLinearGradient(0,0,0,512)
    grad.addColorStop(0,'#ffe9cd');grad.addColorStop(.16,'#fff6e6')
    grad.addColorStop(.67,'#f8efdc');grad.addColorStop(.97,'#efd6ad');grad.addColorStop(1,'#c19563')
    c.fillStyle=grad;c.fillRect(0,0,2048,512)
    for(let j=0;j<930;j++){
      const x=random()*2048,y=random()*512,w=25+random()*595
      c.strokeStyle=j%2?'rgba(154,95,63,.066)':'rgba(255,255,253,.4)'
      c.lineWidth=random()**3*8+.55
      c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+w*.6,y+random()*11-6,x+w,y+random()*14-7);c.stroke()
    }
    for(let i=0;i<14000;i++){
      const u=random()*2048,v=random()*512
      c.fillStyle=i%2?'#99553323':'#ffffffa2'
      c.beginPath();c.ellipse(u,v,.6+random()**5*5,.42+random()**4*1.4,0,0,tau);c.fill()
    }
    for(let i=0;i<220;i++){
      const x=random()*2048,y=494-random()**3*115
      c.fillStyle=['#c081465c','#a2552256','#ffe6918f'][i%3]
      c.fillRect(x,y,random()*14,random()*19)
    }
  })
  const wall=new T.MeshStandardMaterial({map:frosting,bumpMap:frosting,bumpScale:.00013,roughness:.68})
  spin(g,[[.065,0],[.065,.053]],wall)
  const glaze=new T.MeshPhysicalMaterial({color:0xa30918,roughness:.26,clearcoat:.28,clearcoatRoughness:.16})
  spin(g,dessertProfile().slice(1).map(([y,r])=>[r,y]),glaze)
  const coulis=draw(768,768,c=>{
    c.fillStyle='#9c0716';c.fillRect(0,0,768,768)
    for(let i=0;i<360;i++){
      c.lineWidth=random()*6+.3;c.strokeStyle=i%2?'#ff59581a':'#78091622'
      const t=random()*tau
      c.beginPath();c.arc(375,379,random()*390,t,t+random()*1.6);c.stroke()
    }
    for(let i=0;i<2500;i++){
      const x=random()*768,y=random()*768
      c.fillStyle=i%2?'#ff854342':'#78141a45';c.beginPath();c.arc(x,y,random()**5*2+.25,0,tau);c.fill()
    }
    for(let i=0;i<12;i++){
      const a=i*tau/12,x=384+Math.sin(a)*291,y=384+Math.cos(a)*291
      const f=c.createRadialGradient(x,y,6,x,y,93)
      f.addColorStop(0,'#35050bca');f.addColorStop(.64,'#61061378');f.addColorStop(1,'#60031000')
      c.fillStyle=f;c.fillRect(x-95,y-95,190,190)
    }
  })
  const gel=new T.MeshPhysicalMaterial({map:coulis,bumpMap:coulis,bumpScale:.00009,roughness:.25,
    clearcoat:.24,clearcoatRoughness:.145})
  add(g,new T.CircleGeometry(.063,144),gel,0,.058).rotation.x=-Math.PI/2
  // Short irregular rivulets flow down onto the hand-smoothed buttercream.
  const drip=new T.LatheGeometry([new T.Vector2(.06501,.051),new T.Vector2(.06518,.052),
    new T.Vector2(.06529,.0526),new T.Vector2(.065,.053)],512)
  const p=drip.attributes.position
  for(let i=0;i<p.count;i++){
    const a=Math.atan2(p.getX(i),p.getZ(i))
    const f=Math.sin(a)**2
    const d=.0012+.0005*Math.sin(8*a)+(.003+.005*f)*(.5+.5*Math.sin(15*a+2*Math.cos(5*a)))**5
    const k=i%4
    if(k<3)p.setY(i,.053-d*[1,.95,.77][k])
  }
  drip.computeVertexNormals()
  add(g,drip,glaze)
  garnish(g,random)
  return g
}
