import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {all,foods,type Food,type Game,type Hit} from './game'
import {contact} from './kitchen'
import {demoFill} from './demoFill.ts'

const ease=(n:number)=>{n=Math.max(0,Math.min(1,n));return n*n*(3-2*n)}
const {lerp}=T.MathUtils
const yaw:Partial<Record<Food,number>>={camera:-.29,keyboard:.13,can:.14,phone:-.41,shoe:.21,headset:-.15,slippers:-.23}
const pop:Partial<Record<Food,number>>={can:1.48,camera:1.21,strawberry:1.29,broccoli:1.08,plunger:.86,shoe:.73,keyboard:.71,slippers:.88,phone:1.36}

export async function loadModels(progress:(n:number)=>void){
  const loader=new GLTFLoader()
  let done=0
  const models={} as Record<Food|'knife',T.Group>
  await Promise.all(([...all,'knife'] as const).map(async id=>{
    const gltf=await loader.loadAsync(`${import.meta.env.BASE_URL}models/${id}.glb`)
    models[id]=gltf.scene
    gltf.scene.traverse(o=>{
      if(o instanceof T.Mesh) {
        o.castShadow=true
        o.receiveShadow=true
      }
    })
    progress(++done/(all.length+1))
  }))
  return models
}

const colors={
  cream:[0xffb94b,0xffebc7,0xfff5e9,0xff3b54],berry:[0xffaca8,0xffffff,0xfff5e9,0xff2644],
  matcha:[0x70a831,0xbad84e,0xfff2b2],mocha:[0x713524,0xffedc9,0xb47939],
  cocoa:[0x48221b,0x732523,0xf4ebd3,0xcc1232],cotton:[0xffdbbd,0xffedc8,0xff9393],
  leaf:[0x82d837,0x27783a,0x74a834],chip:[0x145044,0x292639,0xffbb30],
  brass:[0xce7f24,0xffd16f,0x38343d],metal:[0xffc137,0xb2c6d4,0x718799]
}
class Crumbs {
  group=new T.Group()
  pool:T.InstancedMesh[]
  temp=new T.Object3D()
  bits:{mesh:T.InstancedMesh,i:number,x:number,y:number,z:number,dx:number,dy:number,dz:number,size:number,bounce:number}[]=[]
  constructor(){
    const gear=new T.Shape()
    for(let i=0;i<=32;i++){
      const a=i*Math.PI/16,r=i%4<2?1:.73
      if (i===0) gear.moveTo(r,0)
      else gear.lineTo(r*Math.cos(a),r*Math.sin(a))
    }
    const hole=new T.Path();hole.absarc(0,0,.4,0,Math.PI*2,true);gear.holes.push(hole)
    this.pool=[new T.IcosahedronGeometry(),new T.SphereGeometry(1,7,5),new T.BoxGeometry(1.75,.52,1),
      new T.ExtrudeGeometry(gear,{depth:.22,bevelEnabled:false,curveSegments:6})].map((geo,i)=>{
        const mesh=new T.InstancedMesh(geo,new T.MeshStandardMaterial({metalness:i===3?.62:.08,roughness:.4}),60)
        mesh.frustumCulled=false
        mesh.count=0;mesh.castShadow=true;this.group.add(mesh)
        return mesh
      })
  }
  fire(hit:Hit,x:number,y:number,z:number){
    this.bits.length=0
    this.pool.forEach(m=>m.count=0)
    const mat=foods[hit.id][2], palette=colors[mat], metal=['metal','brass','chip'].includes(mat)
    const soft=mat==='cotton'
    for(let i=0;i<48;i++){
      const j=metal?(i%4===0&&mat!=='chip'?3:2):soft?1:mat==='leaf'?0:i%2
      const mesh=this.pool[j]
      mesh.setColorAt(mesh.count,new T.Color(palette[i%palette.length]))
      mesh.instanceColor!.needsUpdate=true
      const a=Math.random()*Math.PI*2, v=(.13+Math.random()*.47)*(soft?.38:1)
      this.bits.push({mesh,i:mesh.count++,x,y,z,dx:Math.cos(a)*v,dy:.23+Math.random()*.68,dz:Math.sin(a)*v*.75,
        bounce:metal?.54:soft?.08:.22,size:(.002+Math.random()*.004)*(j===3?2.2:soft?2:1)})
    }
  }
  update(dt:number,t:number){
    this.group.visible=t>.097 && t<1.85
    if(!this.group.visible)return
    for(const b of this.bits){
      b.dy-=dt*2.8
      b.x+=b.dx*dt;b.y+=b.dy*dt;b.z+=b.dz*dt
      if(b.y<b.size && Math.abs(b.x)<.4 && Math.abs(b.z)<.197){
        b.y=b.size;b.dy=Math.abs(b.dy)*b.bounce;b.dx*=.58;b.dz*=.58
      }
      const m=this.temp
      m.position.set(b.x,b.y,b.z)
      m.rotation.set(b.i+t*8,b.i+t*12,b.i+t*6)
      m.scale.setScalar(b.size*(1-ease((t-.88)/.82)))
      m.updateMatrix()
      b.mesh.setMatrixAt(b.i,m.matrix)
    }
    this.pool.forEach(m=>m.instanceMatrix.needsUpdate=true)
  }
}

