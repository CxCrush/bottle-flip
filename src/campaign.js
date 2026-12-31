// A run has one score and one sequence of challenges. A score unlocks an
// attempt, never a clear. Browser and mini game both use these rules.
// "at" uses the run total. "target" only counts the points from throws
// that meet this stage's physical objective. Without "need" it's a single shot.
const ROUTE_VERSION=2;
// A continuation uses the same stage numbers but its proof can span sessions.
const CONTINUED_REPORT=3;
const CLASSIC_STAGES=[
  {at:0,name:'普通重力',icon:'bottle',bonus:500,opening:true,slow:1,need:1,target:1000,
    goal:'正立或倒立，累计翻瓶得分',tip:'短划到 50% 力度，白点进绿区时轻点。可以分几投凑够 1,000 分。'},
  {at:1000,name:'月面初航',boost:4,icon:'moon',bonus:1000,moon:true,min:2,target:1500,
    goal:'低重力转满 2 圈立住',tip:'试试转 3 至 4 圈再刹车，瞄准金垫可多拿 50% 翻瓶分。'},
  {at:5000,name:'逆风着陆',icon:'wind',bonus:2000,wind:-42,pad:254,width:52,target:4000,
    goal:'逆风立上金垫',tip:'往右斜划抵消逆风，落点变金色后试试 4 圈正立。瓶底或瓶盖擦边也算，越靠近垫心表现分越高。'},
  {at:12000,name:'十秒双响',boost:8,icon:'timer',bonus:4000,seconds:10,need:2,target:12000,
    goal:'限时翻瓶',tip:'首投出手才开始计时。试试加旋 +4 圈，立住两次分数不足还能继续投。'},
  {at:25000,name:'冰面急停',icon:'ice',bonus:6000,hearts:1,ice:true,pad:312,width:42,target:18000,
    goal:'落冰点停在金垫上',tip:'先在空中刹车，落点留在金垫左侧。瓶子向右滑时，再点一下止滑。'},
  {at:50000,name:'穿越星门',icon:'gate',bonus:10000,gate:280,gap:70,need:2,chain:true,target:35000,
    goal:'穿环立住',tip:'虚线变绿再松手。记住第一投的上划长度，下一投沿同一路线穿环。'},
  {at:90000,name:'弹簧接力',boost:12,icon:'spring',bonus:15000,spring:true,second:1,need:2,caps:1,target:60000,
    goal:'踩弹簧后再转 1 圈立住',tip:'先瞄准紫色弹簧，弹起后重新计圈。第二段点 1.5 或 2.5 圈的金区可倒立，两段合计得分。'},
  {at:150000,name:'追月飞行',icon:'move',bonus:22000,moon:true,pad:267,width:35,travel:52,rate:1.7,min:4,need:3,chain:true,target:100000,
    goal:'低重力转满 4 圈立上移动金垫',tip:'菱形预报触桌时的垫心。等落点和菱形重合再松手，每一投都要转够圈数。'},
  {at:250000,name:'风暴连击',icon:'timer',bonus:30000,hearts:1,wind:-56,pad:252,width:43,seconds:12,need:3,chain:true,caps:1,target:150000,
    goal:'逆风立上金垫',tip:'向右斜划抵消强风。三连中哪一投倒立都行，提前点进金区可稳住高分。'},
  {at:380000,name:'极光冰桥',boost:16,icon:'ice',bonus:45000,gate:281,gap:56,ice:true,pad:296,width:30,need:3,caps:2,target:250000,
    goal:'穿环后滑行点停在金垫上',tip:'先让虚线穿环，再点金区倒立，落冰后还要点停。两次倒立可以分开完成。'},
  {at:560000,name:'凌空接力',icon:'spring',bonus:60000,wind:-45,spring:true,second:2,pad:305,width:31,need:3,chain:true,caps:2,target:400000,
    goal:'逆风踩弹簧，再转 2 圈立上金垫',tip:'逆风只影响第一段。靠第一段多转几圈攒分，弹起后等到第 2.5 圈点金区倒立。'},
  {at:800000,name:'倒悬星轨',icon:'cap',bonus:90000,moon:true,cap:true,min:4.5,pad:267,width:30,travel:46,rate:2.05,
    need:2,chain:true,capChain:2,target:600000,
    goal:'低重力转满 4.5 圈倒立在移动金垫',tip:'瞄准移动垫的预报点。用加旋提升圈数，点金区锁住倒立。正立也会中断本关连续倒立。'},
  {at:1200000,name:'天穹之巅',icon:'crown',bonus:200000,hearts:6,wind:-44,gate:282,gap:55,
    pad:264,width:29,travel:38,rate:1.85,seconds:20,need:5,chain:true,capChain:3,min:3,target:1000000,
    goal:'逆风穿环，满 3 圈上移动垫',
    tip:'先找能穿环的高度，再等菱形重合。前两投可以正立，收尾要连续倒立 3 次。正立只中断连续倒立，漏环或脱靶会断连。'},
  {at:2400000,name:'月影穿梭',icon:'moon',bonus:240000,moon:true,gate:284,gap:52,pad:270,width:27,
    travel:46,rate:1.8,min:6,need:4,chain:true,caps:2,target:1200000,
    goal:'低重力穿环，满 6 圈立上移动垫',tip:'先用 +12 圈加旋，调高度让虚线穿环，等落点与金色菱形重合再松手。'},
  {at:3800000,name:'极地飞跃',icon:'spring',bonus:290000,spring:true,second:2,ice:true,pad:332,width:26,
    need:4,chain:true,caps:3,target:1500000,
    goal:'弹起再转 2 圈，落冰点停',tip:'弹簧起飞后再转 2 圈以上，倒立可点 2.5 圈的金区。落到冰面后，滑进金垫再点一下。'},
  {at:5700000,name:'季风交替',icon:'wind',bonus:350000,wind:-48,alternate:true,pad:275,width:30,travel:29,
    rate:1.7,min:5,seconds:22,need:5,chain:true,caps:3,target:1800000,
    goal:'交替风下满 5 圈立上移动垫',tip:'每次达标风向都会反转。看顶部箭头，向风的反方向斜划。先保证落到垫上，再追求更高分。'},
  {at:7900000,name:'极夜冰环',icon:'ice',bonus:420000,hearts:1,wind:-38,gate:280,gap:48,ice:true,pad:305,
    width:24,min:5,seconds:24,need:5,chain:true,capChain:2,target:2000000,
    goal:'逆风穿环，满 5 圈落冰点停',tip:'让虚线穿环，落点留在金垫左边。每次都要点停在垫上，最后两次连续倒立。'},
  {at:10300000,name:'星轨回弹',icon:'spring',bonus:500000,spring:true,second:2,wind:-48,pad:302,width:25,
    travel:24,rate:1.65,need:5,chain:true,caps:4,target:2350000,
    goal:'逆风弹起再转 2 圈立上移动垫',tip:'瞄准紫色弹簧，菱形预报第二次着陆时的垫心。用第一段攒圈数，弹起后第 2.5 圈点金区。'},
  {at:13200000,name:'倒悬双星',icon:'cap',bonus:650000,moon:true,wind:-40,alternate:true,gate:280,gap:49,
    pad:268,width:26,travel:30,rate:1.5,min:7.5,cap:true,need:4,chain:true,capChain:4,target:2500000,
    goal:'低重力交替风，穿环满 7.5 圈倒立上垫',tip:'每次达标后风向反转，立在移动金垫上才算。试试 +16 圈，连续倒立时靠多转几圈把分数拉满。'},
  {at:16500000,name:'星海终章',icon:'crown',bonus:1000000,hearts:6,wind:-44,alternate:true,gate:282,gap:48,
    pad:266,width:25,travel:32,rate:1.75,seconds:30,min:6,need:7,chain:true,caps:5,capChain:3,target:3200000,
    goal:'交替风穿环，满 6 圈上垫',tip:'立上移动金垫才计进度，达标后风向反转。前 4 投争取至少 2 次倒立，最后 3 投连续倒立。倒立收尾也计入总次数，慢镜可以留给最后几投。'}
];

