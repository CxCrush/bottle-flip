// WeChat mini game. The first canvas is the visible screen. Independent
// offscreen caches keep the world transform out of the touch controls.
const {createPlay,core,rules,vessels,labels,MAX_HEARTS}=require('./play.js');
const createArt=require('../src/bottle-art.js');
const createSoloArt=require('../src/solo-art.js');
const STORE='bottle.flip.practice.v1';
const screen=wx.createCanvas(),scene=wx.createCanvas();
const layer=wx.createCanvas(),background=wx.createCanvas();
let saved,storageError=false;
try{saved=wx.getStorageSync(STORE)||{}}catch{storageError=true}
function save(data){
  try{wx.setStorageSync(STORE,data);storageError=false}catch{storageError=true}
}
function buzz(type){if(wx.vibrateShort)wx.vibrateShort({type,fail(){}})}
const game=createPlay({saved,save,buzz});
const {world,state,run,physics,bottle,data,focus}=game;
const view={},rect={};
let W,H,dpr,header,top,bottom,safeBottom,compact;
let now=0,last=null,hidden=false,drag=null,pressed=null,panel='',pending=null;
let buttons=[],theme='',goal=0,challengeDay=0;
const colors={classic:'#67e6ff',trail:'#d6baff',rush:'#ffbf74',daily:'#74f5cd'};
const fill='#111f38',line='#293d5b',pale='#e9f4ff',soft='#a6bbd8',gold='#ffda77',mint='#69f6ce';
const format=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,',');
function resize(){
  const sys=wx.getWindowInfo?wx.getWindowInfo():wx.getSystemInfoSync();
  W=sys.windowWidth;H=sys.windowHeight;dpr=Math.min(2,sys.pixelRatio||1);
  const menu=wx.getMenuButtonBoundingClientRect?.();
  const safe=sys.safeArea||{};
  compact=H<660;
  safeBottom=Math.max(0,H-(safe.bottom||H));
  header=Math.max((safe.top||sys.statusBarHeight||0)+40,(menu?.bottom||0)+6);
  top=header+(compact?39:46);
  bottom=H-safeBottom-(compact?93:110);
  rect.x=7;rect.y=top;rect.w=W-14;rect.h=Math.max(120,bottom-top);
  Object.assign(view,{w:rect.w,h:rect.h,dpr});
  const old=world.tableY;
  world.h=core.clamp(Math.round(world.w*view.h/view.w),540,840);
  world.tableY=world.h-122;
  if(game.classic())bottle.y+=world.tableY-old;
  view.scale=Math.min(view.w/world.w,view.h/world.h);
  view.ox=(view.w-world.w*view.scale)/2;
  view.oy=(view.h-world.h*view.scale)/2;
  for(const [canvas,w,h] of [[screen,W,H],[scene,view.w,view.h]]){
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  }
  drag=null;pressed=null;
}
resize();
const g=screen.getContext('2d'),ctx=scene.getContext('2d');
const art=createArt({ctx,view,world,run,bottle,physics,clutchWindow:game.clutchWindow,skyline:layer,
  fill:()=>state.fill/100,now:()=>now,vessel(){
    const v=vessels[state.gear],skin=rules.skins[data.skin];
    if(!data.skin||!skin)return v;
    return {...v,labelText:skin.label,liquidColor:skin.color+'b8',liquidTop:skin.color,capColor:skin.color,labelColor:skin.color};
  }
});
const stages=createSoloArt({ctx,view,bottle,drawBottleAt:art.drawBottleAt,core,
  reducedMotion:{matches:false},sky:background});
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
const enter=(m,practice=false,level=state.stage)=>{
  panel='';drag=null;pressed=null;
  game.enter(m,practice,level);
};
function switchTo(m,practice=false,level){
  const start=()=>enter(m,practice,level??(m===state.mode?state.stage:game.unlocked()));
  if(run.started&&!run.over&&!state.practice&&!game.trail()){
    pending=start;panel='confirm';
  }else start();
}
function startPractice(){
  if(state.practice)enter(state.mode,false);
  else switchTo(state.mode,true);
}
function replay(){
  if(game.trail()&&run.over&&state.stage<5)enter('trail',false,state.stage+1);
  else enter(state.mode,false,game.trail()&&run.over?0:state.stage);
}
function gift(){
  const dailyBest=data.day===game.today()?data.daily?.value||0:0;
  return {title:dailyBest?'我在每日一瓶拿了 '+format(dailyBest)+' 分，三投你能超过我吗？':'一起试试今天的三投挑战！',
    query:'mode=daily&day='+game.today()+'&target='+dailyBest};
}
function incoming(query){
  if(query?.mode!=='daily')return;
  challengeDay=Number(query.day);
  const n=Number(query.target);
  goal=Number(query.day)===game.today()&&Number.isSafeInteger(n)&&n>0&&n<=4800000?n:0;
  enter('daily');
}
function gesture(){
  if(!drag)return null;
  return core.gesture(drag.x-drag.sx,drag.sy-drag.y,Math.min(view.w,view.h));
}
function renderClassic(values){
  ctx.save();ctx.scale(dpr,dpr);
  art.paintSky();ctx.drawImage(art.skyline,0,0,view.w,view.h);
  ctx.translate(view.ox,view.oy);ctx.scale(view.scale,view.scale);
  const amount=Math.max(0,65-(bottle.y-vessels[state.gear].H));
  const zoom=bottle.state==='air'?core.clamp(world.h/(world.h+amount*1.15),.54,1):1;
  ctx.translate(215,world.tableY+25);ctx.scale(zoom,zoom);ctx.translate(-215,-world.tableY-25);
  art.drawPlatform();
  const preview=game.preview(values);
  if(preview)art.drawAim(preview);
  if(bottle.state==='air'){
    for(let i=0;i<bottle.trail.length;i+=3){
      const b=bottle.trail[i];
      art.drawBottleAt(b.x,b.y,b.angle,b.alpha*.45,false);
    }
    art.drawBrakeRing();
  }
  art.drawBottleAt(bottle.x,bottle.y,bottle.angle);
  ctx.restore();
}
function renderArena(values){
  if(game.classic())renderClassic(values);
  else{
    state.p.preview=game.preview(values);
    stages.draw(state.p,[state.gear,state.fill],now);
  }
  g.save();round(rect.x,rect.y,rect.w,rect.h,15);g.clip();
  g.drawImage(scene,rect.x,rect.y,rect.w,rect.h);g.restore();
  if(focus.active){
    round(rect.x,rect.y,rect.w,rect.h,15);g.strokeStyle=mint;g.lineWidth=2;g.stroke();
  }
}
function timing(){
  const cap=state.p.level===core.CAP||run.hit?.cap;
  const color=cap?gold:mint;
  const {angle,hot,braked}=game.pose();
  const hotNow=cap?hot==='cap':hot==='upright';
  const n=angle-(cap?.5:0),fraction=n-Math.round(n)+.5;
  const x=72,y=bottom-29,w=W-174;
  const target=w*(cap?2*core.GOLD:2*core.GREEN);
  box(16,y-16,W-32,32,'#06142bef',hotNow?color:line);
  text((Math.floor(angle*2)/2)+' 圈',43,y,12,pale,'center',49);
  box(x,y-4,w,8,'#516582');box(x+(w-target)/2,y-6,target,12,color);
  if(run.ghost&&run.ghost.bounce===!!state.p.bounce){
    const h=run.ghost.raw-(cap?.5:0);
    g.beginPath();g.arc(x+w*(.5+h-Math.round(h)),y,9,0,core.TAU);g.strokeStyle=pale;g.lineWidth=1.4;g.stroke();
  }
  const position=angle<.5&&!cap?0:fraction;
  g.beginPath();g.arc(x+w*position,y,6,0,core.TAU);g.fillStyle='#fff';g.fill();g.strokeStyle='#12223b';g.stroke();
  const label=braked?(run.hit?.good?(cap?'倒立锁定':'正立锁定'):run.hit?.error==='early'?'刹早了':'刹晚了'):
    hotNow?'现在点！':cap?'金区倒立':'绿区正立';
  text(label,W-57,y,12,hotNow?color:pale,'center',72);
}
function topBar(){
  const y=header-20;
  text('疯狂立水瓶',12,y,17,pale,'left',W*.28);
  text(format(run.score)+' 分',W*.32,y,16,theme,'left',W*.34);
  strip(Object.keys(labels).map(m=>[labels[m],()=>{if(m!==state.mode)switchTo(m)},state.mode===m?'on':'']),
    header,compact?32:38,7,W-14,5,W<360?11:13);
}
function status(values){
  const p=state.p,air=bottle.state==='air',waiting=bottle.state==='ready';
  const tag=game.classic()?'♥ '.repeat(run.hearts)+'♡ '.repeat(MAX_HEARTS-run.hearts):
    game.rush()?(Math.max(0,p.state.deadline-p.tick)/100).toFixed(1)+' 秒  ·  '+run.streak+' 连':
    game.daily()?'第 '+Math.min(3,p.rows.length+1)+' / 3 投  ·  '+core.levels[p.level].name:
    '0'+(p.level+1)+'  '+core.levels[p.level].name;
  box(15,top+9,Math.min(154,W-149),31,'#0a1934e8',line);
  text(state.practice?'练习中 · 不计榜':tag,15+Math.min(154,W-149)/2,top+25,13,
    game.classic()&&!state.practice?'#ff8593':theme,'center',Math.min(148,W-156));
  button('玩法',W-133,top+9,55,31,()=>{panel='help'},'',12);
  button('重开',W-72,top+9,57,31,()=>switchTo(state.mode,state.practice),'',12);
  if(game.rush()&&!state.practice){
    const time=core.clamp((p.state.deadline-p.tick)/core.INITIAL,0,1);
    if(time>0)box(18,top+47,(W-36)*time,5,time<.33?'#ff8e83':gold);
  }
  if(waiting&&!values){
    if(game.trail()){
      if(state.practice)text(game.progress(),W/2,top+99,11,mint);
      strip(core.levels.map((_,i)=>[(i+1)+(i<=game.unlocked()?' · '+core.count(data.stages[i]?.mask||0)+'★':''),
        i<=game.unlocked()?()=>enter('trail',state.practice,i):null,i===state.stage?'on':'']),top+48,32,16,W-32,4,11);
    }else{
      const tip=state.practice?game.progress():game.daily()?(goal?'好友目标 '+format(goal)+' 分':'三投取最高 · 同瓶同场'):
        game.rush()?'连立 3 次进入狂热':'目标 · '+rules.goal(data.stats);
      const pos=top+(game.rush()?74:62);
      box(W*.14,pos-13,W*.72,26,'#0d1c39d9',line);
      text(tip,W*.5,pos,12,theme,'center',W*.69);
    }
  }
  if(air&&!game.slide()){timing();return}
  let tip=game.classic()?'向上划出手，白点进绿区时轻点':game.rush()?'上划出手 · 立住加时':core.levels[p.level].hint;
  if(run.detail)tip=run.detail;
  if(values)tip='力度 '+values[0]+'%  ·  '+(values[1]?(values[1]<0?'左偏 ':'右偏 ')+Math.abs(values[1])+'%':'直上')+'  ·  松手出瓶';
  if(game.slide())tip='轻点止滑，停在金垫上';
  if(bottle.state==='settling')tip='等待落稳…';
  if(!state.practice&&waiting&&focus.armed&&!run.detail&&!values)tip='这一投落地前自动放慢';
  if(state.practice&&waiting&&game.last()&&!run.detail)tip='点「同投」复现上一投的轨迹';
  box(15,bottom-40,W-30,29,'#071731db');
  text(tip,W/2,bottom-25,12,pale,'center',W-42);
  if(run.message&&bottle.state==='celebrating'){
    box(28,top+rect.h*.36,W-56,50,'#081631ed',theme,14);
    text(run.message,W/2,top+rect.h*.36+25,17,theme,'center',W-66);
  }
}


