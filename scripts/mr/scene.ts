import * as T from 'three'
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'
import {dress} from './dressing.ts'
import {soda,dessert} from './subjects.ts'
import {knife} from './knife.ts'
import {extractObject} from '../../src/vision.ts'
import {tracker} from '../../src/tracking.ts'
import {separate} from './bisect.ts'
import {filling,mechanism,buttercream} from './filling.ts'
import {bladeHeight,opening,strain,creamPull} from './soft.ts'
import {debris} from './debris.ts'
import {optics} from './optics.ts'
import {overlay} from './view.ts'

const vec=(x:number,y:number,z:number)=>new T.Vector3(x,y,z)
const smooth=T.MathUtils.smoothstep
const cutTimes=[5,14.45]
const centers=[vec(-.138,.061,.038),vec(.133,.04,.018)]
const poses=[
  // time, headset position, gaze point, roll
  [0,.105,.503,.596,.014,.087,-.208,-.012],
  [1.9,-.059,.383,.522,-.036,.062,-.015,.018],
  [3.4,-.174,.284,.432,-.137,.069,.038,-.018],
  [4.8,-.236,.20,.325,-.14,.065,.039,-.006],
  [5.5,-.21,.193,.319,-.139,.064,.043,.021],
  [6.68,-.147,.16,.282,-.141,.069,.045,.016],
  [8.15,-.196,.109,.209,-.144,.065,.049,-.04],
  [9.65,-.126,.131,.234,-.142,.064,.04,-.028],
  [11,-.091,.311,.46,-.062,.062,.022,.022],
  [12.65,.091,.348,.487,.115,.057,.018,.028],
  [14.2,.072,.235,.377,.134,.044,.02,.006],
  [14.95,.091,.222,.379,.131,.046,.018,-.017],
  [16.25,.132,.14,.301,.13,.043,.018,-.016],
  [17.95,.067,.105,.216,.175,.046,.022,-.037],
  [19.45,.12,.084,.166,.209,.04,.026,.009],
  [20.97,.181,.148,.292,.132,.042,.019,.032],
  [22.8,.072,.346,.508,.001,.069,.013,.016],
  [24,.015,.353,.533,-.001,.071,.004,-.012]
]
function spline(keys:number[][],t:number){
  const j=Math.max(1,keys.findIndex(([at])=>at>=t)),a=keys[Math.max(0,j-2)],b=keys[j-1],c=keys[j],d=keys[Math.min(keys.length-1,j+1)]
  const h=c[0]-b[0],s=T.MathUtils.clamp((t-b[0])/h,0,1)
  return b.map((v,i)=>T.MathUtils.lerp(v,c[i],s*s*(3-2*s))+s*(1-s)*h*((1-s)*(c[i]-a[i])/(c[0]-a[0])-s*(d[i]-b[i])/(d[0]-b[0])))
}
function pose(cam:T.PerspectiveCamera,t:number){
  const [,x,y,z,a,b,c,r]=spline(poses,t)
  cam.position.set(x+.003*Math.sin(3.2*t),y+.003*Math.sin(4.1*t),z+.0015*Math.sin(6*t))
  cam.lookAt(a+.001*Math.sin(6*t),b+.002*Math.cos(4.8*t),c)
  cam.rotateZ(r+.002*Math.sin(6.7*t))
  cam.updateMatrixWorld(true)
}

