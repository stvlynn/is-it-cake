import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const {sin,cos,PI}=Math,tau=PI*2
const vec=(x:number,y:number,z:number)=>new T.Vector3(x,y,z)
const radial=(r:number,a:number,y:number)=>vec(r*sin(a),y,r*cos(a))
const paint=(color:number,roughness=.53)=>new T.MeshStandardMaterial({color,roughness,vertexColors:true})
function place(g:T.Group,geometry:T.BufferGeometry,mat:T.Material,center:T.Vector3){
  const mesh=new T.Mesh(geometry,mat)
  mesh.position.copy(center).multiplyScalar(.001)
  mesh.castShadow=mesh.receiveShadow=true
  g.add(mesh)
  return mesh
}

// The two cut berries are upright, centred at (0,.058,±.0475).
export function berryProfile():[number,number][] {
  return Array.from({length:45},(_,i)=>{
    const t=i/44,u=1-t
    return [(.028*t+.081*u)*t*t,(.0065*u*u+.05454*u*t+.027*t*t)*u]
  })
}

function grid(rows:number,segments:number,sample:(i:number,j:number)=>[T.Vector3,T.Color],reverse=false){
  const v:number[]=[],columns:number[]=[],uv:number[]=[],index:number[]=[]
  for(let i=0;i<rows;i++)for(let j=0;j<segments;j++){
    const [p,c]=sample(i,j)
    v.push(p.x*.001,p.y*.001,p.z*.001)
    columns.push(c.r,c.g,c.b)
    uv.push(j/segments,i/(rows-1))
    if(i){
      const a=(i-1)*segments+j,b=(i-1)*segments+(j+1)%segments
      const d=a+segments,e=b+segments
      if(reverse)index.push(a,d,b,b,d,e)
      else index.push(a,b,d,b,e,d)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(v,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(columns,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

class Flecks {
  parts:T.BufferGeometry[]=[]
  source:T.BufferGeometry
  constructor(source:T.BufferGeometry){this.source=source}
  add(p:T.Vector3,radii:T.Vector3,euler:T.Euler,paint:number){
    const geo=this.source.clone()
    const matrix=new T.Matrix4().compose(p.clone().multiplyScalar(.001),
      new T.Quaternion().setFromEuler(euler),radii.clone().multiplyScalar(.001))
    geo.applyMatrix4(matrix)
    const c=new T.Color(paint)
    const rgb=new Float32Array(geo.attributes.position.count*3)
    for(let i=0;i<rgb.length;i+=3) c.toArray(rgb,i)
    geo.setAttribute('color',new T.BufferAttribute(rgb,3))
    this.parts.push(geo)
  }
  bake(g:T.Group,mat:T.Material){
    place(g,mergeGeometries(this.parts),mat,vec(0,0,0))
    this.source.dispose()
    for(const piece of this.parts)piece.dispose()
  }
}

function fruit(g:T.Group,center:T.Vector3,rng:()=>number,seeds:Flecks,skin:T.Material){
  const profile=berryProfile()
  const onBlade=Math.abs(center.x)<1
  const lean=onBlade?0:1.4*(rng()-.5)
  const squash=onBlade?1:.91+rng()*.14
  const pits:{a:number,y:number,r:number}[]=[]
  for(let i=0;i<9;i++){
    const k=6+4*i
    const y=profile[k][0]*1000,r=profile[k][1]*1000
    const slope=Math.atan2(profile[k+1][1]-profile[k-1][1],profile[k+1][0]-profile[k-1][0])
    const count=Math.max(4,Math.round(r*1.83))
    for(let j=0;j<count;j++){
      const a=(j+.24+(i%2)*.52+.27*(rng()-.5))*tau/count
      const dy=(rng()-.5)*.72
      const yy=y+dy*cos(slope),rr=r+dy*sin(slope)
      if(Math.abs(center.x+rr*sin(a))<.78)continue
      pits.push({a,y:yy,r:rr})
      const point=radial(rr-.21*cos(slope),a,yy+.21*sin(slope))
      point.x+=lean*(yy/19)**2
      point.y*=squash
      point.add(center)
      seeds.add(point,vec(.20+rng()*.07,.41+rng()*.15,.17),new T.Euler(slope,a,(rng()-.5)*.5,'YXZ'),
        [0xf5b850,0xffcd7c,0xd2772d,0xd77f33][j%4])
    }
  }
  const mesh=grid(profile.length,80,(i,j)=>{
    const [h,radius]=profile[i],a=tau*j/80,y=h*1000,r=radius*1000
    let pit=0
    for(const p of pits){
      if(Math.abs(p.y-y)>2.6)continue
      const d=2*r*p.r*(1-cos(a-p.a))/.44+((p.y-y)**2+(p.r-r)**2)/1.13
      if(d<8)pit+=Math.exp(-d)
    }
    const variation=(.011*sin(3*a+y*.15)+.008*cos(5*a+y*.32))*sin(a)**2
    const point=radial(Math.max(0,r*(1+variation)-.44*pit),a,y)
    point.x+=lean*(y/19)**2
    point.y*=squash
    const c=new T.Color(0xb00214).lerp(new T.Color(0xff2521),.28+.19*cos(5*a)+.15*y/28)
    c.multiplyScalar((.89+.19*rng())*(1-.73*pit)*Math.min(1,.34+y/6))
    return [point,c]
  })
  place(g,mesh,skin,center)
}

// Sweep a six-fluted nozzle along an actual tapering helix. The last quarter
// turn slows and lifts to leave a curled piping tip instead of a rounded cap.
function chantilly(g:T.Group,a:number,rng:()=>number,cream:T.Material){
  const turn=1.89+.16*rng(),height=19.8+2*rng()
  function center(t:number) {
    const r=7.35*(1-t)**1.23*Math.min(1,.32+t*7)
    const u=a+turn*tau*t
    return radial(r,u,2.8+height*t+3.1*t**10).add(radial(3.8*t**9,a+.53,0))
  }
  const geo=grid(76,30,(i,j)=>{
    const t=i/75,phi=tau*j/30
    const mid=center(t)
    const tangent=center(Math.min(1,t+.001)).sub(center(Math.max(0,t-.001))).normalize()
    const up=radial(1,a+turn*tau*t,0)
    const b=up.clone().cross(tangent).normalize()
    const n=tangent.clone().cross(b).normalize()
    const ridge=.5+.5*cos(6*phi+2*t)
    const radius=(6.8-2.4*t)*(1-t**7)*(.82+.37*ridge**1.5)*Math.min(1,t*32)
    const p=mid.addScaledVector(n,cos(phi)*radius).addScaledVector(b,sin(phi)*radius)
    const shade=(.65+.32*ridge)*Math.min(1,.38+p.y*.094)
    return [p,new T.Color(0xfff7e9).multiplyScalar(shade)]
  },true)
  place(g,geo,cream,radial(49,a,57.35))
}

function mint(g:T.Group,side:number,leaf:T.Material){
  const center=vec(side*26,58.18,side*9)
  for(const [angle,length,w,lift] of [[-.32,21,6,6],[.55,17,5.4,8],[1.42,14,4.1,4]]){
    const geom=new T.PlaneGeometry(1,1,8,24)
    const p=geom.attributes.position,uv=geom.attributes.uv
    const shade:number[]=[]
    for(let i=0;i<p.count;i++){
      const t=uv.getY(i),u=uv.getX(i)*2-1
      const half=w*Math.sin(t*PI)**.78*(.94+.06*cos(t*tau*12))
      const x=-side*length*t,z=u*half
      const y=lift*t+2.2*sin(t*PI)+Math.abs(z)*.24+.21*cos(39*t-3*Math.abs(u))
      p.setXYZ(i,(x*cos(angle)-z*sin(angle))*.001,y*.001,(x*sin(angle)+z*cos(angle))*.001)
      const c=new T.Color(u===0?0x98ad4c:0x447d26)
      c.multiplyScalar(.77+.25*sin(t*PI)+.15*cos(39*t-3*Math.abs(u)))
      shade.push(c.r,c.g,c.b)
    }
    geom.setAttribute('color',new T.Float32BufferAttribute(shade,3))
    geom.computeVertexNormals()
    place(g,geom,leaf,center)
  }
}

export function garnish(g:T.Group,rng:()=>number) {
  const crumbs=new Flecks(new T.IcosahedronGeometry(1,0))
  const seeds=new Flecks(new T.SphereGeometry(1,6,4))
  const cream=paint(0xffffff,.55)
  const fruitSkin=new T.MeshPhysicalMaterial({vertexColors:true,roughness:.345,clearcoat:.17,clearcoatRoughness:.3})
  for(let j=0;j<6;j++){
    const a=tau*j/6
    fruit(g,radial(j%3===0?47.5:46+rng()*3,a,58),rng,seeds,fruitSkin)
    chantilly(g,a+PI/6+.047*(rng()-.5),rng,cream)
  }
  const leaf=paint(0xffffff,.53)
  leaf.side=T.DoubleSide
  mint(g,1,leaf)
  mint(g,-1,leaf)
  seeds.bake(g,paint(0xffffff,.47))
  for(let j=0;j<930;j++){
    const a=tau*rng(),u=rng()
    const size=.22+1.6*rng()**2
    const y=size*1.24+u*u*(8+2.5*sin(12*a)+1.8*cos(6*a))
    const p=radial(65.09,a,y)
    if(Math.abs(p.x)<1.45)continue
    crumbs.add(p,vec(size*1.2,size*.8,size*.4),new T.Euler(rng()*.66,a,rng()*tau,'YXZ'),
      [0xbb6d29,0x965429,0xf0b75a,0xe69d4a,0xf7ce90,0xd18039][j%6])
  }
  for(let j=0;j<190;j++){
    const a=tau*rng(),p=radial(65.24,a,3.7+rng()*7.4)
    if(Math.abs(p.x)<4)continue
    crumbs.add(p,vec(1.65+rng()*1.8,1.32+rng()*.78,.45),new T.Euler(.13,a,rng()*2.7,'YXZ'),
      [0xffdda0,0xc5853a,0xf4c178,0xeab55d][j%4])
  }
  for(let j=0;j<90;j++){
    const a=tau*rng(),p=radial(17+20*rng(),a,58.25)
    if(Math.abs(p.x)<1.4)continue
    const size=.22+rng()*.74
    crumbs.add(p,vec(size*1.2,size*.76,size*.58),new T.Euler(rng(),a,rng()),
      [0xd0c365,0x82902b,0xc4bb69,0xeacb6a][j%4])
  }
  crumbs.bake(g,paint(0xffffff,.74))
}
