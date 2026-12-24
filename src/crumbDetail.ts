import * as T from 'three'

const grid=256
const clamp=(x:number)=>Math.max(0,Math.min(1,x))

// Rasterise the actual cut in its UV coordinates once. The section is built
// from thin strips, so selecting random triangles directly would overpopulate
// thin rows and the curved, tightly tessellated edges.
function footprint(geo:T.BufferGeometry){
  const pos=geo.getAttribute('position'),uv=geo.getAttribute('uv'),idx=geo.index
  const xyz=new Float32Array(grid*grid*3)
  const margin=new Uint8Array(grid*grid)
  const count=idx?idx.count:pos.count
  for(let t=0;t+2<count;t+=3){
    const a=idx?idx.getX(t):t,b=idx?idx.getX(t+1):t+1,c=idx?idx.getX(t+2):t+2
    const x=uv.getX(a)*grid-.5,y=uv.getY(a)*grid-.5
    const dx=uv.getX(b)*grid-.5-x,dy=uv.getY(b)*grid-.5-y
    const ex=uv.getX(c)*grid-.5-x,ey=uv.getY(c)*grid-.5-y
    const det=dx*ey-ex*dy
    if(Math.abs(det)<1e-7)continue
    const begin=Math.max(1,Math.ceil(x+Math.min(0,dx,ex)))
    const end=Math.min(grid-2,Math.floor(x+Math.max(0,dx,ex)))
    const low=Math.max(1,Math.ceil(y+Math.min(0,dy,ey)))
    const high=Math.min(grid-2,Math.floor(y+Math.max(0,dy,ey)))
    for(let j=low;j<=high;j++) for(let i=begin;i<=end;i++){
      const v=((i-x)*ey-(j-y)*ex)/det, w=((j-y)*dx-(i-x)*dy)/det
      if(v< -1e-6 || w< -1e-6 || v+w>1.000001)continue
      const p=i+j*grid
      margin[p]=255
      xyz[3*p]=(1-v-w)*pos.getX(a)+v*pos.getX(b)+w*pos.getX(c)
      xyz[3*p+1]=(1-v-w)*pos.getY(a)+v*pos.getY(b)+w*pos.getY(c)
      xyz[3*p+2]=(1-v-w)*pos.getZ(a)+v*pos.getZ(b)+w*pos.getZ(c)
    }
  }
  // Chessboard distance protects the cut edge and any through-holes.
  for(let i=grid+1;i<margin.length-grid-1;i++) if(margin[i]){
    margin[i]=1+Math.min(margin[i-1],margin[i-grid-1],margin[i-grid],margin[i-grid+1])
  }
  const sites:number[]=[]
  for(let i=margin.length-grid-2;i>grid;i--)if(margin[i]){
    margin[i]=Math.min(margin[i],1+Math.min(margin[i+1],margin[i+grid-1],margin[i+grid],margin[i+grid+1]))
    if(margin[i]>=4)sites.push(i)
  }
  return {xyz,margin,sites}
}

class Surface {
  pos:number[]=[]
  rgb:number[]=[]
  tri:number[]=[]
  vertex(p:T.Vector3,c:T.Color,gain:number){
    this.rgb.push(clamp(c.r*gain),clamp(c.g*gain),clamp(c.b*gain))
    return this.pos.push(p.x,p.y,p.z)/3-1
  }
  join(a:number,b:number,n:number){
    for(let i=0;i<n;i++){
      const j=(i+1)%n
      this.tri.push(a+i,a+j,b+j,a+i,b+j,b+i)
    }
  }
  close(start:number,n:number,tip:number,reverse:boolean){
    for(let i=0;i<n;i++){
      const j=(i+1)%n
      this.tri.push(start+(reverse?j:i),start+(reverse?i:j),tip)
    }
  }
  emit(group:T.Group,name:string,roughness:number){
    if(!this.tri.length)return
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(this.pos,3))
    geometry.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3))
    geometry.setIndex(this.tri)
    geometry.computeVertexNormals()
    const material=new T.MeshStandardMaterial({name,vertexColors:true,roughness,envMapIntensity:.52})
    const m=new T.Mesh(geometry,material)
    m.name=name
    m.castShadow=m.receiveShadow=true
    group.add(m)
  }
}

/** Surface microgeometry, shared by the two halves. Opposite sides of each
 * morsel project from the same sculpted cut, so neither copy needs an offset.
 * Bitmap rows are top-first, Three.js UVs are bottom-first. */
