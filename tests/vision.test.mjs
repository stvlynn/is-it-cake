import assert from 'node:assert/strict'
import test from 'node:test'
import { extractObject } from '../src/vision.ts'

// Minimal pixel buffers make these tests independent of a camera, WebGL and DOM.
function frame(width,height,paint) {
  const data=new Uint8ClampedArray(width*height*4)
  for(let y=0;y<height;y++) for(let x=0;x<width;x++){
    const p=4*(x+y*width)
    data[p+3]=255
    data.set(paint(x,y),p)
  }
  return {width,height,data}
}
function pixel(src,x,y){
  const i=4*(x+y*src.width)
  return [...src.data.slice(i,i+4)]
}
function verify(cut){
  assert.ok(cut)
  const {width,height}=cut.bounds
  assert.equal(cut.image.width,width)
  assert.equal(cut.image.height,height)
  assert.equal(cut.rows.length,height)
  assert.ok(cut.confidence>0 && cut.confidence<=1)
  assert.ok(cut.contour.length>=4)
  let area=0
  for(const [i,p] of cut.contour.entries()){
    const q=cut.contour[(i+1)%cut.contour.length]
    assert.ok(p.x>=0 && p.y>=0 && p.x<=width && p.y<=height)
    assert.ok((p.x===q.x)!==(p.y===q.y))
    area+=p.x*q.y-p.y*q.x
  }
  assert.ok(area>0)
  for(const [y,{left,right}] of cut.rows.entries()){
    assert.ok(left>=0 && right>left && right<=width)
    assert.ok(pixel(cut.image,left,y)[3])
    assert.ok(pixel(cut.image,right-1,y)[3])
    if(left) assert.equal(pixel(cut.image,left-1,y)[3],0)
    if(right<width) assert.equal(pixel(cut.image,right,y)[3],0)
  }
}

test('automatic mode separates a patterned bottle, its pale label and cap from a sloping desktop',()=>{
  const src=frame(240,180,(x,y)=>{
    const desk=[160+x*.2,138+x*.18-y*.07,112+x*.16]
    if(x<48 && y<25) return [13,19,22]
    if(x>=105 && x<135 && y>=20 && y<45) return [23,30,42]
    if(x>=82 && x<158 && y>=45 && y<155){
      if(x>=109 && x<131 && y>=76 && y<106) return desk
      return y%21<7?[253,234,175]:[212,24,37]
    }
    if((x-146)**2/63**2+(y-151)**2/12**2<1) return desk.map(c=>c*.84)
    return desk
  })
  const before=src.data.slice()
  const cut=extractObject(src)
  verify(cut)
  assert.equal(cut.method,'automatic')
  assert.deepEqual(cut.bounds,{x:82,y:20,width:76,height:135})
  assert.deepEqual(cut.rows[0],{left:23,right:53})
  assert.equal(pixel(cut.image,0,0)[3],0)
  assert.deepEqual(pixel(cut.image,38,70),pixel(src,120,90))
  assert.deepEqual(src.data,before)
})

test('seed and drag box select other objects, including a dark one against wood grain',()=>{
  const src=frame(250,155,(x,y)=>{
    if((x-65)**2+(y-60)**2<30**2) return [31,36,41]
    if(x>=115 && x<200 && y>=40 && y<143) return [21,99,227]
    const grain=6*Math.sin(.49*y+.05*x)
    return [188+grain,154+grain,115+grain]
  })
  const first=extractObject(src,{seed:{x:65,y:57}})
  verify(first)
  assert.deepEqual(first.bounds,{x:36,y:31,width:59,height:59})
  assert.equal(pixel(first.image,0,0)[3],0)
  const other=extractObject(src,{roi:{x:235,y:150,width:-130,height:-135}})
  verify(other)
  assert.deepEqual(other.bounds,{x:115,y:40,width:85,height:103})
  assert.equal(extractObject(src,{roi:{x:0,y:0,width:100,height:100},seed:{x:135,y:40}}),null)
})

test('empty-desk subtraction registers a shifted cluttered frame and tolerates exposure drift',()=>{
  function desk(x,y){
    if(x>10 && x<56 && y>20 && y<143) return [24,123,167]
    const n=((x*19 + y*37 + x*y*3) & 63)
    return [121+n,98+n,70+n]
  }
  const bg=frame(214,162,desk)
  const scene=frame(214,162,(x,y)=>{
    const here=desk(x+2,y-3).map(c=>c+7)
    if(x>=66 && x<152 && y>=33 && y<111) return x<110?[231,29,39]:[28,33,43]
    if(x>120 && x<170 && y>=111 && y<117) return here.map(c=>c*.85)
    return here
  })
  const cut=extractObject(scene,{background:bg})
  verify(cut)
  assert.equal(cut.method,'difference')
  assert.deepEqual(cut.bounds,{x:66,y:33,width:86,height:78})
  assert.deepEqual(cut.contour,[{x:0,y:0},{x:86,y:0},{x:86,y:78},{x:0,y:78}])
  assert.deepEqual(pixel(cut.image,85,77),[28,33,43,255])
  assert.equal(extractObject(bg,{background:bg}),null)
})

