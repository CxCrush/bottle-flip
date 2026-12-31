// WeChat mini game. The first canvas is the visible screen. Independent
// offscreen caches keep the world transform out of the touch controls.
const {createPlay,core,rules,vessels,MAX_HEARTS}=require('./play.js');
const createHighlights=require('../src/highlights.js');
const createArt=require('../src/bottle-art.js');
const {createEffects,createFoley}=require('./effects.js');
const {newName}=require('./ranks.js');
const createActivity=require('./activity.js');
const createPrivacy=require('./privacy.js');
const origin=typeof __WX_API_ORIGIN__==='string'?__WX_API_ORIGIN__:'';
const network=!!origin&&typeof wx.request==='function';
const privacy=createPrivacy(wx,network);
const request=network?opts=>{
  if(privacy.allowed())return wx.request(opts);
  opts.fail?.({errMsg:'privacy authorization pending'});
}:null;
const STORE='bottle.flip.practice.v1';
const screen=wx.createCanvas(),scene=wx.createCanvas();
const layer=wx.createCanvas();
let saved,storageError=false;
try{saved=wx.getStorageSync(STORE)||{}}catch{storageError=true}
function save(data){
  try{wx.setStorageSync(STORE,data);storageError=false}catch{storageError=true}
}
function buzz(type){if(wx.vibrateShort&&!game.data.quiet)wx.vibrateShort({type,fail(){}})}
const sound=createFoley(wx,()=>game.data.quiet);
let crown=null;
function notify(type,keys,card){
  if(type==='first'){
    if(card)highlights.crown(card);
    crown={session:run.session,keys:[...new Set([...(crown?.keys||[]),...keys])],age:0};
    sound.play('first');buzz('medium');
  }else if(type==='progress'&&!run.started&&!drag&&!panel&&s.ranked&&!focus.armed){
    enter(false,course.resumeIndex());
  }
}
const game=createPlay({saved,save,buzz,request,origin,notify,canSync:privacy.allowed,effect:sound.play,
  makeMetrics:data=>createActivity({wx,request,origin,data,save,canSync:privacy.allowed})});
const {world,state,run,physics,bottle,data,focus,course,ranks,metrics}=game;
const {s,stages}=course;
const {arcade}=game;
const highlights=createHighlights({records:data,world,bottle,run,makeCanvas:()=>wx.createCanvas(),
  save:()=>save(data),share:wx.shareAppMessage?(code,title)=>wx.shareAppMessage({title,query:'duel='+encodeURIComponent(code)}):undefined,
  onClose(){last=null;buttons=[];movieDrag=null}});
