// Executed inside the isolated Playwright page. Never reads a physical camera.
export function installTestCamera(){
  window.CakeCamera={
    start(){
     const c=document.createElement('canvas'); c.width=c.height=512
     const p=c.getContext('2d')
     p.fillStyle='#e5d4b3';p.fillRect(0,0,512,512)
     for(let j=0;j<5000;j++){p.fillStyle=j%2?'#ffffff17':'#996b2210';p.fillRect(Math.random()*512,Math.random()*512,12,1)}
     const bg=p.getImageData(0,0,512,512);let i=0
     window.bridge=setInterval(()=>{
       p.putImageData(bg,0,0)
       p.save();p.translate(Math.sin(i++*.16)*12,0)
       p.fillStyle='#164d72'
       p.beginPath();p.roundRect(188,120,136,280,36);p.fill()
       p.fillStyle='#142150';p.beginPath();p.roundRect(210,80,90,55,12);p.fill()
       p.fillStyle='#e8f4ea';p.fillRect(188,200,136,99)
       p.fillStyle='#164d72';p.font='bold 27px Arial';p.fillText('DRINK',209,261)
       p.restore()
       window.cakeFrame(c.toDataURL('image/jpeg',.9))
     },90)
    },
    stop(){clearInterval(window.bridge)}
  }
}