test('manual tracing preserves concavities and works on a uniform surface',()=>{
  const src=frame(96,92,()=>[212,213,215])
  const points=[[6,11],[79,11],[79,36],[30,36],[30,69],[6,69]].map(([x,y])=>({x,y}))
  const cut=extractObject(src,{polygon:points,background:src})
  verify(cut)
  assert.equal(cut.method,'manual')
  assert.deepEqual(cut.bounds,{x:6,y:11,width:73,height:58})
  assert.equal(cut.confidence,1)
  assert.equal(cut.contour.length,6)
  assert.deepEqual(cut.rows[26],{left:0,right:24})
  assert.equal(pixel(cut.image,24,26)[3],0)
  assert.equal(pixel(cut.image,23,26)[3],255)
})

test('returns no subject for empty desks, distant clutter, invalid crops or degenerate paths',()=>{
  const src=frame(128,90,(x,y)=>x<21&&y<23?[0,10,20]:[192,198,191])
  assert.equal(extractObject(src),null)
  assert.equal(extractObject(src,{roi:{x:-100,y:32,width:30,height:60}}),null)
  assert.equal(extractObject(src,{polygon:[{x:2,y:1},{x:3,y:1}]}),null)
  assert.equal(extractObject(src,{polygon:[{x:2,y:1},{x:3,y:1},{x:31,y:1}]}),null)
  assert.equal(extractObject(src,{seed:{x:NaN,y:0}}),null)
})

test('high-resolution analysis preserves original texture pixels and absolute crop coordinates',()=>{
  const src=frame(1600,900,(x,y)=>{
    if(x>=480 && x<1080 && y>=90 && y<780) return [27+x%25,176+y%50,201]
    return [220,205,194]
  })
  const cut=extractObject(src)
  verify(cut)
  assert.deepEqual(cut.bounds,{x:480,y:90,width:600,height:690})
  assert.deepEqual(pixel(cut.image,57,61),pixel(src,537,151))
  assert.deepEqual(pixel(cut.image,58,61),pixel(src,538,151))
})

test('a mug handle retains its opening inside the silhouette row span',()=>{
  const desk=[192,185,178]
  const src=frame(180,140,(x,y)=>{
    const mug=x>=28 && x<110 && y>=24 && y<116
    const handle=x>=110 && x<144 && y>=44 && y<96
    const opening=x>=110 && x<135 && y>=54 && y<86
    return (mug||handle)&&!opening?[57,105,243]:desk
  })
  const cut=extractObject(src)
  verify(cut)
  assert.deepEqual(cut.rows[46],{left:0,right:116})
  assert.equal(pixel(cut.image,94,46)[3],0)
  assert.equal(pixel(cut.image,110,46)[3],255)
})

test('pale objects are still detected on clean desks at low chromatic contrast',()=>{
  const src=frame(128,96,(x,y)=>x>=34&&x<94&&y>=18&&y<78?[232,227,215]:[223,222,220])
  const cut=extractObject(src)
  verify(cut)
  assert.deepEqual(cut.bounds,{x:34,y:18,width:60,height:60})
})

test('a dark, tinted penumbra outside the subject is excluded in both capture modes',()=>{
  const desk=[241,239,237]
  const background=frame(320,240,()=>desk)
  const photo=frame(320,240,(x,y)=>{
    if(x>=116 && x<206 && y>=53 && y<187) return [42,95,212]
    const shade=Math.exp(-(((x-191)/58)**2+((y-169)/43)**2))
    return [241-212*shade,239-188*shade,237-149*shade]
  })
  for(const options of [{},{background}]){
    const cut=extractObject(photo,options)
    verify(cut)
    assert.deepEqual(cut.bounds,{x:116,y:53,width:90,height:134})
  }
})

test('a dark matte surface and an enclosed bright label remain on the subject',()=>{
  const photo=frame(256,192,(x,y)=>{
    const desk=[225,225,225]
    if(x<63 || x>=195 || y<43 || y>=149) return desk
    // Bright print surrounded by a grey ramp. Only the outer image border
    // should seed the shadow classifier, even when the click is off-centre.
    const ink=Math.max(36,225-Math.max(0,Math.hypot(x-111,y-84)-9)*7)
    return [ink,ink,ink]
  })
  const cut=extractObject(photo,{seed:{x:180,y:131}})
  verify(cut)
  assert.deepEqual(cut.bounds,{x:63,y:43,width:132,height:106})
  assert.deepEqual(pixel(cut.image,48,41),[225,225,225,255])
})
