import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { installTestCamera } from './test-camera.mjs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { pathToFileURL } from 'node:url'
const candidate=process.env.HOME+'/Library/Caches/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(existsSync(candidate)?candidate:undefined),args:['--enable-unsafe-swiftshader','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
const page=await browser.newPage({viewport:{width:1440,height:1080},deviceScaleFactor:1})
const file='release/Is-It-Cake-Closeups.mp4'
if(!existsSync('release/Is-It-Cake.html')){await browser.close();throw Error('Run npm run portable first')}
const fps=30
const ff=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-framerate',String(fps),'-f','image2pipe','-vcodec','mjpeg','-i','pipe:0','-an','-c:v','libx264','-threads','4','-crf','16','-preset','fast','-pix_fmt','yuv420p','-movflags','+faststart',file],{stdio:['pipe','ignore','inherit']})
const done=once(ff,'close')
page.on('pageerror',e=>console.error(e))
page.setDefaultTimeout(6500)
let x=970,y=695,f=0
async function shot(){
 await page.clock.fastForward(f%3===0?34:33)
 const buf=await page.screenshot({type:'jpeg',quality:96,timeout:12000})
 if(!ff.stdin.write(buf))await once(ff.stdin,'drain')
 if(f%60===0)console.log('Frame',f)
 f++
}
async function hold(n){for(let i=0;i<n;i++)await shot()}
async function move(u,v,n){
 const a=x,b=y
 for(let i=1;i<=n;i++){
  const t=0.5-0.5*Math.cos(Math.PI*i/n)
  x=a+(u-a)*t;y=b+(v-b)*t
  await page.mouse.move(x,y)
  await shot()
 }
}
async function press(){await page.mouse.down();await hold(3)}
async function lift(){await page.mouse.up();await shot()}
async function click(sel,n=13){
 const rect=await page.locator(sel+':visible').first().boundingBox()
 await move(rect.x+rect.width/2,rect.y+rect.height/2,n)
 await press();await lift()
}
async function label(text){
 await page.evaluate(text=>{document.querySelector('#footage').textContent=text},text)
}
const live=a=>'[data-live='+a+']'
async function status(){return page.locator('#liveStatus').textContent()}
try{
 await page.clock.install({time:new Date('2026-01-01T12:00:00Z')})
 await page.clock.pauseAt(new Date('2026-01-01T12:00:02Z'))
 await page.goto(pathToFileURL(process.cwd()+'/release/Is-It-Cake.html').href)
 for(let n=0;n<60&&!await page.locator('[data-state=ready] .brand').count();n++){
   await page.clock.fastForward(35);await page.waitForTimeout(100)
 }
 await page.evaluate(()=>{
   const pointer=document.createElement('div'),tag=document.createElement('div')
   tag.id='footage'
   tag.style.cssText='position:fixed;z-index:10000;bottom:32px;left:34px;padding:10px 16px;border-radius:24px;color:#fff9e9;font:700 17px "PingFang SC",sans-serif;background:#141c32cb;border:1px solid #ffffff4c;pointer-events:none'
   pointer.style.cssText='position:fixed;z-index:10001;left:-11px;top:-11px;width:22px;height:22px;border-radius:50%;background:#fff9e9d9;box-shadow:0 1px 6px #1519337a,0 0 0 2px #fff9e9;pointer-events:none;border:3px solid #202341;transform:translate(-99px,-99px)'
   document.body.append(pointer,tag)
   window.addEventListener('pointermove',e=>pointer.style.transform='translate('+e.clientX+'px,'+e.clientY+'px)')
   window.addEventListener('pointerdown',()=>{pointer.style.background='#ff5459';pointer.style.boxShadow='0 0 0 10px #ff545946,0 0 0 2px #fff9e9'})
   window.addEventListener('pointerup',()=>{pointer.style.background='#fff9e9d9';pointer.style.boxShadow='0 1px 6px #1519337a,0 0 0 2px #fff9e9'})
 })
 await label('浏览器实录  ·  实拍照片')
 await page.mouse.move(x,y)
 await hold(19)
 await click('[data-do=live]',19)
 await page.locator('#upload').setInputFiles('tests/assets/apple.jpg')
 for(let n=0;n<30&&!String(await status()).includes('照片');n++){await page.clock.fastForward(50);await page.waitForTimeout(70)}
 if(!String(await status()).includes('照片'))throw Error('photo missing')
 const lens=await page.locator('#lens').boundingBox()
 const at=(a,b,n)=>move(lens.x+a*lens.width,lens.y+b*lens.height,n)
 await at(.54,.49,26);await press();await lift();await hold(12)
 await at(.49,.12,18);await press();await at(.53,.82,14);await lift()
 await at(.94,.9,22);await hold(19)
 console.log('First filling',await status())
 async function closeup(frames,span=.08){
   await click(live('macro'),14)
   await at(.65,.60,22)
   await press()
   await at(.65+span,.61,frames)
   await at(.63,.61,frames)
   await lift()
   await at(.94,.93,13)
   await hold(13)
 }
 await closeup(24)
 await click(live('flavor'),15);await hold(39)
 await click(live('flavor'),5);await hold(36)
 await click(live('go'),12);await hold(6)
 await at(.61,.15,17);await press();await at(.425,.83,15);await lift()
 await at(.96,.73,16);await hold(23)
 console.log('Second cut',await status())
 await click(live('flavor'),14);await hold(44)
 console.log('Mechanism',await status())
 await closeup(53,.11)
 await hold(42)
 await click(live('flavor'),14);await hold(37)
 console.log('Electronics',await status())
 await closeup(20)
 await page.locator(live('back')).evaluate(el=>el.click())
 await page.evaluate(installTestCamera)
 await page.locator('[data-do=live]').first().evaluate(el=>el.click())
 for(let n=0;n<6;n++){await page.clock.fastForward(120);await page.waitForTimeout(50)}
 await label('浏览器实录  ·  模拟相机')
 await page.mouse.move(990,630)
 x=990;y=630
 await hold(11);await click(live('challenge'),18)
 await at(.50,.48,23);await press();await lift();await hold(30)
 console.log('Challenge',await page.locator('#instructions').textContent())
 await at(.50,.10,19);await press();await at(.51,.83,14);await lift();await at(.96,.84,16);await hold(31)
 console.log('End',await page.locator('#instructions').textContent(),f)
}finally{
 ff.stdin.end()
 const [code]=await done
 await browser.close()
 if(code!==0) throw Error('encoding failed')
}
