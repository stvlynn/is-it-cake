import * as T from 'three'

type Profile = [z:number,bottom:number,spine:number,halfWidth:number]
type Ring = [z:number,y:number,halfWidth:number,halfHeight:number]
const {sin,cos,PI}=Math
const tau=PI*2

function grain(w:number,h:number,sample:(x:number,y:number,noise:number)=>number[]){
  let seed=792351
  const data=new Uint8ClampedArray(w*h*4)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    data.set([...sample(x,y,seed/4294967296-.5),255],4*(x+y*w))
  }
  const map=new T.DataTexture(new Uint8Array(data.buffer),w,h)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=8
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}

// Etch the same maker's mark into both faces. UVs follow the face being
// viewed so the engraving reads left-to-right from either side of the blade.
function bladeMap(side:number){
  const image=grain(1024,256,(u,v,noise)=>{
    const x=side>0?1023-u:u
    const wave=20*sin(x*.009)+8*sin(x*.042)+4*sin(x*.083+v*.03)
    const lines=sin((v+wave)*1.15+sin(v*.26)+sin(x*.032)*1.9)
    const damask=(12*lines+6*cos(lines*5))*T.MathUtils.smoothstep(157-v,0,93)
    const brush=3*sin(x*3.087)+3*sin(x*1.53+v*.01)+noise*10
    const light=21*sin(x*.016+v*.012)+8*cos(x*.037+v*.019)
    const c=196+damask+brush+light+v*.095
    return [c-7,c+2,c+7]
  })
  const data=image.image.data
  const ox=side>0?76:806,oy=152
  function line(a:number,b:number,c:number,d:number,r=1.6){
    for(let y=Math.floor(Math.min(b,d)-r);y<=Math.ceil(Math.max(b,d)+r);y++){
      for(let x=Math.floor(Math.min(a,c)-r);x<=Math.ceil(Math.max(a,c)+r);x++){
        const t=T.MathUtils.clamp(((x-a)*(c-a)+(y-b)*(d-b))/((c-a)**2+(d-b)**2),0,1)
        if(Math.hypot(x-a-t*(c-a),y-b-t*(d-b))<=r){
          data.set([39,49,53,255],4*(ox+x+(oy+y)*1024))
        }
      }
    }
  }
  function stroke(x:number,points:number[][]){
    for(let j=1;j<points.length;j++)line(x+points[j-1][0],points[j-1][1],x+points[j][0],points[j][1])
  }
  stroke(0,[[1,0],[31,0],[31,20],[24,26],[1,11],[1,0]])
  line(1,11,31,20);line(1,6,31,11);line(24,33,25,33,3.3)
  stroke(46,[[12,17],[2,17],[0,15],[0,11],[12,6],[12,2],[10,0],[0,0]])
  stroke(67,[[0,17],[0,0],[11,0]])
  line(86,17,86,0)
  stroke(96,[[12,17],[3,17],[0,14],[0,3],[3,0],[12,0]])
  stroke(117,[[12,17],[0,17],[0,0],[12,0]]);line(117,8,126,8)
  line(46,-8,129,-8,.8)
  return image
}

