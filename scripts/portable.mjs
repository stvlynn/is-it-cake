// Keep the offline browser edition usable with a double click and no local server.
import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs'
const uri=(path,mime)=>'data:'+mime+';base64,'+readFileSync('dist/'+path).toString('base64')
const files=readdirSync('dist/assets')
const read=suffix=>readFileSync('dist/assets/'+files.find(n=>n.endsWith(suffix)),'utf8')
const css=read('.css').replace(/url\(\.\/([^)]+)\)/g,(_,font)=>'url('+uri('assets/'+font,'font/'+font.split('.').pop())+')')
const data={}
for(const dir of ['fillings','models']){
  for(const file of readdirSync('dist/'+dir)){
    if(!/\.(png|glb)$/.test(file))continue
    data[dir+'/'+file]=uri(dir+'/'+file,dir==='models'?'model/gltf-binary':'image/png')
  }
}
const script=read('.js').replace(/<\/script/gi,'<\\/script')
const notices=readdirSync('dist/licenses').map(name=>name+'\n'+readFileSync('dist/licenses/'+name,'utf8')).join('\n\n')
const html=readFileSync('dist/index.html','utf8')
  .replace('</body>',()=>'<script type="text/plain" id="licenses">'+notices+'</script></body>')
  .replace(/<link rel="stylesheet"[^>]+>/,()=>'<style>'+css+'</style>')
  .replace(/<script type="module".*?<\/script>/,()=>'<script type="module">window.CakeBundle='+JSON.stringify(data)+';\n'+script+'</script>')
  .replaceAll('./cake.svg',uri('cake.svg','image/svg+xml'))
mkdirSync('release',{recursive:true})
writeFileSync('release/Is-It-Cake.html',html)
