import * as T from 'three'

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
  const geo=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),128)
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

export function dessert(){
  const g=new T.Group(),cream=surface(0xfff2d6,.73), glaze=surface(0xd51a26,.19)
  const base=spin(g,[[0,.001],[.061,.001],[.064,.003],[.065,.006],[.065,.052],[.064,.055],[.061,.057],[0,.057]],cream)
  const icing=draw(1024,512,c=>{
    c.fillStyle='#fff5dc';c.fillRect(0,0,1024,512)
    for(let j=0;j<1400;j++){
      c.fillStyle='rgba(177,111,79,'+Math.random()*.12+')'
      c.fillRect(Math.random()*1024,Math.random()*512,Math.random()*314,1+Math.random()*4)
    }
  })
  cream.map=icing;cream.bumpMap=icing;cream.bumpScale=.0008
  spin(g,[[.0651,.019],[.0655,.020],[.0652,.023]],surface(0xc34238,.42))
  spin(g,[[.065,.046],[.0656,.048],[.0655,.052],[.065,.056],[.063,.058],[.058,.0585],[0,.0585]],glaze)
  const seed=surface(0xf5b64d,.58)
  const seeds=new T.InstancedMesh(new T.SphereGeometry(1,6,4),seed,9*54)
  let n=0
  const dollop=new T.SphereGeometry(1,48,22),pos=dollop.attributes.position
  for(let j=0;j<pos.count;j++){
    const y=pos.getY(j),x=pos.getX(j),z=pos.getZ(j)
    const factor=(1+.19*Math.sin(8*Math.atan2(z,x)-y*3))*(.89-.49*y)
    pos.setXYZ(j,x*factor+y*y*.22,y,z*factor)
  }
  dollop.computeVertexNormals()
  const berry=new T.SphereGeometry(1,36,24),p=berry.attributes.position
  for(let j=0;j<p.count;j++){
    const y=p.getY(j),r=1-.24*y
    p.setXYZ(j,p.getX(j)*r,y,p.getZ(j)*r)
  }
  berry.computeVertexNormals()
  const pulp=surface(0xdf1321,.29)
  for(let i=0;i<9;i++){
    const a=i*tau/9+.14
    const swirl=add(g,dollop,cream,Math.sin(a)*.051,.065,Math.cos(a)*.051)
    swirl.scale.set(.014,.014,.014);swirl.rotation.y=a
    const pivot=new T.Group();pivot.position.set(Math.sin(a+.35)*.048,.070,Math.cos(a+.35)*.048)
    pivot.rotation.order='YXZ';pivot.rotation.set(.4,a+.35,0);g.add(pivot);pivot.updateMatrix()
    add(pivot,berry,pulp).scale.set(.011,.016,.011)
    for(let j=0;j<54;j++){
      const h=-.84+(j+.5)/54*1.79,b=2.4*j,r=.011*Math.sqrt(1-h*h)*(1-.24*h)
      const m=new T.Object3D()
      m.position.set(r*Math.sin(b),h*.016,r*Math.cos(b));m.rotation.set(0,b,0)
      m.scale.set(.00034,.00066,.00031);m.updateMatrix()
      seeds.setMatrixAt(n++,m.matrix.premultiply(pivot.matrix))
    }
  }
  g.add(seeds)
  for(let j=0;j<42;j++){
    const a=j*tau/42
    add(g,dollop,cream,.064*Math.sin(a),.0048,.064*Math.cos(a)).scale.set(.0054,.0055,.0054)
  }
  const chocolate=surface(0x3a1911,.37)
  for(let j=0;j<4;j++){
    const curl=add(g,new T.TorusGeometry(.012,.0011,8,32,4.8),chocolate,.012*Math.sin(j*2),.064,.012*Math.cos(j*2))
    curl.rotation.set(-.7,j,1)
  }
  return g
}
