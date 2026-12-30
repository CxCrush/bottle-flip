// Native, local-only adapter. All trajectories, score multipliers, boost
// timings and daily layouts come from the same modules used on the web.
const {createClassicCore,classicVessels,CLASSIC_RULES}=require('../src/classic-core.js');
const core=require('../src/solo-core.js')();
const rules=require('../src/training-core.js')();
const vessels=classicVessels();
const labels={classic:'经典冲榜',trail:'物理挑战',rush:'极限生存',daily:'每日一瓶'};
const {START_HEARTS,MAX_HEARTS,CLUTCH_SECONDS}=CLASSIC_RULES;

function createPlay({saved={},save=()=>{},buzz=()=>{},now=Date.now}={}){
  const world={w:430,h:702,tableY:580,deskLeft:18,deskRight:412,launchX:104,horizScale:.56};
  const bottle={},run={},clock=rules.createClock(),focus=clock.state;
  const data=Object.assign({classic:0,classicTurn:0,classicSingle:0,classicStreak:0,
    stages:[],rush:null,stats:rules.createStats(),skin:0,last:{},modes:{}},saved);
  const state={mode:'classic',stage:0,gear:0,fill:35,extra:0,practice:false,storedGear:null};
  const today=()=>core.dayAt(now());
  const gear=()=>({v:vessels[state.gear],fill:state.fill/100});
  const physics=createClassicCore({world,bottle,gear,onImpact:()=>clock.stop(),resolveAttempt:classicResult,completeThrow:ready});
  const classic=()=>state.mode==='classic';
  const daily=()=>state.mode==='daily';
  const trail=()=>state.mode==='trail';
  const rush=()=>state.mode==='rush';
  const key=()=>trail()?'trail'+state.stage:state.mode;
  const last=()=>{const shot=data.last[key()];return shot&&(!daily()||shot.day===today())?shot:null};
  const unlocked=()=>Math.min(5,data.stages.length);
  function freshDay(){
    const day=today();
    if(day!==data.day){data.day=day;data.daily=null;save(data)}
  }
  function configure(index,fill){
    if(bottle.state!=='ready'||daily())return;
    state.gear=core.clamp(index,0,3);state.fill=core.clamp(fill,10,80);
    if(classic())physics.reset();
  }
  function enter(mode='classic',practice=false,stage=state.stage){
    if(!Object.hasOwnProperty.call(labels,mode))return;
    if(state.mode!==mode)state.extra=0;
    if(mode==='daily'&&!daily())state.storedGear=[state.gear,state.fill];
    if(mode!=='daily'&&state.storedGear){
      [state.gear,state.fill]=state.storedGear;state.storedGear=null;
    }
    state.mode=mode;state.practice=practice;
    state.stage=core.clamp(stage,0,unlocked());
    freshDay();
    const spec=daily()?core.daily(today()):null;
    if(spec){state.gear=spec.vessel;state.fill=spec.fill}
    const phase=spec?.phase||0;
    state.p={level:trail()?state.stage:daily()?spec.level:core.RUSH,spec,elapsed:phase*10,tick:phase,
      state:core.survival(),rows:[],s:null,r:null,row:null,age:0,noticeAt:null,preview:null};
    Object.assign(run,{started:false,over:false,hearts:START_HEARTS,streak:0,score:0,attempts:0,
      message:'',detail:'',high:false,coasterX:289,coasterHalfW:44,shot:null,ghost:null,hit:null});
    clock.reset(practice,mode);
    ready();
  }
  function ready(){
    if(run.over){bottle.state='finished';return}
    physics.reset();
    const p=state.p;
    Object.assign(p,{s:null,r:null,row:null,bounce:false,age:0,noticeAt:null,preview:null});
    if(p.spec){p.tick=p.spec.phase;p.elapsed=p.tick*10}
    run.message='';run.hit=null;
  }
  function preview(values){
    if(!values||bottle.state!=='ready')return null;
    const p=state.p;
    if(classic())return physics.vector(...values,state.extra);
    const row=core.command(p.tick,...values,state.gear,state.fill,state.extra);
    return {s:core.launch(p.level,row),row};
  }
  function launch(values,replay=null){
    if(run.over||!values||!['ready','celebrating'].includes(bottle.state))return false;
    if(daily()&&state.p.spec.day!==today()){enter('daily',state.practice);return false}
    if(bottle.state==='celebrating')ready();
    const p=state.p;
    if(replay&&state.practice){
      state.extra=replay.extra;state.gear=replay.gear;state.fill=replay.fill;
      run.coasterX=replay.target;p.tick=replay.at;p.elapsed=p.tick*10;
    }
    const shot=preview(values);
    run.ghost=replay?.brake||null;
    run.shot={power:values[0],aim:values[1],at:p.tick,gear:state.gear,fill:state.fill,
      extra:state.extra,target:run.coasterX,day:today()};
    run.attempts++;run.started=true;run.detail='';run.hit=null;
    clock.start();
    if(classic())physics.launch(shot);
    else{
      p.s=shot.s;p.row=shot.row;p.r=core.evaluate(p.s,p.row);
      p.preview=null;bottle.state='air';
    }
    return true;
  }
  function repeat(){
    const prev=last();
    return !!(state.practice&&prev&&launch([prev.power,prev.aim],prev));
  }
  function clutchWindow(){
    if(!classic()||bottle.state!=='air'||bottle.braked||bottle.vy<=0)return false;
    const d=world.tableY-bottle.y-physics.getMassProps().comH;
    return d>=0&&d<=bottle.vy*CLUTCH_SECONDS+.5*bottle.gravity*CLUTCH_SECONDS**2;
  }
  function pose(){
    if(bottle.state!=='air')return null;
    if(classic())return {angle:bottle.angle/core.TAU,hot:physics.windowAt(),braked:bottle.braked};
    const p=state.p;
    return core.rotation(p.s,Math.min(p.s.land,p.age),p.row);
  }
  function slide(){const p=state.p;return !classic()&&p.s&&p.level===core.ICE&&p.age>=p.s.land}
  function brake(){
    const p=state.p;
    if(bottle.state!=='air')return;
    if(slide()){
      p.row[7]=p.age;p.r=core.evaluate(p.s,p.row);soloResult();return;
    }
    const current=pose();
    if(current.braked)return;
    if(classic()){
      const late=clutchWindow();
      const timing=physics.brake();if(!timing)return;
      bottle.lateLock=late&&timing.timing==='upright';
    }else{
      if(p.age<1||p.bounce&&p.age===p.s.duration)return;
      p.row[p.bounce?6:5]=p.age;
      p.r=core.evaluate(p.s,p.row);
    }
    run.hit=rules.timing(current.angle,!classic()&&p.level===core.CAP,current.hot);
    run.shot.brake={raw:current.angle,bounce:!!p.bounce};
    clock.stop();buzz(current.hot?'medium':'light');
    if(!classic()&&p.age>=p.r.end)soloResult();
  }
  function slow(){
    if(!state.practice||run.over)return;
    if(bottle.state==='air'){
      if(!slide()&&!pose().braked&&clock.use())buzz('light');
    }else if(bottle.state!=='settling')clock.toggle();
  }
  function growth(r){
    const stats=data.stats,prior=rules.unlocked(stats);
    const drill=state.practice?rules.drill(data.drills||={},key(),run.shot,focus,r.success&&run.hit?.good):null;
    const outcome={...r,mastered:drill?.mastered,streak:run.streak,lock:!!run.hit?.good,error:r.error||run.hit?.error,
      aimCap:!classic()&&state.p.level===core.CAP};
    const p=state.p;
    const final=daily()&&run.over||rush()&&(p.tick>=p.state.deadline||p.state.attempts>=core.MAX_ROWS);
    const charged=clock.reward({...r,final});
    rules.count(stats,outcome);
    const label=state.practice?'practice':state.mode;
    if(!data.modes[label])data.modes[label]=rules.createStats();
    rules.count(data.modes[label],outcome);
    const newSkins=rules.unlocked(stats).flatMap((v,i)=>v&&!prior[i]?[rules.skins[i].name]:[]);
    data.last[key()]=run.shot;
    run.detail=rules.correction(outcome,run.hit);
    const unlock=newSkins.length?'解锁 '+newSkins.join('、'):'';
    if(charged)run.detail=(unlock?unlock+' · ':'')+'下投自动慢镜';
    else if(unlock)run.detail=unlock+' · 在成长中换装';
    else if(drill?.earned)run.detail=drill.mastered?'同投三档全部达标':drill.speed+'达标 · 试试'+drill.next;
    save(data);buzz(r.success?'medium':'light');
  }
  function classicResult(success,why,cap=false){
    const {stuck,short,turns,points,clutch}=physics.scoreLanding({success,cap,...run});
    bottle.state='celebrating';bottle.resetTimer=1.25;
    run.streak=stuck?run.streak+1:short?run.streak:0;
    if(stuck){
      run.score+=points;
      const heart=!state.practice&&physics.heartReward(points,run.hearts);
      const badge=heart?heart.title+' +'+heart.gain:cap?'瓶盖倒立':clutch?'极限绝杀':'立住了';
      if(heart)run.hearts+=heart.gain;
      run.message=badge+' · '+turns+' 圈 +'+points;
      if(!state.practice){
        run.high=run.score>data.classic;
        data.classic=Math.max(run.score,data.classic);
        data.classicTurn=Math.max(turns,data.classicTurn);
        data.classicSingle=Math.max(points,data.classicSingle);
        data.classicStreak=Math.max(data.classicStreak,run.streak);
        run.coasterX=Math.round(219+Math.random()*126);
      }
    }else if(short)run.message='翻转不足 · 不扣心';
    else{
      if(!state.practice)run.hearts--;
      run.message=state.practice?'再来一次':why||'没站稳';
      run.over=run.hearts===0;
    }
    const out=bottle.x<world.deskLeft||bottle.x>world.deskRight;
    growth({success:stuck,cap,turns,points,error:short?'short':out?'distance':'',
      hint:bottle.x<world.deskLeft?'再向右划一点':'向左收一点'});
  }
  function finishRush(){
    if(run.over)return;
    run.over=true;bottle.state='finished';
    if(focus.armed)run.detail='最长连立 '+state.p.state.chain+' 次';
    clock.finish();
    const record=core.record(state.p.state);
    if(record&&(!data.rush||core.compare(record,data.rush)<0)){
      data.rush=record;run.high=true;save(data);
    }
  }
  function soloResult(){
    const p=state.p;
    if(p.noticeAt!==null)return;
    const r=rush()&&!state.practice?core.scoreRun(p.state,p.s,p.row):p.r;
    p.r=r;p.noticeAt=p.tick;
    bottle.state='celebrating';
    run.streak=r.safe?run.streak+1:0;
    const points=r.gain??r.points;
    run.message=r.safe?(r.cap?'倒立 ':'立住 ')+r.turns+' 圈　+'+points:r.why;
    if(state.practice)run.score=points;
    else if(daily()){
      p.rows.push(p.row);
      run.score=Math.max(points,run.score);
      if(p.rows.length===3){
        run.over=true;
        const best=core.dailyRecord(p.spec.day,p.rows);
        if(best&&p.spec.day===today()&&(!data.daily||core.compare(best,data.daily)<0)){
          data.daily=best;run.high=true;
        }
      }
    }else if(trail()){
      if(r.safe){
        const improved=core.improveStage(data.stages[p.level],p.row,r);
        if(improved){data.stages[p.level]=improved;run.high=true}
        run.score=points;run.over=true;
      }
    }else{
      p.state=r.after;run.score=p.state.points;
      if(r.added)run.message+='　+'+(r.added/100).toFixed(1)+' 秒';
    }
    const note=core.advice(p.s,r,p.row);
    growth({success:r.safe,turns:r.turns,cap:r.cap,points,...note});
  }
  function tick(dt){
    const p=state.p;
    if(bottle.state==='finished')return;
    if(!p.s&&daily()&&p.spec.day!==today()){enter('daily',state.practice);return}
    if(classic()){
      const ms=clock.advance(dt,(bottle.duration-bottle.airTime)*1000,bottle.state==='air'&&!bottle.braked);
      physics.step(ms/1000);
      return;
    }
    const air=bottle.state==='air';
    const ms=air?clock.advance(dt,p.s.land*10-p.age*10,p.age<p.s.land&&!pose().braked):dt;
    if(trail()||daily()&&p.s||rush()&&run.started)p.elapsed+=ms;
    p.tick=Math.floor(p.elapsed/10);
    if(air){
      p.age=p.tick-p.s.at;
      if(!p.bounce&&p.s.bounce&&p.age>=p.s.duration){
        p.bounce=true;run.hit=null;delete run.shot.brake;buzz('light');
      }
      if(p.age>=p.r.end){p.age=p.r.end;soloResult()}
    }
    if(rush()&&!state.practice&&run.started&&bottle.state!=='air'&&
      (p.tick>=p.state.deadline||p.state.attempts>=core.MAX_ROWS)){finishRush();return}
    if(p.noticeAt!==null&&p.tick-p.noticeAt>=(rush()&&!state.practice?46:88))ready();
  }
  enter();
  return {progress:()=>rules.progress(last()&&data.drills?.[key()]),state,bottle,world,run,clock,focus,data,physics,gear,last,unlocked,enter,configure,launch,preview,
    repeat,ready,clutchWindow,brake,pose,slide,slow,tick,classic,trail,daily,rush,today};
}
module.exports={createPlay,core,rules,vessels,labels,MAX_HEARTS};
