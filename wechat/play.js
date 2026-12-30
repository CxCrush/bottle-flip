// Local-only adapter. The browser and WeChat builds use the same physics,
// timers, scoring, unlocks and practice rules.
const {createClassicCore,classicVessels,CLASSIC_RULES}=require('../src/classic-core.js');
const {flipControls:core,createCampaign,upgradeRoute}=require('../src/campaign.js');
const rules=require('../src/training-core.js')();
const vessels=classicVessels();
const {START_HEARTS,MAX_HEARTS,CLUTCH_SECONDS}=CLASSIC_RULES;

function createPlay({saved={},save=()=>{},buzz=()=>{}}={}){
  const world={w:430,h:702,tableY:580,deskLeft:18,deskRight:412,launchX:104,horizScale:.56};
  const bottle={},run={};
  const data=Object.assign({classic:0,classicTurn:0,classicSingle:0,classicStreak:0,bestCleared:0,
    stats:rules.createStats(),skin:0,last:{},modes:{},drills:{}},saved);
  upgradeRoute(data);
  const clock=rules.createClock(data,save),focus=clock.state;
  const state={gear:0,fill:35,extra:0,practice:false};
  const gear=()=>({v:vessels[state.gear],fill:state.fill/100});
  const course=createCampaign({world,bottle,run,records:data});
  const physics=createClassicCore({world,bottle,gear,course,onImpact:()=>clock.stop(),
    onBounce(){run.hit=null;delete run.shot.brake;buzz('light')},
    onSlide(){buzz('light')},resolveAttempt:classicResult,completeThrow:ready});
  const last=()=>course.canBoost(data.last.classic?.extra)?data.last.classic:null;
  function selectBoost(n){
    if(!course.canBoost(n)||!['ready','celebrating'].includes(bottle.state)||course.s.notice||run.over)return false;
    state.extra=n;return true;
  }
  function configure(index,fill){
    if(bottle.state!=='ready'||course.s.notice)return;
    state.gear=core.clamp(index,0,3);state.fill=core.clamp(fill,10,80);
    physics.reset();
  }
  function enter(practice=false,from=null){
    state.practice=practice;
    Object.assign(run,{started:false,over:false,hearts:START_HEARTS,streak:0,score:0,attempts:0,
      message:'',detail:'',high:false,coasterX:289,coasterHalfW:44,shot:null,ghost:null,hit:null});
    clock.reset(practice);
    course.reset(practice,practice?last()?.course:null,from);
    if(practice&&last())restore(last());
    ready();
  }
  function ready(){
    if(run.over){bottle.state='finished';return}
    const next=!state.practice&&run.message&&run.lastStuck;
    physics.reset();
    if(next){
      run.coasterX=Math.round(219+Math.random()*126);
      run.coasterHalfW=44;
    }
    course.ready();course.position();
    run.message='';run.hit=null;
  }
  function preview(values){
    if(!values||bottle.state!=='ready'||course.s.notice)return null;
    return physics.vector(...values,state.extra);
  }
  function restore(replay){
    state.extra=replay.extra;state.gear=replay.gear;state.fill=replay.fill;
    run.coasterX=replay.target;
    course.study(replay.course);
  }
  function launch(values,replay=null){
    if(run.over||!values||!['ready','celebrating'].includes(bottle.state))return false;
    if(bottle.state==='celebrating')ready();
    if(course.s.notice)return false;
    if(replay&&state.practice){if(!course.canBoost(replay.extra))return false;restore(replay)}
    if(!course.canBoost(state.extra))state.extra=0;
    const shot=preview(values);
    if(!shot||!physics.launch(shot))return false;
    run.ghost=replay?.brake||null;
    run.shot={power:values[0],aim:values[1],gear:state.gear,fill:state.fill,course:course.sample(),
      extra:state.extra,target:run.coasterX};
    run.attempts++;run.started=true;run.detail='';run.hit=null;
    clock.start();
    return true;
  }
  function repeat(){
    const prev=last();
    return !!(state.practice&&prev&&launch([prev.power,prev.aim],prev));
  }
  function clutchWindow(){
    if(bottle.state!=='air'||bottle.braked||bottle.vy<=0)return false;
    const d=world.tableY-bottle.y-physics.getMassProps().comH;
    return d>=0&&d<=bottle.vy*CLUTCH_SECONDS+.5*bottle.gravity*CLUTCH_SECONDS**2;
  }
  function pose(){
    if(bottle.state!=='air')return null;
    return {angle:bottle.angle/core.TAU,hot:physics.windowAt(),braked:bottle.braked};
  }
  function brake(){
    if(bottle.state==='sliding'){physics.stopSlide();return}
    const current=pose();
    if(!current||current.braked)return;
    const late=clutchWindow();
    const timing=physics.brake();if(!timing)return;
    bottle.lateLock=late&&timing.timing==='upright';
    run.hit=rules.timing(current.angle,course.aimCap(current.hot),current.hot);
    run.shot.brake={raw:current.angle,bounce:!!bottle.bounced};
    clock.stop();buzz(current.hot?'medium':'light');
  }
  function canSlow(){
    const airborne=bottle.state==='air'&&!bottle.braked&&!bottle.firstImpactDone;
    return !run.over&&!course.s.notice&&clock.canUse(airborne,['ready','celebrating'].includes(bottle.state));
  }
  function slow(){
    if(!canSlow())return false;
    const used=bottle.state==='air'?clock.use():clock.toggle();
    if(used)buzz('light');
    return used;
  }
  function growth(r){
    const stats=data.stats,prior=rules.unlocked(stats);
    const drill=state.practice?rules.drill(data.drills,'classic',run.shot,focus,r.success&&run.hit?.good):null;
    const outcome={...r,mastered:drill?.mastered,streak:run.streak,lock:!!run.hit?.good,error:r.error||run.hit?.error,
      aimCap:run.shot.course.cap};
    const charged=clock.reward(r);
    rules.count(stats,outcome);
    const label=state.practice?'practice':course.s.resuming||course.s.replay?'journey':'classic';
    if(!data.modes[label])data.modes[label]=rules.createStats();
    rules.count(data.modes[label],outcome);
    const newSkins=rules.unlocked(stats).flatMap((v,i)=>v&&!prior[i]?[rules.skins[i].name]:[]);
    data.last.classic=run.shot;
    run.detail=rules.correction(outcome,run.hit);
    const unlock=newSkins.length?'解锁 '+newSkins.join('、'):'';
    if(charged)run.detail=(unlock?unlock+' · ':'')+'慢镜 +1 · 已存 '+focus.stock+'/'+rules.slowCapacity;
    else if(unlock)run.detail=unlock+' · 在成长中换装';
    else if(drill?.earned)run.detail=drill.mastered?'同投三档全部达标':drill.speed+'达标 · 试试'+drill.next;
    save(data);buzz(r.success?'medium':'light');
  }
  function classicResult(success,why,cap=false){
    const landing=physics.scoreLanding({success,cap,...run});
    const {stuck,short,turns,points,clutch}=landing;
    const stage=course.resolve(landing);
    bottle.state='celebrating';bottle.resetTimer=stage?.clear?2.8:1.25;
    run.lastStuck=stuck;
    run.streak=stuck?run.streak+1:short?run.streak:0;
    if(stuck){
      const heart=!state.practice&&physics.heartReward(points,run.hearts,stage?.hearts);
      const badge=heart?heart.title+' +'+heart.gain:cap?'瓶盖倒立':clutch?'极限绝杀':'立住了';
      if(heart)run.hearts+=heart.gain;
      run.message=badge+' · '+turns+' 圈 +'+points;
      if(course.s.ranked){
        run.high=run.score>data.classic;
        data.classic=Math.max(run.score,data.classic);
        data.classicTurn=Math.max(turns,data.classicTurn);
        data.classicSingle=Math.max(points,data.classicSingle);
        data.classicStreak=Math.max(data.classicStreak,run.streak);
        data.bestCleared=Math.max(data.bestCleared,course.s.cleared);
      }
    }else if(short)run.message='翻转不足 · 不扣心';
    else{
      if(!state.practice)run.hearts--;
      run.message=state.practice?'再来一次':why||'没站稳';
      run.over=run.hearts===0;
    }
    const out=bottle.x<world.deskLeft||bottle.x>world.deskRight;
    growth({success:stuck,cap,turns,points,slow:stage?.slow,error:short?'short':out?'distance':'',
      hint:bottle.x<world.deskLeft?'再向右划一点':'向左收一点'});
  }
  function tick(dt){
    if(bottle.state==='finished'||course.s.notice)return;
    const ms=clock.advance(dt,course.timeToLand(),bottle.state==='air'&&!bottle.braked);
    physics.step(ms/1000);
  }
  enter(false,course.resumeIndex());
  return {progress:()=>rules.progress(last()&&data.drills.classic),state,bottle,world,run,clock,focus,data,physics,gear,
    last,course,enter,configure,selectBoost,launch,preview,repeat,ready,clutchWindow,brake,pose,slow,canSlow,tick};
}
module.exports={createPlay,core,rules,vessels,MAX_HEARTS};