export class Stage{
  root=new T.Group()
  objects=new Map<Food,{object:T.Group,shadow:ReturnType<typeof contact>,size:T.Vector3}>()
  items:{id:Food,object:T.Group}[]=[]
  private crumbs=new Crumbs()
  private knife:T.Group
  private lastTray?:Food[]
  private lastHit:Hit|null=null
  private interior?:ReturnType<typeof demoFill>
  private change=0
  private hover=new T.Mesh(new T.RingGeometry(.103,.106,80),new T.MeshBasicMaterial({color:0xfffcab,toneMapped:false}))
  focus:T.Object3D|null=null
  spin=0
  constructor(models:Awaited<ReturnType<typeof loadModels>>){
    this.hover.rotation.x=-Math.PI/2
    this.hover.position.y=.001
    this.knife=models.knife
    this.root.add(this.knife,this.hover,this.crumbs.group)
    for(const id of all){
      const object=models[id],size=new T.Box3().setFromObject(object).getSize(new T.Vector3())
      const shadow=contact(size.x*1.73,size.z*1.75)
      object.visible=shadow.visible=false
      this.objects.set(id,{object,shadow,size})
      this.root.add(object,shadow)
    }
  }
  update(game:Game,dt:number,xr:boolean){
    const {tray,phase,free,hit}=game
    if(this.lastTray!==tray){
      this.spin=0
      this.lastTray=tray
      this.items=tray.map(id=>({id,object:this.objects.get(id)!.object}))
      for(const {object,shadow} of this.objects.values())object.visible=shadow.visible=false
      this.change=phase==='ready'?1:0
    }
    this.change+=dt
    const t=hit?.elapsed??0
    const reveal=ease((t-.092)/.43)
    const arrive=ease(this.change/.24)
    this.hover.visible=false
    this.knife.visible=!xr&&(phase==='ready'||(!!hit&&t<.38))
    if(phase==='ready'){
      this.knife.position.set(.275,.012,.141)
      this.knife.rotation.set(0,1.54,Math.PI/2,'YXZ')
      this.knife.scale.setScalar(1.17)
    }
    const newHit=this.lastHit!==hit
    this.lastHit=hit
    if(newHit){
      this.interior?.dispose()
      this.interior=hit?demoFill(this.objects.get(hit.id)!.object,hit.id,hit.angle):undefined
    }
    this.items.forEach(({object,id},i)=>{
      const {shadow,size}=this.objects.get(id)!
      const cutting=hit?.id===id, variant=cutting?hit.angle:0
      const a=variant*Math.PI/7.2
      const hero=phase==='ready'
      const wide=tray.length===3
      const startX=hero?[-.235,-.018,.213][i]:wide?(i-1)*.235:free?0:(i-.5)*.31
      const startZ=hero?[.02,-.006,-.023][i]:-.014
      const base=free?(xr?1.12:Math.min(2.3,.355/Math.max(size.x,size.y,size.z))):
        xr?Math.min(1,.211/size.x):pop[id]??1.06
      const show=cutting?1:1-ease((t-.1)/.19)
      object.visible=shadow.visible=show>.002
      if(!object.visible)return
      const active=!hit&&this.focus===object
      const target= Math.min(.47/(2*size.z+.048+size.x*.3),.197/size.y,xr?1.28:2.42)
      const scale=lerp(base,target,reveal)*(active&&!xr?1.045:1)*(.83+.17*arrive)*show
      const x=lerp(startX,0,reveal),z=lerp(startZ,.035,reveal)
      const h=active?.008:0
      const tilt=free&&hit?this.spin:0
      object.position.set(x,h+(.04*(1-arrive))+.018*Math.sin(reveal*Math.PI)+.001,z)
      object.scale.setScalar(scale)
      const angle=free?this.spin:yaw[id]??0
      object.rotation.set(0,lerp(angle,tilt,reveal),0)
      shadow.scale.setScalar(scale*(1+reveal*.5))
      shadow.position.x=x;shadow.position.z=z
      shadow.material.opacity=(1-.5*reveal)*show*(active?.72:1)
      if(active){
        this.hover.visible=true
        this.hover.scale.set(Math.min(.144,Math.max(.064,size.x*scale*.68))/.105,Math.min(.131,size.z*scale*.67+.017)/.105,1)
        this.hover.position.x=x;this.hover.position.z=z
      }
      if(cutting&&newHit) this.crumbs.fire(hit,startX,size.y*.62*base,startZ)
      if(cutting&&this.knife.visible){
        const k=ease(t/.126)
        this.knife.scale.setScalar(1)
        this.knife.rotation.set(0,angle+a,0,'YXZ')
        this.knife.position.set(startX,(1-k)*(size.y*base+.095)+.021,startZ)
        this.knife.translateZ(.149+ease((t-.138)/.23)*.46)
      }
      // The cut surface normals begin at ±X. Swing them towards +Z and pitch
      // up slightly, compensating for the 25 degree pre-cut variant.
      const minGap=size.z*.48+.012
      for(const child of object.children){
        const name=child.name
        child.visible=name.includes(String(variant))&&(name.startsWith('shell')||t>.092)
        if(!child.visible)continue
        const s=name.endsWith('L')?-1:1
        const r=1-(1-ease((t-.092)/.48))**2
        child.position.set(s*(minGap*r-.00018*(1-r)),.12*size.x*r,0)
        child.rotation.set(-.22*r,(s*1.19-a)*r,0,'XYZ')
      }
    })
    this.interior?.update(t)
    this.crumbs.update(Math.min(.034,dt),t)
  }
}
