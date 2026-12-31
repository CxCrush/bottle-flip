const test=require('node:test');
const assert=require('node:assert/strict');
const {createCampaign,clearedStages,CLASSIC_STAGES}=require('../src/campaign.js');
const {createPlay}=require('../wechat/play.js');

function arena(count=0,saved={}){
  const world={horizScale:.56,launchX:104};
  const run={score:0,coasterX:290,coasterHalfW:44},bottle={braked:true};
  const records={bestCleared:count,...structuredClone(saved)};
  const c=createCampaign({world,run,bottle,records});
  function start(i=null,practice=false){
    run.score=0;
    c.reset(practice,practice?{stage:i}:null,i);c.ready();
  }
  function shot(options={},offset=0,time=0){
    if(c.s.result)c.ready();
    assert.ok(c.launch());
    c.step(time);
    Object.assign(bottle,{x:run.coasterX+offset,bounced:true,firstTurns:3,airSpin:6*Math.PI*2,stopped:true});
    c.s.gateHit=true;
    return c.resolve({stuck:true,cap:false,turns:4,points:30000,precise:true,onPad:true,...options});
  }
  return {c,run,records,start,shot};
}

test('old clears keep one star each, verified grades and independent bests survive saves and merges',()=>{
  const {c,records,start,shot}=arena();
  start();
  const first=shot({points:5000,onPad:false,precise:false},80);
  assert.equal(first.newStars,1);
  const {checkpoint}=structuredClone(records);
  const old=arena(4,{stageMastery:[null,{stars:7,best:110}]});
  assert.equal(old.c.starCount(),4);
  assert.equal(old.c.mastery(1).best,0);
  assert.equal(old.c.mastery(4).stars,0);
  const migrated=arena(1,{checkpoint});
  assert.equal(migrated.c.mastery(0).best,first.score.value);
  assert.equal(migrated.c.mastery(0).stars,1);
  assert.equal(c.starCount(),1);
  start(0);
  const better=shot({precise:false});
  assert.equal(better.newStars,0);
  assert.ok(better.newBest);
  start(0);
  const mastered=shot({turns:2},38);
  assert.equal(mastered.stars,3);
  assert.equal(mastered.newStars,2);
  assert.equal(mastered.best,better.score.value);
  assert.equal(mastered.newBest,false);
  assert.deepEqual(records.checkpoint,checkpoint);
  assert.equal(c.report(),null);
  // Continuing a replay into an uncleared stage cannot grant progress.
  assert.equal(shot().newStars,0);
  assert.equal(c.progress(),1);
  assert.equal(c.starCount(),3);
  const saved=arena(1,records);
  saved.c.mergeMastery([{stars:1,best:100},{stars:3,best:99}]);
  assert.equal(saved.c.starCount(),3);
  assert.equal(saved.c.mastery(0).best,100);
  assert.equal(saved.c.mastery(1).best,0);
  assert.equal(saved.c.mastery(0).goals.length,3);
  saved.start(0,true);
  assert.equal(saved.shot().clear,false);
  assert.equal(saved.c.starCount(),3);
});

test('stage 5 distinguishes a grazing stop, a centered stop and a precise unassisted cap stop',()=>{
  const {c,start,shot}=arena(5);
  function stop(offset,options){
    start(4);return shot({cap:true,...options},offset);
  }
  assert.equal(stop(42).stars,1);
  assert.equal(stop(21.01).stars,1);
  assert.equal(stop(21,{slowUsed:true}).stars,2);
  assert.equal(stop(0,{cap:false}).stars,2);
  assert.equal(stop(0,{precise:false}).stars,2);
  assert.equal(stop(-21).stars,3);
  assert.equal(stop(0).newStars,0);
  assert.equal(c.starCount(),7);
});

test('stage 7 requires both locks, cap and pad in a single throw',()=>{
  const {start,shot}=arena(7);
  function finish(a,b){
    start(6);shot(a);return shot({cap:true,...b}).stars;
  }
  assert.equal(finish({firstLock:'upright',precise:false},{}),1);
  assert.equal(finish({firstLock:'upright'},{}),2);
  assert.equal(finish({},{firstLock:'cap',onPad:false}),2);
  assert.equal(finish({},{firstLock:'upright'}),3);
});

test('a broken chain or expired timer also resets star attempts',()=>{
  const {start,shot}=arena(9);
  start(8);
  shot();
  shot({cap:true});
  shot({onPad:false});
  const cap={cap:true,points:50000};
  shot(cap);shot(cap);
  assert.equal(shot(cap).stars,1);
  start(3);
  shot();
  shot({stuck:false},0,11);
  shot();
  assert.equal(shot({precise:false}).stars,1);
});

