import * as T from 'three'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'

export function studio(scene:T.Scene,renderer:T.WebGLRenderer){
  const pm=new T.PMREMGenerator(renderer)
  const room=new RoomEnvironment()
  scene.environment=pm.fromScene(room,0.032).texture
  scene.environmentIntensity=.31
  room.dispose()
  pm.dispose()
  const light=new T.DirectionalLight(0xfff4df,1.54)
  light.position.set(-.62,1.4,.55)
  light.castShadow=true
  light.shadow.mapSize.set(1024,1024)
  Object.assign(light.shadow.camera,{near:.05,far:3,left:-.78,right:.78,bottom:-.75,top:.75})
  light.shadow.normalBias=.00095;light.shadow.bias=-.00008;light.shadow.radius=5
  const rim=new T.DirectionalLight(0xfffaff,.58)
  rim.position.set(.4,1,-.8)
  scene.add(light,light.target,rim,new T.HemisphereLight(0xfffafa,0xffdec3,.66))
}

function painting(w:number,h:number,draw:(p:CanvasRenderingContext2D)=>void){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  const p=canvas.getContext('2d')!
  draw(p)
  const t=new T.CanvasTexture(canvas)
  t.colorSpace=T.SRGBColorSpace; t.anisotropy=4
  return t
}
function noise(seed:number){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
}

function maple(){
  const rand=noise(784)
  return painting(2048,1040,p=>{
    p.fillStyle='#edb477'; p.fillRect(0,0,2048,1040)
    for(let i=0;i<11;i++){
      p.fillStyle=i%2?'#ffdf9688':'#ffdf9660'
      p.fillRect(0,i*96,2050,96)
      p.fillStyle='#ac572626';p.fillRect(0,i*96,2050,2)
      for(let j=0;j<120;j++){
        const x=rand()*2300-400,y=i*96+rand()*96
        const w=rand()*750+45,h=rand()*5
        p.fillStyle=rand()<.4?'#a8552215':'#fff1c62b'
        p.beginPath()
        p.moveTo(x,y)
        p.bezierCurveTo(x+w*.5,y+h+2,x+w*.5,y+h-2,x+w,y)
        p.bezierCurveTo(x+w*.65,y-h,x+w*.17,y,x,y)
        p.fill()
      }
    }
    // The juice groove has a bevel highlight as well as a shadow.
    for(const [offset,color,thick] of [[4,'#fff2bc',14],[0,'#ba6a32',13],[-2,'#a35d30',6],[1,'#df9048',5]] as const){
      p.strokeStyle=color;p.lineWidth=thick
      p.beginPath();p.roundRect(56,56+offset,1936,928,92);p.stroke()
    }
    p.lineWidth=5;p.strokeStyle='#99512388';p.lineCap='round';p.lineJoin='round'
    p.translate(163,863)
    p.beginPath();p.moveTo(-38,21);p.lineTo(-38,-10);p.lineTo(5,-32);p.quadraticCurveTo(32,-27,38,-9);p.lineTo(38,21);p.closePath()
    p.moveTo(-38,-9);p.lineTo(38,-9);p.moveTo(-38,7);p.lineTo(38,7);p.stroke()
    p.beginPath();p.arc(9,-35,9,0,Math.PI*2);p.moveTo(9,-44);p.quadraticCurveTo(11,-54,24,-56);p.stroke()
  })
}

function slab(){
  const group=new T.Group(), sh=new T.Shape()
  const w=.397,z=.195,r=.046
  sh.moveTo(-w+r,-z);sh.lineTo(w-r,-z);sh.absarc(w-r,-z+r,r,-Math.PI/2,0,false)
  sh.lineTo(w,z-r);sh.absarc(w-r,z-r,r,0,Math.PI/2,false)
  sh.lineTo(-w+r,z);sh.absarc(-w+r,z-r,r,Math.PI/2,Math.PI,false)
  sh.lineTo(-w,-z+r);sh.absarc(-w+r,-z+r,r,Math.PI,1.5*Math.PI,false)
  const geo=new T.ExtrudeGeometry(sh,{depth:.018,bevelEnabled:true,bevelThickness:.009,bevelSize:.011,bevelSegments:5,curveSegments:12})
  const uv=geo.getAttribute('uv'), pts=geo.getAttribute('position')
  for(let i=0;i<uv.count;i++)uv.setXY(i,.5+pts.getX(i)/(.794+pts.getZ(i)*.22),.5+pts.getY(i)/(.39+pts.getZ(i)*.22))
  const top=new T.MeshStandardMaterial({map:maple(),roughness:.7})
  const body=new T.Mesh(geo,[top,new T.MeshStandardMaterial({color:0xc4814b,roughness:.62})])
  body.rotation.x=-Math.PI/2;body.position.y=-.027;body.castShadow=true;body.receiveShadow=true;group.add(body)
  return group
}

const shade=()=>painting(128,128,p=>{
  const g=p.createRadialGradient(64,64,0,64,64,64)
  g.addColorStop(0,'rgba(49,20,9,.55)')
  g.addColorStop(.45,'rgba(49,20,9,.32)')
  g.addColorStop(1,'rgba(49,20,9,0)')
  p.fillStyle=g;p.fillRect(0,0,128,128)
})
let shadowMap:T.CanvasTexture
export function contact(w:number,d:number,strength=.82){
  const m=new T.MeshBasicMaterial({map:shadowMap??=shade(),transparent:true,depthWrite:false,opacity:strength})
  const obj=new T.Mesh(new T.PlaneGeometry(w,d),m)
  obj.position.y=.0005;obj.rotation.x=-Math.PI/2
  return obj
}

