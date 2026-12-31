const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const createHighlights=require('../src/highlights.js');
const {classicVessels,createClassicCore}=require('../src/classic-core.js');
const {createCampaign}=require('../src/campaign.js');

function screen(factory=createHighlights,{desktop=false,records={},share=true}={}){
  const world=desktop?
    {w:760,h:480,tableY:392,launchX:185,deskLeft:46,deskRight:714,horizScale:1}:
    {w:430,h:702,tableY:580,launchX:104,deskLeft:18,deskRight:412,horizScale:.56};
  const bottle={},run={score:81725,hearts:3,streak:4,coasterX:desktop?490:289,coasterHalfW:desktop?54:44};
  const area=desktop?{w:720,h:350,top:0,bottom:0}:{w:320,h:568,top:84,bottom:27};
  const labels=new Map(),calls={saved:0,closed:0},gradient={addColorStop(){}};
  const ctx=new Proxy({
    fillText(t,x,y){assert.ok(Number.isFinite(x+y));labels.set(t,[x,y])},
    createLinearGradient:()=>gradient,createRadialGradient:()=>gradient,
    measureText:t=>({width:t.length*11})
  },{get:(o,k)=>o[k]??(()=>{})});
  const player=factory({world,bottle,run,records,save(){calls.saved++},onClose(){calls.closed++},
    share:share?(code,title)=>{calls.shared={code,title}}:undefined,
    makeCanvas:()=>({getContext:()=>ctx})});
  function frame(ms=0){
    labels.clear();player.frame(ctx,area,ms);
    return [...labels.keys()].join(' / ');
  }
  function press(text){
    const position=labels.get(text);
    assert.ok(position,'missing '+text+' in '+[...labels.keys()]);
    const [x,y]=position;
    assert.ok(x>0&&x<area.w&&y>area.top&&y<area.h-area.bottom);
    player.tap(x,y);
  }
  function finish(){
    for(let i=0;i<100&&player.active();i++)frame(100);
    return frame();
  }
  return {player,frame,press,finish,labels,calls,world,bottle,run,records};
}

// Record real core inputs. Use the pre-boost score as the challenge target.
function record(g,{stage=0,phase=0,reverse=false,power=85,aim=0,extra=0,turn=2,first,chase=0,
    ranked=true,fail=false,pb=false}={}){
  const {world,bottle,run,player}=g;
  const course=createCampaign({world,bottle,run,records:{bestCleared:20}});
  course.reset(true,{stage,phase,reverse});
  const v=classicVessels()[0],gear=()=>({v,fill:.35});
  let actual,fair;
  const physics=createClassicCore({world,bottle,run,course,gear,resolveAttempt(success,why,cap){
    actual=physics.scoreLanding({...run,success,cap});
    bottle.fire=false;bottle.pickup='';
    fair=physics.scoreLanding({...run,success,cap,streak:0});
    bottle.state='celebrating';
    player.finish({...actual,ranked,first:pb});
  }});
  physics.reset();
  assert.ok(physics.launch(physics.vector(power,aim,extra)));
  bottle.fire=true;bottle.pickup='star';
  player.begin({power,aim,gear:0,fill:35,extra,course:course.sample(),target:run.coasterX,fire:true});
  function advance(test){
    for(let i=0;i<1200&&!test()&&!actual;i++)physics.step(1/120);
    assert.ok(test(),'condition unmet at tick '+bottle.movieTick);
  }
  function brake(turns){
    advance(()=>bottle.angle/(2*Math.PI)>=turns-.045);
    assert.ok(physics.brake());player.action();
  }
  if(first){
    brake(first);
    advance(()=>bottle.bounced);
  }
  brake(fail?.25:turn);
  if(chase){
    assert.ok(physics.chase(chase));player.action(chase);
    brake(turn+chase/2);
  }
  if(course.stage()?.ice){
    advance(()=>bottle.state==='sliding'&&bottle.x>=run.coasterX);
    player.action();assert.ok(physics.stopSlide());
  }
  advance(()=>!!actual);
  assert.equal(actual.stuck,!fail);
  return {actual,fair};
}

test('native highlight replays in the browser with the same challenge score and no run mutations',()=>{
  const g=screen(undefined,{desktop:true,records:{slowStock:2}});
  const {actual,fair}=record(g,{turn:1,chase:3});
  assert.ok(fair.chaseWin);
  assert.ok(actual.points>fair.points);
  assert.equal(g.calls.saved,1);
  const snapshot=structuredClone([g.world,g.bottle,g.run,g.records]);
  assert.ok(g.player.open('replay'));
  assert.match(g.finish(),/精彩定格/);g.press('邀好友');
  const {code,title}=g.calls.shared;
  assert.ok(title.includes(actual.points.toLocaleString('en-US')));
  assert.ok(title.includes(fair.points.toLocaleString('en-US')));
  assert.match(code,/^[.0-9]{1,128}$/);
  g.press('返回');
  assert.equal(g.calls.closed,1);
  assert.deepEqual([g.world,g.bottle,g.run,g.records],snapshot);

  const browser=vm.createContext({});
  for(const file of ['classic-core','campaign','training-core','bottle-art','arcade','highlights'])
    vm.runInContext(readFileSync(join(__dirname,'../src/'+file+'.js'),'utf8'),browser);
  const other=screen(browser.createHighlights,{share:false});
  const before=structuredClone([other.world,other.bottle,other.run,other.records]);
  assert.ok(other.player.receive(code));
  const header=other.frame();
  assert.match(header,/好友同场/);
  assert.ok(header.includes(fair.points.toLocaleString('en-US')));
  assert.ok(!other.labels.has('邀好友'));
  other.press('好友演示');
  assert.match(other.finish(),/好友演示结束/);
  other.press('我来试试');
  const actions=code.split('.').map(Number).slice(12);
  let tick=0;
  for(const input of actions){
    while(tick<Math.floor(input/4)){other.frame(1000/120);tick++}
    if(input%4)assert.ok(other.player.swipe(0,-120));
    else other.player.tap(140,280);
  }
  assert.match(other.finish(),/平分/);
  other.press('返回');
  assert.equal(other.calls.saved,0);
  assert.deepEqual([other.world,other.bottle,other.run,other.records],before);
});