test('only repeated off-objective landings lose multipliers, preserving actual throw records and report shape',()=>{
  const {c,run,start,shot}=arena(2);
  start(2);
  const miss={points:45000,basePoints:3500,onPad:false};
  assert.equal(shot(miss).credited,45000);
  assert.equal(shot(miss).warnFarm,true);
  shot({stuck:false,short:true,points:0});
  const limited=shot(miss);
  assert.equal(limited.farming,true);
  assert.equal(limited.points,45000);
  assert.equal(limited.credited,3500);
  assert.match(c.status(),/基础分/);
  assert.equal(shot(miss).credited,3500);
  assert.equal(run.score,97000);
  assert.equal(c.s.tally.points,0);
  const low=shot({points:3999});
  assert.equal(low.farming,false);
  assert.equal(low.credited,3999);
  assert.equal(shot(miss).credited,3500);
  shot({stuck:false,points:0});
  assert.equal(shot(miss).credited,3500);
  const clear=shot();
  assert.equal(clear.credited,30000);
  assert.equal(run.score,137999+clear.bonus);
  const report=c.report();
  assert.deepEqual(report.goals,[{points:30000,count:1,caps:0,capChain:0}]);
  assert.equal(clearedStages(report,run.score,2),3);
  start(2,true);
  shot(miss);shot(miss);
  assert.equal(shot(miss).credited,45000);
});

test('all 60 stars can be earned in one run with real swipes, no slow motion and no chase',t=>{
  // Anchor the freely placed coasters. Moving pads, wind, bounces, braking
  // windows, gates, ice, timers and score gates all use the shipping physics.
  t.mock.method(Math,'random',()=>.5);
  const g=createPlay(),c=g.course;
  const until=condition=>{
    for(let n=0;n<2400;n++){if(condition())return;g.tick(8)}
    assert.fail('timeout on '+c.stage()?.name+' in '+g.bottle.state);
  };
  // Power, horizontal aim, final rotation, gear and optional pre-bounce turn.
  const route=[
    [[100,0,5.5,0]], // 普通重力
    [[85,10,4.5,0]], // 月面初航
    [[85,20,8.5,4]], // 逆风着陆
    [[85,10,6,4],[85,10,6,4]], // 十秒双响
    [[65,20,6.5,8]], // 冰面急停
    [[65,40,7,8],[65,40,7,8]], // 穿越星门
    [[50,-40,1.5,8,6],[50,-40,1,8,6]], // 弹簧接力
    [[74,-27,8,8],[75,-28,8,8],[76,4,8,8]], // 追月飞行
    [[85,30,6,4],[85,30,6.5,4],[85,30,6,4]], // 风暴连击
    [[52,18,6.5,4],[52,18,6,4],[52,18,6.5,4]], // 极光冰桥
    [[75,-15,2.5,8,7],[75,-15,2,8,7],[75,-15,2.5,8,7]], // 凌空接力
    [[55,18,9.5,8],[55,-1,9.5,8]], // 倒悬星轨
    [[60,45,6,4],[60,80,6,4],[60,34,9.5,8],[60,37,9.5,8],[60,86,9.5,8]], // 天穹之巅
    [[57,37,11.5,12],[57,39,10,12],[56,42,12.5,12],[55,39,10,12]], // 月影穿梭
    [[58,-41,2.5,12,12],[58,-41,2,12,12],[58,-41,2.5,12,12],[58,-41,2.5,12,12]], // 极地飞跃
    [[65,46,13.5,12],[66,-32,11.5,12],[64,49,13.5,12],[65,0,11,12],[65,84,13.5,12]], // 季风交替
    [[54,66,13,12],[54,66,13.5,12],[54,66,13,12],[54,66,13.5,12],[54,66,13.5,12]], // 极夜冰环
    [[66,10,2.5,16,14],[66,-23,2.5,16,14],[65,-16,2,16,14],[66,11,2.5,16,14],[66,-17,2.5,16,14]], // 星轨回弹
    [[57,60,15.5,16],[56,6,15.5,16],[57,57,15.5,16],[57,2,15.5,16]], // 倒悬双星
    [[58,72,15.5,16],[58,-9,12,12],[58,63,15.5,16],[58,-17,12,12],[58,53,15.5,16],[58,4,15.5,16],[58,74,15.5,16]], // 星海终章
  ];
  assert.equal(route.length,CLASSIC_STAGES.length);
  for(const [i,plans] of route.entries()){
    for(const [power,aim,turns,gear,bounce] of plans){
      assert.equal(c.s.index,i);
      assert.ok(g.selectBoost(gear));
      assert.ok(g.launch([power,aim]));
      if(bounce){
        until(()=>g.pose()?.angle>=bounce-.045);g.brake();
        until(()=>g.bottle.bounced);
      }
      until(()=>g.pose()?.angle>=turns-.045);g.brake();
      if(c.stage().ice){
        until(()=>g.bottle.state==='sliding'&&g.bottle.x>=g.run.coasterX);g.brake();
      }
      until(()=>g.bottle.state==='celebrating');
      assert.ok(c.s.result.hit,c.s.result.hint);
      if(c.s.result.clear)assert.equal(c.s.result.newStars,3,c.stage().name);
      until(()=>g.bottle.state==='ready');
    }
    assert.equal(c.mastery(i).stars,3,CLASSIC_STAGES[i].name);
  }
  assert.equal(c.starCount(),60);
  assert.equal(clearedStages(c.report(),g.run.score),20);
  assert.equal(createPlay({saved:structuredClone(g.data)}).course.starCount(),60);
});