async function room(scene:T.Scene){
  const loader=new T.TextureLoader()
  const [hdr,wood,normal,rough]=await Promise.all([new HDRLoader().loadAsync('/.tools/mr/room.hdr'),...['diff','nor_gl','rough'].map(n=>loader.loadAsync('/.tools/mr/'+n+'.jpg'))])
  hdr.mapping=T.EquirectangularReflectionMapping
  scene.environment=scene.background=hdr
  scene.backgroundRotation.y=scene.environmentRotation.y=3.16
  scene.backgroundBlurriness=.023
  scene.backgroundIntensity=.48; scene.environmentIntensity=.6
  for(const tex of [wood,normal,rough]){
    tex.wrapS=tex.wrapT=T.RepeatWrapping
    tex.center.set(.5,.5);tex.rotation=Math.PI/2;tex.repeat.set(1.8,.9);tex.anisotropy=8
  }
  wood.colorSpace=T.SRGBColorSpace
  const m=new T.MeshStandardMaterial({map:wood,roughnessMap:rough,roughness:.86,normalMap:normal,normalScale:new T.Vector2(.42,.42)})
  m.color.setRGB(1.91,2.70,3.75)
  const desk=new T.Mesh(new T.BoxGeometry(1.92,.043,.96),m)
  desk.position.y=-.0215;desk.receiveShadow=true;scene.add(desk)
  const sun=new T.DirectionalLight(0xffe7cc,2.55)
  sun.position.set(-.92,1.35,-.47)
  sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-.85,right:.85,bottom:-.85,top:.85,near:.1,far:4})
  sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.00018;sun.shadow.normalBias=.00042;sun.shadow.radius=4
  scene.add(sun,new T.HemisphereLight(0xfffaff,0xffcbac,.62))
  const fill=new T.DirectionalLight(0xf1faff,1.16)
  fill.position.set(.38,.33,.8);scene.add(fill)
  dress(scene)
}
function contact(radius:number){
  const sheet=document.createElement('canvas')
  sheet.width=sheet.height=128
  const c=sheet.getContext('2d')!,grad=c.createRadialGradient(64,64,0,64,64,64)
  grad.addColorStop(0,'#150804ec');grad.addColorStop(.42,'#1d0a05c2');grad.addColorStop(.56,'#241a1340');grad.addColorStop(1,'#291a1200')
  c.fillStyle=grad;c.fillRect(0,0,128,128)
  const pad=new T.Mesh(new T.PlaneGeometry(radius*4,radius*4),new T.MeshBasicMaterial({map:new T.CanvasTexture(sheet),transparent:true,depthWrite:false}))
  pad.rotation.x=-Math.PI/2
  return pad
}
export async function setup(w:number,close=false){
  let seed=1544
  Math.random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
  const h=close?w*.75:w*9/16
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
  renderer.setSize(w,h)
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.01
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  renderer.shadowMap.autoUpdate=false
  const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info')
  console.log('Renderer',debug&&gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))
  const cam=new T.PerspectiveCamera(49,w/h,.009,32)
  const scene=new T.Scene()
  await room(scene)
  const targets=[soda(),dessert()],blade=knife()
  const pads=targets.map((o,i)=>{
    o.position.copy(centers[i]);o.position.y=.0004
    const pad=contact(i?.067:.031)
    pad.position.copy(o.position);pad.position.y=.0003
    scene.add(o,pad)
    return pad
  })
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h;document.body.append(canvas)
  const ctx=canvas.getContext('2d',{willReadFrequently:true})!
  let lens:ReturnType<typeof optics>
  function render(shadows=true,focus?:number){
    renderer.shadowMap.needsUpdate=shadows
    if(focus)lens(scene,focus)
    else renderer.render(scene,cam)
    ctx.drawImage(renderer.domElement,0,0)
  }
  const grab=()=>{render();return ctx.getImageData(0,0,w,h)}
  function project(p:T.Vector3){
    const pt=p.clone().project(cam)
    return {x:(1+pt.x)*w/2,y:(1-pt.y)*h/2}
  }
  // Validate the camera masks separately from the registered 3D surfaces.
  async function capture(i:number){
    const target=targets[i],center=centers[i]
    const when=cutTimes[i]
    function sample(t:number){
      pose(cam,t)
      const frame=grab(),seed=project(center),s=h*.48
      // Keep desk irradiance and contact shadows fixed for the paired reference.
      target.visible=false
      render(false)
      const background=ctx.getImageData(0,0,w,h)
      target.visible=true
      const roi={x:seed.x-s,y:seed.y-s,width:2*s,height:2*s}
      const cut=extractObject(frame,{background,seed,roi})
      if(!cut)throw Error('No segmented target '+i)
      return {cut,frame}
    }
    const first=sample(when-.19)
    const follow=tracker(first.frame,first.cut)
    let tracked=0
    for(let j=1;j<=5;j++){
      pose(cam,when-.19+j*.036)
      if(follow(grab()))tracked++
    }
    const {cut}=sample(when)
    const {bounds:b}=cut
    console.log('Capture',i,cut.method,JSON.stringify(b),'tracking',tracked+'/5')
    if(!tracked||b.width<h*.10||b.height<h*.11)throw Error('Inadequate capture')
    // In the simulator the registered surface is known. Keep it throughout
    // the recording, including before the blade touches the object.
    const r=i?.065:.033,height=i?.086:.119
    const root=new T.Group()
    root.position.copy(target.position)
    const halves=separate(target)
    root.add(...halves)
    const section=await filling(i===1)
    const updates=halves.map((half,k)=>{
      const sign=k?1:-1
      const piece=section[k]
      buttercream(piece,i===1,sign)
      half.add(piece)
      const deform=strain(half,sign,height,r)
      const clock=i?mechanism(half,sign):null
      const shadow=contact(i?.075:.032)
      shadow.scale.x=.72
      shadow.position.set(sign*r*.385,-.00024,0)
      half.add(shadow)
      return (t:number)=>{
        const {yaw,shift,z,gap}=opening(t,sign,r)
        half.rotation.y=yaw
        half.position.set(shift,0,z)
        deform(t)
        clock?.(gap,Math.max(t,0))
        piece.visible=t>-.97
        shadow.material.opacity=.97
      }
    })
    const strands=creamPull(root,halves,r)
    return {root,update(t:number){
      for(const fn of updates)fn(t)
      strands(t)
    }}
  }
  const cuts=[await capture(0),await capture(1)]
  if(close){
    cam.fov=35
    cam.updateProjectionMatrix()
  }
  lens=optics(renderer,cam,w,h)
  scene.remove(...targets,...pads)
  for(const cut of cuts)scene.add(cut.root)
  scene.add(blade)
  // Fragments caught on the blade follow the metal out of the cut.
  const residue=new T.InstancedMesh(new T.DodecahedronGeometry(),new T.MeshStandardMaterial({roughness:.73}),56)
  const dab=new T.Object3D()
  for(let j=0;j<residue.count;j++){
    const sign=j%2?1:-1
    const u=Math.random(),v=Math.random(),flour=.00021+Math.random()**2*.00078
    dab.position.set(sign*(.0007+.00082*v),.001+.012*v,-.04+.078*u)
    dab.rotation.set(u*Math.PI,.5,j)
    dab.scale.set(flour,flour*1.54,flour)
    dab.updateMatrix()
    residue.setMatrixAt(j,dab.matrix)
    residue.setColorAt(j,new T.Color([0xfde6ce,0xffd691,0xdca655,0xfff6dd,0xc6291b][j%5]))
  }
  blade.add(residue)
  const drops=centers.map((p,i)=>debris(scene,p,i===1))
  let lastT=-100
  function animate(t:number){
    const i=t<10?0:1,dt=t-cutTimes[i]
    const center=centers[i],height=i?.086:.119,lift=height+.0446
    const [,x,y,z,yaw,pitch,roll]=spline([
      [-12,.36,.1,.34,1,.43,-.42],[-4,.32,.095,.285,.98,.35,-.39],
      [-2.8,.178,.093,.183,.89,.27,-.33],[-1.76,.048,lift+.014,.048,.54,.16,-.16],
      [-1.38,.001,lift,.006,.055,.022,-.015],[-1,0,height,-.004,0,0,0],
      [-.6,0,height*.72,-.012,0,0,0],[-.25,0,height*.24,.001,0,0,0],
      [0,0,.0016,.005,0,0,0],[.16,0,.003,.069,0,-.005,0],
      [.32,.012,.018,.17,.15,.03,.06],[.68,.109,.07,.232,.62,.09,.12],[1.3,.325,.08,.381,.91,.28,.32],[16,.42,.08,.49,.8,.18,.3]
    ],dt)
    residue.visible=dt>-.41
    blade.visible=dt<1.28&&dt>-4.45
    const align=smooth(dt,-1.52,-1.21)*(1-smooth(dt,.035,.21))
    blade.position.set(center.x+x*(1-align),Math.max(.0016,T.MathUtils.lerp(y,bladeHeight(dt,height),align)),center.z+z)
    blade.rotation.set(pitch*(1-align),yaw*(1-align),roll*(1-align),'YXZ')
    cuts.forEach((cut,k)=>{
      const elapsed=t-cutTimes[k]
      cut.update(elapsed)
      drops[k](elapsed)
    })
    pose(cam,t)
    render(blade.visible||Math.abs(t-lastT)>.05||cuts.some((_,k)=>t>=cutTimes[k]-.05&&t<cutTimes[k]+1.65),Math.max(.15,cam.position.distanceTo(center)-.024))
    lastT=t
    if(close){
      ctx.fillStyle='#141728ce';ctx.beginPath();ctx.roundRect(34,30,322,54,27);ctx.fill()
      ctx.font='600 22px "PingFang SC",sans-serif'
      ctx.fillStyle='#fffef2';ctx.fillText('三维模拟    /    1/3 速度回放',58,65)
    }else overlay(ctx,t,centers.map(project),cutTimes)
    return canvas.toDataURL('image/jpeg',.969).split(',')[1]
  }
  return animate
}