export function crumbDetail(geo:T.BufferGeometry,rgba:Uint8ClampedArray,n:number,size:number,pattern=982063):T.Group {
  const group=new T.Group()
  group.name='Pastry relief'
  if(!geo.getAttribute('position')||!geo.getAttribute('uv')||!(size>0)||n<1||rgba.length<4*n*n)return group
  const {xyz,margin,sites}=footprint(geo)
  if(!sites.length)return group
  let state=pattern
  const rand=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296)
  const crumb=new Surface(),cream=new Surface(),fruit=new Surface()
  const address=(x:number,y:number)=>4*(Math.floor(clamp((x+.5)/grid)*(n-1))+
    n*Math.floor(clamp(1-(y+.5)/grid)*(n-1)))
  const lum=(i:number)=>rgba[i]*.29+rgba[i+1]*.59+rgba[i+2]*.12
  const milk=(i:number)=>rgba[i]>177 && rgba[i+1]>156 && rgba[i+2]>130 &&
    rgba[i]-rgba[i+2]<77 && rgba[i]-rgba[i+1]<49
  const berry=(i:number)=>rgba[i]>133 && rgba[i]-rgba[i+1]>48 &&
    rgba[i+1]-rgba[i+2]<40 && rgba[i+2]<181
  const color=new T.Color(),silk=new T.Color(0xfff6dc),seed=new T.Color(0xffc271)
  const along=new T.Vector3(),up=new T.Vector3(),normal=new T.Vector3(),point=new T.Vector3()
  const delta=new T.Vector3()
  let x=0,y=0
  // Conform even long drags of icing to the surface by bilinear interpolation.
  function vertex(batch:Surface,u:number,v:number,z:number,shade:number){
    const a=x+u,b=y+v, i=Math.floor(a),j=Math.floor(b), s=a-i,t=b-j
    const o=(i+j*grid)*3
    const channel=(k:number)=>(1-t)*((1-s)*xyz[k]+s*xyz[k+3])+t*((1-s)*xyz[k+grid*3]+s*xyz[k+grid*3+3])
    point.set(channel(o),channel(o+1),channel(o+2)).addScaledVector(normal,z)
    return batch.vertex(point,color,shade)
  }

  // Two irregular shoulders, with independent high points on the two faces.
  function piece(batch:Surface,a:number,b:number,w:number,h:number,lift:number,
                 angle:number,ragged:number,sides:number){
    const c=Math.cos(angle),s=Math.sin(angle)
    const start=batch.pos.length/3
    const phase=rand()*Math.PI
    const ring:number[]=[]
    for(let k=0;k<sides;k++)ring.push(1+ragged*(rand()-.5))
    for(const sign of [-1,1]) for(let k=0;k<sides;k++){
      const theta=phase+Math.PI*2*k/sides
      const u=w*ring[k]*Math.cos(theta),v=h*ring[k]*Math.sin(theta)
      vertex(batch,a+c*u-s*v,b+s*u+c*v,sign*lift*(.26+.31*rand()),.65+.36*rand())
    }
    batch.join(start,start+sides,sides)
    for(const sign of [-1,1]){
      const tip=vertex(batch,a+c*w*(rand()-.5)*.52,b+s*w*(rand()-.5)*.52,sign*lift,1.06+.18*rand())
      batch.close(start+(sign>0?sides:0),sides,tip,sign<0)
    }
  }
  // Tiny dark pores have a light shoulder and a recessed, occluded centre.
  function pore(w:number,lift:number){
    const base=crumb.pos.length/3, phase=rand()*Math.PI
    for(const sign of [-1,1])for(let j=0;j<5;j++){
      const t=phase+j*Math.PI*.4,r=w*(.68+rand()*.41)
      vertex(crumb,r*Math.cos(t),r*Math.sin(t)*.72,sign*lift, .74+.32*rand())
    }
    crumb.join(base,base+5,5)
    crumb.close(base,5,vertex(crumb,0,0,-lift*.25,.21),true)
    crumb.close(base+5,5,vertex(crumb,0,0,lift*.25,.21),false)
  }

  // A folded ribbon, tapering in the direction the knife dragged the cream.
  function fold(length:number,width:number,tilt:number,height:number){
    const bend=(rand()-.5)*width*1.8
    const c=Math.cos(tilt),s=Math.sin(tilt)
    // Do not share the rim normals between opposite halves. The cream
    // should merge softly with its own cut face, without a dark equator.
    for(let j=0;j<6;j++){
      const t=j/5, u=(2*t-1)*length
      const center=bend*Math.sin(t*Math.PI)
      const r=(.12+Math.sin(t*Math.PI)*(.73+.28*rand()))*(1.18-.4*t)
      const h=height*r
      for(const sign of [-1,1]){
        const a=cream.pos.length/3
        for(const [v,z,shade] of [[-width*r,0,.91],[.15*width*r,h,1.08],[width*r,0,.99]]){
          vertex(cream,c*u-s*(center+v),s*u+c*(center+v),sign*z,shade)
        }
        if(j) for(let k=a;k<a+2;k++){
          if(sign>0)cream.tri.push(k-6,k,k+1,k-6,k+1,k-5)
          else cream.tri.push(k-6,k+1,k,k-6,k-5,k+1)
        }
      }
    }
  }

  // Use local contrast to sit raised sponge on bright torn fibres and pits
  // in the darker voids. Red skins receive glaze and seeds only near a rind.
  const limit=Math.min(1,sites.length/14600)
  const used=new Uint8Array(grid*grid)
  for(let pass=0;pass<Math.min(sites.length*2,5200);pass++){
    const p=sites[Math.floor(rand()*sites.length)]
    if(used[p])continue
    used[p]=1
    x=p%grid; y=Math.floor(p/grid)
    const k=address(x,y)
    if(rgba[k+3]<220)continue
    const wet=berry(k),soft=milk(k)
    if((wet?fruit:soft?cream:crumb).tri.length/3 >= (wet?1800:soft?2550:11050)*limit)continue
    const l=address(x-2,y),r=address(x+2,y),u=address(x,y+2),d=address(x,y-2)
    const relief=lum(k)-(lum(l)+lum(r)+lum(u)+lum(d))*.25
    along.fromArray(xyz,(p+1)*3).sub(delta.fromArray(xyz,(p-1)*3))
    up.fromArray(xyz,(p+grid)*3).sub(delta.fromArray(xyz,(p-grid)*3))
    normal.crossVectors(along,up)
    const cell=Math.min(along.length(),up.length())*.5
    if(!normal.lengthSq()||cell<=0)continue
    normal.normalize()
    const unit=Math.min(size/cell,grid*1.6)
    const room=margin[p]-1.5
    color.setRGB(rgba[k]/255,rgba[k+1]/255,rgba[k+2]/255,T.SRGBColorSpace)
    if(wet){
      const skin=[l,r,u,d].some(milk)
      if(!skin && rand()>.095)continue
      const a=Math.atan2(lum(u)-lum(d),lum(r)-lum(l))
      if(skin && rand()<.78){
        color.lerp(seed,.85)
        piece(fruit,0,0,unit*.0037,unit*.00195,size*.0019,a,.16,6)
      }else{
        piece(fruit,0,0,unit*.0049,unit*.0026,size*.0024,a+.5*Math.PI,.15,6)
      }
    }else if(soft){
      const length=Math.min(room*.66,unit*(.009+rand()*.028))
      if(!milk(address(x-length,y))||!milk(address(x+length,y)))continue
      color.lerp(silk,.26)
      fold(length,Math.min(length*.52,unit*(.004+rand()*.007)),(rand()-.5)*.37,size*(.0013+rand()*.0045))
    }else if(relief < -7 || rand()<.20){
      pore(Math.min(room*.7,unit*(.002+rand()*.004)),size*(.0006+rand()*.0008))
    }else{
      const radius=Math.min(room*.4,unit*(.0025+rand()**1.8*.007))
      const angle=rand()*Math.PI
      const height=radius*cell*(.55+.72*rand())
      piece(crumb,0,0,radius,radius*(.6+.36*rand()),height,angle,.58,5)
      const count=relief>6?2:1
      for(let j=0;j<count;j++){
        const a=angle+j*2.8, scale=radius*(.29+.37*rand())
        color.multiplyScalar(.77+rand()*.31)
        piece(crumb,Math.cos(a)*radius*.97,Math.sin(a)*radius*.97,scale,scale*.89,
          height*.56,a+.38,.62,4)
      }
    }
  }
  crumb.emit(group,'Toasted sponge',.85)
  cream.emit(group,'Brushed cream',.51)
  fruit.emit(group,'Fruit glaze',.21)
  return group
}
