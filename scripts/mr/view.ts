import {MathUtils} from 'three'
const ease=MathUtils.smoothstep
const mint='#92ffe1'
const paper='#fffdf4'
const plum='rgba(18,23,36,.86)'
type P={x:number,y:number}
export function overlay(c:CanvasRenderingContext2D,t:number,points:P[],cuts:number[]){
  const scale=c.canvas.width/1600
  c.save()
  c.scale(scale,scale)
  const lens=c.createRadialGradient(800,450,280,800,450,987)
  lens.addColorStop(0,'rgba(19,11,15,0)');lens.addColorStop(.66,'rgba(19,11,15,.096)');lens.addColorStop(1,'rgba(16,11,14,.4)')
  c.fillStyle=lens;c.fillRect(0,0,1600,900)
  c.textBaseline='middle';c.textAlign='center'
  function text(s:string,x:number,y:number,size:number,color=paper,weight=600){
    c.font=weight+' '+size+'px "PingFang SC","Helvetica Neue",sans-serif'
    c.fillStyle=color;c.fillText(s,x,y)
  }
  function glass(x:number,y:number,w:number,h:number,color=plum){
    c.fillStyle=color
    c.strokeStyle='#ffffff50';c.lineWidth=1.35
    c.beginPath();c.roundRect(x-w/2,y-h/2,w,h,h/2)
    c.shadowColor='#13091839';c.shadowBlur=14;c.shadowOffsetY=6;c.fill()
    c.shadowBlur=c.shadowOffsetY=0;c.stroke()
  }
  function pip(x:number,y:number,r:number,color:string){
    c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle=color;c.fill()
  }
  // Keep provenance on screen, including when a single frame is shared.
  glass(185,845,290,46,'rgba(16,21,33,.75)')
  pip(65,845,5.2,'#ffcb73')
  text('头显视角模拟   /   MR  SIMULATION',196,846,16)
  const i=+(t>10.65),dt=t-cuts[i]
  const p=points[i],px=p.x/scale,py=p.y/scale
  const intro=1-ease(t,1.38,1.82)
  const outro=ease(t,21.81,22.35)
  if(intro>0||outro>0){
    c.globalAlpha=intro+outro
    const y=118+24*(1-c.globalAlpha)
    glass(800,y,outro?432:398,97)
    text(outro?'两刀完成    ·    50 分':'万物皆可切',800,y-15,32)
    text(outro?'草莓奶油  +100      /      机械表芯  −50':'桌面挑战    /    找出藏着蛋糕的物品',800,y+20,18,mint)
  }
  c.globalAlpha=ease(t,1.82,2.14)*(1-ease(t,21.36,21.8))*(1-ease(dt,1.68,2.6)*(1-ease(dt,4.55,5.65)))
  const focused=dt<0
  if(c.globalAlpha>0){
    const y=74
    glass(800,y,focused?312:302,59)
    const ink=i?'#ffc6a4':mint
    if(focused){
      text(i?'02 / 02':'01 / 02',708,y+1,19,mint)
      text(dt< -1.55?'对准物品':dt<-.95?'向下挥刀':'切入中',801,y,21)
      text(i?'100 分':'0 分',904,y+1,18)
    }else{
      text(i?'机械表芯':'草莓奶油',751,y+1,23)
      text(i?'−50':'＋100',886,y+1,24,ink)
    }
  }
  const lock=ease(dt,-2.85,-1.4)
  c.globalAlpha=ease(dt,-3.32,-2.73)*(1-ease(dt,-1.39,-1.1))
  if(c.globalAlpha>0){
    const spread=1+.16*(1-lock)
    const a=(i?202:124)*spread,b=(i?185:198)*spread
    c.lineCap='round';c.lineWidth=4.2
    c.strokeStyle=lock>.79?mint:paper
    c.shadowColor='#06111a88';c.shadowBlur=5;c.shadowOffsetY=1
    for(const k of [-1,1])for(const j of [-1,1]){
      const x=px+k*a,y=py+j*b
      c.beginPath();c.moveTo(x-k*28,y);c.lineTo(x-k*11,y);c.quadraticCurveTo(x,y,x,y-j*11);c.lineTo(x,y-j*28);c.stroke()
    }
    if(lock<1){
      const y=py+b*(2*lock-1)
      const line=c.createLinearGradient(px-a,0,px+a,0)
      line.addColorStop(0,'#9affe800');line.addColorStop(.5,mint);line.addColorStop(1,'#9affe800')
      c.fillStyle=line;c.fillRect(px-a,y,2*a,3)
    }
    glass(px,py+b+52,195,43)
    text(lock<.79?'正在选取':i?'草莓蛋糕  ·  已选中':'汽水罐  ·  已选中',px,py+b+52,17,lock<.79?paper:mint)
  }
  c.restore()
}