// In the original twelve stages, ordinary gravity was the unnumbered
// opening. Keep the original stage definitions for offline score reports.
const LEGACY_STAGES=CLASSIC_STAGES.slice(1,13);
function upgradeRoute(data){
  if(data.routeVersion===ROUTE_VERSION)return;
  const cleared=data.bestCleared;
  data.bestCleared=Number.isInteger(cleared)&&cleared>0&&cleared<=LEGACY_STAGES.length?cleared+1:0;
  function move(sample){
    if(Number.isInteger(sample?.stage)&&sample.stage>=0&&sample.stage<LEGACY_STAGES.length)sample.stage++;
  }
  const journal=data.trainingV1||data;
  move(journal.last?.classic?.course);
  const drill=journal.drills?.classic;
  if(drill?.signature){
    try{
      const args=JSON.parse(drill.signature);
      if(Array.isArray(args)){move(args[args.length-1]);drill.signature=JSON.stringify(args)}
    }catch{} // Unreadable practice data must not block the campaign.
  }
  data.routeVersion=ROUTE_VERSION;
}

function meetsGoal(v,p){
  return p.points>=v.target&&p.count>=(v.need||1)&&p.caps>=(v.caps||0)&&p.capChain>=(v.capChain||0);
}

// One star for the clear. Each pair below describes two and three stars
// respectively. Both predicates must pass for the third star.
const STAGE_SKILLS=[
  ['精准刹车 1 次',m=>m.locks>=1,'精准刹车并落垫',m=>m.lockOnPad],
  ['转满 3 圈精准刹车',m=>m.lock&&m.turns>=3,'3 至 4.5 圈精准落垫',m=>m.turns<=4.5&&m.lockOnPad],
  ['逆风落在垫心',m=>m.center,'精准倒立在垫心',m=>m.lock&&m.cap],
  ['限时精准刹车 2 次',m=>m.locks>=2,'两投精准通关且余 3 秒',(m,s)=>s.tally.count===2&&s.remaining>=3],
  ['滑行点停在垫心',m=>m.center,'不用慢镜，精准倒立停垫心',m=>!m.slow&&m.lock&&m.cap],
  ['穿环精准刹车 2 次',m=>m.locks>=2,'同圈数连续精准穿环 2 次',m=>m.repeat],
  ['同一投两段精准刹车',m=>m.doubles>=1,'两段精准且倒立落垫',m=>m.doubleOnCapPad],
  ['移动垫命中垫心 2 次',m=>m.centers>=2,'移动垫命中垫心 3 次',m=>m.centers>=3],
  ['正立、倒立各 1 次',m=>m.mixed,'正倒交替连立 3 次',m=>m.alternated],
  ['穿环倒立停垫心 1 次',m=>m.centerCaps>=1,'穿环倒立停垫心 2 次',m=>m.centerCaps>=2],
  ['逆风双段精准 2 次',m=>m.doubles>=2,'逆风双段精准 3 次',m=>m.doubles>=3],
  ['精准倒立 2 次',m=>m.lockCaps>=2,'连续精准倒立且 1 次中垫心',m=>m.lockPairCenter],
  ['末 3 投精准倒立',m=>m.lockCapChain>=3,'末 3 投精准倒立且余 3 秒',(m,s)=>s.remaining>=3],
  ['穿环精准倒立 2 次',m=>m.lockCaps>=2,'正倒两姿都精准落垫心',m=>m.centerLockCap&&m.centerLockUp],
  ['双段精准停垫心 1 次',m=>m.centerDoubles>=1,'双段精准停垫心 2 次',m=>m.centerDoubles>=2],
  ['两种风向各倒立 1 次',m=>m.windCaps===3,'两种风向都倒立在垫心',m=>m.windCenters===3],
  ['最后一投倒立停垫心',m=>m.center&&m.cap,'不用慢镜，末两投倒立停垫心',m=>!m.slow&&m.centerCapChain>=2],
  ['双段精准倒立 3 次',m=>m.doubleCaps>=3,'双段精准倒立 4 次',m=>m.doubleCaps>=4],
  ['交替风精准倒立 4 次',m=>m.lockCaps>=4,'不用慢镜，连续精准倒立 4 次',m=>!m.slow&&m.lockCapChain>=4],
  ['穿环精准倒立 5 次',m=>m.lockCaps>=5,'末 3 投精准倒立在垫心',m=>m.centerLockChain>=3]
];