function gingham(){
  const rand=noise(99)
  const map=painting(256,256,p=>{
    p.fillStyle='#ace5d7';p.fillRect(0,0,256,256)
    p.fillStyle='#55aaa247'
    p.fillRect(0,0,128,256);p.fillRect(0,0,256,128)
    for(let i=0;i<256;i+=3){
      p.fillStyle=rand()>.5?'#ffffff22':'#45897615'
      p.fillRect(0,i,256,1.5)
      p.fillRect(i,0,1.5,256)
    }
    p.fillStyle='#ffffff46'
    p.fillRect(0,0,256,3);p.fillRect(0,0,3,256)
  })
  map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(38,23)
  map.rotation=.11
  const cloth=new T.Mesh(new T.PlaneGeometry(6,6),new T.MeshStandardMaterial({map,roughness:1}))
  cloth.rotation.x=-Math.PI/2;cloth.position.y=-.037;cloth.receiveShadow=true
  return cloth
}

const paint=(color:number,metalness=0)=>new T.MeshStandardMaterial({color,metalness,roughness:metalness?.24:.5})
function place(g:T.Group,geo:T.BufferGeometry,mat:T.Material,x:number,y:number,z:number){
  const m=new T.Mesh(geo,mat)
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;g.add(m)
  return m
}

function plate(){
  const g=new T.Group(),white=paint(0xfff5e6),gold=paint(0xf6aa48,.4)
  const dish=new T.LatheGeometry([[0,.012],[.092,.012],[.102,.013],[.148,.032],[.16,.033],[.163,.029],[.156,.022],[.102,.001],[0,0]].reverse().map(([r,y])=>new T.Vector2(r,y)),64)
  place(g,dish,white,0,0,0)
  for(const r of [.114,.154])place(g,new T.TorusGeometry(r,.0015,5,64),gold,0,r>.14?.033:.018,0).rotation.x=Math.PI/2
  for(const [x,z,a] of [[0,-.063,.38],[.06,.02,1.2],[-.038,.059,-1]]){
    const cookie=new T.Group(), dough=paint(0xd28846), chip=paint(0x522f24)
    place(cookie,new T.CylinderGeometry(.045,.047,.012,32),dough,0,.006,0)
    place(cookie,new T.SphereGeometry(.045,28,12),paint(0xf2ab58),0,.011,0).scale.y=.17
    for(let i=0;i<11;i++){
      const r=.012+.024*(i%3)/2
      const m=place(cookie,new T.DodecahedronGeometry(.004+(i%4)*.0007),chip,r*Math.cos(i*2.4),.017-r*.08,r*Math.sin(i*2.4))
      m.rotation.set(i*.1,i*.3,i*.8)
    }
    cookie.position.set(x,.014,z);cookie.rotation.y=a;g.add(cookie)
  }
  return g
}

function whisk(){
  const g=new T.Group(),silver=paint(0xd9dcdf,.84)
  for(let i=0;i<6;i++){
    const curve=new T.CatmullRomCurve3([[-.004,.0],[-.025,-.062],[-.037,-.12],[-.029,-.155],[0,-.168],[.029,-.155],[.037,-.12],[.025,-.062],[.004,0]].map(([x,z])=>new T.Vector3(x,0,z)))
    const m=place(g,new T.TubeGeometry(curve,40,.00165,6),silver,0,0,0)
    m.rotation.z=i*Math.PI/6
  }
  place(g,new T.CapsuleGeometry(.014,.138,6,20),paint(0xff5969),0,0,.071).rotation.x=Math.PI/2
  for(const z of [.002,.013,.126])place(g,new T.CylinderGeometry(.015,.015,.007,24),silver,0,0,z).rotation.x=Math.PI/2
  g.rotation.set(.127,.54,0)
  return g
}

export function kitchen(){
  const surface=slab()
  const outside=new T.Group(), cloth=gingham()
  const dish=plate(), beater=whisk()
  outside.add(dish,beater)
  const rand=noise(40)
  const colors=[0xff536d,0xffb008,0xfffbf5,0x9d72ee,0x28bcee].map(n=>paint(n))
  for(const [x,z] of [[-.49,.155],[.49,-.26],[.565,.34],[-.31,-.38],[.27,.39],[-.51,.46]]){
    for(let j=0;j<8;j++) {
      const a=rand()*Math.PI*2,r=rand()*.084
      const m=place(outside,new T.CapsuleGeometry(.003,.013,2,6),colors[Math.floor(rand()*5)],x+r*Math.cos(a),-.033,z+r*Math.sin(a))
      m.rotation.set(Math.PI/2,0,rand()*Math.PI)
    }
  }
  const edgeShadow=contact(1.18,.65,1.04)
  edgeShadow.position.set(.02,-.0365,.001)
  outside.add(edgeShadow)
  return {surface,outside,cloth,layout:(width:number)=>{
    const side=Math.max(.608,width*.5)
    dish.position.set(-side-.032,-.036,-.237)
    beater.position.set(side-.105,-.013,.124)
  }}
}
