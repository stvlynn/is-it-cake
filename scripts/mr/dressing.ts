import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'

// All dimensions inside this group are millimetres.
const {PI,sin,cos}=Math
const tau=PI*2
type Paint = number|string|T.Material
type Draw=(p:CanvasRenderingContext2D)=>void
function texture(w:number,h:number,draw:Draw){
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  draw(c.getContext('2d')!)
  const t=new T.CanvasTexture(c)
  t.colorSpace=T.SRGBColorSpace
  t.anisotropy=4
  return t
}
function material(color:number|string,roughness=.55,metalness=0,map:T.Texture|null=null){
  return new T.MeshStandardMaterial({color,map,roughness,metalness})
}
function place(parent:T.Object3D,name:string,x:number,y:number,z:number,yaw=0){
  const g=new T.Group()
  g.name=name; g.position.set(x,y,z); g.rotation.y=yaw
  parent.add(g)
  return g
}
function mesh(g:T.Object3D,geometry:T.BufferGeometry,m:Paint,x=0,y=0,z=0){
  const body=new T.Mesh(geometry,m instanceof T.Material?m:material(m))
  body.position.set(x,y,z)
  body.castShadow=true; body.receiveShadow=true
  g.add(body)
  return body
}
function box(g:T.Object3D,x:number,y:number,z:number,w:number,h:number,d:number,r:number,m:Paint){
  return mesh(g,new RoundedBoxGeometry(w,h,d,2,r),m,x,y,z)
}
function lathe(g:T.Object3D,path:[number,number][],m:Paint,n=48){
  return mesh(g,new T.LatheGeometry(path.map(([x,y])=>new T.Vector2(x,y)),n),m)
}
function plane(g:T.Object3D,x:number,y:number,z:number,w:number,d:number,map:T.Texture,front=false){
  const body=mesh(g,new T.PlaneGeometry(w,d),material(0xffffff,.76,0,map),x,y,z)
  if(!front) body.rotation.x=-PI/2
  body.castShadow=false
  return body
}
const brass=material(0xd4a060,.26,.72)
const dark=material(0x282728,.43,.17)
const steel=material(0xa5a49e,.27,.76)