test('spring, ice, moving pad and alternating wind are reproduced at the recorded ticks',()=>{
  for(const shot of [
    {stage:14,power:58,aim:-41,extra:12,first:12,turn:2.5},
    {stage:15,power:66,aim:-32,extra:12,turn:11,phase:43.508,reverse:true},
    {stage:4,power:65,aim:20,extra:8,turn:7}
  ]){
    const g=screen();
    const {fair}=record(g,shot);
    assert.ok(g.player.hasReplay());
    const friend=screen(undefined,{desktop:true});
    assert.ok(friend.player.receive(g.records.highlight.code));
    assert.ok(friend.frame().includes(fair.points.toLocaleString('en-US')));
    friend.press('好友演示');
    assert.match(friend.finish(),/好友演示结束/);
    assert.ok(friend.labels.has(fair.turns+' 圈'));
  }
});

test('failed throw can be retried in half speed, never recorded or charged as a new throw',()=>{
  const g=screen();
  record(g,{fail:true});
  assert.ok(g.player.canRetry());
  assert.ok(!g.player.hasReplay());
  assert.ok(g.player.open('retry'));
  const before=structuredClone([g.run,g.records,g.bottle]);
  assert.match(g.frame(),/半速/);
  g.press('出手');
  for(let t=0;t<100;t++){
    if(g.frame(1000/60).includes('1.0 圈'))break;
  }
  g.player.tap(150,260);
  assert.match(g.finish(),/立住了/);
  g.press('返回');
  assert.deepEqual([g.run,g.records,g.bottle],before);
  assert.equal(g.calls.saved,0);
  record(g,{ranked:false});
  assert.ok(!g.player.canRetry()&&!g.player.hasReplay());
});

test('invalid, impossible, oversized and failed challenge codes never start a session',()=>{
  const g=screen();
  record(g);
  const code=g.records.highlight.code;
  for(const bad of [null,{},42,'',code+'\n','https://example.org/?duel='+code,'1.2.'+'0'.repeat(6000),
    code.replace(/^1\./,'2.'),code.replace('.430.','.760.'),code+'.4000',code+'.1',code+'.99999999999',
    code.split('.').slice(0,-1).join('.')+'.32'
  ]){
    assert.equal(g.player.receive(bad),false);
    assert.equal(g.player.active(),false);
  }
  const old=screen(undefined,{records:{highlight:{code:'broken',points:1,badge:'x'}}});
  assert.equal(old.player.open('replay'),false);
  const demo=screen(undefined,{records:g.records,share:false});
  assert.ok(demo.player.open('replay'));
  assert.doesNotMatch(demo.frame(),/邀好友/);
});

test('frequent total PBs do not overwrite the high throw and delayed crowns mark the right bottle',()=>{
  const g=screen();
  record(g,{turn:4.5,pb:true});
  const best=g.player.latest();
  record(g,{turn:2,pb:true});
  const leader=g.player.latest();
  assert.equal(g.records.highlight.code,best.code);
  g.run.streak=20;
  record(g,{turn:1,pb:true});
  assert.ok(g.player.crown(leader));
  assert.equal(g.records.highlight.crown.code,leader.code);
  assert.equal(g.records.highlight.twenty.code,g.player.latest().code);
  assert.equal(g.records.highlight.code,best.code);
  assert.equal(g.player.crown(leader),false);
  const restored=screen(undefined,{records:JSON.parse(JSON.stringify(g.records))});
  assert.ok(restored.player.open('replay'));
  const seen=new Set();
  for(let i=0;i<3;i++){
    restored.frame();
    const tag=[...restored.labels.keys()].find(label=>label.endsWith('›'));
    seen.add(tag.trim());
    restored.press(tag);
  }
  assert.equal(seen.size,3);
  assert.match([...seen].join(','),/No\.1/);
  assert.match([...seen].join(','),/20 连立/);
});

test('native game binds actual throw events and forgets failure when a new run begins',()=>{
  const {createPlay}=require('../wechat/play.js');
  const game=createPlay(),{world,bottle,run,data}=game;
  const h=createHighlights({world,bottle,run,records:data});
  game.bindHighlights(h);
  const waitUntil=condition=>{
    for(let i=0;i<950&&!condition();i++)game.tick(8);
    assert.ok(condition());
  };
  assert.ok(game.launch([90,0]));
  waitUntil(()=>game.pose()?.angle>=.955);
  game.brake();
  assert.ok(game.chase(2));
  waitUntil(()=>game.pose()?.angle>=1.955);
  game.brake();
  waitUntil(()=>bottle.state==='celebrating');
  assert.ok(h.hasReplay());
  assert.ok(h.open('replay'));
  h.close();
  waitUntil(()=>bottle.state==='ready');
  assert.ok(game.launch([85,0]));
  waitUntil(()=>game.pose()?.angle>=.2);
  game.brake();
  waitUntil(()=>bottle.state==='celebrating');
  assert.ok(h.canRetry());
  game.enter();
  assert.equal(h.canRetry(),false);
  assert.ok(h.hasReplay());
});