const flipControls={
  TAU:2*Math.PI,
  boosts:[0,...CLASSIC_STAGES.filter(v=>v.boost).map(v=>v.boost)],
  requiredStage:n=>n===0?0:CLASSIC_STAGES.findIndex(v=>v.boost===n)+1,
  clamp:(n,a,b)=>Math.max(a,Math.min(b,n)),
  dayAt:ms=>Math.floor((ms+8*3600000)/86400000),
  gesture(dx,up,size){
    const span=flipControls.clamp(size*.51,118,215);
    if(up<Math.max(11,span*.07))return null;
    const angle=Math.sign(dx)*Math.max(0,Math.abs(dx)-span*.035)/Math.max(span*.43,up*.73);
    return [flipControls.clamp(Math.round(up/span*100),7,100),flipControls.clamp(Math.round(angle*100),-100,100)||0];
  }
};

function createCampaign({world,bottle,run,records={}}){
  const stages=CLASSIC_STAGES,TAU=2*Math.PI;
  const s={};
  const stage=()=>stages[s.index]||null;
  const scale=()=>world.horizScale/.56;
  const xAt=x=>world.launchX+(x-104)*scale();
  const gateX=()=>xAt(186);
  function wind(){
    const v=stage();
    if(!v?.wind)return 0;
    const reversed=v.alternate&&(s.practice?s.reverse:s.tally.count%2);
    return reversed?-v.wind:v.wind;
  }
  const windLabel=()=>wind()>0?'风向 →':'← 风向';
  const spring=()=>({x:xAt(194),half:37*scale(),dx:111*scale(),duration:1.16});
  const target=(v,t)=>xAt(v.pad+(v.travel||0)*Math.sin(t*(v.rate||0)));
  // Gold is a cue when a quota is outstanding. Only a cap-only stage
  // rejects an otherwise valid upright landing.
  function capNeeded(){
    const v=stage(),p=s.tally;
    if(!v)return false;
    if(s.practice)return !!(v.cap||s.aimCap);
    const quota=(v.caps||0)-(v.capChain||0);
    return !!(v.cap||p.caps<quota||v.capChain&&p.count>=v.need-v.capChain);
  }
  // A quota suggests the gold window, but a green lock can still be a
  // valid stand. On springs only the orientation after the rebound counts.
  function aimCap(lock=''){
    const v=stage();
    return !!(v&&(!v.spring||bottle.bounced)&&capNeeded()&&(lock!=='upright'||v.cap||s.practice));
  }
  // Only a completed objective unlocks a gear. A high score on its own
  // never unlocks one. The best clear survives restarts and offline play.
  const validCount=n=>Number.isInteger(n)&&n>=0&&n<=stages.length?n:0;
  // The old client kept an unranked journey separately from its best run.
  // Import those actual clears once, without turning a high score into an
  // invented checkpoint. An offline player's earlier proof can anchor it.
  const prior=validCount(records.bestCleared),journey=validCount(records.journeyCleared);
  const pending=records.progressPending;
  const proved=clearedStages(pending,records.bestTotalScore||0,prior);
  if(journey>Math.max(prior,proved)&&!records.checkpoint&&records.playerId){
    records.legacyJourney={from:Math.max(1,prior,proved),cleared:journey};
    if(proved)records.legacyJourney.previous=pending;
    records.progressPending=null;
  }
  records.bestCleared=Math.max(prior,journey,proved);
  // A checkpoint is only written on a clear. A personal high may instead
  // include throws in a later, unfinished stage, even from a different run.
  let savedCount=0;
  const progress=()=>Math.max(validCount(records.bestCleared),validCount(records.journeyCleared),savedCount);
  const savedScore=()=>savedCount===progress()?records.checkpoint?.total||0:0;
  function keepCheckpoint(next,expected=0){
    if(!next)return;
    const count=clearedStages(next,Number.MAX_SAFE_INTEGER,validCount(records.bestCleared));
    if(!count||(expected&&count!==expected)||count<progress())return;
    if(count===savedCount&&next.total<=records.checkpoint.total)return;
    records.checkpoint=next;
    savedCount=count;
  }
  // Previously queued offline reports include the exact score at the clear.
  keepCheckpoint(records.checkpoint);
  keepCheckpoint(records.progressPending);
  if(!savedCount)delete records.checkpoint;
  if(savedCount>records.bestCleared&&records.playerId)records.progressPending=records.checkpoint;
  records.bestCleared=records.journeyCleared=progress();
  // Local medals are independent of the best scoring run. Old saves prove
  // clears and sometimes ratings, but contain no evidence of technique.
  const medals=[];
  const validMedal=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max?n:0;
  function mergeMastery(other){
    for(let i=0;i<progress();i++){
      const entry=other?.[i],prev=medals[i];
      medals[i]={
        stars:Math.max(1,prev?.stars||0,validMedal(entry?.stars,3)),
        best:Math.max(prev?.best||0,validMedal(entry?.best,100),savedRating(records.checkpoint,i)||0)
      };
    }
    records.stageMastery=medals;
  }
  mergeMastery(records.stageMastery);
  const starsAt=i=>medals[i]?.stars||(i<progress()?1:0);
  function mastery(i){
    if(!stages[i])return null;
    const [two,,three]=STAGE_SKILLS[i];
    return {stars:starsAt(i),best:medals[i]?.best||0,goals:['通过本关',two,three]};
  }
  const starCount=()=>stages.reduce((sum,_,i)=>sum+starsAt(i),0);
  function resumeIndex(){
    const n=progress();
    return n>0&&n<stages.length?n:null;
  }
  const canBoost=n=>flipControls.boosts.includes(n)&&flipControls.requiredStage(n)<=Math.max(s.cleared,progress());
  const unlocked=()=>flipControls.boosts.reduce((max,n)=>canBoost(n)?n:max,0);
  const nextBoost=()=>flipControls.boosts.find(n=>!canBoost(n));
  const spinReward=v=>v.boost?(canBoost(v.boost)?'已解锁':'首通解锁')+'加旋 +'+v.boost+' 圈':'';
  const money=n=>n.toLocaleString('en-US');
  const compact=n=>n>=10000?Math.floor(n/100)/100+' 万':money(n);
  const pointsText=n=>compact(n)+(n>=10000?'分':' 分');
  const targetText=v=>(v.need?'累计 ':'单投 ')+pointsText(v.target);
  function requirements(v,live=false){
    if(!v.need||v.opening)return [];
    const p=s.tally;
    const count=(label,value,required)=>label+' '+(live?Math.min(value,required)+'/':'')+required+(live?'':' 次');
    const parts=[];
    if(!v.cap)parts.push(v.chain&&!live?v.need+' 连立':count(v.chain?'连立':'立住',p.count,v.need));
    if(v.caps)parts.push(count('倒立',p.caps,v.caps));
    if(v.capChain)parts.push(!v.cap&&!live?'最后 '+v.capChain+' 投倒立':count('连续倒立',p.capChain,v.capChain));
    return parts;
  }
  const scoreGoal=v=>(v.seconds?v.seconds+' 秒内 · ':'')+targetText(v);
  const goalLine=v=>[scoreGoal(v),...requirements(v)].join(' · ');
  function scoreLine(){
    const v=stage(),p=s.tally;
    if(!v.need)return targetText(v);
    return (p.points>=v.target?'已达 ':compact(p.points)+' / ')+pointsText(v.target);
  }
  function fraction(){
    const v=stage(),p=s.tally;
    const parts=[Math.min(1,p.points/v.target)];
    if(v.need&&!v.opening&&!v.cap)parts.push(Math.min(1,p.count/v.need));
    if(v.caps)parts.push(Math.min(1,p.caps/v.caps));
    if(v.capChain)parts.push(Math.min(1,p.capChain/v.capChain));
    return parts.reduce((a,b)=>a+b,0)/parts.length;
  }
  const hearts=v=>v.hearts===6?' · 补满 6 心':v.hearts?' · +1 心':'';
  const newThrowPoints=()=>run.score-s.carry-s.bonus;
  // The old 12-stage format omitted today's opening stage and may have
  // ratings only. Keep that report intact instead of inventing a goal.
  function oldRoute(prefix){
    if(!prefix?.version)return prefix;
    return prefix.version===CONTINUED_REPORT?prefix.legacy:null;
  }
  function report(){
    if(!s.ranked||!s.history.length)return null;
    // Keep the prefix fixed for the whole session. Using the latest save here
    // would append the previous clear a second time on each subsequent stage.
    const prefix=s.prefix?.version?s.prefix:null;
    const proof={version:ROUTE_VERSION,total:run.score,
      bottlePoints:(s.prefix?.bottlePoints||0)+newThrowPoints(),
      ratings:[...(prefix?.ratings||[]),...s.history.map(r=>r.score.value)],
      goals:[...(prefix?.goals||[]),...s.history.map(r=>r.tally)]};
    if(s.resuming){
      proof.version=CONTINUED_REPORT;
      // A missing prefix needs the player's prior history on the server.
      // Never use an unrelated personal high score to fill that gap.
      const continued=prefix?.version===CONTINUED_REPORT;
      proof.offset=continued?prefix.offset:prefix?0:s.startIndex;
      proof.continuedAt=continued?prefix.continuedAt:s.startIndex;
      const legacy=oldRoute(s.prefix);
      if(legacy)proof.legacy=legacy;
    }
    return proof;
  }
  const extraReward=v=>v.slow?(progress()?'':'首通慢镜 +1'):v.boost?spinReward(v):hearts(v).slice(3);
  const reward=v=>'保底 +'+money(v.bonus)+' · 表现最高 +'+money(v.bonus)+(extraReward(v)?' · '+extraReward(v):'');
  const number=i=>String(i+1).padStart(2,'0');

  function clearTally(){
    s.tally={points:0,count:0,caps:0,capChain:0};
    s.marks=[0,0,0];
    s.skill={locks:0,centers:0,doubles:0,centerCaps:0,centerDoubles:0,doubleCaps:0,lockCaps:0,
      lockCapChain:0,centerCapChain:0,centerLockChain:0,windCaps:0,windCenters:0};
  }
  // Only qualifying landings belong to an attempt. Keep these counters out
  // of the ranking proof and reset them together with the stage tally.
  function markSkill(r){
    const m=s.skill,lock=!!(r.precise??r.perfect),cap=!!r.cap;
    const center=r.onPad&&Math.abs(bottle.x-run.coasterX)<=run.coasterHalfW/2;
    const double=lock&&!!r.firstLock;
    const changed=m.cap!==undefined&&m.cap!==cap;
    m.alternated||=changed&&m.changed;
    m.mixed||=changed;
    m.repeat||=lock&&m.lock&&r.turns===m.turns;
    m.slow||=!!r.slowUsed;
    if(lock)m.locks++;
    if(lock&&r.onPad)m.lockOnPad=true;
    if(center){
      m.centers++;
      if(cap)m.centerCaps++;
      if(lock&&cap)m.centerLockCap=true;
      if(lock&&!cap)m.centerLockUp=true;
    }
    if(double){
      m.doubles++;
      if(center)m.centerDoubles++;
      if(cap)m.doubleCaps++;
      if(cap&&r.onPad)m.doubleOnCapPad=true;
    }
    if(cap){
      // Alternating wind changes after each accepted throw.
      const side=s.tally.count%2?1:2;
      m.windCaps|=side;
      if(center)m.windCenters|=side;
      if(lock)m.lockCaps++;
    }
    m.lockCapChain=lock&&cap?m.lockCapChain+1:0;
    m.centerCapChain=center&&cap?m.centerCapChain+1:0;
    m.centerLockChain=center&&lock&&cap?m.centerLockChain+1:0;
    if(m.lockCapChain>=2&&(center||m.center))m.lockPairCenter=true;
    Object.assign(m,{lock,cap,center,changed,turns:r.turns});
  }
  function awardStars(result){
    const i=result.index,[,two,,three]=STAGE_SKILLS[i];
    const stars=two(s.skill,s)?(three(s.skill,s)?3:2):1;
    const previous=mastery(i);
    // A replay can keep going beyond the last unlocked stage for practice,
    // but cannot unlock that stage or manufacture a checkpoint.
    const eligible=s.ranked||i<progress();
    const bestStars=eligible?Math.max(previous.stars,stars):previous.stars;
    const best=eligible?Math.max(previous.best,result.score.value):previous.best;
    if(eligible)medals[i]={stars:bestStars,best};
    Object.assign(result,{stars,bestStars,newStars:bestStars-previous.stars,best,newBest:best>previous.best});
  }
  // null starts a fresh run. The first uncleared stage continues a run.
  // Selecting an already completed stage (including 0) is a replay.
  function reset(practice=false,sample=null,from=null){
    const startIndex=practice||from===null?0:from;
    if(!Number.isInteger(startIndex)||!stages[startIndex]||startIndex>progress())throw new RangeError('Stage not unlocked');
    const resuming=startIndex>0&&startIndex===resumeIndex();
    const ranked=!practice&&(from===null||resuming);
    const prefix=resuming&&savedCount===startIndex?records.checkpoint:null;
    const carry=prefix?.total||0;
    if(resuming)run.score=carry;
    Object.assign(s,{practice,ranked,resuming,startIndex,replay:!practice&&!ranked,prefix,carry,
      cleared:startIndex,bonus:0,performance:0,history:[],index:-1,notice:'',intro:0,result:null,phase:0,offTarget:0,
      aimCap:false,reverse:false,startPhase:0,remaining:0,extensions:0,started:false,expired:false,gateHit:null,flying:false});
    clearTally();
    if(practice&&sample)study(sample);
  }
  function study(sample){
    if(!s.practice)return;
    s.index=Number.isInteger(sample?.stage)&&stages[sample.stage]?sample.stage:-1;
    s.phase=s.startPhase=Number.isFinite(sample?.phase)?sample.phase:0;
    s.aimCap=!!sample?.cap;s.reverse=!!sample?.reverse;
    s.gateHit=null;s.result=null;s.flying=false;
    position();
  }
  function sample(){
    const shot={stage:s.index,phase:stage()?.travel?s.phase:0,cap:capNeeded()};
    if(stage()?.alternate)shot.reverse=wind()>0;
    return shot;
  }
  function position(){
    const v=stage();
    if(v?.pad){run.coasterX=target(v,s.phase);run.coasterHalfW=v.width*scale()}
  }
  function ready(){
    if(s.notice)return;
    const cleared=s.result?.clear;
    s.result=null;s.gateHit=null;
    if(s.practice){s.phase=s.startPhase||0;position();return}
    if(cleared){
      s.index=-1;clearTally();s.remaining=0;s.extensions=0;s.started=false;s.expired=false;
      if(s.cleared===stages.length){s.notice='final';return}
    }
    if(stage()||s.cleared>=stages.length||run.over)return;
    const next=stages[s.cleared];
    // Journeys open the next objective directly. No artificial points or
    // skipped-stage rewards are added to the new run.
    if(s.ranked&&!s.resuming&&run.score<next.at)return;
    s.index=s.cleared;s.phase=0;s.remaining=next.seconds||0;s.offTarget=0;
    // The announcement is visual only. This same swipe can already launch.
    s.intro=next.opening?3.5:next.need?5:4;
    position();
  }
  function accept(){s.notice=''}
  function launch(){
    if(s.notice||s.flying||s.result||run.over)return false;
    s.intro=0;s.flying=true;s.gateHit=null;s.result=null;s.expired=false;
    if(!s.practice&&stage()?.seconds&&!s.started){
      s.started=true;s.remaining=stage().seconds;
    }
    return true;
  }
  function timeout(){
    clearTally();s.extensions=0;s.started=false;s.expired=true;s.remaining=stage().seconds;
  }
  // Elapsed simulation time: the timer pauses with menus, rewards and
  // backgrounding, and shares the slow window with the physical throw.
  function step(dt){
    const v=stage();
    if(!v||s.notice||run.over||s.result)return;
    if(s.intro)s.intro=Math.max(0,s.intro-dt);
    if(bottle.state==='air'||bottle.state==='ready'&&!s.practice){
      s.phase+=dt;
      position();
    }
    if(s.started){
      s.remaining=Math.max(0,s.remaining-dt);
      if(!s.remaining&&!s.flying)timeout();
    }
  }
  function verdict(r){
    const v=stage();
    if(!r.stuck)return '先把瓶子立住';
    if(v.spring&&!bottle.bounced)return '落点对准紫色弹簧';
    if(v.gate&&!s.gateHit)return '让虚线穿过光环';
    if(v.second&&bottle.airSpin/TAU-(bottle.firstTurns||0)<v.second-.01)return '弹起后转满 '+v.second+' 圈';
    if(v.ice&&!bottle.stopped)return '落冰后再点一次止滑';
    if(v.min&&r.turns<v.min)return '还差圈数 · 至少 '+v.min+' 圈';
    if(v.pad&&!r.onPad)return v.ice?'在金垫上点停':v.travel?'瞄准金垫预报点':'瞄准金色杯垫';
    if(v.cap&&!r.cap)return '这投要点金区倒立';
    return '';
  }
  // Each valid landing contributes once. A chain breaking or timing out
  // discards its samples, without undoing any of the actual bottle points.
  const maxTurns=index=>4+2*Math.floor(Math.max(0,index-1)/3);
  const weights=v=>v.seconds?[24,24,32,20]:[30,30,40,0];
  function mark(r){
    const v=stage(),width=run.coasterHalfW*(v.pad?1:2);
    const accuracy=1-Math.min(1,Math.abs(bottle.x-run.coasterX)/width);
    const style=r.cap||r.perfect||!bottle.braked?1:.45;
    return [Math.min(1,r.turns/maxTurns(s.index)),style,accuracy];
  }
  const grade=value=>value>=90?'S':value>=75?'A':value>=60?'B':'C';
  function savedRating(prefix,index){
    const legacy=oldRoute(prefix);
    const offset=prefix?.version===CONTINUED_REPORT?prefix.offset:0;
    return legacy&&index<=legacy.ratings.length?legacy.ratings[index-1]:prefix?.ratings[index-offset];
  }
  // Older continuations may have a total rating but no per-component scores.
  function stageResult(index){
    if(index>=s.startIndex)return s.history[index-s.startIndex];
    const value=savedRating(s.prefix,index);
    if(value===undefined)return null;
    const base=stages[index].bonus,performance=Math.round(base*value/100);
    return {score:{value,grade:grade(value)},bonus:base+performance,performance};
  }
  function rating(v){
    const parts=weights(v).map((max,i)=>{
      const fraction=i===3?(v.seconds?s.remaining/v.seconds:0):
        s.marks[i]/s.tally.count;
      return Math.round(max*fraction);
    });
    const value=parts.reduce((sum,n)=>sum+n,0);
    return {value,parts,grade:grade(value)};
  }
  // The classic score always includes the bottle. A challenge adds a separate
  // award and can never inflate the original throw, its records or slow motion.
  function resolve(r){
    const v=stage();
    if(!s.flying)return null;
    s.flying=false;
    if(!v){
      if(r.stuck)run.score+=r.points;
      return null;
    }
    const action=verdict(r);
    const hint=action||(!v.need&&r.points<v.target?'单投差 '+money(v.target-r.points)+' 分 · 试试多转一圈':'');
    // Only advancing this stage resets the counter. Short swipes, falls
    // and low scores cannot be interleaved to repeatedly claim the grace
    // throws. A correct action always earns full points, even if too low.
    if(!s.practice&&r.stuck){
      if(action)s.offTarget++;
      else if(!hint)s.offTarget=0;
    }
    const misses=r.stuck&&!s.practice&&action?s.offTarget:0;
    const farming=misses>=3;
    let credited=r.stuck?r.points:0;
    if(farming){
      const base=r.basePoints??Math.round(r.points/Math.min(3.5,1+(run.streak||0)*.3));
      credited=Math.min(r.points,base);
    }
    run.score+=credited;
    const result=s.result={index:s.index,v,stuck:r.stuck,points:r.points,credited,farming,warnFarm:misses===2,
      hit:!hint,hint,clear:false,bonus:0,hearts:0};
    if(s.practice)return result;
    if(result.hit){
      const p=s.tally;
      p.count++;p.points+=r.points;
      if(r.cap)p.caps++;
      else if(v.capChain&&p.capChain&&p.count>v.need-v.capChain)result.capBroke=true;
      p.capChain=r.cap?p.capChain+1:0;
      mark(r).forEach((fraction,i)=>{s.marks[i]+=fraction});
      markSkill(r);
    }else if(v.chain&&s.tally.count){
      clearTally();result.broke=true;
      result.hint='本关断连 · '+hint;
    }
    if(result.hit&&meetsGoal(v,s.tally)){
      const score=rating(v),performance=Math.round(v.bonus*score.value/100);
      const bonus=v.bonus+performance;
      const unlock=v.boost&&!canBoost(v.boost)?v.boost:0;
      const slow=v.slow&&!progress()?v.slow:0;
      run.score+=bonus;
      s.cleared++;s.bonus+=bonus;s.performance+=performance;
      s.started=false;
      Object.assign(result,{clear:true,score,unlock,base:v.bonus,performance,bonus,hearts:v.hearts||0,slow,
        final:s.cleared===stages.length});
      awardStars(result);
      s.history.push({score,bonus,performance,tally:{...s.tally}});
      if(s.ranked){
        keepCheckpoint(report(),s.cleared);
        records.journeyCleared=Math.max(progress(),s.cleared);
      }
    }else if(s.started){
      if(!s.remaining){timeout();result.hint='时间到 · 下投重新计时'}
      else if(result.hit&&s.extensions<v.need-1){
        // Additional low-scoring throws can't keep a timed round alive forever.
        s.extensions++;
        const before=s.remaining;
        s.remaining=Math.min(v.seconds,s.remaining+1);
        result.added=s.remaining-before;
      }
    }
    return result;
  }

  function objective(){
    const v=stage();
    if(!v)return '';
    if(s.practice&&capNeeded()&&!v.cap)return v.goal+' · 练倒立';
    return v.goal;
  }
  function liveObjective(){
    const v=stage();
    if(!v||s.practice||!v.need)return objective();
    return objective()+'\n'+requirements(v,true).join(' · ');
  }
  function guide(){
    const v=stage();
    if(s.expired)return status();
    if(v.opening)return '短划到 50% · 白点进绿区轻点';
    if(v.alternate)return wind()>0?'风往右吹 · 向左收一点':'风往左吹 · 向右斜划补偿';
    if(v.spring)return capNeeded()?'弹起后第 '+(v.second+.5)+' 圈点金区倒立':'瞄准紫色弹簧 · 弹起后再刹车';
    if(v.ice)return capNeeded()?'空中点金区倒立 · 落冰再点止滑':'先刹车立住 · 落冰后再点止滑';
    if(capNeeded())return '白点进金区时轻点倒立';
    if(v.wind)return '逆风向左 · 往右斜划补偿';
    if(v.gate)return '虚线变绿再松手 · 靠加旋多转几圈';
    if(v.travel)return '对准金垫预报点再松手';
    return '上划出手 · 点顶部进度条可暂停';
  }
  function status(){
    const v=stage(),r=s.result;
    if(!v)return '';
    if(s.practice)return r?.hit?'本投练习达标':r?.hint||objective();
    if(r?.clear)return '本投合计 +'+money(r.points+r.bonus)+' · 翻瓶 +'+money(r.points)+' · 闯关 +'+money(r.bonus);
    if(r?.farming)return '只计基础分 +'+money(r.credited)+' · '+r.hint;
    if(r?.warnFarm)return r.hint+' · 再偏只计基础分';
    if(s.expired)return '时间到 · 下投重新计时，已得总分保留';
    if(r?.hint)return r.hint;
    if(r?.capBroke)return '连续倒立中断 · 本关分数和连立保留';
    if(r?.hit){
      const left=v.target-s.tally.points;
      const more=left>0?'还差 '+money(left)+' 分':'分数达标';
      const time=r.added?' · 加时 '+Math.round(r.added*10)/10+' 秒':'';
      return [more,...requirements(v,true)].join(' · ')+time;
    }
    return objective();
  }

  // A boost changes flight time without moving the impact point. Wind is
  // scaled by the squared time ratio so both preview and simulation agree.
  function adjust(cfg){
    const v=stage();
    if(!v)return cfg;
    const base=cfg.duration-.16*cfg.extra;
    if(v.moon){
      const next=cfg.duration+.28*base,k=cfg.duration/next;
      cfg.vx*=k;cfg.vyUp*=k*1.055;cfg.gravity*=k*k*1.055;
      cfg.omega*=k;cfg.duration=next;
    }
    if(v.wind)cfg.ax=wind()*scale()*(base/cfg.duration)**2;
    return cfg;
  }
  // Acceleration precedes position in each substep. Check the same segment
  // as cross(), including the partial step where the bottle enters the ring.
  const xAfter=(cfg,t)=>world.launchX+cfg.vx*t+.5*(cfg.ax||0)*t*(t+cfg.substep);
  function hitsRing(cfg,com,v){
    const h=cfg.substep,x=gateX();
    let lo=0,hi=Math.ceil(cfg.duration/h);
    while(hi-lo>1){
      const mid=Math.floor((lo+hi)/2);
      if(xAfter(cfg,mid*h)<x)lo=mid;else hi=mid;
    }
    const prev=xAfter(cfg,lo*h),next=xAfter(cfg,hi*h);
    const t=lo*h,rise=t*(cfg.vyUp-.5*cfg.gravity*(t+h));
    const height=com+cfg.lift+rise+(x-prev)/(next-prev)*h*(cfg.vyUp-hi*h*cfg.gravity);
    return Math.abs(height-v.gate)<=v.gap;
  }
  function preview(cfg,com){
    const v=stage(),cap=capNeeded(),springPad=spring();
    // Cap landings and spring rebounds depend on when the player brakes.
    let t=cfg.duration,padTime=t;
    if(!cap&&!v?.spring){
      // A locked base must fall the extra launch lift. Contact is sampled
      // each substep, but the moving pad advances once per full step.
      const peak=cfg.vyUp/cfg.gravity-cfg.substep/2;
      const touch=peak+Math.sqrt(peak*peak+2*cfg.lift/cfg.gravity);
      t=Math.ceil(touch/cfg.substep)*cfg.substep;
      padTime=Math.ceil(touch/cfg.step)*cfg.step;
    }
    const first=xAfter(cfg,t);
    const bounce=!!v?.spring&&Math.abs(first-springPad.x)<=springPad.half;
    const x=first+(bounce?springPad.dx:0);
    const pad=v?.pad?target(v,s.phase+padTime+(bounce?springPad.duration:0)):run.coasterX;
    const through=!!v?.gate&&first>=gateX()&&hitsRing(cfg,com,v);
    // Preview the requested stance, including the final landing after a spring.
    const {onPad,out,radius}=cfg.footprint(x,run,cap,pad);
    const edge=onPad&&Math.abs(x-pad)>run.coasterHalfW;
    const tip=out?(x>world.launchX?'落点太远':'落点太近'):
      v?.spring&&!bounce?'瞄准紫色弹簧':v?.gate&&!through?'调整高度穿环':
      v?.ice?'落冰后再点止滑':v?.pad&&!onPad?(x<pad?'再向右一点':'向左收一点'):
      v?.spring?'弹起再刹车':edge?(cap?'倒立可擦边':'正立可擦边'):
      onPad?'对准杯垫':v?.gate?'已对准光环':'松开出手';
    return {x,first,pad,through,onPad,bounce,out,radius,tip};
  }
  function cross(oldX,oldY){
    const v=stage();
    if(!v?.gate||s.gateHit!==null)return;
    const x=gateX();
    if(oldX<x&&bottle.x>=x){
      const y=oldY+(bottle.y-oldY)*(x-oldX)/(bottle.x-oldX);
      s.gateHit=Math.abs(world.tableY-y-v.gate)<=v.gap;
    }
  }
  function rebound(com){
    if(!stage()?.spring||bottle.bounced)return false;
    const pad=spring();
    if(Math.abs(bottle.x-pad.x)>pad.half)return false;
    const t=pad.duration,gravity=1240,firstTurns=Math.floor(Math.abs(bottle.airSpin)/TAU+.001);
    Object.assign(bottle,{bounced:true,firstTurns,airSpin:firstTurns*TAU,announcedTurns:firstTurns,
      locked:'',braked:false,lateLock:false,brakeAge:0,omega:TAU*2.85/t,angle:0,
      waterPos:0,waterVel:0,passedApex:false,airTime:0,duration:t,
      y:world.tableY-com-3,vx:pad.dx/t,ax:0,gravity,vy:-gravity*t/2});
    bottle.trail.length=0;
    return true;
  }
  function timeToLand(){
    if(stage()?.spring&&!bottle.bounced)return Infinity;
    return (bottle.duration-bottle.airTime)*1000;
  }
  reset();
  return {s,stages,stage,number,money,progress,stageResult,resumeIndex,savedScore,keepCheckpoint,newThrowPoints,canBoost,unlocked,nextBoost,spinReward,report,reward,extraReward,wind,windLabel,hearts,weights,maxTurns,reset,study,sample,ready,accept,position,launch,step,resolve,
    mastery,mergeMastery,starCount,grade,compact,targetText,scoreGoal,scoreLine,goalLine,requirements,fraction,capNeeded,aimCap,objective,liveObjective,guide,status,adjust,preview,xAfter,cross,rebound,timeToLand,scale,spring,gateX};
}
// Old score-only rows can anchor a continuation only at the number of
// stages already confirmed for that same player by the server.
function clearedStages(report,best,confirmed=0){
  if(!report)return 0;
  const legacy=report.version===undefined,continued=report.version===CONTINUED_REPORT;
  if(!legacy&&!continued&&report.version!==ROUTE_VERSION)return 0;
  const stages=legacy?LEGACY_STAGES:CLASSIC_STAGES;
  const offset=continued?report.offset:0;
  if(!Number.isInteger(offset)||offset<0||!Number.isInteger(confirmed)||confirmed<0)return 0;
  const previous=continued&&report.legacy;
  if(previous){
    if(!offset||previous.version!==undefined||clearedStages(previous,best)!==offset)return 0;
  }else if(offset>confirmed)return 0;
  if(!Number.isSafeInteger(report.total)||report.total>best||
    !Number.isSafeInteger(report.bottlePoints)||report.bottlePoints<1||
    !Array.isArray(report.ratings)||!report.ratings.length||offset+report.ratings.length>stages.length)return 0;
  // Existing clients can still sync a previously saved rating-only run.
  const {goals,ratings}=report;
  if(continued&&(!Number.isInteger(report.continuedAt)||report.continuedAt<1||
    report.continuedAt<offset||report.continuedAt>=offset+ratings.length))return 0;
  if((!legacy||goals!==undefined)&&(!Array.isArray(goals)||goals.length!==ratings.length))return 0;
  let prior=report.total-(previous?previous.total:0);
  let bonusTotal=previous?previous.total-previous.bottlePoints:0;
  for(let i=ratings.length-1;i>=0;i--){
    const v=stages[offset+i],rating=ratings[i];
    if(!Number.isInteger(rating)||rating<0||rating>100)return 0;
    const award=v.bonus+Math.round(v.bonus*rating/100);
    bonusTotal+=award;prior-=award;
    if(goals){
      const p=goals[i];
      if(!p||![p.points,p.count,p.caps,p.capChain].every(n=>Number.isSafeInteger(n)&&n>=0)||
        p.caps>p.count||p.capChain>p.caps||(!v.need&&p.count!==1)||
        (v.cap&&p.capChain!==p.count)||!meetsGoal(v,p))return 0;
      prior-=p.points;
    }
    // Points earned after the stage opened cannot unlock it retroactively.
    // Before the first resume, retain the original entry gates. Later
    // entries unlock immediately, but all objective points are still required.
    const minimum=continued&&offset+i>=report.continuedAt?0:v.at;
    if(prior<minimum)return 0;
  }
  return report.bottlePoints+bonusTotal===report.total?offset+ratings.length+(legacy?1:0):0;
}
if(typeof module!=='undefined')module.exports={CLASSIC_STAGES,LEGACY_STAGES,ROUTE_VERSION,CONTINUED_REPORT,upgradeRoute,createCampaign,flipControls,clearedStages};