game.bindHighlights(highlights);
let chaseDrag=null,movieDrag=null;
const view={},rect={};
let W,H,dpr,header,top,bottom,safeBottom,compact,menuLeft,zoom=1;
let slider=null,boardPage=0,boardTab=0,growthPage=0,selectedStage=0,pendingStart=null;
const heartBar={};
let now=0,last=null,hidden=false,drag=null,pressed=null,panel='',pending=null;
let buttons=[],goal=0,finalStart=0,mapPage=0;
const theme='#67e6ff';
const fill='#111f38',line='#293d5b',pale='#e9f4ff',soft='#a6bbd8',gold='#ffda77',mint='#69f6ce';
const format=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,',');
function resize(){
  const sys=wx.getWindowInfo?wx.getWindowInfo():wx.getSystemInfoSync();
  W=sys.windowWidth;H=sys.windowHeight;dpr=Math.min(2,sys.pixelRatio||1);
  const menu=wx.getMenuButtonBoundingClientRect?.();
  const safe=sys.safeArea||{};
  compact=H<700;
  menuLeft=menu?.left>180?menu.left-6:W-7;
  safeBottom=Math.max(0,H-(safe.bottom||H));
  header=Math.max((safe.top||sys.statusBarHeight||0)+44,(menu?.bottom||0)+6);
  top=header+(compact?59:68);
  bottom=H-safeBottom-(compact?106:131);
  rect.x=7;rect.y=top;rect.w=W-14;rect.h=Math.max(120,bottom-top);
  Object.assign(view,{w:rect.w,h:rect.h,dpr});
  const old=world.tableY;
  world.h=core.clamp(Math.round(world.w*view.h/view.w),540,840);
  world.tableY=world.h-122;
  bottle.y+=world.tableY-old;
  view.scale=Math.min(view.w/world.w,view.h/world.h);
  view.ox=(view.w-world.w*view.scale)/2;
  view.oy=(view.h-world.h*view.scale)/2;
  for(const [canvas,w,h] of [[screen,W,H],[scene,view.w,view.h]]){
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  }
  drag=null;pressed=null;slider=null;zoom=1;movieDrag=chaseDrag=null;
}
resize();
const g=screen.getContext('2d'),ctx=scene.getContext('2d');
const fx=createEffects(g);
const art=createArt({ctx,view,world,run,bottle,physics,course,clutchWindow:game.clutchWindow,skyline:layer,light:()=>data.light,
  fill:()=>state.fill/100,now:()=>now,vessel(){
    const v=vessels[state.gear],skin=rules.skins[data.skin];
    if(!data.skin||!skin)return v;
    return {...v,labelText:skin.label,liquidColor:skin.color+'b8',liquidTop:skin.color,capColor:skin.color,labelColor:skin.color};
  }
});
function round(x,y,w,h,r=10){
  r=Math.min(h/2,w/2,r);
  g.beginPath();g.moveTo(x+r,y);
  g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);
  g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();
}
function box(x,y,w,h,color,border='',radius=10){
  round(x,y,w,h,radius);g.fillStyle=color;g.fill();
  if(border){g.strokeStyle=border;g.lineWidth=1;g.stroke()}
}
function text(s,x,y,size=13,color=pale,align='center',limit=W-30,bold=true){
  g.font=(bold?'bold ':'')+size+'px sans-serif';g.fillStyle=color;
  g.textAlign=align;g.textBaseline='middle';
  const width=g.measureText(String(s)).width;
  if(width>limit)g.font=(bold?'bold ':'')+Math.max(9,size*limit/width)+'px sans-serif';
  g.fillText(String(s),x,y,limit);
}
function button(label,x,y,w,h,action,style='',size=13){
  if(style==='status'){
    text(label,x+w/2,y+h/2,size,mint,'center',w-5);
    return;
  }
  const on=style==='on',solid=style==='solid',golden=style==='gold';
  const fg=solid?'#071d34':!action?'#7186a4':golden?gold:on?theme:pale;
  const bg=solid?theme:golden?'#4b341f':on?'#1c354d':fill;
  box(x,y,w,h,bg,on||solid?theme:golden?'#cd9840':line,10);
  text(label,x+w/2,y+h/2,size,fg,'center',w-5);
  if(action)buttons.push({x,y,w,h,action});
}
function strip(items,y,h,x=7,w=W-14,gap=5,size=13){
  const bw=(w-gap*(items.length-1))/items.length;
  items.forEach(([s,cmd,style],i)=>button(s,x+i*(bw+gap),y,bw,h,cmd,style,size));
}
function enter(practice=false,from=null){
  panel='';drag=null;pressed=null;pending=null;pendingStart=null;slider=null;crown=null;zoom=1;
  game.enter(practice,from);
}
function startPractice(){
  if(state.practice){enter(false,course.resumeIndex());return}
  if(run.started&&!run.over){
    pending=()=>enter(true);panel='confirm';
  }else enter(true);
}
function openBoards(){
  boardPage=0;panel='boards';
  if(ranks.enabled())ranks.refresh();
}
function selectRun(from=null){
  if(run.started&&!run.over&&!state.practice&&s.ranked){
    pendingStart=()=>enter(false,from);
    panel='restart';
  }else enter(false,from);
}
function choose(){
  mapPage=course.progress()>10?1:0;
  panel='choose';
}
function gift(){
  const best=data.classic;
  return {title:best?'我在疯狂立水瓶拿了 '+format(best)+' 分，你能超过我吗？':'二十关翻瓶挑战，你能闯过几关？',
    query:'mode=classic&target='+best+'&stage='+course.progress()};
}
function incoming(query){
  if(query?.duel&&!highlights.active())highlights.receive(query.duel);
  const n=Number(query?.target);
  if(query?.mode==='classic'&&Number.isSafeInteger(n)&&n>0)goal=n;
}
function gesture(){
  if(!drag)return null;
  return core.gesture(drag.x-drag.sx,drag.sy-drag.y,Math.min(view.w,view.h));
}
function renderClassic(values,dt){
  ctx.save();ctx.scale(dpr,dpr);
  art.paintSky();ctx.drawImage(art.skyline,0,0,view.w,view.h);
  ctx.translate(view.ox,view.oy);ctx.scale(view.scale,view.scale);
  const amount=Math.max(0,65-(bottle.y-vessels[state.gear].H));
  const target=bottle.state==='air'?core.clamp(world.h/(world.h+amount*1.15),.54,1):1;
  zoom+=(target-zoom)*Math.min(1,dt*.008);
  ctx.translate(215,world.tableY+25);ctx.scale(zoom,zoom);ctx.translate(-215,-world.tableY-25);
  art.drawPlatform();
  arcade.draw(ctx,now,data.quiet);
  const preview=game.preview(values);
  let rotation=bottle.angle,drawY=bottle.y;
  if(preview&&drag){
    const toX=x=>(x-rect.x-view.ox)/view.scale,toY=y=>(y-rect.y-view.oy)/view.scale;
    const up=toY(drag.sy)-toY(drag.y);
    rotation=-Math.min(.24,up*.0011);drawY-=Math.min(8,up*.035);
    ctx.save();ctx.strokeStyle='#2cbbfcab';ctx.lineWidth=3;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(toX(drag.sx),toY(drag.sy));ctx.lineTo(toX(drag.x),toY(drag.y));ctx.stroke();
    for(const [x,y,r] of [[drag.sx,drag.sy,10],[drag.x,drag.y,15]]){
      ctx.beginPath();ctx.fillStyle='#1ebcff56';ctx.arc(toX(x),toY(y),r,0,core.TAU);ctx.fill();
    }
    ctx.restore();art.drawAim(preview);
  }else if(bottle.state==='ready'&&!run.over&&!panel){
    const t=(now%1500)/1500,x=bottle.x+54,y=world.tableY-23-t*91;
    ctx.save();ctx.globalAlpha=Math.sin(t*Math.PI)*.82;ctx.strokeStyle='#65efff';ctx.lineWidth=2.4;
    ctx.beginPath();ctx.setLineDash([4,5]);ctx.moveTo(x-3,world.tableY-18);ctx.lineTo(x,y+5);ctx.stroke();
    ctx.setLineDash([]);ctx.beginPath();ctx.moveTo(x-6,y+4);ctx.lineTo(x,y-3);ctx.lineTo(x+6,y+4);ctx.stroke();
    ctx.restore();
  }
  if(bottle.state==='air'){
    for(let i=0;i<bottle.trail.length;i+=3){
      const b=bottle.trail[i];
      art.drawBottleAt(b.x,b.y,b.angle,b.alpha*.45,false);
    }
    art.drawBrakeRing();
  }
  art.drawBottleAt(bottle.x,drawY,rotation);
  ctx.restore();
}
function renderArena(values,dt){
  renderClassic(values,dt);
  g.save();round(rect.x,rect.y,rect.w,rect.h,15);g.clip();
  g.drawImage(scene,rect.x,rect.y,rect.w,rect.h);
  if(drag&&course.stage()?.opening&&!state.practice&&(!data.stats.sticks||!data.stats.locked)){
    g.translate(rect.x,rect.y);arcade.ruler(g,drag.sx-rect.x,drag.sy-rect.y,drag.sy-drag.y,rect.w,rect.h);
  }
  g.restore();
  round(rect.x,rect.y,rect.w,rect.h,15);
  g.strokeStyle=focus.active?mint:line;g.lineWidth=focus.active?2:1;g.stroke();
}
function timing(){
  const {angle,hot,braked}=game.pose(),hit=run.hit;
  const cap=hit?.cap??(bottle.chased?!!(bottle.chaseTier%2):course.aimCap()),color=cap?gold:mint;
  const cue=rules.cue(angle,bottle.omega,cap,focus.active?focus.rate:1,course.timeToLand(),bottle.chaseGoal,rules.minimum(course.stage(),bottle));
  const dual=!cap&&!bottle.chased&&!cue.waiting&&(state.practice||data.stats.locked>0);
  const hotNow=!cue.waiting&&(cap?hot==='cap':hot==='upright')&&(!bottle.chased||Math.abs(angle-bottle.chaseGoal)<.25);
  const n=angle-(cap?.5:0),fraction=n-Math.round(n)+.5;
  const x=67,y=bottom-29,w=W-165;
  const target=w*(cap?physics.GOLD_ARC:physics.GREEN_ARC)/180;
  const shown=hit?.good?hit.center:hot?Math.round(angle*2)/2:Math.floor(angle*2)/2;
  const active=hit?hit.good:hotNow;
  const tone=active?color:hit?'#ff8593':pale;
  box(15,y-18,W-30,36,'#06142bef',active?color:line);
  text(shown+' 圈',41,y,12,tone,'center',46);
  box(x,y-3,w,6,'#41567c');box(x+(w-target)/2,y-6,target,12,color);
  if(dual){
    const edge=w*physics.GOLD_ARC/360;
    box(x,y-4,edge,8,gold);box(x+w-edge,y-4,edge,8,gold);
  }
  if(!braked&&run.ghost&&run.ghost.bounce===!!bottle.bounced){
    const h=run.ghost.raw-(cap?.5:0);
    g.beginPath();g.arc(x+w*(.5+h-Math.round(h)),y,9,0,core.TAU);g.strokeStyle=pale;g.lineWidth=1.4;g.stroke();
  }
  const position=hit?core.clamp(.5+hit.diff/360,0,1):angle<.5&&!cap&&!dual?0:fraction;
  fx.dot(x+w*position,y,7,'#0d2343');fx.dot(x+w*position,y,5.5,'#fff');
  if(!braked&&cue.ready){
    const d=target/2+6+14*(1-cue.progress);
    for(const side of [-1,1])box(x+w/2+side*d-1,y-6,2,12,color);
  }
  const label=hit?rules.readout(hit):hotNow?'现在点！':dual&&hot==='cap'?'倒立 ×3':cue.ready?'准备点':cue.waiting?'等 '+cue.center+' 圈':cap?'金区倒立':'绿区正立';
  text(label,W-55,y,12,tone,'center',71);
  const invite=arcade.hint(chaseDrag?.tier);
  if(invite){
    box(34,y-48,W-68,27,'#08293bf2',mint);
    text(invite,W/2,y-34,12,mint,'center',W-75);
  }else if(!braked){
    const note=focus.active?(focus.rate===.5?'半速练习':'慢镜中'):game.clutchWindow()?'绝杀时刻 · 正立再加 50%':
      bottle.bounced?course.aimCap()?'弹起后第 '+(course.stage().second+.5)+' 圈点金区':'二次起飞 · 再刹一次':
      cap?'白点到金区时轻点倒立':run.streak>1?run.streak+' 连立 · 再立一瓶':'';
    if(note)text(note,W/2,y-31,12,color);
  }
}
function topBar(){
  const y=header-23,v=course.stage(),next=stages[s.cleared];
  const available=menuLeft-6,wide=available>258;
  const mode=state.practice?'自由练习':s.resuming?'续关冲榜':s.ranked?'经典冲榜':'重玩 · 不计榜';
  const bw=Math.min(66,available*.23),left=Math.min(89,available*.30),scoreWidth=available-left-bw-(wide?55:0);
  text(mode,11,y-7,14,pale,'left',left-12);
  text(data.playerName,11,y+10,10,soft,'left',left-12,false);
  text(format(run.score)+' 分',7+left+scoreWidth/2,y-5,16,theme,'center',scoreWidth-4);
  text(run.streak?run.streak+' 连立':s.resuming?'续关总分':'本局总分',7+left+scoreWidth/2,y+11,10,soft,'center',scoreWidth-3);
  if(wide){
    text(Math.max(data.classicTurn,run.maxFlipsInRun)+' 圈',menuLeft-bw-27,y-5,14,pale,'center',51);
    text('最高圈数',menuLeft-bw-27,y+11,10,soft);
  }
  const rank=ranks.rank(ranks.boards[0]);
  button('',menuLeft-bw,y-16,bw,33,openBoards,'');
  fx.gem(menuLeft-bw+15,y,11,true);
  text(rank?'#'+rank:'榜单',menuLeft-bw/2+10,y,12,pale,'center',bw-27);
  const h=top-header-6,r=s.result;
  const name=state.practice?'自由练习':r?.clear?'第 '+course.number(s.index)+' 关通过':
    !next?'全部通关':v?course.number(s.index)+' / '+stages.length+'　'+v.name:'普通重力 · 冲分';
  const status=state.practice?'不计榜':r?.clear?r.score.grade+' 级 · 闯关 +'+format(r.bonus):!next?(s.ranked?'继续冲榜':'重玩完成'):
    !v?'还差 '+format(Math.max(0,next.at-run.score))+' 分':course.scoreLine()+
      (v.seconds?' · '+(s.remaining>0?(Math.ceil(s.remaining*10)/10).toFixed(1)+' 秒':'压哨'):'');
  const tone=!next||r?.clear?gold:theme;
  button('',7,header,W-14,h,()=>{mapPage=Math.min(1,Math.floor(s.cleared/10));panel='map'},tone===gold?'gold':'on');
  text(name,17,header+h*.28,W<360?12:13,tone,'left',W*.42);
  text(status, W-27,header+h*.28,12,v?.seconds&&s.started&&s.remaining<=3?'#ff8997':tone,'right',W*.47);
  text('›',W-17,header+h*.27,15,tone);
  const detail=state.practice?(v?course.objective():'练习不消耗道具'):
    r?.clear?'翻瓶 +'+format(r.points)+' · 保底 +'+format(r.base)+' · 表现 +'+format(r.performance):
    !next?(s.ranked?'全线通关，保留连立继续冲榜':'全部已解锁，点「选关」可从头冲榜'):v?
      [v.alternate?(course.wind()>0?'风→':'←风'):'',v.goal,...course.requirements(v,true)].filter(Boolean).join('  '):
    '累计 '+format(next.at)+' 分开启第 '+course.number(s.cleared)+' 关 · '+next.name;
  text(detail,17,header+h*.63,12,pale,'left',W-35);
  const step=(W-32)/stages.length;
  for(let i=0;i<stages.length;i++){
    const x=17+i*step,barY=header+h-7;
    box(x,barY,step-2.5,3,i<s.cleared?theme:i===s.index?'#839ebb':'#385479','',2);
    if(i===s.index&&v&&!r?.clear&&!state.practice){
      const fraction=course.fraction();
      if(fraction>0)box(x,barY,(step-2.5)*fraction,3,gold,'',2);
    }
  }
}
function status(values){
  const v=course.stage(),r=s.result,air=bottle.state==='air',waiting=bottle.state==='ready';
  const next=course.resumeIndex(),quick=!run.started&&!s.replay&&!state.practice&&next!==null;
  const hearts=state.practice?Math.min(248,W-133):quick?Math.min(102,W*.242):Math.min(130,W-142);
  const step=(hearts-8)/MAX_HEARTS;
  Object.assign(heartBar,{x:19+step/2,y:top+24.5,step});
  box(15,top+9,hearts,31,'#0a1934e8',line);
  if(state.practice)text(game.progress(),15+hearts/2,top+25,12,theme,'center',hearts-8);
  else for(let i=0;i<MAX_HEARTS;i++){
    const life=run.result?.life,lit=life&&i>=life.from&&i<run.hearts&&run.result.elapsed>=(i-life.from)*.13+.68;
    fx.heart(heartBar.x+i*step,heartBar.y,Math.min(7.5,step*.40),i<run.hearts,lit);
  }
  const retry=highlights.canRetry(),showMovie=!quick&&!state.practice&&waiting&&!values;
  if(showMovie&&(retry||highlights.hasReplay())){
    const w=Math.min(88,W-hearts-136);
    button(retry?'练这一投':'精彩回放',hearts+20,top+9,w,31,()=>highlights.open(retry?'retry':'replay'),retry?'on':'',12);
  }else if(!quick&&!state.practice&&run.streak>=2&&W-hearts-135>=51){
    text(run.streak+' 连立',hearts+22,top+25,12,gold,'left',W-hearts-138);
  }
  if(quick){
    strip([['继续闯关',()=>{if(!s.resuming)enter(false,course.resumeIndex())},s.resuming?'solid':''],
      ['从头冲榜',()=>{if(s.resuming)enter()},s.resuming?'':'solid']],top+9,31,hearts+20,W-hearts-135,4,11);
  }
  button('玩法',W-110,top+9,45,31,()=>{panel='help'},'',12);
  button(state.practice?'重练':'选关',W-60,top+9,45,31,state.practice?()=>enter(true):choose,'',12);
  if(waiting&&v&&!values&&s.intro){
    const side=v.gate&&view.oy+(world.tableY-v.gate-v.gap-12)*view.scale<108;
    const x=side?rect.x+view.ox+(course.gateX()+42)*view.scale:15;
    const rows=[],extra=course.extraReward(v);
    const name='第 '+course.number(s.index)+' 关 · '+v.name;
    rows.push([name+(!side&&extra?'　'+extra:''),mint,13]);
    if(side){
      if(extra)rows.push([extra,mint,11]);
      rows.push(['过关保底 +'+format(v.bonus),pale],['表现最高 +'+format(v.bonus),pale]);
    }else rows.push(['过关保底 +'+format(v.bonus)+'　表现最高 +'+format(v.bonus),pale]);
    const w=W-15-x,dy=side?18:21,y=top+47;
    box(x,y,w,dy*rows.length+10,'#081831eb',theme);
    rows.forEach(([label,tone,size],i)=>text(label,x+w/2,y+5+dy*(i+.5),size||12,tone,'center',w-10));
  }else if(waiting&&!v&&!values){
    const tip=state.practice?'慢镜、半速、原速各找准一次刹车时机':goal?'好友目标 '+format(goal)+' 分':'目标 · '+rules.goal(data.stats);
    box(15,top+47,W-30,31,'#081831eb',line);
    text(tip,W/2,top+63,12,theme,'center',W-40);
  }
  if(air){timing();return}
  let tip=run.detail||'向上划出手，白点进绿区时轻点';
  if(v)tip=waiting&&!state.practice?course.guide():course.status();
  if(!state.practice&&waiting&&!values&&!s.expired){
    tip=rules.lesson(data.stats,{stage:s.index,streak:run.streak,extra:state.extra,unlocked:course.unlocked(),aimCap:course.aimCap()})||tip;
    if(run.fire)tip='火焰就绪 · 这一投加分 25%';
  }
  if(waiting&&run.detail&&!values&&!s.expired&&!state.practice&&run.attempts&&!run.lastStuck){
    tip=run.detail;
  }
  if(waiting&&goal&&!run.started&&!values&&!s.intro&&!state.practice)tip='好友挑战 '+format(goal)+' 分 · 上划出手';
  if(run.result&&!run.result.stuck&&!r?.broke&&!s.expired)tip=run.result.correction;
  if(values){
    const note=course.preview(game.preview(values),physics.getMassProps().comH).tip;
    tip='力度 '+values[0]+'%  ·  '+(values[1]?(values[1]<0?'左偏 ':'右偏 ')+Math.abs(values[1])+'%':'直上')+'  ·  '+note;
  }
  if(bottle.state==='sliding')tip=physics.slidingOnPad(run)?'现在点停！':'轻点止滑，停在金垫上';
  if(bottle.state==='settling')tip='等待落稳…';
  if(!state.practice&&waiting&&focus.armed&&!values&&!s.expired&&(!run.attempts||run.lastStuck))tip='已预选落地慢镜 · 再点取消，生效才扣';
  if(run.result&&state.practice)tip=run.detail;
  if(focus.earned&&bottle.state==='celebrating'&&!r?.clear)tip='慢镜 +1 · 已存 '+focus.stock+'/'+rules.slowCapacity+'　'+tip;
  if(state.practice&&waiting&&game.last()&&!values)tip='点「同投」复现上一投的轨迹';
  box(15,bottom-40,W-30,29,'#071731db');
  text(tip,W/2,bottom-25,12,pale,'center',W-42);
  if(run.result&&bottle.state==='celebrating')reward(run.result);
}

