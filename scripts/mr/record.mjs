import {chromium} from 'playwright'
import {createServer} from 'vite'
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'

// Only the synthetic room is requested. No permission to read a camera or microphone.
mkdirSync('.tools/mr',{recursive:true})
mkdirSync('release',{recursive:true})
const cache=JSON.parse(readFileSync('scripts/mr/maps.json','utf8'))
for(const {name,url,hash} of cache){
  const file='.tools/mr/'+name
  if(!existsSync(file)){
    const dl=spawn('curl',['-fsSL','--retry','2',url,'-o',file],{stdio:'inherit'})
    if((await once(dl,'exit'))[0])throw Error('Could not load '+name)
  }
  if(createHash('sha256').update(readFileSync(file)).digest('hex')!==hash)throw Error('Invalid environment file '+name)
}
const candidate=process.env.HOME+'/Library/Caches/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const server=await createServer({server:{host:'127.0.0.1',port:5327,hmr:false,watch:null},logLevel:'error'})
await server.listen()
let browser,ff
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(existsSync(candidate)?candidate:undefined),args:process.env.METAL?['--use-gl=angle','--use-angle=metal','--enable-gpu']:['--enable-unsafe-swiftshader']})
  const page=await browser.newPage()
  page.on('pageerror',e=>console.error(e))
  page.on('console',m=>{if(!m.text().includes('GPU stall'))console.log(m.text())})
  await page.goto(server.resolvedUrls.local[0]+'scripts/mr/index.html')
  const close=process.argv.includes('--slow')
  const width=Number(process.env.WIDTH||(close?1440:1920))
  await page.evaluate(async options=>{window.take=await (await import('/scripts/mr/scene.ts')).setup(...options)},[width,close])
  const sample=process.argv.slice(2).filter(s=>s!=='--slow').map(Number),fps=30, start=Date.now()
  const snap=async t=>Buffer.from(await page.evaluate(t=>window.take(t),t),'base64')
  if(sample.length){
    for(const t of sample)writeFileSync('.tools/mr/view-'+t+'.jpg',await snap(t))
    console.log('Sample seconds',(Date.now()-start)*.001)
  }else{
    ff=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-framerate',String(fps),'-f','image2pipe','-vcodec','mjpeg','-i','pipe:0','-an','-c:v','libx264','-threads','4','-crf','15','-preset','fast','-pix_fmt','yuv420p','-movflags','+faststart',close?'release/Soft-Cut-Study.mp4':'release/Tabletop-MR-Simulation.mp4'],{stdio:['pipe','ignore','inherit']})
    const done=once(ff,'close')
    for(let i=0;i<(close?16:24)*fps;i++){
      const time=close?(i<240?5:14.45)-1.32+(i%240)/90:i/fps
      const frame=await snap(time)
      if(!ff.stdin.write(frame))await once(ff.stdin,'drain')
      if(i%60===0)console.log('Frame',i,Math.round((Date.now()-start)*.001)+'s')
    }
    ff.stdin.end()
    if((await done)[0]!==0)throw Error('FFmpeg encoding failed')
  }
}finally{
  if(ff&&!ff.stdin.writableEnded)ff.stdin.end()
  await browser?.close()
  await server.close()
}
