import * as T from 'three'

export type Flavour='cream'|'berry'|'matcha'|'cocoa'|'metal'|'chip'
const clamp=(v:number)=>Math.min(1,Math.max(0,v))
const smooth=(v:number)=>{const t=clamp(v);return t*t*(3-2*t)}

/** Infer small-scale relief from local contrast, never treating an entire dark
 * layer as a depression. Both outputs are linear data, independent of sRGB. */
export function pastryFields(p:Uint8ClampedArray,n:number,flavour:Flavour){
  const luma=new Float32Array(n*n),height=new Float32Array(n*n)
  const normal=new Uint8ClampedArray(n*n*4),orm=new Uint8ClampedArray(n*n*4)
  for(let i=0;i<n*n;i++)luma[i]=(p[i*4]*.32+p[i*4+1]*.56+p[i*4+2]*.12)/255
  for(let i=0;i<n*n;i++){
    const k=i*4,r=p[k]/255,g=p[k+1]/255,b=p[k+2]/255,l=luma[i]
    const u=i%n
    const avg=(luma[u>=4?i-4:i]+luma[u<n-4?i+4:i]+luma[i>=4*n?i-4*n:i]+luma[i<n*(n-4)?i+4*n:i])*.25
    const delta=l-avg
    const milk=smooth((l-.62)*4)*smooth((.32-r+b)*6)
    let glaze=0
    if(flavour==='berry'||flavour==='cocoa'){
      glaze=smooth((r-g-.1)*4.7)*smooth((b-g+.065)*8)
    }else if(flavour==='cream'){
      glaze=smooth((r-g-.21)*5)*smooth((.61-l)*7)
    }else if(flavour==='matcha'){
      glaze=smooth((.38-l)*8)
    }
    const softness=Math.max(milk*.67,glaze)
    const pore=Math.min(.3,Math.max(0,-delta-.016))*(1-softness)
    const tooth=(Math.sin(u*.37+l*.25)+Math.cos(u*1.31))*.006*milk
    // A few uneven knife striations on the cream, broader fruit and air pockets.
    height[i]=.45+delta*(1.38-.92*softness)+.19*milk+.11*glaze+.045*l-pore*.39+tooth
    orm[k]=255*clamp(1-1.7*pore)
    orm[k+1]=255*clamp(.82-.51*glaze-.34*milk+delta*.28)
    orm[k+2]=0
    orm[k+3]=255
  }
  for(let i=0;i<n*n;i++){
    const u=i%n
    const x=(height[u?i-1:i]-height[u<n-1?i+1:i])*1.65
    const y=(height[i<n*(n-1)?i+n:i]-height[i>=n?i-n:i])*1.65
    const f=127.5/Math.hypot(x,y,1)
    normal.set([127.5+x*f,127.5+y*f,127.5+f,255],i*4)
  }
  return {normal,orm,height}
}

function pixels(data:Uint8ClampedArray,n:number){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=n
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data.buffer as ArrayBuffer),n,n),0,0)
  const map=new T.CanvasTexture(canvas)
  map.anisotropy=4
  return map
}

/** A dark, machined plate around the moving mechanism. Uses a radial tool
 * finish instead of a second set of stationary gears beneath the real ones. */
function milled(chip:boolean){
  const n=512,bytes=new Uint8ClampedArray(n*n*4)
  for(let v=0;v<n;v++)for(let u=0;u<n;u++){
    const x=u-n*.5,y=v-n*.5,r=Math.hypot(x,y),a=Math.atan2(y,x)
    const grain=Math.sin(14.4*r+Math.sin(r*.3))*3+Math.cos(777.7*x+913.43*y)*3
    const grooves=Math.pow(.5+.5*Math.cos(r*.53),15)*10
    const c=39+grain-grooves+7*Math.cos(a*3)+8*Math.cos(a*2+.2)
    bytes.set(chip?[c*.38,c*1.7,c*1.51,255]:[c,c*1.17,c*1.4,255],(v*n+u)*4)
  }
  return pixels(bytes,n)
}