function firstLabels(){
  return crown.keys.map(k=>ranks.boards.find(b=>b.key===k).label+'榜').join(' · ');
}
function reward(r){
  const age=r.elapsed,stage=r.stage,win=stage?.clear,first=crown?.session===run.session&&crown.age<2.1;
  const improved=r.improved.length>0;
  const caption=!r.stuck?run.message:r.style+' · '+r.turns+' 圈  '+(stage?.farming?'翻瓶 ':'+')+format(r.points);
  const hot=r.life?.rebirth||first||win;
  const tone=hot?gold:improved?mint:r.stuck?theme:'#ff8e9c';
  const lines=[];
  if(first)lines.push(['No.1  '+firstLabels(),gold,16,true]);
  if(r.title)lines.push([r.title,gold,17,true]);
  if(stage?.farming)lines.push(['未达目标 · 总分只加基础分 '+format(stage.credited),gold,12]);
  if(stage?.warnFarm)lines.push(['再偏离目标，只计基础分',gold,12]);
  if(improved){
    const [b]=r.improved;
    const metrics=r.improved.length===1&&b.previous?b.label+' '+format(b.previous)+' → '+format(b.value):
      r.improved.map(b=>b.label+' '+format(b.value)).join('   ');
    lines.push(['个人新高',mint,17,true],[metrics,pale,12]);
  }
  if(win)lines.push(['★'.repeat(stage.stars)+'☆'.repeat(3-stage.stars)+'  大师星 '+course.starCount()+'/60',gold,14],[stage.v.name+' · '+stage.score.grade+' 级  '+stage.score.value+' / 100',gold,15],
    ['保底 +'+format(stage.base)+'   表现 +'+format(stage.performance),pale,12]);
  if(r.life)lines.push([r.life.title+'   ♥ +'+r.life.gain,r.life.rebirth?gold:'#ff96aa',16]);
  lines.push([caption,r.stuck?pale:'#ff9aaa',r.stuck?14:17]);
  if(r.tags.length)lines.push([r.tags.join(' · '),soft,11]);
  const extras=[stage?.unlock?'加旋 +'+stage.unlock+' 圈已解锁':'',focus.earned?'慢镜 +1':'',
    r.skins.length?'解锁 '+r.skins.join('、'):r.precision].filter(Boolean);
  if(extras.length)lines.push([extras.join(' · '),mint,12]);
  if(!r.stuck&&stage?.broke)lines.push(['本关断连 · 翻瓶得分保留',soft,12]);
  if(!r.stuck&&highlights.canRetry()&&!data.stats.sticks&&run.attempts>=2)lines.push(['点「练这一投」慢放重试，原局保留',mint,12]);
  const w=Math.min(336,W-46),x=(W-w)/2;
  const stride=core.clamp((rect.h-111)/lines.length,15,25);
  const h=lines.length*stride+22,cy=top+Math.max(h/2+51,rect.h*.355);
  const y=cy-h/2;
  if(win)createArt.drawCelebration(g,W,H,age);
  if(r.stuck)fx.burst(rect.x+view.ox+bottle.x*view.scale,rect.y+view.oy+(world.tableY-55)*view.scale,age,r.clutch?1.38:.8,hot);
  if(improved||hot)fx.burst(W/2,cy,age,1.6,hot);
  g.save();g.globalAlpha=core.clamp(age*16+.35,0,1);
  g.translate(0,9*(1-Math.min(1,age/.21))**2);
  g.shadowBlur=hot||improved?13:0;g.shadowColor=tone+'75';
  box(x,y,w,h,'#091931f3',tone,17);
  g.shadowBlur=0;
  lines.forEach(([msg,color,size,badge],i)=>{
    const py=y+11+(i+.5)*stride,px=W/2;
    const icon=badge?Math.min(stride*.55,14):0;
    const max=w-26-icon*2.5;
    const font=Math.min(size,stride*.79);
    if(badge){
      g.font='bold '+font+'px sans-serif';
      fx.gem(px-Math.min(max,g.measureText(msg).width)/2-5,py,icon,msg!=='个人新高');
    }
    text(msg,px+icon,py,font,color,'center',max);
  });
  g.restore();
  if(r.life)fx.flight(r.life,age,x+9,cy,heartBar.x,heartBar.step,heartBar.y);
}
function drawCrown(dt){
  if(!crown||panel||s.notice||bottle.state==='air'||bottle.state==='settling'||bottle.state==='sliding')return;
  if(crown.session!==run.session||run.over||(crown.age+=dt/1000)>2.1){crown=null;return}
  if(bottle.state==='celebrating')return;
  const w=Math.min(320,W-42),x=(W-w)/2,y=top+rect.h*.36;
  fx.burst(W/2,y,crown.age,1.5,true);
  box(x,y-23,w,46,'#352202f0',gold,15);fx.gem(x+26,y,15,true);
  text('No.1   '+firstLabels(),W/2+14,y,14,gold,'center',w-62);
}

