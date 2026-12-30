// WeChat mini game. The first canvas is the visible screen. Independent
// offscreen caches keep the world transform out of the touch controls.
const {createPlay,core,rules,vessels,MAX_HEARTS}=require('./play.js');
const createArt=require('../src/bottle-art.js');
const STORE='bottle.flip.practice.v1';
const screen=wx.createCanvas(),scene=wx.createCanvas();
const layer=wx.createCanvas();
let saved,storageError=false;
try{saved=wx.getStorageSync(STORE)||{}}catch{storageError=true}
function save(data){
  try{wx.setStorageSync(STORE,data);storageError=false}catch{storageError=true}
}
function buzz(type){if(wx.vibrateShort)wx.vibrateShort({type,fail(){}})}
const game=createPlay({saved,save,buzz});
const {world,state,run,physics,bottle,data,focus,course}=game;
const {s,stages}=course;
const view={},rect={};
let W,H,dpr,header,top,bottom,safeBottom,compact;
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
  compact=H<660;
  safeBottom=Math.max(0,H-(safe.bottom||H));
  header=Math.max((safe.top||sys.statusBarHeight||0)+40,(menu?.bottom||0)+6);
  top=header+(compact?56:65);
  bottom=H-safeBottom-(compact?93:110);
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
  drag=null;pressed=null;
}
resize();
const g=screen.getContext('2d'),ctx=scene.getContext('2d');
const art=createArt({ctx,view,world,run,bottle,physics,course,clutchWindow:game.clutchWindow,skyline:layer,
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
  panel='';drag=null;pressed=null;pending=null;
  game.enter(practice,from);
}
function startPractice(){
  if(state.practice){enter(false,course.resumeIndex());return}
  if(run.started&&!run.over){
    pending=()=>enter(true);panel='confirm';
  }else enter(true);
}
function choose(){
  mapPage=course.progress()>10?1:0;
  panel='choose';
}
function gift(){
  const best=data.classic;
  return {title:best?'我在疯狂立水瓶拿了 '+format(best)+' 分，你能超过我吗？':'二十关翻瓶挑战，你能闯过几关？',
    query:'mode=classic&target='+best};
}
function incoming(query){
  const n=Number(query?.target);
  if(query?.mode==='classic'&&Number.isSafeInteger(n)&&n>0)goal=n;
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
  renderClassic(values);
  g.save();round(rect.x,rect.y,rect.w,rect.h,15);g.clip();
  g.drawImage(scene,rect.x,rect.y,rect.w,rect.h);g.restore();
  if(focus.active){
    round(rect.x,rect.y,rect.w,rect.h,15);g.strokeStyle=mint;g.lineWidth=2;g.stroke();
  }
}
function timing(){
  const cap=run.hit?.cap??course.aimCap();
  const color=cap?gold:mint;
  const {angle,hot,braked}=game.pose();
  const hotNow=cap?hot==='cap':hot==='upright';
  const n=angle-(cap?.5:0),fraction=n-Math.round(n)+.5;
  const x=72,y=bottom-29,w=W-174;
  const target=w*(cap?physics.GOLD_ARC:physics.GREEN_ARC)/180;
  box(16,y-16,W-32,32,'#06142bef',hotNow?color:line);
  text((Math.floor(angle*2)/2)+' 圈',43,y,12,pale,'center',49);
  box(x,y-4,w,8,'#516582');box(x+(w-target)/2,y-6,target,12,color);
  if(run.ghost&&run.ghost.bounce===!!bottle.bounced){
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
  const y=header-20,v=course.stage(),next=stages[s.cleared];
  text(state.practice?'自由练习':s.resuming?'续关冲榜':s.ranked?'经典冲榜':'重玩 · 不计榜',12,y,17,pale,'left',W*.28);
  text(format(run.score)+' 分',W*.32,y,16,theme,'left',W*.34);
  const h=top-header-6,r=s.result;
  const name=state.practice?'自由练习':r?.clear?'第 '+course.number(s.index)+' 关通过':
    !next?'全部通关':v?course.number(s.index)+' / '+stages.length+'　'+v.name:'普通重力 · 冲分';
  const status=state.practice?'不计榜':r?.clear?r.score.grade+' 级 · 闯关 +'+format(r.bonus):!next?(s.ranked?'继续冲榜':'重玩完成'):
    !v?'还差 '+format(Math.max(0,next.at-run.score))+' 分':course.scoreLine()+
      (v.seconds?' · '+(s.remaining>0?(Math.ceil(s.remaining*10)/10).toFixed(1)+' 秒':'压哨'):'');
  const tone=!next||r?.clear?gold:theme;
  button('',7,header,W-14,h,()=>{mapPage=Math.min(1,Math.floor(s.cleared/10));panel='map'},tone===gold?'gold':'on');
  text(name,17,header+h*.30,W<360?12:13,tone,'left',W*.42);
  text(status+'  ›',W-17,header+h*.30,12,tone,'right',W*.47);
  const detail=state.practice?(v?course.objective():'练习不消耗道具'):
    r?.clear?'翻瓶 +'+format(r.points)+' · 保底 +'+format(r.base)+' · 表现 +'+format(r.performance):
    !next?(s.ranked?'全线通关，保留连立继续冲榜':'全部已解锁，点「选关」可从头冲榜'):v?[v.goal,...course.requirements(v,true)].join('  '):
    '累计 '+format(next.at)+' 分开启第 '+course.number(s.cleared)+' 关 · '+next.name;
  text(detail,W/2,header+h*.73,12,pale,'center',W-33);
  if(v?.alternate&&!r?.clear)text(course.windLabel(),W-19,y,12,gold,'right',60);
}
function status(values){
  const v=course.stage(),r=s.result,air=bottle.state==='air',waiting=bottle.state==='ready';
  const tag='♥ '.repeat(run.hearts)+'♡ '.repeat(MAX_HEARTS-run.hearts);
  const next=course.resumeIndex(),quick=!run.started&&!s.replay&&!state.practice&&next!==null;
  const hearts=quick?Math.min(99,W*.24):Math.min(154,W-149);
  box(15,top+9,hearts,31,'#0a1934e8',line);
  text(state.practice?'练习中 · 不计榜':tag,15+hearts/2,top+25,13,
    state.practice?theme:'#ff8593','center',hearts-6);
  if(quick){
    strip([['继续闯关',()=>{if(!s.resuming)enter(false,course.resumeIndex())},s.resuming?'solid':''],
      ['从头冲榜',()=>{if(s.resuming)enter()},s.resuming?'':'solid']],top+9,31,hearts+20,W-hearts-135,4,11);
  }
  button('玩法',W-110,top+9,45,31,()=>{panel='help'},'',12);
  button(state.practice?'重练':'选关',W-60,top+9,45,31,state.practice?()=>enter(true):choose,'',12);
  if(waiting&&!values&&s.intro){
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
    const tip=state.practice?game.progress():goal?'好友目标 '+format(goal)+' 分':'目标 · '+rules.goal(data.stats);
    box(15,top+47,W-30,31,'#081831eb',line);
    text(tip,W/2,top+63,12,theme,'center',W-40);
  }
  if(air){timing();return}
  let tip=run.detail||'向上划出手，白点进绿区时轻点';
  if(v)tip=waiting&&!state.practice?course.guide():course.status();
  if(values){
    const note=course.preview(game.preview(values),physics.getMassProps().comH).tip;
    tip='力度 '+values[0]+'%  ·  '+(values[1]?(values[1]<0?'左偏 ':'右偏 ')+Math.abs(values[1])+'%':'直上')+'  ·  '+note;
  }
  if(bottle.state==='sliding')tip=physics.slidingOnPad(run)?'现在点停！':'轻点止滑，停在金垫上';
  if(bottle.state==='settling')tip='等待落稳…';
  if(!state.practice&&waiting&&focus.armed&&!values&&!s.expired)tip='已预选落地慢镜 · 再点取消，生效才扣';
  if(focus.earned&&bottle.state==='celebrating')tip='慢镜 +1 · 已存 '+focus.stock+'/'+rules.slowCapacity+'　'+tip;
  if(state.practice&&waiting&&game.last()&&!values)tip='点「同投」复现上一投的轨迹';
  box(15,bottom-40,W-30,29,'#071731db');
  text(tip,W/2,bottom-25,12,pale,'center',W-42);
  if(run.message&&bottle.state==='celebrating'){
    const y=top+rect.h*.33;
    if(r?.clear){
      createArt.drawCelebration(g,W,H,2.8-bottle.resetTimer);
      box(22,y,W-44,r.unlock?120:97,'#081631f6',gold,14);
      text(r.v.name+' · '+r.score.grade+' 级　'+r.score.value+' / 100',W/2,y+21,17,gold);
      text('保底 +'+format(r.base)+'　表现 +'+format(r.performance),W/2,y+48,14,pale);
      text(run.message,W/2,y+75,13,theme,'center',W-65);
      if(r.unlock)text('新解锁　加旋 +'+r.unlock+' 圈',W/2,y+99,14,mint);
    }else{
      box(28,y,W-56,50,'#081631ed',theme,14);
      text(run.message,W/2,y+25,17,theme,'center',W-66);
    }
  }
}

function controls(){
  const free=bottle.state==='ready',available=free||bottle.state==='celebrating';
  const [label]=game.clock.label();
  const speed=state.practice?label:focus.active?'慢镜中 ×'+focus.stock:
    focus.armed?'已预选 ×'+focus.stock:!focus.stock?'慢镜 ×0':label;
  const h=compact?36:41;
  strip([
    [speed,game.canSlow()?game.slow:null,focus.armed||focus.active?'solid':focus.stock?'on':''],
    [state.extra?'加旋 +'+state.extra:course.unlocked()?'加旋':'加旋 · 待解锁',available?()=>{panel='spin'}:null,state.extra?'on':''],
    [state.practice?'回游戏':'练习',available?startPractice:null,state.practice?'on':''],
    [state.practice?'同投':'成长',available?(state.practice?(game.last()?game.repeat:null):()=>{panel='growth'}):null,state.practice?'solid':'']
  ],bottom+7,h,7,W-14,5,W<360?11:12);
  if(focus.active)box(16,bottom+h,((W-29)/4-18)*game.clock.fraction(),3,'#006a99');
  const y=bottom+14+h;
  const enabled=free;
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
  const kind=panel||s.notice,end=bottle.state==='finished'&&!kind;
  if(!kind&&!end)return;
  buttons=[];
  g.fillStyle='#020c20bd';g.fillRect(0,0,W,H);
  const w=Math.min(W-30,380),x=(W-w)/2;
  const h=kind==='choose'?(course.progress()?445:232):kind==='map'?452:kind==='growth'?435:kind==='help'?401:
    kind==='spin'?275:kind==='confirm'?200:kind==='pause'?183:338;
  if(kind==='final'){
    if(!finalStart)finalStart=now;
    createArt.drawCelebration(g,W,H,(now-finalStart)/1000,true);
  }
  const y=Math.min(H-safeBottom-h-5,Math.max(header+6,(H-h)/2+7));
  box(x,y,w,h,'#10203a',line,19);
  const title=msg=>text(msg,W/2,y+33,19,theme,'center',w-25);
  const info=(msg,tone,row=0)=>text(msg,W/2,y+69+row*26,13,tone||soft,'center',w-28,false);
  const items=(list,dy,sz=14)=>strip(list,y+dy,40,x+14,w-28,6,sz);
  const resume=()=>{panel='';pending=null};
  const back=(str='继续游戏')=>items([[str,resume,'solid']],h-56);
  const accept=()=>{course.accept();resume();finalStart=0};
  if(kind==='choose'){
    const n=course.progress(),next=course.resumeIndex();
    title('选关与重开');
    info('进度 '+n+' / '+stages.length+' 关　慢镜 ×'+(data.slowStock||0)+' / 3　存档 '+format(course.savedScore())+' 分',mint,-.25);
    info('续关保留过关总分。两种开局都计榜，连立归零。',pale,.7);
    const starts=[['从头冲榜',()=>enter(),'gold']];
    if(next!==null)starts.unshift(['继续闯关 · 第 '+course.number(next)+' 关',()=>enter(false,course.resumeIndex()),'solid']);
    items(starts,105,13);
    if(n){
      info('选关重玩 · 不计榜，不更改续关存档',soft,3.7);
      for(let j=0;j<10;j++){
        const i=10*mapPage+j;
        if(i>=n)break;
        const bw=(w-34)/2,bx=x+14+(j%2)*(bw+6);
        button(course.number(i)+'  '+stages[i].name,bx,y+182+Math.floor(j/2)*40,bw,35,()=>enter(false,i),'on',12);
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
    stages.slice(mapPage*10,mapPage*10+10).forEach((v,row)=>{
      const i=mapPage*10+row,r=course.stageResult(i);
      const status=r?r.score.grade+' 级 '+r.score.value+' 分　+'+format(r.bonus):i===s.index?'挑战中':s.ranked&&!s.resuming?format(v.at)+' 分解锁':i<course.progress()?'已通过':'待解锁';
      const tone=r?gold:i===s.index?theme:soft;
      text(course.number(i)+'  '+v.name,x+24,y+144+row*24,13,tone,'left',w*.4);
      text(status,x+w-24,y+144+row*24,12,tone,'right',w*.48);
    });
    items([[mapPage?'第 1 – 10 关':'第 11 – 20 关',()=>{mapPage=1-mapPage}],['选关',choose],['继续游戏',resume,'solid']],h-56,12);
  }else if(kind==='final'){
    title('星海征服者　'+stages.length+' / '+stages.length);
    for(let j=0;j<2;j++)info(stages.slice(j*10,j*10+10).map((_,i)=>course.stageResult(j*10+i)?.score.grade||'✓').join('　'),gold,j*.78-.33);
    text(format(run.score)+' 分',W/2,y+113,25,gold);
    info((s.resuming?'接续 '+format(s.carry)+'　':'')+'翻瓶得分 '+format(course.newThrowPoints()),pale,3.4);
    info('过关保底　+'+format(s.bonus-s.performance),pale,4.5);
    info('表现加分　+'+format(s.performance),pale,5.6);
    info('六心补满，连立保留。',mint,7);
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
    const s=data.stats,open=rules.unlocked(s);
    info('已立住 '+s.sticks+' / '+s.shots+' 投   ·   '+(s.shots?Math.round(100*s.sticks/s.shots)+'%':'—'),mint);
    info('最高 '+s.maxTurns+' 圈　最长 '+s.maxChain+' 连　偏早 '+s.early+'　偏晚 '+s.late,soft,1);
    info('最高分 '+format(data.classic)+'　最高闯过 '+data.bestCleared+' / '+stages.length+' 关',pale,2);
    info('单投最高 '+format(data.classicSingle)+'　最长连立 '+data.classicStreak,pale,3);
    info(rules.goal(s),gold,4.3);
    rules.skins.forEach((skin,i)=>{
      const bw=(w-40)/3,xx=x+14+(i%3)*(bw+6),yy=y+201+Math.floor(i/3)*51;
      button(skin.name,xx,yy,bw,44,open[i]?()=>{data.skin=i;save(data);resume()}:null,i===data.skin?'on':'',12);
      box(xx+8,yy+36,bw-16,3,open[i]?skin.color:'#33435e');
    });
    info(storageError?'无法写入本机存档':'同投三档精准立住可解锁晴空',soft,11.1);
    back();
  }else if(panel==='help'){
    title('经典冲榜 · 玩法');
    ['直上划飞高，往右斜划飞得更远。','等白点到绿区点一下，金区可以倒立。',
      '首通第 1 关或单投达 1 万送慢镜，跨局存 3 个。','空中点立即用，出手前可预选或取消。',
      '超 3 万分 +1 心，剩 1 心时超 2 万可重生。','达 10 万 +2 心，20 万 +3 心，30 万补满 6 心。',
      '瓶底或倒立的瓶盖擦到金垫就有 1.5 倍翻瓶分。',
      '翻瓶分、过关保底和表现奖励都计入总分。','表现每得 1 分，多拿保底的 1%。',
      '练习中点「同投」重放，重新选刹车时机。','续关计入本机纪录，保存上次过关时的总分。']
      .forEach((line,i)=>info(line,i===4||i===5?theme:pale,i));
    back();
  }else{
    title(s.resuming?'续关 · 已通过 '+s.cleared+' 关':'本局结束 · 闯过 '+s.history.length+' 关');
    info(storageError?'无法写入本机存档':!s.ranked?'重玩不计榜':course.resumeIndex()!==null?'下次续关从 '+format(course.savedScore())+' 分开始':run.high?'刷新本机最佳！':'本机最佳 '+format(data.classic),mint);
    text(format(run.score),W/2,y+111,29,theme);
    info((s.resuming?'接续 '+format(s.carry)+'　':'')+'翻瓶得分 '+format(course.newThrowPoints()),pale,3.2);
    info('保底 +'+format(s.bonus-s.performance)+'　表现 +'+format(s.performance),gold,4.3);
    const row=[['练习这一投',()=>enter(true)]];
    if(wx.shareAppMessage)row.push(['分享给朋友',()=>wx.shareAppMessage(gift())]);
    else row.push(['我的成长',()=>{panel='growth'}]);
    items(row,h-104);
    const next=course.resumeIndex();
    const runs=[['从头冲榜',()=>enter(),next===null?'solid':'']];
    if(next!==null)runs.unshift(['继续闯关 · 第 '+course.number(next)+' 关',()=>enter(false,course.resumeIndex()),'solid']);
    items(runs,h-56,13);
  }
}
function paint(){
  buttons=[];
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
  if(target?.action===game.slow&&bottle.state==='air'){game.slow();return}
  if(target){pressed={id,target};return}
  if(panel||s.notice||run.over||!inside(x,y,rect))return;
  if(bottle.state==='air'||bottle.state==='sliding'){game.brake();return}
  if(bottle.state==='celebrating')game.ready();
  if(bottle.state==='ready'&&!s.notice)drag={id,x,y,sx:x,sy:y};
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
  if(hidden&&!panel&&!s.notice&&run.started&&!run.over)panel='pause';
  hidden=false;last=null;
  incoming(options?.query);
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
