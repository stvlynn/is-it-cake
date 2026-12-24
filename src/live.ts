import * as T from 'three'
import {extractObject,type Cutout,type Point,type CaptureOptions} from './vision'
import {packSubject} from './spatial'
import {cleanPatch} from './alignment'
import {FitPanel} from './fitPanel'
import {tracker} from './tracking'
import {liveMesh} from './liveMesh'
import type {Sound} from './sound'
import './live.css'
const cakeIcon=document.querySelector<HTMLImageElement>('.brand img')!.src

declare global {
  interface Window {
    CakeCamera?:{
      start():void,stop():void
      place?:(data:string,slope:number,intercept:number,depth:number)=>void
      align?:(data:string,slope:number,intercept:number,depth:number)=>void
      fit?:(x:number,y:number,depth:number,scale:number,visible:boolean)=>void
      dismiss?():void, replay?():void, rotate?:(degrees:number)=>void
    }
    cakePlaced?:()=>void
    cakePlaceError?:(reason:string)=>void
    cakeFrame?:(jpeg:string)=>void
    cakeError?:(message:string)=>void
    cakeClear?:()=>void
  }
}

const fillings={cream:'香草奶油',berry:'草莓奶油',matcha:'抹茶千层',cocoa:'黑森林',metal:'金属齿轮',chip:'电路板'}
type Flavor=keyof typeof fillings
type State='waiting'|'view'|'trace'|'armed'|'open'|'error'|'end'
const icon=(s:string)=>'<svg><use href="#i-'+s+'"/></svg>'
const clamp=T.MathUtils.clamp

// Approximate the newly exposed background from the closest unobstructed pixels.
// A reference image of the empty table, when available, takes precedence.
export function repair(frame:ImageData,cut:Cutout,reference?:ImageData){
  const {x,y,width:w,height:h}=cut.bounds
  const out=new ImageData(new Uint8ClampedArray(frame.data),frame.width,frame.height)
  const source=reference?.width===frame.width&&reference?.height===frame.height?reference:null
  const index=(u:number,v:number)=>4*(clamp(x+u,0,frame.width-1)+frame.width*clamp(y+v,0,frame.height-1))
  // Dilate by a few pixels to cover aliased edges and the contact shadow.
  // Interpolate from a strip rather than one sample, avoiding horizontal trails.
  const pad=Math.max(3,Math.ceil(Math.min(w,h)*.018))
  const stride=Math.max(1,Math.floor(pad/4))
  for(let j=-pad;j<h+pad;j++){
    if(y+j<0||y+j>=frame.height)continue
    let left=w,right=0
    for(let q=Math.max(0,j-pad);q<=Math.min(h-1,j+pad);q++){
      if(cut.rows[q].right===0)continue
      left=Math.min(left,cut.rows[q].left)
      right=Math.max(right,cut.rows[q].right)
    }
    if(right<=left)continue
    left=Math.max(-x,left-pad);right=Math.min(frame.width-x,right+pad)
    const l=[0,0,0],r=[0,0,0]
    for(let q=0;q<5;q++){
      const u=index(left-stride*(q+1),j),v=index(right+stride*(q+1),j)
      for(let c=0;c<3;c++){
        l[c]+=frame.data[u+c]/5
        r[c]+=frame.data[v+c]/5
      }
    }
    for(let i=left;i<right;i++){
      const k=index(i,j)
      const a=(i-left)/(right-left)
      for(let c=0;c<3;c++)out.data[k+c]=source?source.data[k+c]:l[c]*(1-a)+r[c]*a
    }
  }
  return out
}

