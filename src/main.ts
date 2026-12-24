import './style.css'
import * as T from 'three'
import {Game, foods, displayOrder, type Food} from './game'
import {loadModels, Stage} from './stage'
import {studio, kitchen} from './kitchen'
import {Panel} from './panel'
import {CakeXR,type XRAction} from './xr'
import {Sound} from './sound'
import {Live} from './live'

const $=<E extends HTMLElement=HTMLElement>(selector:string)=>document.querySelector<E>(selector)!
const popup=$<HTMLDialogElement>('#popup')
const canvas=$<HTMLCanvasElement>('#world')
const audio=new Sound()
let game=new Game()
let best=0
try{best=Number(localStorage.cakeBest)||0;audio.muted=localStorage.cakeQuiet==='true'}catch{}
function soundIcon(){
  $('#audio use').setAttribute('href',audio.muted?'#i-mute':'#i-sound')
  $('#audio').ariaLabel=audio.muted?'开启音效':'关闭音效'
}
soundIcon()
function dialog(title:string,body:string,buttons:[string,string][]=[],force=false){
  $('#close').hidden=force
  $('#content').innerHTML='<h2>'+title+'</h2>'+body+'<div class="buttons">'+buttons.map(([action,label],i)=>'<button class="'+(i?'':'primary')+'" data-do="'+action+'">'+label+'</button>').join('')+'</div>'
  if(!popup.open)popup.showModal()
}