export function dress(scene:T.Scene):void{
  const set=place(scene,'Studio props',0,0,0)
  set.scale.setScalar(.001)
  let seed=6147
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  function grain(p:CanvasRenderingContext2D,density=.12){
    const {width:w,height:h}=p.canvas
    const src=p.getImageData(0,0,w,h),data=src.data
    for(let i=0;i<data.length;i+=4){
      const v=(rand()-.5)*255*density
      for(let c=0;c<3;c++) data[i+c]+=v
    }
    p.putImageData(src,0,0)
  }
  const penumbra=texture(128,128,p=>{
    const grad=p.createRadialGradient(64,64,1,64,64,64)
    grad.addColorStop(0,'#150e0ac0');grad.addColorStop(.55,'#220f0872')
    grad.addColorStop(1,'#210b0600')
    p.fillStyle=grad;p.fillRect(0,0,128,128)
  })
  function contact(g:T.Object3D,w:number,d:number,x=0,z=0){
    const shadow=mesh(g,new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({
      map:penumbra,transparent:true,depthWrite:false,opacity:.68}),x,.35,z)
    shadow.rotation.x=-PI/2
    shadow.castShadow=shadow.receiveShadow=false
  }

  // Speckled stoneware, unglazed foot, kaolin slip and a rolled lip.
  const plant=place(set,'Prayer plant',-342,0,-361)
  contact(plant,184,186)
  const glaze=texture(1024,384,p=>{
    p.fillStyle='#d6c6a9';p.fillRect(0,0,1024,384)
    for(let i=0;i<1024;i+=2){
      p.fillStyle='rgba(95,61,32,'+(.02*(1+cos(i*tau*42/1024)))+')'
      p.fillRect(i,0,2,384)
    }
    for(let i=0;i<3100;i++){
      p.fillStyle=rand()>.3?'#673e2255':'#fffcdf99'
      p.beginPath();p.arc(rand()*1024,rand()*384,.2+rand()**3*2.15,0,tau);p.fill()
    }
    grain(p,.09)
  })
  const pot=material(0xfffcf5,.39,0,glaze)
  pot.bumpMap=glaze;pot.bumpScale=.16
  lathe(plant,[[0,0],[46,0],[48,3],[49,14],[0,14]],0xb57a4d)
  lathe(plant,[[45,8],[49,9],[52,13],[55,22],[60,82],[61,92],[60,96],[57,97],[55,95],[54,89],[52,73]],pot,64)
  lathe(plant,[[54,87],[42,88],[0,90]],0x38291e)
  const pebbles=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),material(0x59402e),120)
  const rock=new T.Object3D()
  for(let i=0;i<pebbles.count;i++){
    const a=rand()*tau,r=52*Math.sqrt(rand())
    rock.position.set(r*cos(a),89-r*.036,r*sin(a))
    rock.rotation.set(rand(),rand(),rand())
    rock.scale.set(2+rand()*3,1+rand(),1+rand()*2);rock.updateMatrix()
    pebbles.setMatrixAt(i,rock.matrix)
    pebbles.setColorAt(i,new T.Color().setScalar(.53+rand()*1.65))
  }
  pebbles.castShadow=pebbles.receiveShadow=true
  plant.add(pebbles)
  const foliage=texture(256,512,p=>{
    const base=p.createLinearGradient(0,0,256,0)
    for(const [t,c] of [[0,'#26402a'],[.33,'#739543'],[.5,'#95b654'],[.55,'#6b933c'],[1,'#274b2a']] as const)base.addColorStop(t,c)
    p.fillStyle=base;p.fillRect(0,0,256,512)
    for(const side of [-1,1]) for(let j=0;j<18;j++){
      const y=34*j
      p.beginPath();p.moveTo(128,y)
      p.bezierCurveTo(128+72*side,y-8,128+104*side,y-51,128+117*side,y-83)
      p.quadraticCurveTo(128+53*side,y+7,128,y+12)
      p.fillStyle='#17463199';p.fill()
      p.strokeStyle='#a6c37077';p.lineWidth=1.4;p.stroke()
    }
    p.fillStyle='#c4cd77';p.fillRect(126,0,3,512);grain(p,.07)
  })
  const stem=material(0x648138,.64)
  for(let i=0;i<19;i++){
    const a=i*2.39996,level=i/19
    const angle=a+.25*rand(), height=130+137*level+rand()*18
    const length=106-55*level**3+rand()*5, root=18+10*rand()
    const center=(r:number,y:number)=>new T.Vector3(r*cos(angle),y,r*sin(angle))
    const start=center(root,102+level*51)
    const path=new T.QuadraticBezierCurve3(center(root*.32,87),center(root*.42,119+level*30),start)
    mesh(plant,new T.TubeGeometry(path,6,1.15,5,false),stem)
    const geom=new T.PlaneGeometry(1,1,8,16)
    const pos=geom.attributes.position
    const bank=(rand()-.5)*1.2, size=24+rand()*12
    for(let j=0;j<pos.count;j++){
      const t=geom.attributes.uv.getY(j), u=geom.attributes.uv.getX(j)*2-1
      const envelope=.009+sin(t*PI)**.73*(1.14-.37*t)
      const radius=root+(length-root)*t+sin(t*PI)*6
      const tilt=bank+.32*sin(t*3.9)
      const w=size*u*envelope
      const y=start.y*(1-t)+height*t+sin(t*PI)*(51-level*17)+sin(tilt)*w-8*Math.abs(u)*envelope
      pos.setXYZ(j,radius*cos(angle)-w*cos(tilt)*sin(angle),y,radius*sin(angle)+w*cos(tilt)*cos(angle))
    }
    geom.computeVertexNormals()
    const leaf=material(new T.Color().setScalar(.57+rand()*.61).getHex(),.38,0,foliage)
    leaf.side=T.DoubleSide
    mesh(plant,geom,leaf)
  }

  // Three offset, cloth-bound art monographs, with paper grain, spine printing
  // and an original abstract cover. The long edge faces the seated viewer.
  const books=place(set,'Monographs',341,0,-360)
  contact(books,318,226)
  const paper=texture(512,128,p=>{
    p.fillStyle='#e4d8bd';p.fillRect(0,0,512,128)
    for(let i=0;i<120;i++){
      p.fillStyle=rand()>.3?'#77503b24':'#fff8e54d'
      p.fillRect(0,rand()*128,512,rand()*1.65)
    }
    grain(p,.055)
  })
  let offset=0
  const bind=(w:number,d:number,h:number,shift:number,angle:number,title:string,cloth:string,letter:string)=>{
    const book=place(books,title,shift,offset,0,angle)
    for(const y of [1.6,h-1.6])box(book,0,y,0,w,3.2,d,1.3,cloth)
    box(book,0,h/2,-1,w-6,h-6.2,d-6,1,material(0xffffff,.81,0,paper))
    box(book,0,h/2,d/2-3,w,h,6,2.6,cloth)
    plane(book,0,h/2,d/2+.08,w-6,h-5,texture(1024,96,p=>{
      p.fillStyle=cloth;p.fillRect(0,0,1024,96)
      p.fillStyle=letter;p.font='600 48px Helvetica,Arial';p.fillText(title,96,65)
      p.font='600 29px Helvetica,Arial';p.fillText('N°  0'+(books.children.length-1),888,58)
      for(let i=0;i<4;i++)p.fillRect(24+i*9,22,6,52)
      grain(p,.08)
    }),true)
    offset+=h
    return book
  }
  bind(276,178,30,-4,-.089,'FORM  /  SPACE','#203435','#e5c58d')
  bind(262,173,22,5,.034,'The Quiet House','#a74e34','#ffebc7')
  const top=bind(243,162,27,-7,-.12,'ATELIER','#e6d7b8','#16251d')
  plane(top,0,27.12,0,239,157,texture(1024,672,p=>{
    p.fillStyle='#e6d7b8';p.fillRect(0,0,1024,672)
    p.fillStyle='#171e1a';p.font='bold 142px Helvetica,Arial';p.fillText('ATELIER',35,155)
    p.font='bold 22px Helvetica,Arial';p.fillText('THE OBJECT SERIES     /     03',46,213)
    p.fillStyle='#b84028';p.beginPath();p.arc(797,310,150,0,tau);p.fill()
    p.strokeStyle='#153e3a';p.lineWidth=13
    for(let i=0;i<15;i++){
      p.beginPath();p.arc(441,786,244+15*i,PI,2*PI);p.stroke()
    }
    grain(p,.11)
  }))

  // A dotted sketchpad showing pencil studies of a ceramic pitcher.
  const notes=place(set,'Notebook and fountain pen',-524,0,-45,.24)
  contact(notes,194,232)
  box(notes,0,3,0,164,6,206,2.6,0x66402c)
  box(notes,0,10,0,159,10,201,1.3,material(0xffffff,.87,0,paper))
  const ribbon=new T.BufferGeometry()
  const drape=[[-28,9,99],[-28,8,103],[-29,3,106],[-30,.5,110],[-35,.4,128]]
  ribbon.setAttribute('position',new T.Float32BufferAttribute(
    drape.flatMap(([x,y,z])=>[x-4,y,z,x+4,y,z+1]),3))
  ribbon.setIndex([0,2,1,1,2,3,2,4,3,3,4,5,4,6,5,5,6,7,6,8,7,7,8,9])
  ribbon.computeVertexNormals()
  mesh(notes,ribbon,0xa14332)
  plane(notes,0,15.1,0,157,199,texture(628,796,p=>{
    p.fillStyle='#f1e8cf';p.fillRect(0,0,628,796)
    p.fillStyle='#77746c8b'
    for(let i=29;i<610;i+=20)for(let j=22;j<788;j+=20)p.fillRect(i,j,2,2)
    p.font='italic 29px Georgia';p.fillStyle='#5c584d';p.fillText('Studies     /     04',58,126)
    p.font='italic 20px Georgia';p.fillText('porcelain  /  h. 185',62,660)
    p.strokeStyle='#59564b';p.lineWidth=1.9
    for(let i=0;i<3;i++){
      p.save();p.translate(rand()*4,rand()*6)
      p.beginPath();p.ellipse(272,244,97,23,0,0,tau)
      p.moveTo(175,244);p.bezierCurveTo(176,314,74,514,190,544)
      p.quadraticCurveTo(266,581,364,544);p.bezierCurveTo(431,508,368,302,369,244)
      p.moveTo(381,330);p.bezierCurveTo(519,277,502,465,402,496)
      p.moveTo(388,350);p.bezierCurveTo(474,310,482,441,406,469);p.stroke()
      p.restore()
    }
    p.lineWidth=1
    for(let i=0;i<43;i++){p.beginPath();p.moveTo(317+i,534-i*2);p.lineTo(370+i*.5,493-i*3);p.stroke()}
    p.beginPath();p.moveTo(66,568);p.lineTo(529,562);p.moveTo(269,161);p.lineTo(266,605);p.stroke()
    grain(p,.07)
  }))
  box(notes,-45,15.9,-94,32,7,15,1.3,dark)
  for(const side of [-1,1]){
    const wire=[[-11,0],[-8,4],[-8,20],[0,24],[8,20],[8,4],[11,0]].map(([x,z])=>new T.Vector3(x-45,19.9,-92+z*side))
    mesh(notes,new T.TubeGeometry(new T.CatmullRomCurve3(wire),20,.69,6),steel)
  }
  const pen=place(notes,'Lacquer pen',39,20.6,0,-.24)
  pen.rotation.order='YXZ';pen.rotation.x=PI/2
  lathe(pen,[[0,-67],[4.8,-66],[5.3,-61],[5.3,11],[4.4,14],[4.6,59],[4,65],[0,67]],material(0x132927,.22),20)
  for(const y of [-61,5,10,62])lathe(pen,[[4.8,y],[5.45,y+.4],[5.45,y+2],[4.7,y+2.3]],brass,20)
  box(pen,0,-36,-6,3.2,48,1.6,.6,brass)

  // Fold-flat circumaural headphones with stitched headband, a woven grille,
  // annular cushions and machined metal hinge rings.
  const phones=place(set,'Studio headphones',551,0,-64,-.23)
  contact(phones,230,177,0,30)
  const leather=material(0x302a27,.69)
  const grille=texture(384,384,p=>{
    p.fillStyle='#312f31';p.fillRect(0,0,384,384)
    for(let i=0;i<48;i++)for(let j=0;j<48;j++){
      const x=8*i+4*(j%2),y=8*j
      p.fillStyle='#5c5753';p.beginPath();p.arc(x,y+1,2.9,0,tau);p.fill()
      p.fillStyle='#151417';p.beginPath();p.arc(x,y,2.8,0,tau);p.fill()
    }
    grain(p,.18)
  })
  function arc(r:number,y:number,m:Paint,thickness:number,start:number){
    const pts=Array.from({length:39},(_,i)=>{
      const t=start+i*(PI-2*start)/38
      return new T.Vector3(r*cos(t),y,18-r*1.24*sin(t))
    })
    mesh(phones,new T.TubeGeometry(new T.CatmullRomCurve3(pts),48,thickness,8),m)
  }
  for(const y of [16,34])arc(102,y,steel,3.3,.07)
  arc(103,25,leather,14,.39)
  arc(115,25,material(0x1e1e1f,.32),3.3,.41)
  arc(114,19,brass,.7,.43)
  const stitches=new T.InstancedMesh(new T.BoxGeometry(3.2,.42,.76),material(0xab8361,.76),56)
  const stitch=new T.Object3D()
  for(let i=0;i<stitches.count;i++){
    const a=.47+(PI-.94)*i/(stitches.count-1)
    stitch.position.set(103*cos(a),39,18-103*1.24*sin(a))
    stitch.rotation.y=Math.atan2(1.24*cos(a),-sin(a))
    stitch.updateMatrix()
    stitches.setMatrixAt(i,stitch.matrix)
  }
  stitches.castShadow=stitches.receiveShadow=true
  phones.add(stitches)
  for(const s of [-1,1]){
    const ferrule=place(phones,'Slider',s*103*cos(.39),25,18-103*1.24*sin(.39))
    ferrule.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),
      new T.Vector3(-s*sin(.39),0,-1.24*cos(.39)).normalize())
    lathe(ferrule,[[0,-8],[12,-8],[15,-5],[15,7],[14,8],[0,8]],dark,28)
    lathe(ferrule,[[15,-2],[15.4,-2],[15.4,2],[15,2]],brass,28)
    const cup=place(phones,'Driver',s*54,0,37)
    cup.scale.z=1.12
    box(cup,s*46,24,-13,14,28,30,4.6,dark)
    lathe(cup,[[25,0],[38,0],[44,3],[46,9],[45,17],[39,21],[26,19],[22,11],[25,0]],leather)
    lathe(cup,[[0,18],[40,18],[44,21],[44,32],[39,39],[35,42],[31,44],[0,44]],dark)
    lathe(cup,[[43,27],[44.7,28],[44.7,31],[43,32]],steel)
    lathe(cup,[[36,41],[37,42],[36,45],[32,46],[31,43]],brass)
    const cap=mesh(cup,new T.CircleGeometry(32,48),material(0xffffff,.63,.3,grille),0,44.6,0)
    cap.rotation.x=-PI/2
    lathe(cup,[[0,45],[9,45],[10,46],[9,47],[0,47]],steel,24)
    const mark=plane(cup,0,47.12,0,11,11,texture(64,64,p=>{
      p.fillStyle='#252528';p.font='bold 50px Arial';p.fillText(s>0?'R':'L',14,51)
    }))
    mark.material.alphaTest=.45
  }
}