export class Live {
  active=false
  private feed=document.createElement('video')
  private root=document.createElement('div')
  private renderer:T.WebGLRenderer
  private audio:Sound
  private back:()=>void
  private scene=new T.Scene()
  private camera=new T.OrthographicCamera(0,1,1,0,.1,6000)
  private subject?:ReturnType<typeof liveMesh>
  private state:State='waiting'
  private cameraFrame!:CanvasRenderingContext2D
  private guide!:CanvasRenderingContext2D
  private stream?:MediaStream
  private locked?:ImageData
  private reference?:ImageData
  private cut?:Cutout
  private track?:ReturnType<typeof tracker>
  private trackCanvas=document.createElement('canvas').getContext('2d',{willReadFrequently:true})!
  private lost=0
  private spatial=false
  private aligning=false
  private fitPanel:FitPanel
  private pending=false
  private placeTimeout=0
  private blade:T.Group
  private line={slope:0,intercept:0}
  private stroke:Point[]=[]
  private captured=false
  private previousFrame=0
  private since=0
  private last=0
  private generation=0
  private spin=0
  private macro=false
  private zoom=0
  private focusPoint=new T.Vector3()
  private keyLight=new T.DirectionalLight(0xfff1de,1.3)
  private timer=60
  private challenge=false
  private score=0
  private flavor:Flavor='berry'
  private freeFlavor:Flavor='berry'
  private deadline=0
  private find<E extends HTMLElement=HTMLElement>(sel:string){return this.root.querySelector<E>(sel)!}
  constructor(renderer:T.WebGLRenderer,audio:Sound,knife:T.Group,environment:T.Texture|null,back:()=>void){
    this.blade=knife
    this.blade.visible=false
    this.scene.environment=environment
    this.scene.environmentIntensity=.68
    this.scene.add(this.blade,new T.HemisphereLight(0xfffaf2,0xffe6ca,.68))
    const key=this.keyLight
    key.castShadow=true
    key.shadow.mapSize.set(window.CakeCamera?768:1024,window.CakeCamera?768:1024)
    key.shadow.bias=-.00028
    key.shadow.normalBias=.21
    key.shadow.intensity=.86
    key.position.set(-2,4,6)
    const rim=new T.DirectionalLight(0xc1dbff,.67)
    rim.position.set(5,1,2)
    this.scene.add(key,key.target,rim)
    this.renderer=renderer;this.audio=audio;this.back=back
    this.camera.position.z=3000
    this.feed.playsInline=true;this.feed.muted=true
    const r=this.root
    r.id='scanner'
    r.hidden=true
    r.innerHTML=`<div class="livebar">
      <button class="circle" data-live="back" aria-label="返回首页">${icon('back')}</button>
      <strong id="liveStatus">实景切割</strong>
      <button id="timed" data-live="challenge" class="minor">${icon('time')}<span>限时挑战</span></button>
    </div>
    <div id="lens"><canvas id="sceneImage"></canvas><canvas id="outline"></canvas>
      <div class="reticle"><i></i></div>
      <div id="error"><img src="${cakeIcon}" width="64" alt=""><h2></h2><p></p><div class="buttons">
       <button data-live="retry">重试</button><button class="primary" data-live="file">选取照片</button>
      </div></div>
    </div>
    <div class="livefoot">
      <p id="instructions" aria-live="polite"></p>
      <div class="livebuttons">
        <button data-live="reference">拍空桌</button>
        <button data-live="manual">手描轮廓</button>
        <button data-live="reset">重新取景</button>
        <button class="primary" data-live="go"></button>
        <button data-live="skip">不是蛋糕</button>
        <button data-live="file">选取照片</button>
        <button data-live="macro">放大切面</button>
        <button data-live="flavor">换口味</button>
        <button data-live="place">${icon('xr')}放入空间</button>
        <button data-live="align">${icon('xr')}对齐实物</button>
      </div>
    </div>
    <div id="spatialControls" class="livebuttons">
      <button data-live="left">左转</button><button data-live="right">右转</button>
      <button class="primary" data-live="replay">重播切开</button>
      <button data-live="dismiss">回到取景窗</button>
    </div>
    <input hidden type="file" accept="image/*" id="upload"/>`
    this.fitPanel=new FitPanel(()=>this.action('dismiss'),()=>this.audio.hit('can'))
    r.append(this.fitPanel.element)
    document.body.append(r)
    this.cameraFrame=this.find<HTMLCanvasElement>('#sceneImage').getContext('2d',{willReadFrequently:true})!
    this.guide=this.find<HTMLCanvasElement>('#outline').getContext('2d')!
    this.find<HTMLInputElement>('#upload').onchange=async e=>{
      const el=e.target as HTMLInputElement,file=el.files?.[0]
      el.value=''
      if(!file)return
      const token=this.generation
      try{
        const img=await createImageBitmap(file)
        if(!this.active||token!==this.generation){img.close();return}
        this.stop()
        this.reset()
        this.reference=undefined
        this.captured=true
        this.paint(img,img.width,img.height)
        img.close()
        this.display('view')
      }catch{this.fail('无法读取这张照片，请选择其他图片。')}
    }
    r.onclick=e=>{
      const a=(e.target as HTMLElement).closest<HTMLElement>('[data-live]')?.dataset.live
      if(a)this.action(a)
    }
    const lens=this.find('#lens')
    lens.onpointerdown=e=>{
      if(this.pending||this.spatial||this.stroke.length||!['view','trace','armed','open'].includes(this.state))return
      this.audio.init()
      lens.setPointerCapture(e.pointerId)
      this.stroke=[this.point(e)]
    }
    lens.onpointermove=e=>{
      if(!this.stroke.length||!lens.hasPointerCapture(e.pointerId))return
      const pt=this.point(e),p=this.stroke[this.stroke.length-1]
      if(this.state==='open')this.spin=clamp(this.spin+(pt.x-p.x)*.005,-.8,.8)
      if(Math.hypot(pt.x-p.x,pt.y-p.y)>1)this.stroke.push(pt)
      this.draw()
    }
    lens.onpointerup=e=>{
      if(!this.stroke.length||!lens.hasPointerCapture(e.pointerId))return
      const a=this.stroke[0],b=this.point(e), dx=b.x-a.x,dy=b.y-a.y
      const path=[...this.stroke,b];this.stroke=[]
      if(this.state==='view'){
        if(!this.challenge&&Math.abs(dy)>this.guide.canvas.height*.13&&Math.abs(dx)<Math.abs(dy)*.38){
          this.lock({seed:{x:(a.x+b.x)/2,y:(a.y+b.y)/2}})
          if(this.cut){
            const {x,y,width,height}=this.cut.bounds
            const slope=-dx/dy
            this.slice(slope,a.x-x-width/2-slope*(height/2-a.y+y))
          }
        }else if(Math.abs(dx)>22&&Math.abs(dy)>22){
          this.lock({roi:{x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(dx),height:Math.abs(dy)}})
        }else this.lock({seed:a})
      }else if(this.state==='trace')this.lock({polygon:path})
      else if(this.state==='armed'&&this.cut){
        const {x,y,width,height}=this.cut.bounds
        const touched=Array.from({length:65},(_,i)=>{
          const u=Math.floor(a.x+i*dx/64-x),v=Math.floor(a.y+i*dy/64-y)
          return u>=0&&u<width&&v>=0&&v<height&&this.cut!.image.data[(u+width*v)*4+3]>0
        }).some(Boolean)
        if(!touched||Math.abs(dy)<Math.max(7,height*.14)){
          this.display('armed','从上往下划过选中的物品，或点「切一刀」')
          return
        }
        const slope=clamp(-dx/dy,-.72,.72)
        const intercept=a.x-x-width/2-slope*(height/2-a.y+y)
        this.slice(slope,intercept)
      }
    }
    lens.onpointercancel=()=>{this.stroke=[];this.draw()}
    addEventListener('resize',()=>{if(this.active)this.layout()})
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden&&this.active&&!this.captured&&!(window.CakeCamera&&this.state==='waiting'))this.clear()
    })
    window.cakePlaced=()=>{
      if(!this.active||!this.pending){window.CakeCamera?.dismiss?.();return}
      this.pending=false;this.spatial=true
      clearTimeout(this.placeTimeout)
      document.body.classList.add('spatial-object')
      this.find('#spatialControls').hidden=this.aligning
      if(this.aligning){this.fitPanel.show();return}
      this.find('#instructions').textContent='左右拖动查看切面'
      this.audio.hit(this.flavor==='chip'||this.flavor==='metal'?'melon':'can')
    }
    window.cakePlaceError=message=>{
      if(this.pending||this.spatial){
        this.dismiss()
        window.CakeCamera?.start()
        this.find('#instructions').textContent=message
      }
    }
    window.cakeClear=()=>{if(this.active&&!this.captured)this.clear()}
    window.cakeError=msg=>{if(this.active&&!this.captured)this.fail(msg)}
    let decoding=false
    window.cakeFrame=src=>{
      if(!this.active||this.captured||decoding||!this.receiving())return
      const img=new Image(),token=this.generation
      decoding=true
      img.onload=()=>{
        decoding=false
        if(this.active&&this.generation===token&&this.receiving())
          this.paint(img,img.width,img.height)
      }
      img.onerror=()=>{decoding=false;if(this.generation===token)this.fail('头显相机返回的图像无法解码。')}
      img.src=src
    }
  }
  private point(e:PointerEvent){
    const el=this.guide.canvas,r=el.getBoundingClientRect()
    return {x:clamp((e.clientX-r.left)/r.width*el.width,0,el.width-1),y:clamp((e.clientY-r.top)/r.height*el.height,0,el.height-1)}
  }
  private draw(){
    const p=this.guide, {width:w,height:h}=p.canvas
    p.clearRect(0,0,w,h)
    const pen=(points:Point[],x=0,y=0,close=false)=>{
      if(!points.length)return
      p.beginPath()
      for(const q of points)p.lineTo(q.x+x,q.y+y)
      if(close)p.closePath()
      p.lineJoin='round';p.lineCap='round'
      p.lineWidth=Math.max(5,w/110);p.strokeStyle='#202341cc';p.stroke()
      p.lineWidth=Math.max(2,w/220);p.strokeStyle='#ffe465';p.stroke()
    }
    if(this.state==='armed'&&this.cut)pen(this.cut.contour,this.cut.bounds.x,this.cut.bounds.y,true)
    if(this.stroke.length>1){
      const a=this.stroke[0],b=this.stroke[this.stroke.length-1]
      if(this.state==='view')pen([a,{x:b.x,y:a.y},b,{x:a.x,y:b.y}],0,0,true)
      else if(this.state==='trace')pen(this.stroke)
      else if(this.state==='armed')pen([a,b])
    }
  }
  private display(state:State,hint?:string){
    this.state=state
    const status={
      waiting:'等待相机授权 · 画面仅在本机处理',
      view:this.challenge?'点选目标，听提示后选择切开或跳过':'在物品上竖划一刀 · 也可点选或拖框',
      trace:'沿实物边缘描一圈，抬手闭合',
      armed:'上下划过物品切开，也可以斜着切',
      open:'左右拖动查看切面',error:'',end:'挑战结束'
    }
    this.find('#instructions').textContent=hint??status[state]
    const show:Record<State,string[]>={
      waiting:['file'],view:['reference','manual','go','file'],trace:['reset'],
      armed:['reset','go','manual','skip','align'],open:['reset','go','macro','flavor','place','align'],error:[],end:['go','reset']
    }
    const omit=(a:string)=>a==='align'&&(this.challenge||!window.CakeCamera?.align||!window.CakeCamera?.fit)||
      a==='place'&&(this.challenge||!window.CakeCamera?.place)||a==='file'&&window.CakeCamera||a==='reference'&&this.captured||
      a==='skip'&&!this.challenge||(a==='flavor'||a==='macro')&&this.challenge||a==='go'&&state==='open'&&this.challenge
    this.root.querySelectorAll<HTMLElement>('.livefoot .livebuttons button').forEach(el=>{
      const a=el.dataset.live!
      el.hidden=!show[state].includes(a)||!!omit(a)
    })
    this.find('#error').hidden=!['error','waiting','end'].includes(state)
    this.find('#error h2').textContent=state==='waiting'?'正在打开相机…':state==='end'?'挑战结束':'相机不可用'
    this.find('#error p').textContent=state==='error'?(hint??''):state==='end'?this.score+' 分':''
    if(state==='error')this.find('#instructions').textContent='请允许相机权限后重试'
    this.find('#error .buttons').hidden=state!=='error'
    this.find('#error [data-live=file]').hidden=!!window.CakeCamera
    this.find('.reticle').hidden=state!=='view'
    this.find('#timed').hidden=state==='error'||state==='waiting'||state==='end'
    this.find('[data-live=macro]').textContent=this.macro?'查看两半':'放大切面'
    this.find('#timed span').textContent=this.challenge?'结束挑战':'限时挑战'
    this.find('[data-live=reference]').textContent=this.reference?'清除空桌':'拍空桌'
    this.find('[data-live=reset]').textContent=state==='open'?'下一件':state==='end'?'自由模式':'重新取景'
    this.find('[data-live=go]').innerHTML=state==='view'?icon('camera')+'选取中心':state==='armed'?icon('knife')+'切一刀':state==='end'?'再来一局':'再切一次'
    this.title()
    this.draw()
  }
  private title(){
    const clock=this.challenge?' '+Math.ceil(this.timer)+' s · '+this.score+' 分':''
    const name=this.state==='open'?fillings[this.flavor]:this.captured?'本地照片':window.CakeCamera?'头显实景':'实景切割'
    const el=this.find('#liveStatus')
    if(el.textContent!==name+clock)el.textContent=name+clock
  }
  private layout(){
    const {width:w,height:h}=this.cameraFrame.canvas
    const k=Math.min((innerWidth-24)/w,(innerHeight-(innerHeight<550?151:222))/h)
    const width=Math.max(1,Math.round(w*k)),height=Math.max(1,Math.round(h*k))
    Object.assign(this.find('#lens').style,{width:width+'px',height:height+'px'})
    this.renderer.setSize(width,height,false)
    Object.assign(this.camera,{right:w,top:h})
    this.camera.updateProjectionMatrix()
  }
  private receiving(){
    if(this.spatial||this.pending)return false
    return this.state==='view'||this.state==='waiting'||(!!this.track&&!this.stroke.length&&
      (this.state==='armed'||this.state==='open'))
  }
  private paint(source:CanvasImageSource,w:number,h:number){
    const limit=Math.min(1,960/Math.max(w,h))
    w=Math.round(w*limit);h=Math.round(h*limit)
    if(!w||!h)return
    const p=this.cameraFrame
    if(p.canvas.width!==w||p.canvas.height!==h){
      p.canvas.width=this.guide.canvas.width=w
      p.canvas.height=this.guide.canvas.height=h
      this.layout()
    }
    if(this.track&&this.cut&&this.locked&&(this.state==='armed'||this.state==='open')){
      const temp=this.trackCanvas
      if(temp.canvas.width!==w||temp.canvas.height!==h){
        temp.canvas.width=w;temp.canvas.height=h
      }
      temp.drawImage(source,0,0,w,h)
      const frame=temp.getImageData(0,0,w,h)
      const bounds=this.track(frame)
      if(!bounds){
        if(++this.lost===5)this.find('#instructions').textContent='物品跟丢了，已保留最后画面 · 可重新取景'
        return
      }
      if(this.lost>=5)this.find('#instructions').textContent=this.state==='armed'?'上下划过物品切开':'左右拖动查看切面'
      this.lost=0
      this.cut.bounds=bounds
      this.locked=frame
      // The texture comes from the last tracked frame when the blade lands.
      if(this.state==='armed'){
        const {x,y,width,height}=bounds,data=this.cut.image.data
        for(let v=0;v<height;v++){
          const {left,right}:Cutout["rows"][number]=this.cut.rows[v]
          for(let u:number=left;u<right;u++){
            const i=4*(u+v*width),j=4*(u+x+(y+v)*w)
            if(!data[i+3])continue
            data[i]=frame.data[j];data[i+1]=frame.data[j+1];data[i+2]=frame.data[j+2]
          }
        }
        p.putImageData(frame,0,0);this.draw()
      }else p.putImageData(repair(frame,this.cut,this.reference),0,0)
      return
    }
    p.drawImage(source,0,0,w,h)
    this.deadline=0
    if(this.state==='waiting')this.display('view')
  }
  private snap(){
    const p=this.cameraFrame
    return p.getImageData(0,0,p.canvas.width,p.canvas.height)
  }
  private lock(options:CaptureOptions={}){
    const frame=this.locked??this.snap()
    const found=extractObject(frame,{...options,background:this.reference})
    if(!found||found.bounds.width<10||found.bounds.height<10){
      this.display(this.state,'没有分清边缘，试试拖框留白或手描轮廓')
      return
    }
    this.locked=frame;this.cut=found
    this.lost=0
    this.track=this.captured?undefined:tracker(frame,{...found})
    const choices:Flavor[]=['cream','berry','matcha','cocoa']
    if(this.challenge)choices.push('metal','chip','metal','chip')
    this.flavor=this.challenge?choices[Math.floor(Math.random()*choices.length)]:this.freeFlavor
    const soft=!['chip','metal'].includes(this.flavor)
    const tell=this.challenge?((Math.random()<.78)===soft?'软':'硬'):''
    if(tell){
      const pitch=tell==='软'?180:1120
      this.audio.tone(pitch,pitch*.82,.15,.12)
      this.audio.tone(pitch,pitch*.8,.14,.1,.125)
    }
    this.display('armed',tell?'线索 · 敲起来偏'+tell+'，判断后切开或跳过':undefined)
  }
  private slice(slope=0,intercept=0,skip=false,preview=false){
    if(!this.cut||!this.locked)return
    const {bounds:b,image}=this.cut
    // Clamp to a valid run even if a handle or a hole occupies the image centre.
    const w=b.width,h=b.height
    intercept=clamp(intercept,-w*.32,w*.32)
    let n=0,largest=0,axis=0
    for(let i=0;i<h;i++){
      const u=Math.floor(w/2+intercept+slope*(h/2-i))
      if(u>=0&&u<w&&image.data[(u+i*w)*4+3])n++
      const {left,right}=this.cut.rows[i]
      for(let j=left;j<right;){
        if(!image.data[4*(i*w+j)+3]){j++;continue}
        const start=j++
        while(j<right&&image.data[4*(i*w+j)+3])j++
        if(j-start>largest){axis=(j+start-w)/2;largest=j-start}
      }
    }
    if(n<h*.1){slope=0;intercept=axis}
    this.subject?.dispose()
    this.line={slope,intercept}
    this.subject=liveMesh(this.cut,this.flavor,slope,intercept)
    if(preview)return
    this.scene.add(this.subject.group)
    this.cameraFrame.putImageData(repair(this.locked,this.cut,this.reference),0,0)
    this.since=performance.now();this.spin=0;this.macro=false;this.zoom=0
    const cake=this.flavor!=='metal'&&this.flavor!=='chip'
    let hint
    if(this.challenge){
      const points=skip!==cake?100:-50
      this.score+=points
      hint=(points>0?'判断正确 +100':'判断错误 −50')+' · '+fillings[this.flavor]
    }
    this.audio.hit(cake?'can':this.flavor==='metal'?'melon':'phone')
    this.display('open',hint)
  }
  private reset(){
    this.subject?.dispose();this.subject=undefined
    if(this.locked)this.cameraFrame.putImageData(this.locked,0,0)
    this.dismiss()
    this.macro=false;this.zoom=0
    this.renderer.shadowMap.enabled=false
    this.track=undefined;this.locked=undefined;this.cut=undefined;this.stroke=[];this.spin=0
    this.display('view')
  }
  private dismiss(){
    if(this.pending||this.spatial)window.CakeCamera?.dismiss?.()
    clearTimeout(this.placeTimeout)
    this.fitPanel.hide()
    this.spatial=false;this.pending=false;this.aligning=false
    document.body.classList.remove('spatial-object')
  }
  private async place(align=false){
    const bridge=window.CakeCamera
    if(!bridge||!this.cut||!this.locked||this.pending||this.spatial)return
    if(align&&this.state==='armed')this.slice(0,0,false,true)
    const model=this.subject
    if(!model)return
    this.aligning=align
    this.pending=true
    this.find('#instructions').textContent='正在把物品放入空间…'
    this.placeTimeout=window.setTimeout(()=>window.cakePlaceError?.('空间模型加载超时，请重试'),12000)
    try{
      const {width,height}=this.cut.image
      const patch=align?cleanPatch(this.cut,repair(this.locked,this.cut,this.reference)):undefined
      const loaded=await model.ready
      if(model!==this.subject||!this.pending)return
      if(!loaded)throw new Error('夹层贴图加载失败，请重新取景')
      const result=await packSubject(model.group,width,height,this.line.slope,this.line.intercept,patch)
      if(model!==this.subject||!this.pending)return
      if(align)bridge.align!(result.data,result.slope,result.intercept,result.depth)
      else bridge.place!(result.data,result.slope,result.intercept,result.depth)
    }catch(e){
      if(this.pending&&model===this.subject)window.cakePlaceError?.(e instanceof Error?e.message:'无法载入空间物品')
    }finally{
      if(this.state==='armed'&&model===this.subject){model.dispose();this.subject=undefined}
    }
  }
  private action(a:string){
    this.audio.init()
    if(a==='place'||a==='align'){void this.place(a==='align');return}
    if(this.spatial){
      if(a==='dismiss'){this.dismiss();this.display(this.state);window.CakeCamera?.start()}
      if(a==='left'||a==='right')window.CakeCamera?.rotate?.(a==='left'?-25:25)
      if(a==='replay')window.CakeCamera?.replay?.()
      return
    }
    if(this.pending&&a!=='back')return
    if(a==='back'){
      this.active=false;this.stop();this.wipe();this.last=0
      this.root.hidden=true
      document.body.prepend(this.renderer.domElement)
      document.querySelector<HTMLElement>('#interface')!.hidden=false
      this.renderer.shadowMap.enabled=true
      this.back()
    }else if(a==='retry')void this.start()
    else if(a==='file')this.find<HTMLInputElement>('#upload').click()
    else if(a==='reference'){
      this.reference=this.reference?undefined:this.snap()
      this.display('view',this.reference?'保持镜头稳定，放入物品后点选它':'已清除空桌')
    }else if(a==='manual'){
      this.locked??=this.snap();this.track=undefined;this.cut=undefined;this.stroke=[]
      this.display('trace')
    }else if(a==='challenge'||this.state==='end'){
      this.challenge=this.state==='end'?a==='go':!this.challenge
      this.timer=60;this.score=0;this.reset()
      if(this.challenge)this.display('view','60 秒内判断实物的隐藏夹心 · 答对 +100，答错 −50')
    }else if(a==='reset'){
      if(this.captured&&this.state==='open')this.find<HTMLInputElement>('#upload').click()
      else this.reset()
    }else if(a==='skip')this.slice(0,0,true)
    else if(a==='macro'){
      this.macro=!this.macro
      this.spin=0
      this.display('open',this.macro?'左右拖动，近看表面细节':'左右拖动查看切面')
    }
    else if(a==='flavor'){
      const keys=Object.keys(fillings) as Flavor[]
      this.freeFlavor=this.flavor=keys[(keys.indexOf(this.flavor)+1)%keys.length]
      this.slice(this.line.slope,this.line.intercept)
    }else if(a==='go'){
      if(this.state==='view')this.lock()
      else if(this.state==='open'&&this.locked){
        this.subject?.dispose();this.subject=undefined
        this.cameraFrame.putImageData(this.locked,0,0)
        this.display('armed')
      }else if(this.state==='armed')this.slice()
    }
  }
  private stop(){
    this.generation++
    this.deadline=0
    this.stream?.getTracks().forEach(t=>t.stop())
    this.stream=undefined;this.feed.srcObject=null
    if(!this.captured)window.CakeCamera?.stop()
  }
  private wipe(){
    this.reset()
    this.trackCanvas.canvas.width=1;this.trackCanvas.canvas.height=1
    this.reference=undefined;this.captured=false
    this.cameraFrame.canvas.width=this.guide.canvas.width=640
    this.cameraFrame.canvas.height=this.guide.canvas.height=480
    this.challenge=false
    this.renderer.clear()
  }
  private clear(){this.fail('取景已暂停，点重试可重新开启。')}
  private fail(msg:string){
    this.stop();this.wipe();this.layout()
    this.display('error',msg)
  }
  async start(){
    this.active=true
    this.root.hidden=false
    this.find('#lens').insertBefore(this.renderer.domElement,this.guide.canvas)
    this.renderer.shadowMap.enabled=false
    document.querySelector<HTMLElement>('#interface')!.hidden=true
    this.wipe();this.layout();this.display('waiting')
    this.previousFrame=0;this.deadline=performance.now()+30000
    const token=++this.generation
    if(window.CakeCamera){window.CakeCamera.start();return}
    try{
      if(!navigator.mediaDevices?.getUserMedia)throw new Error()
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280}},audio:false})
      if(token!==this.generation){stream.getTracks().forEach(t=>t.stop());return}
      this.feed.srcObject=this.stream=stream
      stream.getVideoTracks()[0].onended=()=>{if(token===this.generation)this.clear()}
      await this.feed.play()
    }catch(e){
      if(token===this.generation)this.fail(e instanceof DOMException&&e.name==='NotAllowedError'?'没有获得相机权限。请允许访问相机或选择本地照片。':'未找到可用相机。可连接摄像头，或选择本地照片。')
    }
  }
  update(now:number){
    if(this.spatial)return
    if(this.deadline&&now>this.deadline)this.fail('等待相机超时，请检查权限后重试。')
    if(this.stream&&this.feed.readyState>=2&&this.receiving()&&now-this.previousFrame>33){
      this.paint(this.feed,this.feed.videoWidth,this.feed.videoHeight)
      this.previousFrame=now
    }
    if(this.challenge&&this.state!=='end'){
      if(this.state==='open'){
        if(now-this.since>1750)this.reset()
      }else if(this.last&&this.state!=='waiting'){
        this.timer=Math.max(0,this.timer-(now-this.last)/1000)
        if(!this.timer){this.reset();this.display('end');this.audio.end()}
      }
      this.title()
    }
    const dt=Math.min(.08,Math.max(0,(now-this.last)/1000))
    this.last=now
    if(this.state==='open'&&this.subject&&this.cut&&this.locked){
      const t=clamp((now-this.since-160)/910,0,1)
      const b=this.cut.bounds,{width:w,height:h}=this.locked
      const k=Math.min(1,w/(b.width*1.98),h/(b.height*1.6)),u=T.MathUtils.smoothstep(t,0,.88)
      const x=b.x+b.width/2,y=h-b.y-b.height/2-(1-k)*b.height*.46*u
      const ex=b.width*k*.94,ey=b.height*k*.71
      this.subject.group.position.set(T.MathUtils.lerp(x,clamp(x,ex,w-ex),u),T.MathUtils.lerp(y,clamp(y,ey,h-ey),u),0)
      this.subject.group.rotation.y=this.spin
      const group=this.subject.group
      const target=this.macro?1:0
      this.zoom=T.MathUtils.damp(this.zoom,target,10,dt)
      if(Math.abs(this.zoom-target)<.001)this.zoom=target
      const zoom=this.zoom*u
      this.subject.open(t,Math.max(0,(now-this.since-160)/1000),zoom)
      group.scale.setScalar(1+(k-1)*u)
      if(zoom>0){
        const left=group.getObjectByName('left')!
        const {diameter,y}=this.subject.recess
        const focus=this.focusPoint.set(this.line.intercept+this.line.slope*y,y,0)
        focus.applyQuaternion(left.quaternion).add(left.position)
        const ratio=diameter>0?Math.min(w,h)*.78/diameter:Math.min(w/(b.width*.92),h/(b.height*1.11))
        const scale=T.MathUtils.lerp(k,Math.min(ratio,6),zoom)
        group.scale.setScalar(scale)
        group.rotation.y=this.spin-.32*zoom
        focus.applyQuaternion(group.quaternion).multiplyScalar(scale)
        group.position.x=T.MathUtils.lerp(group.position.x,w*.5-focus.x,zoom)
        group.position.y=T.MathUtils.lerp(group.position.y,h*.5-focus.y,zoom)
      }
      const key=this.keyLight
      this.renderer.shadowMap.enabled=this.subject.mechanical
      key.intensity=this.subject.mechanical?1.88:1.03
      const center=key.target.position.set(w*.5,h*.5,0)
      if(zoom<.5)center.copy(group.position)
      key.position.set(-.225,.79,1.26).multiplyScalar(h*2).add(center)
      if(this.subject.mechanical){
        const range=Math.min(Math.max(w,h)*1.12,Math.max(b.width,b.height)*group.scale.x*1.14)
        key.shadow.normalBias=Math.max(.06,range*2.1/key.shadow.mapSize.x)
        const cam=key.shadow.camera
        Object.assign(cam,{near:1,far:h*6+range,left:-range,right:range,top:range,bottom:-range})
        cam.updateProjectionMatrix()
      }
    }
    const elapsed=now-this.since
    this.blade.visible=false
    if(this.cut&&(this.state==='armed'||this.state==='open'&&elapsed<320)){
      const {x,y,width:w,height:h}=this.cut.bounds
      const {slope,intercept}=this.line
      const reveal=this.state==='open'
      const d=T.MathUtils.smoothstep(elapsed,0,215)
      const tip=this.stroke.at(-1)??{
        x:x+w/2+(reveal?intercept+slope*h*(.53-d*1.06):0),
        y:y+h*(reveal?d*1.06-.03:-.02)
      }
      const length=Math.min(this.guide.canvas.width*.39,Math.max(w*.9,125))
      this.blade.visible=true
      this.blade.scale.setScalar(length/.3*(reveal?1-T.MathUtils.smoothstep(elapsed,205,320):1))
      this.blade.position.set(tip.x,this.guide.canvas.height-tip.y,1450)
      this.blade.rotation.set(-.48,tip.x>this.guide.canvas.width*.63?-1.36:1.36,.12,'XYZ')
      this.blade.rotateZ(tip.x>this.guide.canvas.width*.63?-.8:.8)
      this.blade.translateZ(.24*this.blade.scale.x)
    }
    this.renderer.render(this.scene,this.camera)
  }
}