export function sectionFinish(flavour:Flavour,tint:number,relief?:(height:Float32Array,n:number,rgba:Uint8ClampedArray)=>void){
  const hard=flavour==='metal'||flavour==='chip'
  const material=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,
    roughness:hard?.39:1,metalness:hard?.78:0,color:tint,envMapIntensity:hard?1.2:.38})
  let disposed=false
  let resolve!:(success:boolean)=>void
  const ready=new Promise<boolean>(r=>{resolve=r})
  function setMap(map:T.Texture){
    map.colorSpace=T.SRGBColorSpace
    map.anisotropy=4
    material.color.set(0xffffff)
    material.map=map
    material.needsUpdate=true
    resolve(true)
  }
  if(typeof document==='undefined')resolve(false)
  else if(hard)setMap(milled(flavour==='chip'))
  else {
    const base=import.meta.env?.BASE_URL??'./'
    new T.TextureLoader().load(base+'pastry/'+flavour+'.png',map=>{
      if(disposed){map.dispose();return}
      const n=512
      const c=document.createElement('canvas')
      c.width=c.height=n
      const ctx=c.getContext('2d',{willReadFrequently:true})!
      ctx.drawImage(map.image,0,0,n,n)
      const rgba=ctx.getImageData(0,0,n,n).data
      const {normal,orm,height}=pastryFields(rgba,n,flavour)
      relief?.(height,n,rgba)
      material.normalMap=pixels(normal,n)
      material.normalScale.set(.86,.86)
      material.roughnessMap=pixels(orm,n)
      material.aoMap=material.roughnessMap
      material.metalnessMap=material.roughnessMap
      material.metalness=1 // blue is zero throughout this packed non-metallic map
      setMap(map)
    },undefined,()=>resolve(false))
  }
  function dispose(){
    if(disposed)return
    disposed=true;resolve(false)
    material.normalMap?.dispose()
    material.roughnessMap?.dispose()
    material.map?.dispose()
    material.dispose()
  }
  return {material,ready,dispose}
}

/** One pair of shared maps for the whole movement. Concentric tool marks,
 * linear brushing and fine grit follow the rotating local coordinate systems. */
export function machining(){
  const n=384
  const relief=new Uint8ClampedArray(n*n*4)
  const finish=new Uint8ClampedArray(n*n*4)
  let seed=455799
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296-.5}
  for(let y=0;y<n;y++){
    const brush=rand()
    for(let x=0;x<n;x++){
      const a=x-n*.5,b=y-n*.5,r=Math.hypot(a,b),angle=Math.atan2(b,a)
      const line=Math.cos(2.5*r+.6*Math.sin(r*.3))
      const milling=.024*line+.027*rand()
      const dx=milling*Math.cos(angle)+rand()*.021
      const dy=-milling*Math.sin(angle)+rand()*.021+brush*.054
      const k=(y*n+x)*4
      relief[k]=128*(1+dx);relief[k+1]=128*(1+dy);relief[k+2]=254;relief[k+3]=255
      const value=210+brush*16+rand()*21+line*5+18*Math.cos(5*angle+r*.02)
      finish[k]=value;finish[k+1]=value;finish[k+2]=value;finish[k+3]=255
    }
  }
  const normal=pixels(relief,n),grain=pixels(finish,n)
  return {normal,grain,dispose(){normal.dispose();grain.dispose()}}
}

export function applyMetalFinish(group:T.Group,brush:ReturnType<typeof machining>|undefined){
  group.traverse(node=>{
    if(!(node instanceof T.Mesh))return
    node.castShadow=node.receiveShadow=true
    if(!brush||!(node.material instanceof T.MeshStandardMaterial)||node.material.metalness<.25)return
    const geo=node.geometry,p=geo.getAttribute('position')
    const uv=new Float32Array(p.count*2)
    for(let j=0;j<p.count;j++){
      uv[j*2]=p.getX(j)+.5
      uv[j*2+1]=p.getY(j)+.5
    }
    geo.setAttribute('uv',new T.BufferAttribute(uv,2))
    node.material.map=brush.grain
    node.material.normalMap=brush.normal
    node.material.normalScale.set(.95,.95)
  })
}
