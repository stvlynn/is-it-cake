import {adjust,startingFit} from './alignment'

/** A transparent touch surface on the Stage panel. The model and the real room
 * remain visible behind the controls. No inverse camera calibration is assumed. */
export class FitPanel {
  readonly element=document.createElement('div')
  private pose=startingFit()
  private phase:'fit'|'armed'|'open'='fit'
  private start?:{x:number,y:number,pointer:number}
  private tip:HTMLElement
  private marker:HTMLElement
  private readout:HTMLElement
  private onCut:()=>void
  constructor(close:()=>void,onCut:()=>void){
    const root=this.element
    root.id='fitPanel'
    root.hidden=true
    this.onCut=onCut
    root.innerHTML=`
      <div class="fitTop"><button data-fit="exit"><svg><use href="#i-back"/></svg>取景</button>
        <span role="status"></span>
        <button data-fit="peek">按住看原物</button></div>
      <div class="fitDrag"><div hidden><svg><use href="#i-knife"/></svg></div></div>
      <div class="fitBar livebuttons">
        <div class="fitPair"><button data-fit="near">拉近</button><output></output><button data-fit="far">推远</button></div>
        <div class="fitPair"><button data-fit="smaller">缩小</button><output></output><button data-fit="bigger">放大</button></div>
        <button data-fit="adjust">调整位置</button>
        <button class="primary" data-fit="next">锁定位置</button>
      </div>`
    this.tip=root.querySelector('span')!
    this.marker=root.querySelector('.fitDrag div')!
    const drag=root.querySelector<HTMLElement>('.fitDrag')!
    const peek=root.querySelector<HTMLElement>('[data-fit=peek]')!
    this.readout=root.querySelector('.fitBar')!
    peek.onpointerdown=e=>{
      peek.setPointerCapture(e.pointerId)
      this.send(false)
    }
    peek.onlostpointercapture=()=>{if(!root.hidden)this.send(true)}
    peek.oncontextmenu=e=>e.preventDefault()
    root.onclick=e=>{
      const name=(e.target as Element).closest<HTMLElement>('[data-fit]')?.dataset.fit
      if(!name||name==='peek')return
      if(name==='exit')return close()
      if(name==='adjust')return this.step('fit')
      if(name==='next')return this.phase==='fit'?this.step('armed'):this.cut()
      if(this.phase!=='fit')return
      const forward=name==='far'?.025:name==='near'?-.025:0
      const zoom=name==='bigger'?1.065:name==='smaller'?1/1.065:1
      this.pose=adjust(this.pose,0,0,forward,zoom)
      this.send()
    }
    drag.onpointerdown=e=>{
      if(this.start)return
      drag.setPointerCapture(e.pointerId)
      this.start={x:e.clientX,y:e.clientY,pointer:e.pointerId}
      this.showBlade(e)
    }
    drag.onpointermove=e=>{
      const p=this.start
      if(!p||p.pointer!==e.pointerId)return
      if(this.phase==='fit'){
        this.pose=adjust(this.pose,(e.clientX-p.x)/innerWidth,(e.clientY-p.y)/innerHeight)
        p.x=e.clientX;p.y=e.clientY
        this.send()
      }else this.showBlade(e)
    }
    drag.onpointerup=e=>{
      const p=this.start
      if(!p||p.pointer!==e.pointerId)return
      if(this.phase!=='fit'&&e.clientY-p.y>innerHeight*.09&&Math.abs(e.clientX-p.x)<e.clientY-p.y)this.cut()
      this.start=undefined;this.marker.hidden=true
    }
    drag.onlostpointercapture=()=>{this.start=undefined;this.marker.hidden=true}
  }
  private showBlade(e:PointerEvent){
    this.marker.hidden=this.phase==='fit'
    this.marker.style.transform='translate('+e.clientX+'px,'+e.clientY+'px)'
  }
  private send(visible=true){
    const {x,y,depth,scale}=this.pose
    const [distance,size]=Array.from(this.readout.querySelectorAll('output'))
    distance.textContent=Math.round(depth*100)+' cm'
    size.textContent=Math.round(scale*20)+' cm'
    window.CakeCamera?.fit?.(x,y,depth,scale,visible)
  }
  private cut(){
    window.CakeCamera?.replay?.()
    this.onCut()
    this.step('open')
  }
  private step(phase:typeof this.phase){
    this.phase=phase
    this.tip.textContent=phase==='fit'?'拖动对齐实物，调节距离和大小':phase==='armed'?'向下划一刀 · 手远离实物':'已切开 · 向下划可重播'
    this.readout.querySelectorAll<HTMLElement>('.fitPair').forEach(pair=>pair.hidden=phase!=='fit')
    this.readout.querySelector<HTMLElement>('[data-fit=adjust]')!.hidden=phase==='fit'
    this.readout.querySelector<HTMLElement>('[data-fit=next]')!.textContent=phase==='fit'?'锁定位置':phase==='armed'?'切一刀':'重播切开'
  }
  show(){
    this.element.hidden=false
    this.pose=startingFit()
    this.step('fit')
    this.send()
  }
  hide(){
    this.start=undefined
    this.marker.hidden=this.element.hidden=true
  }
}