export function knife():T.Group {
  const group=new T.Group()
  group.name='Pastry knife'
  const steel=new T.MeshStandardMaterial({color:0xe8eff5,metalness:.84,roughness:.22,envMapIntensity:1.24})
  const bevel=new T.MeshStandardMaterial({color:0xf6fcff,metalness:.74,roughness:.16,envMapIntensity:1.48})
  const brass=new T.MeshStandardMaterial({color:0xe7b66b,metalness:.72,roughness:.29})
  const dark=new T.MeshStandardMaterial({color:0x17262b,metalness:.54,roughness:.34})
  const teal=new T.MeshStandardMaterial({color:0x79fce9,emissive:0x16f5cd,emissiveIntensity:1.24,roughness:.26})
  const wood=new T.MeshPhysicalMaterial({roughness:.34,clearcoat:.45,clearcoatRoughness:.24,
    map:grain(512,256,(u,v,n)=>{
      const a=v*tau/256
      const f=7*sin(6*a+u*.009)+sin(8*a+.04*u)+1.8*sin(.021*u+4*a)
      const stripe=cos(a*54+f*3.1+4*sin(a*9+u*.019))
      const t=8*sin(3*a+f*.18)+4*stripe+3*sin(f*16)+5*n
      return [58+t,33+t*.69,27+t*.51]
    })})
  function part(name:string,geo:T.BufferGeometry,mat:T.Material){
    const m=new T.Mesh(geo,mat)
    m.name=name
    m.castShadow=m.receiveShadow=true
    group.add(m)
    return m
  }
  function grid(name:string,rows:number,cols:number,mat:T.Material,flip:boolean,
                sample:(i:number,j:number)=>number[]){
    const positions:number[]=[],uv:number[]=[],idx:number[]=[]
    for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
      const [x,y,z,u,v]=sample(i,j)
      positions.push(x*.001,y*.001,z*.001)
      uv.push(u,v)
      if(i&&j){
        const d=i*cols+j,a=d-cols-1,b=a+1,c=d-1
        if(flip)idx.push(a,c,b,b,c,d)
        else idx.push(a,b,c,b,d,c)
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(idx)
    g.computeVertexNormals()
    return part(name,g,mat)
  }

  // Distal taper and a very shallow belly turn into a narrow, polished edge.
  // All profile coordinates are millimetres. Local origin is on that edge.
  const section:Profile[]=[
    [-86,2.3,2.66,.075],[-84,1.91,5.7,.22],[-79,1.23,11.6,.44],
    [-71,.63,18.4,.73],[-58,.2,26.4,.97],[-44,.05,32.1,1.12],
    [-28,0,35.9,1.28],[0,0,38.4,1.47],[34,0,39,1.54],[68,0,39,1.62],
    [83,0,38.6,1.66],[85,0,38.45,1.68],[86,.26,38.4,1.68],
  ]
  for(const s of [-1,1]){
    const face=new T.MeshStandardMaterial({map:bladeMap(s),metalness:.68,roughness:.302,envMapIntensity:1.12})
    function strip(name:string,points:number[][],mat:T.Material){
      grid(name,section.length,points.length,mat,s<0,(i,j)=>{
        const [z,y,h,r]=section[i],[u,v]=points[j]
        return [s*u*r,y+(h-y)*v,z,.5-s*z/172,v]
      })
    }
    strip('Honed edge',[[0,0],[.36,.047]],bevel)
    strip('Ground face',[[.36,.047],[.71,.21],[.96,.84],[1,.975]],face)
    strip('Spine',[[1,.975],[.75,1],[0,1]],steel)
  }
  // End faces complete the blade tang and tip.
  for(const i of [0,section.length-1]){
    const [z,y,h,r]=section[i]
    const outline=[[0,0],[.36,.047],[.71,.21],[.96,.84],[1,.975],[.75,1]]
    const both=[...outline,...outline.slice(1).reverse().map(([a,b])=>[-a,b])]
    const g=new T.ShapeGeometry(new T.Shape(both.map(([a,b])=>new T.Vector2(a*r*.001,(y+b*(h-y))*.001))))
    if(!i)g.rotateY(PI)
    part('Heel',g,steel).position.z=z*.001
  }

  function grip(name:string,stations:Ring[],mat:T.Material){
    return grid(name,stations.length,49,mat,false,(i,j)=>{
      const [z,cy,a,b]=stations[i],angle=tau*j/48
      const shape=(t:number)=>Math.sign(t)*Math.abs(t)**.78
      return [a*shape(cos(angle)),cy+b*shape(sin(angle)),z,i/(stations.length-1),j/48]
    })
  }
  grip('Forged bolster',[[83,26,1.35,11.6],[85,25.8,3,12.4],[87,25.4,6.5,13.1],
    [91,25,9.2,13.6],[94,25,9.75,13.6],[95,25,9.6,13.35]],steel)
  grip('Collar',[[95,25,9.6,13.35],[95.5,25,9.9,13.5],[100,25,9.9,13.5]],dark)
  grip('Status inlay',[[96.5,25,10,13.6],[98.25,25,10,13.6]],teal)
  grip('Gold ferrule',[[100,25,9.9,13.5],[101,25,9.98,13.58],[102,25,9.88,13.48]],brass)
  grip('Oiled walnut',[[102,25,9.88,13.48],[107,25.8,9.5,12.5],[116,26.8,9.4,11.9],
    [129,27.25,10,12.65],[144,27.1,10.7,13.4],[161,26,11.25,13.85],
    [175,24.6,11.65,14.15],[188,22.5,11.85,14.67],[193,21.7,11.64,14.8]],wood)
  grip('Heel trim',[[193,21.7,11.64,14.8],[194.5,21.42,11.7,14.87]],brass)
  grip('End cap',[[194.5,21.42,11.7,14.87],[197,21.2,11.63,14.8],
    [199,21,11,14.2],[199.8,21,9,12.2],[200,21,.001,.001]],dark)
  for(const s of [-1,1])for(const [z,y,r] of [[116,26.8,9.4],[144,27.1,10.7],[175,24.6,11.65]]){
    for(const [radius,depth,x,mat] of [[2.9,.8,r,brass],[1.82,.25,r+.42,dark],
      [.93,.25,r+.59,brass]] as const){
      const pin=part('Mosaic pin',new T.CylinderGeometry(radius*.001,radius*.001,depth*.001,24),mat)
      pin.rotation.z=PI/2
      pin.position.set(s*x*.001,y*.001,z*.001)
    }
  }
  return group
}
