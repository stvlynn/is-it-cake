import * as T from 'three'
import {foods, type Game} from './game'
import type {XRAction,XRTarget} from './xr'

const labels:Record<XRAction,string>={start:'限时挑战',free:'自由试切',restart:'再来一局',next:'下一件',pause:'暂停',resume:'继续',home:'返回',exit:'退出 XR',recenter:'重新定位'}
export class Panel{
  group=new T.Group()
  targets:XRTarget[]=[]
  private image=document.createElement('canvas')
  private texture:T.CanvasTexture
  private last=''
  private zones:T.Mesh[]=[]
  constructor(){
    this.image.width=1200;this.image.height=366
    this.texture=new T.CanvasTexture(this.image);this.texture.colorSpace=T.SRGBColorSpace
    this.group.add(new T.Mesh(new T.PlaneGeometry(.6,.183),new T.MeshBasicMaterial({map:this.texture,transparent:true,toneMapped:false})))
    this.group.position.set(0,.354,-.189)
    this.group.rotation.x=-.14
    for(let i=0;i<4;i++){
      const zone=new T.Mesh(new T.BoxGeometry(1,1,.003),new T.MeshBasicMaterial({colorWrite:false,depthWrite:false}))
      this.zones.push(zone);this.group.add(zone)
    }
  }
  draw(g:Game,focus:T.Object3D|null){
    const {phase,score,remaining,free,hit}=g
    const key=[phase,Math.ceil(remaining),score,hit?.id,g.tray.join(),g.page,this.zones.indexOf(focus as T.Mesh)].join()
    if(key===this.last)return
    this.last=key
    const p=this.image.getContext('2d')!
    const rect=(x:number,y:number,w:number,h:number,r:number,color:string)=>{
      p.fillStyle=color;p.beginPath();p.roundRect(x,y,w,h,r);p.fill()
    }
    const text=(t:string,x:number,y:number,size:number,color='#202341')=>{
      p.font='900 '+size+'px sans-serif';p.fillStyle=color;p.textAlign='center';p.textBaseline='middle';p.fillText(t,x,y)
    }
    p.clearRect(0,0,1200,366)
    rect(0,0,1200,366,60,'#202341');rect(7,7,1186,343,53,'#fff9e9')
    let title='万物皆可切 · 模型试玩', hint='向下挥刀或指向物品扣扳机，侧握键暂停'
    let buttons:XRAction[]=['start','free','recenter','exit']
    if(phase==='paused'){
      title='已暂停';hint='侧握键继续，长按 B / Y 重新定位';buttons=['resume','home','recenter','exit']
    }else if(phase==='finished'){
      title='时间到！  '+score+' 分';hint='找对 '+g.correct+' 件，最高连击 '+g.bestStreak;buttons=['restart','home','exit']
    }else if(phase==='playing'){
      buttons=free?['next','home','recenter']:['pause','recenter']
      title=free?foods[g.tray[0]][0]:Math.ceil(remaining)+' 秒   ·   '+score+' 分   ·   找出 '+g.needed+' 个蛋糕'
      hint=free?'指向物品扣扳机或轻轻挥刀':'挥刀 / 扳机切开   ·   侧握暂停   ·   切错扣 50 分'
      if(hit){
        title=foods[hit.id][1]+(free?'':(hit.cake?'  +':'  ')+hit.points+' 分')
        hint=hit.cake?'切中了！':'里面没有蛋糕'
      }
    }
    text(title,600,78,64);text(hint,600,157,40)
    this.targets=[]
    this.zones.forEach(z=>z.visible=false)
    const spacing=1112/buttons.length
    buttons.forEach((action,i)=>{
      const x=44+(i+.5)*spacing,z=this.zones[i]
      z.position.set((x-600)/2000,(183-266)/2000,.002)
      z.visible=true;z.scale.set((spacing-20)/2000,.053,1)
      this.targets.push({object:z,action})
      rect(x-spacing/2+10,213,spacing-20,106,45,z===focus?'#ffce38':i===0?'#71dfc5':'#eadfcd')
      text(labels[action],x,266,45)
    })
    this.texture.needsUpdate=true
  }
}
