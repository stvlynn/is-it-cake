import * as T from 'three'
import {sectionFinish,applyMetalFinish,machining} from '../../src/pastry.ts'
import {mount} from '../../src/inset.ts'
import {crumbDetail} from '../../src/crumbDetail.ts'
import {dessertProfile,berryProfile} from './subjects.ts'

type Profile=[number,number][]
const clamp=T.MathUtils.clamp
const smooth=T.MathUtils.smoothstep
const sodaProfile:Profile=[
  [0,.0262],[.005,.027],[.006,.029],[.009,.032],[.012,.033],[.107,.033],
  [.109,.0329],[.110,.032],[.114,.029],[.115,.027],[.11565,.0267]
]

// A constrained tessellation keeps the seam flush against the exterior.
// The bottom stays a full chord of the support ring even at maximum pressure.
function section(profile:Profile,step:number,cols:number,uvAt:(y:number,z:number)=>number[]){
  const xyz:number[]=[],uv:number[]=[],index:number[]=[],colors:number[]=[]
  const h=profile.at(-1)![0],lo=profile[0][0],stride=cols+1
  function row(y:number,r:number){
    for(let j=0;j<=cols;j++){
      const z=(j*2/cols-1)*r,i=xyz.length/3
      xyz.push(0,y,z)
      const a=uvAt(y,z)
      uv.push(a[0],a[1])
      const d=Math.min(y-lo,h-y,r-Math.abs(z))
      const value=.68+.32*smooth(d,0,.0016)
      colors.push(value,value**1.12,value**1.36)
      if(i>=stride&&j)index.push(i-stride-1,i-1,i,i-stride-1,i,i-stride)
    }
  }
  row(...profile[0])
  for(let i=1;i<profile.length;i++){
    const [y,r]=profile[i-1],[end,b]=profile[i],n=Math.max(1,Math.ceil((end-y)/step))
    for(let k=1;k<=n;k++)row(y+(end-y)*k/n,r+(b-r)*k/n)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

export async function filling(second:boolean){
  const group=new T.Group()
  const profile=second?dessertProfile():sodaProfile
  const cols=second?208:114
  const g=section(profile,.00056,cols,(y,z)=>second?
    [.5+z/.14,.73+(y-.029)/.137]:[.485+z/.116,.5+(y-.058)/.119])
  const pos=g.attributes.position,uv=g.attributes.uv
  let secondSide:T.Group|undefined
  const finish=sectionFinish(second?'cocoa':'berry',0xffd38c,(height,n,rgba)=>{
    for(let i=0;i<pos.count;i++){
      const u=clamp(Math.round(uv.getX(i)*n),2,n-3)
      const v=clamp(Math.round((1-uv.getY(i))*n),2,n-3)
      const k=u+n*v
      const y=pos.getY(i),z=pos.getZ(i)
      const edge=smooth(Math.min(i%(cols+1),cols-i%(cols+1)),0,3)
        *smooth(y-profile[0][0],0,.0015)*smooth(profile.at(-1)![0]-y,0,.0015)
      const avg=height[k]*.48+(height[k+2]+height[k-2]+height[k-2*n]+height[k+2*n])*.13
      const ripple=Math.sin(z*452+y*221)*Math.sin(y*516-z*115)+.36*Math.sin(z*1987+y*2621)
      const depth=.00285*(avg-.47)+ripple*.00019
      pos.setX(i,clamp(depth,-.00125,.00125)*edge)
    }
    pos.needsUpdate=true
    g.computeVertexNormals()
    const crumbs=crumbDetail(g,rgba,n,.062)
    crumbs.name='Torn crumb'
    group.add(crumbs)
    secondSide=crumbDetail(g,rgba,n,.062,439712)
  })
  if(!await finish.ready)throw Error('No cream filling')
  // Three renders both sides of the same cut; the opposite faces meet again
  // if the two halves are moved back into the uncut pose.
  const surface=new T.Mesh(g,finish.material)
  surface.name='Sponge and berries'
  surface.receiveShadow=true
  group.add(surface)
  if(!second){
    // Thin aluminium band and internal lip keep the lid connected to the slice.
    for(const [y,depth,width] of [[.11645,.00165,.053],[.00042,.00084,.0526]]){
      const lip=new T.Mesh(new T.BoxGeometry(.0001,depth,width),
        new T.MeshStandardMaterial({color:0xefefed,metalness:.76,roughness:.33}))
      lip.geometry.translate(0,y,0)
      group.add(lip)
    }
  }
  if(second){
    const fruitFinish=sectionFinish('berry',0xe72e25)
    if(!await fruitFinish.ready)throw Error('Missing fruit texture')
    // The blade goes through the two berries lying exactly over its path.
    for(const s of [-1,1]){
      const pulp=section(berryProfile(),.0005,44,(y,z)=>[.527+z*7.45,.635+y*6.97])
      pulp.translate(0,.058,s*.0475)
      const mesh=new T.Mesh(pulp,fruitFinish.material)
      mesh.receiveShadow=true
      mesh.name='Fruit'
      group.add(mesh)
    }
  }
  const other=new T.Group()
  for(const m of group.children){
    if(m.name==='Torn crumb'){other.add(secondSide!);continue}
    if(m instanceof T.Mesh){
      const twin=m.clone()
      twin.geometry=m.geometry.clone()
      other.add(twin)
    }
  }
  return [group,other]
}

export function mechanism(half:T.Group,sign:number){
  const drive=mount('metal',sign,0,0,{diameter:.048,y:.029})
  applyMetalFinish(drive.group,machining())
  const frame=new T.Mesh(new T.TorusGeometry(.0242,.00132,14,112),
    new T.MeshStandardMaterial({color:0xd38a3e,metalness:.72,roughness:.24}))
  frame.rotation.y=Math.PI*.5
  frame.position.set(-sign*.0006,.029,0)
  const inset=new T.Group()
  drive.group.position.x=-sign*.0012
  inset.add(frame,drive.group)
  half.add(inset)
  return (gap:number,t:number)=>{
    inset.visible=gap>.0001
    inset.scale.x=smooth(gap,0,.0055)
    drive.update(t)
  }
}

// Tapered deposits left by the blade. Each half takes a different amount of
// cream from the same bands. Shape comes from the skinned top, not a decal.
export function buttercream(piece:T.Group,second:boolean,sign:number){
  const surface=piece.getObjectByName('Sponge and berries') as T.Mesh
  const pos=surface.geometry.attributes.position
  let seed=sign>0?9184:8738
  const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
  const coords:number[]=[],indices:number[]=[],colors:number[]=[]
  for(let i=0;i<46;i++){
    const rows=second?[.030,.031,.033]:[.028,.031,.044,.074,.092,.096]
    const height=rows[i%rows.length]+(random()-.5)*.005
    const radius=second?.065:.033
    const z=(i%2?1:-1)*(radius*(.71+.286*random()))
    const start=coords.length/3
    const size=.00044+.00092*random()
    const length=size*(2.2+random()*2.35)
    const a=(random()-.5)*1.5
    const bend=.00058+random()*.00124
    const bright=random()
    const cols=second?208:114
    const yRows=pos.count/(cols+1)
    for(let row=0;row<=9;row++){
      const s=row/9,l=(2*s-1)*length
      const fall=.05+Math.sin(s*Math.PI)**.56*(1.1-.29*s)
      for(let col=0;col<=6;col++){
        const f=col/3-1
        const side=f*size*fall
        const y=height+l*Math.cos(a)-side*Math.sin(a)
        const depth=z+l*Math.sin(a)+side*Math.cos(a)+s*s*.001
        const ix=Math.round(clamp(.5+depth/(radius*2),0,1)*cols)
        const iy=Math.round(clamp(y/(second?.058:.11565),0,1)*(yRows-1))
        const face=pos.getX(iy*(cols+1)+ix)
        const push=fall*bend*Math.sqrt(Math.max(0,1-f*f))*(.86+random()*.16)
        coords.push(face*.55-sign*(push-.00052),y,depth)
        const shade=(.75+.17*bright+.07*random())*(1-f*f*.21)
        colors.push(shade,shade*(.74+.17*bright),shade*(.6+.16*bright))
        if(row&&col){
          const n=start+row*7+col
          if(sign<0)indices.push(n-8,n-1,n,n-8,n,n-7)
          else indices.push(n-8,n,n-1,n-8,n-7,n)
        }
      }
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(coords,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const smears=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.54,side:T.DoubleSide}))
  smears.receiveShadow=true
  piece.add(smears)
}
