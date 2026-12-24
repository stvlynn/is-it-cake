import * as T from 'three'
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'
import {dress} from './dressing.ts'
import {soda,dessert} from './subjects.ts'
import {knife} from './knife.ts'
import {extractObject} from '../../src/vision.ts'
import {tracker} from '../../src/tracking.ts'
import {liveMesh} from '../../src/liveMesh.ts'
import {debris} from './debris.ts'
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
  [4.8,-.161,.255,.398,-.14,.065,.039,-.006],
  [5.5,-.143,.263,.398,-.139,.064,.043,.021],
  [6.68,-.163,.197,.301,-.141,.069,.045,.016],
  [8.15,-.21,.153,.217,-.156,.074,.049,-.04],
  [9.65,-.134,.15,.242,-.143,.073,.04,-.028],
  [11,-.091,.311,.46,-.062,.062,.022,.022],
  [12.65,.091,.348,.487,.115,.057,.018,.028],
  [14.2,.151,.279,.406,.134,.044,.02,.006],
  [14.95,.156,.278,.407,.131,.046,.018,-.017],
  [16.25,.146,.191,.302,.13,.059,.018,-.016],
  [17.95,.048,.16,.21,.151,.085,.032,-.037],
  [19.45,.085,.145,.183,.17,.084,.034,.009],
  [20.97,.181,.194,.291,.132,.065,.019,.032],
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
  scene.backgroundIntensity=.48; scene.environmentIntensity=.66
  for(const tex of [wood,normal,rough]){
    tex.wrapS=tex.wrapT=T.RepeatWrapping
    tex.center.set(.5,.5);tex.rotation=Math.PI/2;tex.repeat.set(1.8,.9);tex.anisotropy=8
  }
  wood.colorSpace=T.SRGBColorSpace
  const m=new T.MeshStandardMaterial({map:wood,roughnessMap:rough,roughness:.86,normalMap:normal,normalScale:new T.Vector2(.42,.42)})
  m.color.setRGB(1.91,2.70,3.75)
  const desk=new T.Mesh(new T.BoxGeometry(1.92,.043,.96),m)
  desk.position.y=-.0215;desk.receiveShadow=true;scene.add(desk)
  const sun=new T.DirectionalLight(0xffedce,2.0)
  sun.position.set(-.92,1.35,-.47)
  sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-.85,right:.85,bottom:-.85,top:.85,near:.1,far:4})
  sun.shadow.mapSize.set(1536,1536);sun.shadow.bias=-.00018;sun.shadow.normalBias=.00042;sun.shadow.radius=4
  scene.add(sun,new T.HemisphereLight(0xfffaff,0xffcbac,.62))
  const fill=new T.DirectionalLight(0xf1faff,1.32)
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
export async function setup(w:number){
  let seed=1544
  Math.random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
  const h=w*9/16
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
  function render(shadows=true){
    renderer.shadowMap.needsUpdate=shadows
    renderer.render(scene,cam)
    ctx.drawImage(renderer.domElement,0,0)
  }
  const grab=()=>{render();return ctx.getImageData(0,0,w,h)}
  function project(p:T.Vector3){
    const pt=p.clone().project(cam)
    return {x:(1+pt.x)*w/2,y:(1-pt.y)*h/2}
  }
  // Difference capture uses two rendered camera frames. There is deliberately
  // no mesh, depth map, object ID, or pre-cut model passed to the game.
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
    const first=sample(when-.32)
    const follow=tracker(first.frame,first.cut)
    let tracked=0
    for(let j=1;j<=5;j++){
      pose(cam,when-.32+j*.06)
      if(follow(grab()))tracked++
    }
    const {cut}=sample(when)
    const {bounds:b}=cut
    console.log('Capture',i,cut.method,JSON.stringify(b),'tracking',tracked+'/5')
    if(!tracked||b.width<h*.10||b.height<h*.11)throw Error('Inadequate capture')
    const depth=-center.clone().applyMatrix4(cam.matrixWorldInverse).z
    const unit=2*depth*Math.tan(T.MathUtils.degToRad(cam.fov/2))/h
    const base=vec((b.x+b.width/2-w/2)*unit,(h/2-b.y-b.height/2)*unit,-depth).applyMatrix4(cam.matrixWorld)
    const model=liveMesh(cut,i?'metal':'berry',0,0)
    if(!await model.ready)throw Error('Missing section material')
    model.group.scale.setScalar(unit)
    model.group.quaternion.copy(cam.quaternion)
    model.group.position.copy(base)
    const halves=['left','right'].map(name=>model.group.getObjectByName(name)!)
    model.group.traverse(o=>{if(o.name==='photo'||o.name==='filling')o.castShadow=true})
    const contactPads=halves.map(()=>contact(b.width*unit*.38))
    const nearPads=halves.map(()=>contact(i?.022:.013))
    const axis=vec(1,0,0).applyQuaternion(cam.quaternion)
    return {model,halves,contactPads,nearPads,axis,unit,base,b,q:cam.quaternion.clone()}
  }
  const cuts=[await capture(0),await capture(1)]
  for(const c of cuts)scene.add(c.model.group,...c.contactPads,...c.nearPads)
  scene.add(blade)
  const drops=centers.map((p,i)=>debris(scene,p,i===1))
  function animate(t:number){
    for(const [i,c] of cuts.entries()){
      const dt=t-cutTimes[i],v=smooth(dt,0,.76),started=dt>=0
      targets[i].visible=pads[i].visible=!started
      c.model.group.visible=started
      drops[i](dt)
      c.contactPads.forEach(o=>o.visible=started)
      c.nearPads.forEach(o=>o.visible=started)
      if(!started)continue
      c.model.open(Math.min(1,dt/.95),Math.max(0,dt))
      c.model.group.position.copy(c.base)
      c.model.group.quaternion.copy(c.q)
      c.model.group.rotateX(v*.18)
      c.model.group.children.forEach(o=>{if(o instanceof T.Mesh&&!o.name)o.visible=false})
      c.halves.forEach((half,k)=>{
        const sign=k?1:-1
        half.position.x+=sign*c.b.width*.056*v
        half.rotation.y-=sign*.12*v
        const mesh=half.getObjectByName('photo') as T.Mesh
        mesh.updateWorldMatrix(true,false)
        const mat=mesh.matrixWorld.elements,points=mesh.geometry.attributes.position
        let lowest=Infinity,index=0
        for(let n=0;n<points.count;n++){
          const y=mat[1]*points.getX(n)+mat[5]*points.getY(n)+mat[9]*points.getZ(n)+mat[13]
          if(y<lowest){lowest=y;index=n}
        }
        half.position.y+=(-lowest+.001+.009*Math.sin(Math.PI*v))*smooth(dt,0,.34)/(c.model.group.matrixWorld.elements[5])
        const near=c.nearPads[k]
        mesh.updateWorldMatrix(true,false)
        near.position.fromBufferAttribute(points,index).applyMatrix4(mesh.matrixWorld)
        near.position.y=.00055
        near.material.opacity=.87*v
        const p=c.contactPads[k]
        p.position.copy(c.base).addScaledVector(c.axis,(half.position.x+c.b.width*.10*sign)*c.unit)
        p.position.z+=.026*v;p.position.y=.0004;p.material.opacity=.94-.085*v
      })
    }
    const i=t<10?0:1,dt=t-cutTimes[i]
    const center=centers[i],lift=i?.126:.167
    const [,x,y,z,yaw,pitch,roll]=spline([
      [-12,.36,.1,.34,1,.43,-.42],[-4,.32,.095,.285,.98,.35,-.39],
      [-2.8,.178,.093,.183,.89,.27,-.33],[-1.6,.072,lift+.01,.089,.63,.21,-.2],
      [-.74,.007,lift,.009,.18,.11,-.06],[-.46,0,lift,.002,.26,.03,0],
      [-.14,0,.065,.005,.15,-.02,0],[.04,0,.006,.014,.10,-.03,0],[.2,.001,.012,.037,.08,-.08,.03],
      [.64,.059,.09,.194,.57,.04,.16],[1.38,.256,.059,.343,.91,.25,.32],[16,.42,.08,.49,.8,.18,.3]
    ],dt)
    blade.visible=dt<1.28&&dt>-4.45
    blade.position.set(center.x+x,y,center.z+z)
    blade.rotation.set(pitch,yaw,roll,'YXZ')
    pose(cam,t)
    render(blade.visible||cuts.some((_,k)=>t>=cutTimes[k]-.05&&t<cutTimes[k]+1.2))
    overlay(ctx,t,centers.map(project),cutTimes)
    return canvas.toDataURL('image/jpeg',.969).split(',')[1]
  }
  return animate
}
