// Native adapter. The browser and WeChat builds use the same physics,
// timers, scoring, unlocks and practice rules.
const {createClassicCore,classicVessels,CLASSIC_RULES}=require('../src/classic-core.js');
const {flipControls:core,createCampaign,upgradeRoute}=require('../src/campaign.js');
const createArcade=require('../src/arcade.js');
const rules=require('../src/training-core.js')();
const {createRanks}=require('./ranks.js');
const vessels=classicVessels();
const {START_HEARTS,MAX_HEARTS,CLUTCH_SECONDS}=CLASSIC_RULES;

function createPlay({saved={},save=()=>{},buzz=()=>{},effect=()=>{},request,origin,notify,canSync,makeMetrics}={}){
  const world={w:430,h:702,tableY:580,deskLeft:18,deskRight:412,launchX:104,horizScale:.56};
  const bottle={},run={};
  const data=Object.assign({classic:0,classicTurn:0,classicSingle:0,classicStreak:0,bestCleared:0,
    stats:rules.createStats(),skin:0,last:{},modes:{},drills:{}},saved);
  upgradeRoute(data);
  const metrics=makeMetrics?.(data);
  const learning=rules.createLearningLog(data);
  const clock=rules.createClock(data,save),focus=clock.state;
  const state={gear:0,fill:35,extra:0,practice:false};
  const gear=()=>({v:vessels[state.gear],fill:state.fill/100});
  const course=createCampaign({world,bottle,run,records:data});
  const ranks=createRanks({data,run,course,bottle,save,request,origin,notify,canSync});
  let session=0;
  const physics=createClassicCore({world,bottle,gear,course,
    onTurn:n=>effect('turn',n),onImpact(){clock.stop();effect('impact')},
    onBounce(){run.hit=null;delete run.shot.brake;buzz('light');effect('bounce')},
    onSlide(){buzz('light')},resolveAttempt:classicResult,completeThrow:ready});
  const arcade=createArcade({world,bottle,run,physics,course});
  let highlights;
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
    highlights?.reset();metrics?.enter();
    state.practice=practice;
    Object.assign(run,{fire:false,started:false,over:false,hearts:START_HEARTS,streak:0,score:0,attempts:0,
      session:++session,maxFlipsInRun:0,maxStreak:0,bestThrowScore:0,heartsEarned:0,clutches:0,
      newBests:[],crowns:[],result:null,lastStuck:false,message:'',detail:'',high:false,coasterX:289,coasterHalfW:44,shot:null,ghost:null,hit:null});
    clock.reset(practice);learning.pause();
    course.reset(practice,practice?last()?.course:null,from);
    if(practice&&last())restore(last());
    ready();
  }
  function ready(){
    if(run.over){bottle.state='finished';return}
    const next=!state.practice&&run.message&&run.lastStuck;
    physics.reset();
    if(next){
      run.coasterX=Math.round(212+140*(.05+Math.random()*.9));
      run.coasterHalfW=44;
    }
    course.ready();course.position();
    run.message='';run.hit=null;run.result=null;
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
    const prior=state.practice&&last();
    run.shot={power:values[0],aim:values[1],gear:state.gear,fill:state.fill,course:course.sample(),
      extra:state.extra,target:run.coasterX,...arcade.start()};
    highlights?.begin(run.shot);
    run.ghost=prior&&['power','aim','gear','fill','extra','target'].every(k=>prior[k]===run.shot[k])&&
      JSON.stringify(prior.course)===JSON.stringify(run.shot.course)?prior.brake:null;
    run.attempts++;run.started=true;run.detail='';run.hit=null;
    metrics?.launch('classic',state.practice,state.extra,course.s.index);
    if(!state.practice)learning.launch();
    clock.start();effect('throw');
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
  function chase(tier){
    if(!physics.chase(tier))return false;
    highlights?.action(tier);run.hit=null;delete run.shot.brake;
    buzz('light');effect('throw');return true;
  }
  function brake(){
    if(bottle.state==='sliding'){highlights?.action();physics.stopSlide();return}
    const current=pose();
    if(!current||current.braked)return;
    const late=clutchWindow();
    const timing=physics.brake();if(!timing)return;
    highlights?.action();
    bottle.lateLock=late&&timing.timing==='upright';
    run.hit=rules.timing(current.angle,bottle.chased?!!(bottle.chaseTier%2):course.aimCap(current.hot),current.hot);
    run.shot.brake={raw:current.angle,bounce:!!bottle.bounced};
    clock.stop();buzz(current.hot?'medium':'light');effect(current.hot?'lock':'miss');
  }
  function canSlow(){
    const airborne=bottle.state==='air'&&!bottle.braked&&!bottle.firstImpactDone;
    return !run.over&&!course.s.notice&&clock.canUse(airborne,['ready','celebrating'].includes(bottle.state));
  }
  function slow(){
    if(!canSlow())return false;
    const used=bottle.state==='air'?clock.use():clock.toggle();
    if(used){buzz('light');effect('slow')}
    return used;
  }
  function growth(r){
    const stats=data.stats,prior=rules.unlocked(stats);
    const drill=state.practice?rules.drill(data.drills,'classic',run.shot,focus,r.success&&run.hit?.good):null;
    const outcome={...r,mastered:drill?.mastered,streak:run.streak,lock:!!run.hit?.good,error:r.error||run.hit?.error,
      aimCap:run.shot.course.cap,extra:run.shot.extra};
    const charged=clock.reward(r)||(r.pickup==='ice'&&clock.grant());
    if(!state.practice)learning.land(r.success);
    rules.count(stats,outcome);
    const label=state.practice?'practice':course.s.resuming||course.s.replay?'journey':'classic';
    if(!data.modes[label])data.modes[label]=rules.createStats();
    rules.count(data.modes[label],outcome);
    const newSkins=[];
    rules.unlocked(stats).forEach((v,i)=>{if(v&&!prior[i])newSkins.push(rules.skins[i].name)});
    data.last.classic=run.shot;
    run.detail=rules.correction(outcome,run.hit);
    run.result.correction=run.detail;
    run.result.skins=newSkins;
    if(newSkins.length)data.newSkin=true;
    if(state.practice&&run.hit&&run.ghost&&run.ghost.bounce===!!bottle.bounced){
      const prev=rules.timing(run.ghost.raw,run.hit.cap);
      const delta=Math.abs(prev.diff)-Math.abs(run.hit.diff);
      if(delta>0&&r.success)run.result.precision='比上次准了 '+delta+'°';
    }
    const unlock=newSkins.length?'解锁 '+newSkins.join('、'):'';
    if(charged)run.detail=(unlock?unlock+' · ':'')+'慢镜 +1 · 已存 '+focus.stock+'/'+rules.slowCapacity;
    else if(unlock)run.detail=unlock+' · 在成长中换装';
    else if(drill?.earned)run.detail=drill.mastered?'同投三档全部达标':drill.speed+'达标 · 试试'+drill.next;
    metrics?.land({...outcome,braked:bottle.braked,slow:focus.used,cleared:!!course.s.result?.clear,practice:state.practice});
    if(run.over)metrics?.finish();
    save(data);buzz(r.success?'medium':'light');
  }
  function classicResult(success,why,cap=false){
    const landing=physics.scoreLanding({success,cap,...run});
    const {stuck,short,turns,points,clutch}=landing;
    landing.slowUsed=focus.used;
    const stage=course.resolve(landing);
    const extraHeart=arcade.settle(landing,stage);
    bottle.state='celebrating';
    run.lastStuck=stuck;
    run.streak=stuck?run.streak+1:short?run.streak:0;
    const result=run.result={...landing,stage,life:null,improved:[],skins:[],elapsed:0};
    if(success){
      bottle.angle=Math.round(bottle.angle/Math.PI)*Math.PI;
      bottle.omega=bottle.vx=bottle.vy=0;
      const com=physics.getMassProps().comH;
      bottle.y=world.tableY-(cap?gear().v.H-com:com);
    }
    if(stuck){
      run.clutches+=Number(clutch);
      run.maxStreak=Math.max(run.maxStreak,run.streak);
      run.maxFlipsInRun=Math.max(run.maxFlipsInRun,turns);
      run.bestThrowScore=Math.max(run.bestThrowScore,points);
      const heart=!state.practice&&!stage?.farming&&physics.heartReward(points,run.hearts,(stage?.hearts||0)+extraHeart);
      if(heart&&extraHeart&&!stage?.hearts&&!heart.rebirth)heart.title='空中红心';
      result.title=arcade.title(run.streak);
      if(!state.practice)result.title||=rules.milestone(data.stats,{success:true,cap,turns,streak:run.streak});
      if(result.title){effect('clear');buzz('medium')}
      result.style=landing.chaseWin?'追旋成功':clutch?'极限绝杀':cap?'瓶盖倒立':landing.perfect?'完美刹车':bottle.braked?'刹车立住':'自然立住';
      const badge=heart?heart.title+' +'+heart.gain:result.style;
      if(heart){
        result.life={...heart,from:run.hearts};
        run.hearts+=heart.gain;
        run.heartsEarned+=heart.gain;
      }else if(!state.practice&&run.hearts===MAX_HEARTS&&points>CLASSIC_RULES.HEART_THRESHOLD)result.tags.push('生命已满');
      run.message=badge+' · '+turns+' 圈 +'+(stage?.credited??points);
      const card=highlights?.finish({...landing,rebirth:!!result.life?.rebirth,first:points>data.classicSingle,ranked:course.s.ranked});
      result.improved=ranks.record(landing,card);
      result.repeat=result.improved.every(b=>run.newBests.includes(b.key));
      for(const b of result.improved)if(!run.newBests.includes(b.key))run.newBests.push(b.key);
      run.high=run.newBests.includes('total');
    }else if(short)run.message='翻转不足 · 不扣心';
    else{
      if(!state.practice)run.hearts--;
      run.message=state.practice?'再练一次':why||'没站稳，扣一颗心';
      run.over=run.hearts===0;
    }
    bottle.resetTimer=stage?.clear?2.8:result.life?2.3:!result.repeat&&result.improved.length?1.95:
      clutch?1.8:stuck?1.45:bottle.braked?1.1:.82;
    effect(stuck?result.life?'life':stage?.clear?'clear':'stand':'fail');
    const out=bottle.x<world.deskLeft||bottle.x>world.deskRight||bottle.y>world.tableY+80;
    if(!stuck&&!state.practice)highlights?.finish({...landing});
    growth({success:stuck,cap,turns,points,farming:stage?.farming,pickup:landing.pickup,slow:stage?.slow,error:short?'short':out?'distance':'',
      hint:bottle.x<world.deskLeft?'再向右划一点':'向左收一点'});
  }
  function tick(dt){
    if(bottle.state==='finished'||course.s.notice)return;
    if(run.result)run.result.elapsed+=dt/1000;
    if(!state.practice&&!run.over)learning.tick(dt);
    metrics?.tick(dt);
    const ms=clock.advance(dt,course.timeToLand(),bottle.state==='air'&&!bottle.braked);
    physics.step(ms/1000);
  }
  enter(false,course.resumeIndex());
  return {ranks,metrics,learning,arcade,chase,bindHighlights(h){highlights=h},progress:()=>rules.progress(last()&&data.drills.classic),state,bottle,world,run,clock,focus,data,physics,gear,
    last,course,enter,configure,selectBoost,launch,preview,repeat,ready,clutchWindow,brake,pose,slow,canSlow,tick};
}
module.exports={createPlay,core,rules,vessels,MAX_HEARTS};