function sliderBox(){
  const y=bottom+(compact?90:111);
  return {x:53,y,w:W-157};
}
function adjustWater(x){
  const track=sliderBox();
  const value=core.clamp(10+Math.round(70*(x-track.x)/track.w),10,80);
  if(value!==state.fill)game.configure(state.gear,value);
}
function controls(){
  const free=bottle.state==='ready',available=free||bottle.state==='celebrating';
  const [label,sub]=game.clock.label();
  const speed=state.practice?label:focus.active?'慢镜中 ×'+focus.stock:
    focus.armed?'已预选 ×'+focus.stock:label;
  const h=compact?34:42,bw=(W-29)/4,y=bottom+6;
  const next=course.nextBoost();
  const commands=[
    [speed,game.canSlow()?game.slow:null,focus.armed||focus.active?'solid':focus.stock?'on':'',sub||'切换速度'],
    [state.extra?'加旋 +'+state.extra:'加旋',available?()=>{panel='spin'}:null,state.extra?'on':'',
      course.unlocked()?'最高 +'+course.unlocked()+' 圈':'过第 '+core.requiredStage(next)+' 关解锁'],
    [state.practice?'回游戏':'练习',available?startPractice:null,state.practice?'on':'',state.practice?'结束特训':'不限次数'],
    [state.practice?'同投':'成长',available?(state.practice?(game.last()?game.repeat:null):()=>{data.newSkin=false;save(data);growthPage=0;panel='growth'}):null,
      state.practice?'solid':'',state.practice?'复现上一投':'统计与瓶身']
  ];
  commands.forEach(([title,action,style,hint],i)=>{
    const x=7+i*(bw+5);
    button('',x,y,bw,h,action,style);
    const active=style==='solid';
    text(title,x+bw/2,y+h*.35,13,active?'#08243a':i===0||style?'#64e8ff':action?pale:soft,'center',bw-4);
    text(hint,x+bw/2,y+h*.75,10,active?'#185271':soft,'center',bw-5,false);
    if(i===3&&data.newSkin&&!state.practice)fx.dot(x+bw-9,y+8,3.5,'#ffad51');
  });
  if(focus.active)box(16,y+h-3,Math.max(1,(bw-18)*game.clock.fraction()),3,'#006a99');
  const vy=y+h+(compact?5:7),vh=compact?32:38;
  vessels.forEach((v,i)=>{
    const x=7+i*(bw+5),selected=state.gear===i;
    button('',x,vy,bw,vh,free?()=>game.configure(i,state.fill):null,selected?'on':'');
    fx.vessel(v,x+bw*.21,vy+vh*.52,compact?.8:.97);
    text(v.name,x+bw*.60,vy+vh*.34,W<350?10:12,selected?theme:pale,'center',bw*.65);
    text(v.badge,x+bw*.60,vy+vh*.73,10,soft,'center',bw*.58);
  });
  const track=sliderBox(),value=track.w*(state.fill-10)/70;
  const tag=state.fill<22?'极轻易弹':state.fill>=28&&state.fill<=43?'黄金重心':state.fill>58?'偏重难转':'适中';
  text('水量',12,track.y,12,pale,'left',36);
  box(track.x,track.y-3.5,track.w,7,'#334968');
  if(value)box(track.x,track.y-3.5,value,7,'#42d5ef');
  fx.dot(track.x+value,track.y,8,free?theme:soft);
  fx.dot(track.x+value,track.y,3,'#effdff');
  text(state.fill+'% · '+tag,W-10,track.y,11,tag==='黄金重心'?gold:pale,'right',81);
}
function shareNow(){
  if(wx.shareAppMessage){wx.shareAppMessage(gift());metrics?.share('share',state.practice?'practice':'classic')}
}
const wantsBoards=()=>!!origin&&data.boardOrigin===origin;
const wantsStats=()=>!!origin&&data.metricsOrigin===origin;
function changeName(){
  wx.showModal({title:'修改上榜昵称',editable:true,content:data.playerName,placeholderText:'输入昵称，最多 12 字',
    success:res=>{if(res.confirm&&res.content?.trim())ranks.rename(res.content)}});
}
function drawBoards({x,y,w,h,title,info,items,resume}){
  const online=ranks.state.online&&ranks.enabled(),connected=wantsBoards(),b=ranks.boards[boardTab];
  const value=data[b.field]||0,formatRow=n=>format(n)+(b.unit||' 分');
  const rows=online?ranks.rows(b.key):ranks.history(b),size=5,pages=Math.max(1,Math.ceil(rows.length/size));
  boardPage=Math.min(boardPage,pages-1);
  title(online?'全球排行榜':'本机最佳纪录');
  strip(ranks.boards.map((v,i)=>[v.label+'榜',()=>{boardTab=i;boardPage=0},i===boardTab?'solid':'']),
    y+57,34,x+12,w-24,4,w<310?11:12);
  const rank=ranks.rank(b),confirmed=ranks.confirmed(b);
  const personal=online&&confirmed<value?
    '本机 '+formatRow(value)+'    '+(confirmed?'已上榜 '+formatRow(confirmed):'暂未上榜'):
    data.playerName+'    '+(value?formatRow(value):'待挑战');
  info(personal+(rank?'    第 '+rank+' 名':''),mint,1.68);
  const rulesByTab=['同分比较最高圈数','只算单次翻瓶分，过关奖励不计入','同圈比较单次翻瓶分','最长连续立住次数，同连比较总分','历史最高通关数，同关并列'];
  text(rulesByTab[boardTab],W/2,y+137,11,soft,'center',w-28,false);
  const page=rows.slice(boardPage*size,(boardPage+1)*size);
  if(!page.length){
    fx.gem(W/2,y+199,24,true);
    text(online?'还没有人上榜':b.key==='cleared'?'通过第一关，记录闯关进度':'立住第一瓶，记下你的最佳成绩',W/2,y+245,13,pale,'center',w-32);
  }
  page.forEach((r,j)=>{
    const idx=j+boardPage*size,yy=y+169+j*30,me=online&&r.playerId===data.playerId;
    if(me||j%2===0)box(x+14,yy-13,w-28,26,me?'#184568':'#152a48');
    text(String(online?(r.rank||idx+1):idx+1),x+33,yy,12,idx<3?gold:soft,'center',28);
    text(online?(me?'我 · ':'')+r.name:r.note,x+52,yy,12,me?theme:pale,'left',w*.43);
    text(formatRow(online?r[b.row]:r.value),x+w-25,yy,13,idx===0?gold:pale,'right',w*.36);
  });
  if(pages>1){
    button('‹ 上一页',x+15,y+306,78,29,boardPage?()=>boardPage--:null,'',11);
    text((boardPage+1)+' / '+pages,W/2,y+321,11,soft);
    button('下一页 ›',x+w-93,y+306,78,29,boardPage+1<pages?()=>boardPage++:null,'',11);
  }
  const status=ranks.state.busy?'正在同步…':ranks.state.error||(online?
    (data.progressPending?'通关进度待确认':data.rankPending?'新纪录待同步':'全球榜 · '+(ranks.state.payload.stats?.totalPlayers||0)+' 位玩家已参与'):
    connected?'离线 · 记录保留在本机':'仅显示自己的历史新高');
  text(status,W/2,y+350,11,soft,'center',w-26);
  const actions=[['随机昵称',()=>ranks.rename(newName())]];
  if(wx.showModal&&ranks.enabled())actions.unshift(['改名',changeName]);
  if(wx.shareAppMessage)actions.push(['分享',shareNow]);
  if(connected)actions.push(['刷新',ranks.state.busy?null:restoreNetwork]);
  items(actions,h-103,12);
  const bottom=[['返回游戏',resume,'solid']];
  if(ranks.available)bottom.unshift([connected?'联网设置':'连接全球榜',()=>{panel='network'}]);
  items(bottom,h-55,13);
}
function drawNetwork({title,info,items,h}){
  title('全球榜设置');
  const connected=wantsBoards();
  info(connected?(ranks.enabled()?'已允许同步成绩':'正在离线使用 · 可关闭同步'):'连接后可参与五个全球榜单',mint);
  const lines=['会发送随机玩家标识、昵称、最高成绩和通关记录。',
    '昵称和成绩会在榜单上公开。','服务端会记录访问 IP、地区和设备类型。',
    '续关存档、慢镜和瓶身保留在本机。','关闭后停止同步，已上榜的成绩仍会保留。',
    '使用本机纪录也能游玩全部关卡。'];
  lines.forEach((t,i)=>info(t,i===1?pale:soft,i+1.12));
  info(origin,theme,7.3);
  items([['返回',()=>{panel='boards'}],['隐私指引',privacy.open],[connected?'关闭同步':'同意并连接',()=>{
    const apply=()=>{ranks.link(!connected);panel='boards';boardPage=0};
    if(connected)apply();
    else privacy.ask('全球排行榜',apply);
  },connected?'':'solid']],h-58,12);
}
function wrapText(str,limit,size=13){
  const chunks=[];
  g.font=size+'px sans-serif';
  let row='';
  for(const char of str){
    if(row&&g.measureText(row+char).width>limit){chunks.push(row);row=''}
    row+=char;
  }
  if(row)chunks.push(row);
  return chunks;
}
function stageDetails({x,y,w,h,title,info,items,resume}){
  const i=selectedStage,v=stages[i],record=course.stageResult(i);
  title('第 '+course.number(i)+' 关 · '+v.name);
  info(v.goal,gold,0);
  info(course.goalLine(v),pale,.96);
  info(course.reward(v),mint,1.98);
  const mastery=course.mastery(i);
  const lines=wrapText(v.tip,w-60,12);
  box(x+14,y+139,w-28,108,'#0b1931',line,12);
  lines.forEach((t,j)=>text(t,x+29,y+150+j*15,12,pale,'left',w-55,false));
  text('★'.repeat(mastery.stars)+'☆'.repeat(3-mastery.stars)+'  大师星 · 最高表现 '+mastery.best,W/2,y+197,12,gold);
  mastery.goals.slice(1).forEach((goal,j)=>text((j?'三星  ':'二星  ')+goal,W/2,y+215+j*17,12,mint,'center',w-38));
  const parts=record?.score.parts,max=course.weights(v);
  info(record?record.score.grade+' 级　表现 '+record.score.value+' 分　奖励 +'+format(record.bonus):
    '满 '+course.maxTurns(i)+' 圈拿满圈数分，落点越靠垫心越好',theme,7.75);
  info((parts?'本关表现':'满分构成')+'   '+['圈数','立姿','落点','余时'].map((label,j)=>
    max[j]?label+' '+(parts||max)[j]:'').filter(Boolean).join('  '),pale,8.83);
  info(v.need?'累计达标各投的平均表现，限时关另计余时':'精准锁转或自然立住可以拿满立姿分',soft,9.83);
  items([['闯关路线',()=>{panel='map'}],['继续游戏',resume,'solid']],h-56,13);
}
function dialog(){
  const kind=privacy.state.visible?'privacy':panel||s.notice,end=bottle.state==='finished'&&!kind;
  if(!kind&&!end)return;
  buttons=[];
  g.fillStyle='#020c20bd';g.fillRect(0,0,W,H);
  const w=Math.min(W-30,380),x=(W-w)/2;
  const heights={choose:course.progress()?445:232,map:463,growth:512,help:443,spin:275,confirm:200,restart:200,
    privacy:310,pause:183,boards:466,network:353,details:403,usage:325};
  const h=heights[kind]||(end?399:338);
  if(kind==='final'){
    if(!finalStart)finalStart=now;
    createArt.drawCelebration(g,W,H,(now-finalStart)/1000,true);
  }
  const room=H-safeBottom-header-12,sy=Math.min(1,room/h);
  const y=Math.floor(header+6+Math.max(0,(room-h)/2));
  g.save();
  if(sy<1){g.translate(0,y);g.scale(1,sy);g.translate(0,-y)}
  box(x,y,w,h,'#10203a',line,19);
  const title=msg=>text(msg,W/2,y+33,19,theme,'center',w-25);
  const info=(msg,tone,row=0)=>text(msg,W/2,y+69+row*26,13,tone||soft,'center',w-28,false);
  const items=(list,dy,sz=14)=>strip(list,y+dy,40,x+14,w-28,6,sz);
  const resume=()=>{panel='';pending=null};
  const back=(str='继续游戏')=>items([[str,resume,'solid']],h-56);
  const accept=()=>{course.accept();resume();finalStart=0};
  const ui={x,y,w,h,title,info,items,resume};
  if(kind==='privacy'){
    title('用户隐私保护指引');
    info('你正在开启「'+privacy.state.feature+'」',mint);
    info('请先阅读本游戏的隐私保护指引。',pale,1.05);
    info('全球榜和玩法统计分别由你选择。',pale,2.03);
    info('不同意也能离线玩全部关卡。',soft,3.01);
    items([['查看隐私保护指引',privacy.open,'on']],h-108,13);
    items([['暂不同意',()=>privacy.decide(false)],['阅读并同意',()=>privacy.decide(true),'solid']],h-56,13);
    privacy.shown();
  }else if(kind==='boards')drawBoards(ui);
  else if(kind==='network')drawNetwork(ui);
  else if(kind==='details')stageDetails(ui);
  else if(kind==='restart'){
    title('切换开局？');
    info('当前局会结束。已通过的关卡和最高分会保留。',pale);
    info('未过关的分数不带入下次续关。',gold,1);
    items([['返回选关',()=>{panel='choose';pendingStart=null}],['确认切换',pendingStart,'solid']],h-56);
  }else if(kind==='choose'){
    const n=course.progress(),next=course.resumeIndex();
    title('选关与重开');
    info('进度 '+n+' / '+stages.length+' 关　慢镜 ×'+(data.slowStock||0)+' / 3　存档 '+format(course.savedScore())+' 分',mint,-.25);
    info('续关保留过关总分。两种开局都计榜，连立归零。',pale,.7);
    const starts=[['从头冲榜',()=>selectRun(),'gold']];
    if(next!==null)starts.unshift(['继续闯关 · 第 '+course.number(next)+' 关',()=>selectRun(course.resumeIndex()),'solid']);
    items(starts,105,13);
    if(n){
      info('选关重玩 · 不计榜，不更改续关存档',soft,3.7);
      for(let j=0;j<10;j++){
        const i=10*mapPage+j;
        if(i>=n)break;
        const bw=(w-34)/2,bx=x+14+(j%2)*(bw+6);
        const by=y+182+Math.floor(j/2)*40;
        button('',bx,by,bw,35,()=>selectRun(i),'on',12);
        text(course.number(i)+'  '+stages[i].name,bx+(bw-23)/2,by+17,12,pale,'center',bw-33);
        text('★'+course.mastery(i).stars,bx+bw-17,by+17,11,gold,'center',26);
      }
    }
    const nav=[['返回本局',resume,'solid']];
    if(n>10)nav.unshift([mapPage?'上一页':'下一页',()=>{mapPage=1-mapPage}]);
    items(nav,h-56);
  }else if(kind==='map'){
    title(s.resuming?'续关 · 已通过 '+s.cleared+' 关':s.ranked?'冲榜 · 本局通过 '+s.cleared+' 关':'已存进度 '+course.progress()+' / '+stages.length+' 关');
    info((s.resuming?'接续 '+format(s.carry)+'　':'')+'翻瓶 '+format(course.newThrowPoints())+'　保底 '+format(s.bonus-s.performance)+'　表现 '+format(s.performance),mint);
    const current=course.stage();
    if(current&&!s.result?.clear&&!state.practice){
      info(current.goal+' · '+course.goalLine(current),gold,.88);
      info(course.reward(current),theme,1.7);
    }else info('翻瓶分照常计入总分，达成全部条件再领过关奖励。',pale,1.2);
    text('大师星 '+course.starCount()+'/60   ·   点关卡看星级目标和评分',W/2,y+134,12,gold);
    stages.slice(mapPage*10,mapPage*10+10).forEach((v,row)=>{
      const i=mapPage*10+row,r=course.stageResult(i);
      const status=r?r.score.grade+' 级 '+r.score.value+' 分　+'+format(r.bonus):i===s.index?'挑战中':s.ranked&&!s.resuming?format(v.at)+' 分解锁':i<course.progress()?'已通过':'待解锁';
      const tone=r?gold:i===s.index?theme:soft;
      const yy=y+155+row*24;
      if(i===s.index)box(x+13,yy-11,w-26,22,'#1a3d58');
      text(course.number(i)+'  '+v.name,x+22,yy,13,tone,'left',w*.4);
      text('★'+course.mastery(i).stars+'　'+status+'  ›',x+w-22,yy,12,tone,'right',w*.49);
      buttons.push({x:x+14,y:yy-11,w:w-28,h:23,action:()=>{selectedStage=i;panel='details'}});
    });
    items([[mapPage?'第 1 – 10 关':'第 11 – 20 关',()=>{mapPage=1-mapPage}],['选关',choose],['继续游戏',resume,'solid']],h-56,12);
  }else if(kind==='final'){
    title('星海征服者　'+stages.length+' / '+stages.length);
    for(let j=0;j<2;j++)info(stages.slice(j*10,j*10+10).map((_,i)=>course.stageResult(j*10+i)?.score.grade||'✓').join('　'),gold,j*.78-.33);
    text(format(run.score)+' 分',W/2,y+113,25,gold);
    info((s.resuming?'接续 '+format(s.carry)+'　':'')+'翻瓶得分 '+format(course.newThrowPoints()),pale,3.4);
    info('过关保底　+'+format(s.bonus-s.performance),pale,4.5);
    info('表现加分　+'+format(s.performance),pale,5.6);
    info('六心补满，连立保留 · 大师星 '+course.starCount()+'/60',mint,7);
    items([[s.ranked?'继续冲榜':'继续游戏',accept,'solid']],h-56);
  }else if(panel==='pause'){
    title('已暂停');info('回到刚才的出手，计时也一起恢复。');back();
  }else if(panel==='confirm'){
    title('结束这一局？');info('关卡进度、慢镜和已解锁的外观会保留。');
    info('练习不限时，不扣心，不影响正式纪录。',soft,1);
    items([['继续原局',resume],['确定',pending,'solid']],h-56);
  }else if(panel==='spin'){
    title('加旋档位');info('上划管高度，斜划管距离，加旋增加圈数。');
    items(core.boosts.map(n=>[n?'+'+n:'原速',course.canBoost(n)?()=>{game.selectBoost(n);resume()}:null,state.extra===n?'on':'']),94);
    const next=course.nextBoost();
    info(next?'首通第 '+core.requiredStage(next)+' 关解锁加旋 +'+next+' 圈':'全部加旋档位已解锁',mint,3.35);
    info('首通第 2、4、7、10 关依次解锁，重开保留。',soft,4.35);back();
  }else if(panel==='growth'){
    title('我的成长 · 本机');
    const pages=[['全部',data.stats],['冲榜',data.modes.classic],['续关与重玩',data.modes.journey],['练习',data.modes.practice]];
    const stats=pages[growthPage][1]||rules.createStats(),open=rules.unlocked(data.stats);
    const rate=list=>list.length?Math.round(100*list.reduce((n,v)=>n+v,0)/list.length)+'%':'—';
    strip(pages.map(([name],i)=>[name,()=>{growthPage=i},i===growthPage?'on':'']),y+56,31,x+14,w-28,4,12);
    info('立住 '+stats.sticks+' / '+stats.shots+' 投 · 近 '+stats.recent.length+' 投立住率 '+rate(stats.recent),mint,1.49);
    info('最高 '+stats.maxTurns+' 圈   最长 '+stats.maxChain+' 连   倒立 '+stats.caps+' 次',pale,2.42);
    info('精准 '+stats.locked+'   偏早 '+stats.early+'   偏晚 '+stats.late,soft,3.32);
    info(rules.goal(data.stats),gold,4.5);
    rules.skins.forEach((skin,i)=>{
      const bw=(w-40)/3,xx=x+14+(i%3)*(bw+6),yy=y+207+Math.floor(i/3)*47;
      button('',xx,yy,bw,42,open[i]?()=>{data.skin=i;save(data);resume()}:null,i===data.skin?'on':'');
      text(skin.name,xx+bw/2,yy+13,12,open[i]?pale:soft,'center',bw-5);
      text(open[i]?i===data.skin?'使用中':'已解锁':skin.goal,xx+bw/2,yy+29,10,open[i]?mint:soft,'center',bw-6,false);
      box(xx+9,yy+37,bw-18,2,open[i]?skin.color:'#344660');
    });
    const [first,compare]=game.learning.lines();
    info('新版闯关 · '+first,mint,11.55);info(compare,pale,12.52);
    if(storageError)info('无法写入本机存档，请检查可用空间',gold,13.82);
    else if(metrics)button('匿名玩法统计 · '+(wantsStats()?'已开启':'已关闭'),x+14,y+410,w-28,32,()=>{panel='usage'},'',11);
    else info('本机试玩 · 练习和回放不计入闯关成长',soft,13.82);
    back();
  }else if(panel==='usage'){
    title('匿名玩法统计');
    info(wantsStats()?(metrics.enabled()?'当前已开启':'已暂停 · 可关闭统计'):'默认关闭，自愿参与',mint);
    ['帮助改进新手操作和关卡难度。','按天统计出手、立住、过关、时长、道具和分享。','使用独立随机标识统计次日回访。','不发送昵称、上榜标识或触控轨迹。','关闭后停止统计并清除本机待发数据。']
      .forEach((v,i)=>info(v,i===3?pale:soft,1.2+i*1.05));
    info(origin,theme,6.6);
    items([['返回',()=>{panel='growth'}],['隐私指引',privacy.open],[wantsStats()?'关闭统计':'同意并开启',()=>{
      const active=wantsStats();
      const apply=()=>{metrics.setEnabled(!active);panel='growth'};
      if(active)apply();
      else privacy.ask('玩法统计',apply);
    },wantsStats()?'':'solid']],h-58,12);
  }else if(panel==='help'){
    title('经典 20 关 · 极限追旋');
    ['直上划飞高，往右斜划飞得更远。','等白点到绿区点一下，金区可以倒立。',
      '首通第 1 关或单投达 1 万送慢镜，跨局存 3 个。','空中点立即用，出手前可预选或取消。',
      '超 3 万分 +1 心，剩 1 心时超 2 万可重生。','达 10 万 +2 心，20 万 +3 心，30 万补满 6 心。',
      '瓶底或倒立的瓶盖擦到金垫就有 1.5 倍翻瓶分。',
      '绿区锁住后上划追旋，再点金区或绿区。',
      '短中长追半圈、1 圈、1.5 圈，加 20%、40%、65%。',
      '每两连出现奖励，飞经后立稳领取。','进度停滞时，偏离目标第 3 次起只加基础分。']
      .forEach((line,i)=>info(line,i===4||i===5?theme:pale,i));
    items([[data.light?'切换夜景':'切换白天',()=>{data.light=!data.light;save(data)}],
      [data.quiet?'开启声效':'关闭声效',()=>{data.quiet=!data.quiet;save(data);sound.unlock();sound.play('lock')}]],h-103,12);
    if(highlights.hasReplay())items([['精彩回放',()=>highlights.open('replay')],['继续游戏',resume,'solid']],h-56);
    else back();
  }else{
    title(s.resuming?'续关 · 已通过 '+s.cleared+' 关':'本局结束 · 闯过 '+s.history.length+' 关');
    info(storageError?'无法写入本机存档':!s.ranked?'重玩不计榜':course.resumeIndex()!==null?'下次续关从 '+format(course.savedScore())+' 分开始':run.high?'刷新本机最佳！':'本机最佳 '+format(data.classic),mint);
    text(format(run.score),W/2,y+111,29,theme);
    info((s.resuming?'接续 '+format(s.carry)+'　':'')+'翻瓶得分 '+format(course.newThrowPoints()),pale,3.2);
    info('保底 +'+format(s.bonus-s.performance)+'　表现 +'+format(s.performance),gold,4.3);
    info('单投最高 '+format(run.bestThrowScore)+'   最长 '+run.maxStreak+' 连   '+run.maxFlipsInRun+' 圈',pale,5.45);
    info('绝杀 '+run.clutches+' 次    回血 +'+run.heartsEarned+'    历史通关 '+course.progress()+' / '+stages.length,soft,6.55);
    const labels=keys=>ranks.boards.filter(b=>keys.includes(b.key)).map(b=>b.label).join(' · ');
    if(run.crowns.length)info('No.1　'+labels(run.crowns),gold,7.65);
    else if(run.newBests.length)info('个人新高　'+labels(run.newBests),mint,7.65);
    const row=[['练习这一投',()=>highlights.canRetry()?highlights.open('retry'):enter(true)],['榜单',openBoards]];
    if(highlights.hasReplay())row.push(['看回放',()=>highlights.open('replay')]);
    if(wx.shareAppMessage)row.push(['分享给朋友',shareNow]);
    else row.push(['我的成长',()=>{panel='growth'}]);
    items(row,h-104,12);
    const next=course.resumeIndex();
    const runs=[['从头冲榜',()=>enter(),next===null?'solid':'']];
    if(next!==null)runs.unshift(['继续闯关 · 第 '+course.number(next)+' 关',()=>enter(false,course.resumeIndex()),'solid']);
    items(runs,h-56,13);
  }
  if(sy<1)for(const b of buttons){b.y=y+(b.y-y)*sy;b.h*=sy}
  g.restore();
}
function paint(dt){
  buttons=[];
  g.save();g.scale(dpr,dpr);
  g.fillStyle='#081326';g.fillRect(0,0,W,H);
  const values=gesture();
  renderArena(values,dt);
  topBar();status(values);drawCrown(dt);controls();dialog();
  g.restore();
}
const inside=(x,y,b)=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h;
function point(e,id){
  const list=e.changedTouches||e.touches||[];
  return Array.from(list).find(t=>id===undefined||t.identifier===id);
}
wx.onTouchStart(e=>{
  if(chaseDrag||movieDrag||drag||pressed||slider!==null||hidden)return;
  sound.unlock();
  const t=point(e);if(!t)return;
  const {clientX:x,clientY:y,identifier:id}=t;
  if(highlights.active()){
    if(!highlights.press(x,y))movieDrag={id,x,y};
    return;
  }
  const track=sliderBox();
  if(!panel&&!s.notice&&bottle.state==='ready'&&Math.abs(track.y-y)<15&&x>=track.x-15&&x<=track.x+track.w+15){
    slider=id;adjustWater(x);return;
  }
  const target=buttons.find(b=>inside(x,y,b));
  if(target?.action===game.slow&&bottle.state==='air'){game.slow();return}
  if(target){pressed={id,target};return}
  if(panel||s.notice||run.over||!inside(x,y,rect))return;
  if(physics.maxChase()){chaseDrag={id,x,y,tier:0};return}
  if(bottle.state==='air'||bottle.state==='sliding'){game.brake();return}
  if(bottle.state==='celebrating')game.ready();
  if(bottle.state==='ready'&&!s.notice)drag={id,x,y,sx:x,sy:y};
});
wx.onTouchMove(e=>{
  if(chaseDrag){
    const t=point(e,chaseDrag.id);if(t)chaseDrag.tier=arcade.tier(t.clientX-chaseDrag.x,t.clientY-chaseDrag.y);
    return;
  }
  if(slider!==null){
    const t=point(e,slider);if(t)adjustWater(t.clientX);return;
  }
  if(!drag)return;
  const t=point(e,drag.id);
  if(t){drag.x=t.clientX;drag.y=t.clientY}
});
wx.onTouchEnd(e=>{
  if(movieDrag||chaseDrag){
    const start=movieDrag||chaseDrag,t=point(e,start.id);if(!t)return;
    const dx=t.clientX-start.x,dy=t.clientY-start.y;
    if(movieDrag){
      if(!highlights.swipe(dx,dy))highlights.tap(t.clientX,t.clientY);
    }else game.chase(arcade.tier(dx,dy));
    movieDrag=chaseDrag=null;return;
  }
  if(slider!==null){
    const t=point(e,slider);if(t){adjustWater(t.clientX);slider=null}return;
  }
  if(pressed){
    const t=point(e,pressed.id);if(!t)return;
    const b=pressed.target;pressed=null;
    if(inside(t.clientX,t.clientY,b))b.action();
    return;
  }
  if(!drag)return;
  const t=point(e,drag.id);if(!t)return;
  drag.x=t.clientX;drag.y=t.clientY;
  const values=gesture();drag=null;
  if(!panel)game.launch(values);
});
wx.onTouchCancel(()=>{movieDrag=chaseDrag=drag=pressed=slider=null});
wx.onHide(()=>{hidden=true;movieDrag=chaseDrag=drag=pressed=slider=null;last=null;metrics?.flush(true)});
function restoreNetwork(){
  if(!network)return;
  const boards=wantsBoards(),usage=wantsStats();
  privacy.restore(boards||usage,()=>{
    if(boards)ranks.refresh();
    if(usage)metrics?.retry();
  },()=>{
    if(boards)ranks.link(false);
    if(usage)metrics?.setEnabled(false);
  });
}
wx.onShow(options=>{
  if(hidden&&!highlights.active()&&!panel&&!s.notice&&run.started&&!run.over)panel='pause';
  const returning=hidden;
  hidden=false;last=null;
  incoming(options?.query);
  if(returning)restoreNetwork();
});
wx.onWindowResize?.(resize);
wx.onShareAppMessage?.(gift);
incoming(wx.getLaunchOptionsSync?.()?.query);
restoreNetwork();
wx.onNetworkStatusChange?.(event=>{if(event.isConnected)restoreNetwork()});
function frame(timestamp){
  now=Number.isFinite(timestamp)?timestamp:Date.now();
  const dt=last===null?0:core.clamp(now-last,0,80);last=now;
  if(!hidden&&highlights.active()){
    g.save();g.scale(dpr,dpr);highlights.frame(g,{w:W,h:H,top:header,bottom:safeBottom},dt);g.restore();
  }else if(!hidden){
    if(!panel)game.tick(dt);
    paint(panel||s.notice?0:dt);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