function controls(){
  const free=bottle.state==='ready',available=free||bottle.state==='celebrating';
  const auto=focus.armed,active=focus.active;
  const pending=focus.bonus&&!focus.used&&!run.hit&&bottle.state==='air'&&!game.slide();
  const speed=state.practice?(auto&&focus.rate===.5?'半速':auto||active?'慢镜':'原速')+' ∞':
    active?'慢镜中':auto?'下投慢镜':pending?'慢镜就绪':focus.bonus?'奖励投':rules.slowTarget(state.mode)+'得慢镜';
  const canSlow=state.practice&&!active&&(available||bottle.state==='air'&&!game.slide()&&!game.pose().braked&&!focus.used);
  const h=compact?36:41;
  strip([
    [speed,canSlow?game.slow:null,state.practice?(auto||active?'solid':''):'status'],
    [state.extra?'加旋 +'+state.extra:'加旋',available?()=>{panel='spin'}:null,state.extra?'on':''],
    [state.practice?'回正式':'练习',available?startPractice:null,state.practice?'on':''],
    [state.practice?'同投':'成长',available?(state.practice?(game.last()?game.repeat:null):()=>{panel='growth'}):null,state.practice?'solid':'']
  ],bottom+7,h,7,W-14,5,W<360?11:12);
  const y=bottom+14+h;
  const enabled=free&&!game.daily();
  const width=Math.floor(W*.61)-10;
  strip(vessels.map((v,i)=>[v.name,enabled?()=>game.configure(i,state.fill):null,state.gear===i?'on':'']),
    y,h,7,width,3,W<360?10:11);
  const x=width+12,w=W-x-7;
  box(x,y,w,h,fill,line);
  button('−',x,y,31,h,enabled&&state.fill>10?()=>game.configure(state.gear,state.fill-5):null);
  button('+',W-38,y,31,h,enabled&&state.fill<80?()=>game.configure(state.gear,state.fill+5):null);
  text('水 '+state.fill+'%',x+w/2,y+h/2,12,theme,'center',w-64);
}
function dialog(){
  const p=state.p,end=bottle.state==='finished'&&!panel;
  if(!panel&&!end)return;
  buttons=[];
  g.fillStyle='#020c20bd';g.fillRect(0,0,W,H);
  const w=Math.min(W-30,380),x=(W-w)/2;
  const h=panel==='growth'?435:panel==='help'?364:panel==='spin'?238:panel==='confirm'?200:panel==='pause'?183:320;
  const y=Math.min(H-safeBottom-h-5,Math.max(header+6,(H-h)/2+7));
  box(x,y,w,h,'#10203a',line,19);
  const title=msg=>text(msg,W/2,y+33,19,theme,'center',w-25);
  const info=(msg,tone,row=0)=>text(msg,W/2,y+69+row*26,13,tone||soft,'center',w-28,false);
  const items=(list,dy,sz=14)=>strip(list,y+dy,40,x+14,w-28,6,sz);
  const resume=()=>{panel='';pending=null};
  const back=(str='继续游戏')=>items([[str,resume,'solid']],h-56);
  if(panel==='pause'){
    title('已暂停');info('回到刚才的出手，计时也一起恢复。');back();
  }else if(panel==='confirm'){
    title('结束这一局？');info('本机最佳成绩和已解锁的外观会保留。');
    info('练习不限时，不扣心，不影响正式纪录。',soft,1);
    items([['继续原局',resume],['确定',pending,'solid']],h-56);
  }else if(panel==='spin'){
    title('加旋档位');info('上划管高度，斜划管距离，加旋增加圈数。');
    items(core.boosts.map(n=>[n?'+'+n:'原速',()=>{state.extra=n;resume()},state.extra===n?'on':'']),94);
    info('提前刹车只计算已转完的圈数。',soft,3.25);back();
  }else if(panel==='growth'){
    title('我的成长 · 本机');
    const s=data.stats,open=rules.unlocked(s);
    info('已立住 '+s.sticks+' / '+s.shots+' 投   ·   '+(s.shots?Math.round(100*s.sticks/s.shots)+'%':'—'),mint);
    info('最高 '+s.maxTurns+' 圈　最长 '+s.maxChain+' 连　偏早 '+s.early+'　偏晚 '+s.late,soft,1);
    info('经典 '+format(data.classic)+' 分　挑战 '+core.tally(data.stages).value+' / 18 ★',pale,2);
    info('生存 '+((data.rush?.value||0)/100).toFixed(1)+' 秒　每日 '+format(data.daily?.value||0)+' 分',pale,3);
    info(rules.goal(s),gold,4.3);
    rules.skins.forEach((skin,i)=>{
      const bw=(w-40)/3,xx=x+14+(i%3)*(bw+6),yy=y+201+Math.floor(i/3)*51;
      button(skin.name,xx,yy,bw,44,open[i]?()=>{data.skin=i;save(data);resume()}:null,i===data.skin?'on':'',12);
      box(xx+8,yy+36,bw-16,3,open[i]?skin.color:'#33435e');
    });
    info(storageError?'无法写入本机存档':'同投三档精准立住可解锁晴空',soft,11.1);
    back();
  }else if(panel==='help'){
    title(labels[state.mode]+' · 玩法');
    const detail=game.classic()?['超 3 万分 +1 心，剩 1 心时超 2 万可重生。','达 10 万 +2 心，20 万 +3 心，30 万补满 6 心。']:
      game.rush()?['开局 15 秒，立住加时。','连立 3 次进入狂热，得分翻倍。']:
      [core.levels[p.level].hint,game.daily()?'每天北京时间零点换场，三投比最高分。':core.levels[p.level].goals.join('  ·  ')];
    ['直上划飞高，往右斜划飞得更远。','等白点到绿区点一下，金区可以倒立。',
      '单投达 '+rules.slowTarget(state.mode)+'，下投落地前自动慢镜。','提前刹车也消耗，奖励投不能再赚慢镜。',
      ...detail,'练习中点「同投」重放，重新选刹车时机。','点左下角切换慢镜、半速、原速。','本机试玩版 · 成绩仅保存在本机。']
      .forEach((s,i)=>info(s,i===4||i===5?theme:pale,i));
    back();
  }else{
    const stars=game.trail()?core.count(data.stages[p.level]?.mask||0):0;
    title(game.trail()?core.levels[p.level].name+' · 过关':game.daily()?'三投完成':game.rush()?'生存挑战结束':'本局结束');
    info(game.daily()?'单投最高':game.trail()?'本关得分':'本局得分',pale);
    text(format(run.score),W/2,y+111,29,theme);
    const record=game.trail()?stars+' / 3 星　共 '+core.tally(data.stages).value+' / 18 星':
      game.rush()?'生存 '+(p.state.deadline/100).toFixed(1)+' 秒  ·  '+p.state.sticks+' 次立住':
      game.daily()?(goal?(run.score>goal?'超过好友目标！':'好友目标 '+format(goal)):'今日最佳 '+format(data.daily?.value||0)):'本机最佳 '+format(data.classic);
    info(record,mint,3.1);
    info(run.high?'刷新本机最佳！'+(game.trail()&&focus.armed?' · 下投自动慢镜':''):run.detail,gold,4.2);
    const row=[['练习这一投',()=>enter(state.mode,true)]];
    if(game.daily()&&wx.shareAppMessage)row.push(['分享给朋友',()=>wx.shareAppMessage(gift())]);
    else row.push(['我的成长',()=>{panel='growth'}]);
    items(row,h-104);
    items([[game.trail()&&state.stage<5?'下一关':'再来一局',replay,'solid']],h-56);
  }
}
function paint(){
  if(challengeDay!==game.today())goal=0;
  buttons=[];theme=colors[state.mode];
  g.save();g.scale(dpr,dpr);
  g.fillStyle='#081326';g.fillRect(0,0,W,H);
  const values=gesture();
  renderArena(values);
  topBar();status(values);controls();dialog();
  g.restore();
}
const inside=(x,y,b)=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h;
function point(e,id){
  const list=e.changedTouches||e.touches||[];
  return Array.from(list).find(t=>id===undefined||t.identifier===id);
}
wx.onTouchStart(e=>{
  if(drag||pressed||hidden)return;
  const t=point(e);if(!t)return;
  const {clientX:x,clientY:y,identifier:id}=t;
  const target=buttons.find(b=>inside(x,y,b));
  if(target){pressed={id,target};return}
  if(panel||run.over||!inside(x,y,rect))return;
  if(bottle.state==='air'){game.brake();return}
  if(bottle.state==='celebrating')game.ready();
  if(bottle.state==='ready')drag={id,x,y,sx:x,sy:y};
});
wx.onTouchMove(e=>{
  if(!drag)return;
  const t=point(e,drag.id);
  if(t){drag.x=t.clientX;drag.y=t.clientY}
});
wx.onTouchEnd(e=>{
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
wx.onTouchCancel(()=>{drag=pressed=null});
wx.onHide(()=>{hidden=true;drag=pressed=null;last=null});
wx.onShow(options=>{
  if(hidden&&!panel&&run.started&&!run.over)panel='pause';
  hidden=false;last=null;
  if(options?.query?.mode==='daily'&&(!game.daily()||!run.started))incoming(options.query);
});
wx.onWindowResize?.(resize);
wx.onShareAppMessage?.(gift);
incoming(wx.getLaunchOptionsSync?.()?.query);
function frame(timestamp){
  now=Number.isFinite(timestamp)?timestamp:Date.now();
  const dt=last===null?0:core.clamp(now-last,0,80);last=now;
  if(!hidden){
    if(!panel)game.tick(dt);
    paint();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
