import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,all,isCake,displayOrder} from '../src/game.ts'
import {tracker} from '../src/tracking.ts'
import {extractObject} from '../src/vision.ts'

test('decision clock, pause, scoring, one hit per reveal, traps and end',()=>{
 const g=new Game()
 assert.equal(g.slice('can',0),false)
 g.start()
 g.tick(1)
 assert.equal(g.remaining,59)
 assert(g.slice('camera',Math.PI/6))
 assert.equal(g.hit.angle,1)
 assert.equal(g.score,100)
 assert.equal(g.slice('camera',0),false)
 g.tick(2)
 assert.equal(g.remaining,59)
 assert.equal(g.needed,1)
 assert(!g.slice('camera',0))
 assert(g.slice('can',0))
 assert.equal(g.score,225)
 g.tick(2)
 g.slice(g.tray.find(id=>!isCake(id)),0)
 assert.equal(g.score,175)
 assert.equal(g.streak,0)
 g.phase='paused'
 g.tick(100)
 assert.equal(g.remaining,59)
 g.phase='playing'
 g.tick(2);g.tick(59)
 assert.equal(g.phase,'finished')
 assert(!g.slice(g.tray[0],0))
})
test('every timed platter has traps, at least one cake and no duplicate props',()=>{
 const g=new Game()
 g.start()
 const seen=new Set()
 for(let i=0;i<120;i++){
   assert.equal(new Set(g.tray).size,3)
   assert([1,2].includes(g.needed))
   g.tray.forEach(id=>seen.add(id))
   g.next()
 }
 assert.equal(seen.size,all.length)
})
test('practice mode can access, reveal and restore every sample',()=>{
 const g=new Game()
 g.start(true)
 for(const id of displayOrder){
   assert.deepEqual(g.tray,[id])
   assert(g.slice(id,0))
   g.tick(100)
   assert.equal(g.hit.id,id)
   g.browse(0)
   assert.equal(g.hit,null)
   assert.equal(g.score,0)
   g.next()
 }
 assert.equal(g.page,0)
})
function image(x,y,blank=false){
 const w=208,h=175
 const data=new Uint8ClampedArray(w*h*4).fill(245)
 if(!blank)for(let j=0;j<79;j++)for(let i=0;i<62;i++){
   data.set([125+i,40+j,50,255],4*(x+i+(y+j)*w))
 }
 return {width:w,height:h,data}
}
test('registration follows camera translation, rejects unrelated pixels, recovers without drift',()=>{
 const frame=image(78,40),cut=extractObject(frame)
 assert(cut)
 const track=tracker(frame,cut)
 for(const [x,y] of [[92,66],[102,59],[77,37]]){
   const result=track(image(x,y))
   assert.equal(result?.x,cut.bounds.x+x-78)
   assert.equal(result?.y,cut.bounds.y+y-40)
 }
 assert.equal(track(image(0,0,true)),null)
 assert.deepEqual(track(frame),cut.bounds)
})