async function init(){
 const offline=(window as Window & {CakeBundle?:Record<string,string>}).CakeBundle
 if(offline) T.DefaultLoadingManager.setURLModifier(url=>offline[url.replace(/^\.\//,'')]??url)
 const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'})
 renderer.shadowMap.enabled=true
 renderer.shadowMap.type=T.PCFShadowMap
 renderer.setPixelRatio(Math.min(2,window.devicePixelRatio))
 const scene=new T.Scene()
 const camera=new T.PerspectiveCamera(26,1,.018,15)
 const table=new T.Group()
 scene.add(table)
 const models=await loadModels(n=>$('#loading').style.setProperty('--progress',100*n+'%'))
 studio(scene,renderer)
 const room=kitchen()
 const panel=new Panel()
 const stage=new Stage(models)
 table.add(room.cloth,room.outside,room.surface,stage.root,panel.group)
 const live=new Live(renderer,audio,models.knife.clone(),scene.environment,()=>{resize();home()})
 let lastText='',lastTime=0
 const xr=new CakeXR({
    renderer,camera,scene,table,knife:models.knife.clone(),
    items:()=>game.actionable?stage.items:[],targets:()=>panel.targets,phase:()=>game.phase,
    onSlice:(id,a)=>slice(id as Food,a),onAction:action,
    onSession(active,mode){
      const mr=active&&mode==='immersive-ar'
      room.cloth.visible=room.surface.visible=!mr
      room.outside.visible=!active
      renderer.shadowMap.enabled=!active
      if(active&&!mr)scene.background=new T.Color(0xaee9e2)
      $('#interface').hidden=active
      if(active){popup.close();stage.focus=null}
      else{resize();renderUI(true)}
    }
 })
 let lastDraw=''
 function resize(){
   lastDraw=''
   if(xr.active||live.active)return
   const w=innerWidth,h=innerHeight,aspect=w/h
   renderer.setSize(w,h,false)
   camera.aspect=aspect
   const span=Math.max(.72,.94/aspect)
   const d=span/(2*Math.tan(camera.fov*Math.PI/360))
   const pitch=aspect<1?.67:.554
   const y=.036
   camera.position.set(0,y+Math.sin(pitch)*d,Math.cos(pitch)*d)
   camera.lookAt(0,y,0)
   camera.updateProjectionMatrix()
   camera.projectionMatrix.elements[9]=aspect<1?.01:.054
   camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
   room.layout(span*aspect)
 }
 window.addEventListener('resize',resize)
 function home(){popup.close();game=new Game();stage.focus=null;renderUI(true)}
 function slice(id:Food,a:number){
    if(!game.slice(id,a))return false
    audio.hit(id)
    stage.focus=null
    return true
 }
 function action(act:XRAction){
    popup.close()
    if(act==='home')home()
    if(act==='start'||act==='restart'||act==='free'){
      game.start(act==='free')
      stage.focus=null
      audio.start()
    }
    if(act==='next')game.next()
    if(act==='pause'&&game.phase==='playing')game.phase='paused'
    if(act==='resume'&&game.phase==='paused')game.phase='playing'
    renderUI(true)
 }
 function renderUI(force=false){
    const {phase,free,remaining,hit,score,streak}=game
    if(xr.active){
      panel.draw(game,xr.hovered)
      return
    }
    const key=[phase,free,Math.ceil(remaining),hit?.id,game.page,score,game.tray.join()].join()
    if(!force&&lastText===key)return
    lastText=key
    document.body.dataset.state=phase==='ready'?'ready':free?'free':'challenge'
    if(phase==='ready')return
    $('#seconds').textContent=String(Math.ceil(remaining))
    $('#points').textContent=String(score)
    $('.meter span').style.transform='scaleX('+remaining/60+')'
    $('#eyebrow').className=hit?(hit.cake?'good':'bad'):''
    $('#eyebrow').textContent=hit?(hit.cake?'是蛋糕！':'切到真的了！'):(free?'自由试切   '+(game.page+1)+' / '+displayOrder.length:'第 '+game.round+' 盘'+(streak?'  ·  '+streak+' 连击':''))
    $('#subject').textContent=hit?(foods[hit.id][1]+(free?'':(hit.cake?'  +':'  ')+hit.points)):(free?foods[game.tray[0]][0]:'找出 '+game.needed+' 个蛋糕')
    $('#tip').textContent=free?(hit?'左右拖动，转一转看切面':'在物品上划一刀，也可以直接点击'):(hit?'揭晓中 · 倒计时暂停':'点击或划过物品切开，切错扣 50 分')
    $('#slice span').textContent=hit?'复原':'切一刀'
    $('#slice use').setAttribute('href',hit?'#i-retry':'#i-knife')
    if(phase==='paused')dialog('休息一下','<p class="record">'+(free?'自由试切':'还剩 '+Math.ceil(remaining)+' 秒 · '+score+' 分')+'</p>',[['resume','继续'],['home','回首页']],true)
    if(phase==='finished')dialog('时间到！','<p class="finalscore">'+score+'</p><p class="record">找对 '+game.correct+' 件 · 最高 '+game.bestStreak+' 连击<br>历史最高 '+best+' 分</p>',[['start','再来一局'],['home','回首页']],true)
 }
 const support=await xr.support()
 if(window.CakeCamera) $('#enter').hidden=true
 else $('#enter span').textContent=support.ar?'进入 MR':support.vr?'进入 VR':'PICO MR'
 function xrInfo(){
   const buttons:[string,string][]=[]
   if(support.ar)buttons.push(['ar','MR 试玩'])
   if(support.vr)buttons.push(['vr','VR 试玩'])
   if(!buttons.length)buttons.push(['live','本机实景切割'])
   dialog('PICO 头显','<p>在 Space Pro 上打开原生应用，授权相机后即可切现实中的物品。</p><p>浏览器里的 MR / VR 试玩使用示例模型。请在空旷处操作，只用手柄，避免触碰实物。</p>',buttons)
 }
 document.addEventListener('click',async e=>{
   if(live.active)return
   const act=(e.target as Element).closest<HTMLButtonElement>('[data-do]')?.dataset.do
   if(!act)return
   if(act==='audio'){
     audio.muted=!audio.muted;soundIcon()
     try{localStorage.cakeQuiet=audio.muted}catch{}
   }
   audio.init();audio.tone(640,520,.095,.07)
   popup.close()
   if(act==='help')dialog('怎么玩？','<p><strong>实景切割</strong>　允许相机取景，点选一个轮廓清晰的实物，再从上往下划过它。也能先拍空桌，让切开后的背景更自然。</p><p><strong>模型试玩</strong>　60 秒内找出所有蛋糕。切对加 100 分，连续切对有奖励，切错扣 50 分并换盘。</p><p>只需轻划或捏合拖动，请勿拿真刀或碰触实物。</p>',[['close','知道了']])
   else if(act==='demo')dialog('模型试玩','<p>试切 11 件示例模型，或者在 60 秒内找出藏起来的蛋糕。切错扣 50 分并换盘。</p>',[['start','限时挑战'],['free','自由试切']])
   else if(act==='live')live.start()
   else if(act==='xr')xrInfo()
   else if(act==='ar'||act==='vr'){
     try{await xr.enter(act==='ar'?'immersive-ar':'immersive-vr')}
     catch{dialog('未进入头显模式','<p>请检查头显浏览器权限，确认其他沉浸应用已退出。</p>',[['xr','重试']])}
   }else if(act==='prev')game.browse(-1)
   else if(act==='slice'){if(game.hit)game.browse(0);else slice(game.tray[0],0)}
   else if(act!=='close'&&act!=='audio') action(act as XRAction)
 })
 popup.addEventListener('cancel',e=>{
   if(game.phase==='paused'||game.phase==='finished'){
     e.preventDefault()
     action(game.phase==='paused'?'resume':'home')
   }
 })
 const raycaster=new T.Raycaster(),mouse=new T.Vector2()
 function pick(x:number,y:number){
   if(!game.actionable||live.active||xr.active)return
   mouse.set(2*x/innerWidth-1,1-2*y/innerHeight)
   raycaster.setFromCamera(mouse,camera)
   const box=new T.Box3(),pt=new T.Vector3()
   return stage.items.find(({object})=>raycaster.ray.intersectBox(box.setFromObject(object).expandByScalar(.006),pt))
 }
 let down:{x:number,y:number,id?:Food,spin:number,rotate:boolean}|undefined
 canvas.onpointerdown=e=>{
   if(live.active||xr.active||game.phase!=='playing')return
   audio.init()
   canvas.setPointerCapture(e.pointerId)
   down={x:e.clientX,y:e.clientY,id:pick(e.clientX,e.clientY)?.id,spin:stage.spin,rotate:!!game.hit}
 }
 canvas.onpointermove=e=>{
   if(live.active||xr.active)return
   const target=pick(e.clientX,e.clientY)
   stage.focus=target?.object??null
   canvas.style.cursor=game.free&&game.hit?'grab':target?'pointer':'default'
   if(down?.rotate&&game.free) stage.spin=down.spin+(e.clientX-down.x)*.011
   else if(down&&target) down.id??=target.id
 }
 canvas.onpointerleave=()=>{stage.focus=null}
 canvas.onpointercancel=()=>{down=undefined}
 canvas.onpointerup=e=>{
    const start=down;down=undefined
    if(live.active||!start||start.rotate)return
    const dx=e.clientX-start.x,dy=e.clientY-start.y
    let id=start.id
    for(let k=0;k<=10&&!id;k++)id=pick(start.x+dx*k/10,start.y+dy*k/10)?.id
    if(id)slice(id,Math.hypot(dx,dy)<14?0:Math.atan2(dx,dy))
 }
 window.onkeydown=e=>{
   if(live.active||xr.active||popup.open)return
   if(e.key==='Escape'&&game.phase==='playing')action(game.free?'home':'pause')
   if(game.free){
     if(e.key==='ArrowRight')game.browse()
     if(e.key==='ArrowLeft')game.browse(-1)
   }
   if(/^[123]$/.test(e.key)&&game.actionable)slice(game.tray[+e.key-1],0)
 }
 document.addEventListener('visibilitychange',()=>{
   if(document.hidden&&!game.free&&game.phase==='playing'&&!xr.active)action('pause')
   lastTime=0
 })
 resize()
 renderUI(true)
 renderer.setAnimationLoop(now=>{
   const dt=Math.max(0,lastTime?(now-lastTime)/1000:0)
   lastTime=now
   if(live.active){live.update(now);return}
   xr.update(dt)
   const playing=game.phase==='playing'
   if(!xr.calibrating)game.tick(dt)
   if(playing&&game.phase==='finished'){
     best=Math.max(best,game.score)
     try{localStorage.cakeBest=best}catch{}
     audio.end()
   }
   if(xr.active)stage.focus=xr.hovered
   stage.root.visible=!xr.calibrating
   panel.group.visible=xr.active&&!xr.calibrating
   stage.update(game,dt,xr.active)
   renderUI()
   const drawKey=[game.phase,game.free,game.tray.join(),stage.spin,stage.focus?.uuid,game.hit?.id].join()
   // No GPU work for an unchanged home scene. Keep XR and every animation live.
   if(xr.active||game.phase!=='ready'||drawKey!==lastDraw){
     renderer.render(scene,camera)
     lastDraw=drawKey
   }
 })
}

init().catch(error=>{
 console.error(error)
 $('#loading').innerHTML='<b>加载失败，请检查 WebGL 2 与模型资源</b><br><br><button>重新加载</button>'
 $('#loading button').onclick=()=>location.reload()
})
