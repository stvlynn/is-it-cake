export const foods = {
  can:        ['汽水罐', '香草奶油蛋糕', 'cream'],
  camera:     ['复古相机', '鲜果奶油蛋糕', 'cream'],
  headset:    ['PICO 头显', '草莓奶油蛋糕', 'berry'],
  keyboard:   ['机械键盘', '抹茶千层蛋糕', 'matcha'],
  shoe:       ['黑色皮鞋', '黑森林蛋糕', 'cocoa'],
  plunger:    ['马桶搋子', '提拉米苏', 'mocha'],
  strawberry: ['草莓蛋糕', '机械钟表', 'brass'],
  melon:      ['西瓜', '金属齿轮', 'metal'],
  phone:      ['手机', '电路板', 'chip'],
  slippers:   ['兔兔拖鞋', '海绵与棉絮', 'cotton'],
  broccoli:   ['西兰花', '真西兰花', 'leaf'],
} as const
export type Food = keyof typeof foods
export type Phase = 'ready'|'playing'|'paused'|'finished'
export const all = Object.keys(foods) as Food[]
export const isCake = (id:Food) => ['cream','berry','matcha','cocoa','mocha'].includes(foods[id][2])
export const opening: Food[] = ['can','strawberry','camera']
export const displayOrder:Food[] = [...opening, ...all.filter(x=>!opening.includes(x))]

/** Randomized bags cycle through every model before repeating a candidate. */
class Bag {
  base:Food[]
  pool:Food[]=[]
  constructor(cakes:boolean){ this.base=all.filter(id=>isCake(id)===cakes) }
  pick(exclude:Food[]){
    if(!this.pool.length) this.pool=[...this.base]
    let choices=this.pool.filter(id=>!exclude.includes(id))
    if(!choices.length) choices=this.base.filter(id=>!exclude.includes(id))
    const item=choices[Math.floor(Math.random()*choices.length)]
    this.pool=this.pool.filter(id=>id!==item)
    return item
  }
}
export type Hit = {id:Food, cake:boolean, points:number, angle:0|1, elapsed:number}
export class Game {
  phase:Phase='ready'
  free=false
  page=0
  score=0
  remaining=60
  round=0
  streak=0
  bestStreak=0
  cuts=0
  correct=0
  tray=[...opening]
  hit: Hit|null=null
  private good=new Bag(true)
  private bad=new Bag(false)

  get needed(){return this.tray.filter(isCake).length}
  get actionable(){return this.phase==='playing'&&!this.hit}
  start(free=false,page=0) {
    Object.assign(this,new Game())
    this.phase='playing'
    this.free=free
    if(free) this.browse(page)
    else {
      this.round=1
      this.good.pool=this.good.base.filter(id=>!opening.includes(id))
      this.bad.pool=this.bad.base.filter(id=>!opening.includes(id))
    }
  }
  browse(delta=1) {
    if (!this.free || this.phase!=='playing') return
    this.page=(this.page+delta+displayOrder.length)%displayOrder.length
    this.tray=[displayOrder[this.page]]
    this.hit=null
  }
  next() {
    if (this.phase!=='playing') return
    if(this.free){this.browse(); return}
    this.hit=null
    this.round++
    const last=this.tray
    const picked:Food[]=[]
    for(const b of [this.good,this.bad,Math.random()<.5?this.good:this.bad]){
      picked.push(b.pick([...last,...picked]))
    }
    for(let i=2;i>0;i--){
      const next=Math.floor(Math.random()*(i+1))
      ;[picked[i],picked[next]]=[picked[next],picked[i]]
    }
    this.tray=picked
  }
  slice(id:Food,angle:number) {
    if(!this.actionable || !this.tray.includes(id)) return false
    const cake=isCake(id)
    let points=0
    if(!this.free){
      this.cuts++
      if (cake) {
        this.correct++
        this.streak++
        this.bestStreak=Math.max(this.bestStreak,this.streak)
        points=100+25*Math.min(4,this.streak-1)
      } else {
        this.streak=0
        points=-50
      }
      this.score+=points
    }
    this.hit={id,points,cake,angle:Math.abs(Math.sin(angle))>Math.sin(Math.PI/14)?1:0,elapsed:0}
    return true
  }
  tick(dt:number) {
    if(this.phase!=='playing' || dt<=0) return
    if(this.hit){
      this.hit.elapsed+=dt
      // Reveals are untimed, so the full second can be spent looking inside.
      if(!this.free && this.hit.elapsed>=1.65){
        const {cake,id}=this.hit
        if(cake&&this.needed>1){
          this.tray=this.tray.filter(x=>x!==id)
          this.hit=null
        } else this.next()
      }
    } else if(!this.free){
      this.remaining=Math.max(0,this.remaining-dt)
      if(this.remaining===0) this.phase='finished'
    }
  }
}
