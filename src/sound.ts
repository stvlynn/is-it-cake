// Short synthesized sounds with separate transients for soft, fibrous and metal cuts.
import {foods,isCake,type Food} from './game'
export class Sound {
  ctx?:AudioContext
  muted=false
  init(){
    if(this.muted||!window.AudioContext) return
    this.ctx??=new AudioContext()
    if(this.ctx.state==='suspended') void this.ctx.resume()
  }
  tone(from:number,to:number,len:number,volume:number,delay=0,type:OscillatorType='sine'){
    if(!this.ctx||this.muted) return
    const c=this.ctx,t=c.currentTime+delay, osc=c.createOscillator(), gain=c.createGain()
    osc.type=type
    osc.frequency.setValueAtTime(from,t)
    osc.frequency.exponentialRampToValueAtTime(to,t+len)
    gain.gain.setValueAtTime(0,t)
    gain.gain.linearRampToValueAtTime(volume,t+.008)
    gain.gain.exponentialRampToValueAtTime(.0001,t+len)
    osc.connect(gain).connect(c.destination)
    osc.start(t); osc.stop(t+len)
  }
  burst(hz:number,length:number,gain:number){
    if(!this.ctx||this.muted)return
    const c=this.ctx,t=c.currentTime,buf=c.createBuffer(1,Math.ceil(c.sampleRate*length),c.sampleRate)
    const data=buf.getChannelData(0)
    for(let i=0;i<data.length;i++) data[i]=(Math.random()*2-1)*Math.sin(Math.PI*i/data.length)**2
    const src=c.createBufferSource(), filt=c.createBiquadFilter(),g=c.createGain()
    src.buffer=buf; filt.type='bandpass'
    filt.frequency.setValueAtTime(hz,t)
    filt.frequency.exponentialRampToValueAtTime(hz*.15,t+length)
    g.gain.value=gain
    src.connect(filt).connect(g).connect(c.destination)
    src.start()
  }
  hit(id:Food){
    const metal=['brass','metal','chip'].includes(foods[id][2])
    this.burst(metal?8300:3100,.18,.55)
    if (isCake(id)){
      this.tone(420,84,.17,.3,.05)
      this.tone(660,680,.26,.19,.12)
      this.tone(988,1010,.36,.12,.21)
    } else {
      if (metal) [987,1762,2450,3370].forEach((f,i)=>this.tone(f,f*.97,.39,.065,.05+i*.015))
      this.tone(metal?320:240,65,.33,.23,.09,'triangle')
    }
  }
  start(){[523,659,784].forEach((f,i)=>this.tone(f,f,.25,.16,.075*i))}
  end(){[784,659,523,392].forEach((f,i)=>this.tone(f,f,.42,.14,.135*i))}
}
