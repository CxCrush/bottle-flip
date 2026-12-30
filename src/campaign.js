// A run has one score and one sequence of challenges. A score unlocks an
// attempt, never a clear. Browser and mini game both use these rules.
const CLASSIC_STAGES=[
  {at:1000,name:'月面初航',boost:4,icon:'moon',bonus:1000,moon:true,min:2,
    goal:'低重力下转满 2 圈立住',tip:'瓶子留空更久。直直上划半屏，白点第二次进绿区时轻点。'},
  {at:5000,name:'逆风着陆',icon:'wind',bonus:2000,wind:-42,pad:254,width:52,
    goal:'逆风飞上金色杯垫',tip:'风会把瓶子推向左边。往右斜划，虚线末端变金色再松手。'},
  {at:12000,name:'十秒双响',boost:8,icon:'timer',bonus:4000,seconds:10,need:2,
    goal:'10 秒内立住 2 次',tip:'先练短投。第一次立住加 1 秒，出手后即使时间归零也算这一投。'},
  {at:25000,name:'冰面急停',icon:'ice',bonus:6000,hearts:1,ice:true,pad:312,width:42,
    goal:'落冰后再点一次，停在金垫上',tip:'落在金垫左侧，先在空中刹车立住。瓶子在冰面右滑时，再点一下止滑。'},
  {at:50000,name:'穿越星门',icon:'gate',bonus:10000,gate:280,gap:70,
    goal:'瓶身中心穿过光环并立住',tip:'用上划长度调高度，虚线穿过光环时松手。绿环表示穿过，红环表示偏离。'},
  {at:90000,name:'弹簧接力',boost:12,icon:'spring',bonus:15000,spring:true,second:1,
    goal:'落上弹簧，弹起后转满 1 圈立住',tip:'先把虚线对准紫色弹簧。弹起后重新计圈，还能再刹一次。两段圈数合计得分。'},
  {at:150000,name:'追月飞行',icon:'move',bonus:22000,moon:true,pad:267,width:35,travel:52,rate:1.7,min:4,
    goal:'低重力转满 4 圈，立上移动金垫',tip:'金垫会左右移动。空心菱形预报触桌时的垫心，等落点与它重合再松手。'},
  {at:250000,name:'风暴连击',icon:'timer',bonus:30000,hearts:1,wind:-56,pad:252,width:43,seconds:12,need:2,chain:true,
    goal:'12 秒内连续 2 次逆风立上金垫',tip:'向右补偿强风，记住第一投的角度。偏离金垫会中断本关连击，立住仍有翻瓶分。'},
  {at:380000,name:'极光冰桥',boost:16,icon:'ice',bonus:45000,gate:281,gap:56,ice:true,pad:296,width:30,
    goal:'穿过光环，滑行后点停在金垫上',tip:'先让虚线穿环，落点留在金垫左边。冰面星点是滑行范围，再点一次停住。'},
  {at:560000,name:'凌空接力',icon:'spring',bonus:60000,wind:-45,spring:true,second:2,pad:305,width:31,
    goal:'逆风踩中弹簧，再转 2 圈立上金垫',tip:'风只影响第一段。紫色落点弹起后沿第二条虚线飞行，等第二圈再刹车。'},
  {at:800000,name:'倒悬星轨',icon:'cap',bonus:90000,moon:true,cap:true,min:4.5,pad:267,width:30,travel:46,rate:2.05,
    goal:'低重力转满 4.5 圈，倒立在移动金垫',tip:'瞄准预报落点，再看金区。白点转到第 4 圈半或更晚的金区时轻点倒立。'},
  {at:1200000,name:'天穹之巅',icon:'crown',bonus:200000,hearts:6,wind:-44,gate:282,gap:55,
    pad:264,width:29,travel:38,rate:1.85,seconds:16,need:3,chain:true,lastCap:true,min:3,
    goal:'16 秒内连续 3 次逆风穿环立上移动金垫，每投至少 3 圈，最后一投必须倒立',
    tip:'先对准光环，再等金垫预报移到落点。前两投可正立，第三投要点金区。失手会重置本关连击。'}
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
  const spring=()=>({x:xAt(194),half:37*scale(),dx:111*scale(),duration:1.16});
  const target=(v,t)=>xAt(v.pad+(v.travel||0)*Math.sin(t*(v.rate||0)));
  const capNeeded=()=>!!(stage()?.cap||stage()?.lastCap&&s.progress===stage().need-1);
  // Only a completed objective unlocks a gear. A high score on its own
  // never unlocks one. The best clear survives restarts and offline play.
  const best=()=>Math.max(s.cleared,Number.isInteger(records.bestCleared)&&records.bestCleared<=stages.length?records.bestCleared:0);
  const canBoost=n=>flipControls.boosts.includes(n)&&flipControls.requiredStage(n)<=best();
  const unlocked=()=>flipControls.boosts.reduce((max,n)=>canBoost(n)?n:max,0);
  const nextBoost=()=>flipControls.boosts.find(n=>!canBoost(n));
  const spinReward=v=>v.boost?(canBoost(v.boost)?'已解锁':'首通解锁')+'加旋 +'+v.boost+' 圈':'';
  const money=n=>n.toLocaleString('en-US');
  const hearts=v=>v.hearts===6?' · 补满 6 心':v.hearts?' · +1 心':'';
  function report(){
    if(s.practice||!s.cleared)return null;
    return {bottlePoints:run.score-s.bonus,total:run.score,ratings:s.history.map(r=>r.score.value)};
  }
  const reward=v=>'保底 +'+money(v.bonus)+' · 表现最高 +'+money(v.bonus)+hearts(v)+(v.boost?' · '+spinReward(v):'');
  const number=i=>String(i+1).padStart(2,'0');

  function reset(practice=false,sample=null){
    Object.assign(s,{practice,cleared:0,bonus:0,performance:0,marks:[],history:[],index:-1,notice:'',result:null,phase:0,progress:0,
      remaining:0,started:false,expired:false,gateHit:null,flying:false});
    if(practice&&sample)study(sample);
  }
  function study(sample){
    if(!s.practice)return;
    s.index=Number.isInteger(sample?.stage)&&stages[sample.stage]?sample.stage:-1;
    s.phase=s.startPhase=Number.isFinite(sample?.phase)?sample.phase:0;
    s.progress=sample?.cap&&stage()?.lastCap?stage().need-1:0;
    s.gateHit=null;s.result=null;s.flying=false;
    position();
  }
  function sample(){return {stage:s.index,phase:stage()?.travel?s.phase:0,cap:capNeeded()}}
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
      s.index=-1;s.progress=0;s.marks=[];s.remaining=0;s.started=false;s.expired=false;
      if(s.cleared===stages.length){s.notice='final';return}
    }
    if(stage()||s.cleared>=stages.length||run.over)return;
    const next=stages[s.cleared];
    if(run.score<next.at)return;
    s.index=s.cleared;s.phase=0;s.progress=0;s.remaining=next.seconds||0;
    s.notice='intro';
    position();
  }
  function accept(){s.notice=''}
  function launch(){
    if(s.notice||s.flying||s.result||run.over)return false;
    s.flying=true;s.gateHit=null;s.result=null;s.expired=false;
    if(!s.practice&&stage()?.seconds&&!s.started){
      s.started=true;s.remaining=stage().seconds;
    }
    return true;
  }
  function timeout(){
    s.progress=0;s.marks=[];s.started=false;s.expired=true;s.remaining=stage().seconds;
  }
  // Elapsed simulation time: the timer pauses with menus, rewards and
  // backgrounding, and shares the slow window with the physical throw.
  function step(dt){
    const v=stage();
    if(!v||s.notice||run.over||s.result)return;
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
    if(capNeeded()&&!r.cap)return '这投要点金区倒立';
    return '';
  }
  // Each valid landing contributes once. A chain breaking or timing out
  // discards its samples, without undoing any of the actual bottle points.
  const maxTurns=index=>4+2*Math.floor(index/3);
  const weights=v=>v.seconds?[24,24,32,20]:[30,30,40,0];
  function mark(r){
    const v=stage(),width=run.coasterHalfW*(v.pad?1:2);
    const accuracy=1-Math.min(1,Math.abs(bottle.x-run.coasterX)/width);
    const style=r.cap||r.perfect||!bottle.braked?1:.45;
    return [Math.min(1,r.turns/maxTurns(s.index)),style,accuracy];
  }
  function rating(v){
    const parts=weights(v).map((max,i)=>{
      const fraction=i===3?(v.seconds?s.remaining/v.seconds:0):
        s.marks.reduce((sum,m)=>sum+m[i],0)/s.marks.length;
      return Math.round(max*fraction);
    });
    const value=parts.reduce((sum,n)=>sum+n,0);
    return {value,parts,grade:value>=90?'S':value>=75?'A':value>=60?'B':'C'};
  }
  // The classic score always includes the bottle. A challenge adds a separate
  // award and can never inflate the original throw, its records or slow motion.
  function resolve(r){
    const v=stage();
    if(!s.flying)return null;
    s.flying=false;
    if(r.stuck)run.score+=r.points;
    if(!v)return null;
    const hint=verdict(r),need=v.need||1;
    const result=s.result={index:s.index,v,stuck:r.stuck,points:r.points,hit:!hint,hint,clear:false,bonus:0,hearts:0};
    if(s.practice)return result;
    if(result.hit){
      s.progress++;
      s.marks.push(mark(r));
    }else if(v.chain&&!r.short){
      s.progress=0;s.marks=[];
    }
    if(s.progress===need){
      const score=rating(v),performance=Math.round(v.bonus*score.value/100);
      const bonus=v.bonus+performance;
      const unlock=v.boost&&!canBoost(v.boost)?v.boost:0;
      run.score+=bonus;
      s.cleared++;s.bonus+=bonus;s.performance+=performance;
      s.started=false;
      Object.assign(result,{clear:true,score,unlock,base:v.bonus,performance,bonus,hearts:v.hearts||0,
        final:s.cleared===stages.length});
      s.history.push({score,bonus,performance,points:r.points});
    }else if(s.started){
      if(!s.remaining){timeout();result.hint='时间到 · 下投重新计时'}
      else if(result.hit){
        s.remaining=Math.min(v.seconds,s.remaining+1);
        result.added=true;
      }
    }
    return result;
  }

  function objective(){
    const v=stage();
    if(!v)return '';
    if(v.lastCap)return (capNeeded()?'最后一投 · 倒立':'逆风穿环')+' · 3 圈以上立上移动金垫';
    return v.goal;
  }
  function status(){
    const v=stage(),r=s.result;
    if(!v)return '';
    if(s.practice)return r?.hit?'练习达标':r?.hint||objective();
    if(r?.clear)return '本投合计 +'+money(r.points+r.bonus)+' · 翻瓶 +'+money(r.points)+' · 闯关 +'+money(r.bonus);
    if(s.expired)return '时间到 · 重新出手开始计时';
    if(r?.hint)return r.hint;
    if(r?.hit)return '达标 '+s.progress+' / '+v.need+(r.added?' · 加时 1 秒':'');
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
    if(v.wind)cfg.ax=v.wind*scale()*(base/cfg.duration)**2;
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
    const height=com+8+rise+(x-prev)/(next-prev)*h*(cfg.vyUp-hi*h*cfg.gravity);
    return Math.abs(height-v.gate)<=v.gap;
  }
  function preview(cfg,com){
    const v=stage(),t=cfg.duration,first=xAfter(cfg,t),springPad=spring();
    const bounce=!!v?.spring&&Math.abs(first-springPad.x)<=springPad.half;
    const x=first+(bounce?springPad.dx:0);
    const pad=v?.pad?target(v,s.phase+t+(bounce?springPad.duration:0)):run.coasterX;
    const through=!!v?.gate&&first>=gateX()&&hitsRing(cfg,com,v);
    const out=x<world.deskLeft+20||x>world.deskRight-20;
    const onPad=Math.abs(x-pad)<=run.coasterHalfW;
    let tip=out?(x>world.launchX?'落点太远':'落点太近'):
      v?.spring&&!bounce?'瞄准紫色弹簧':v?.gate&&!through?'调整高度穿环':
      v?.ice?'落冰后再点止滑':v?.pad&&!onPad?(x<pad?'再向右一点':'向左收一点'):
      v?.spring?'弹起再刹车':onPad?'对准杯垫':v?.gate?'已对准光环':'松开出手';
    return {x,first,pad,through,onPad,bounce,out,tip};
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
  return {s,stages,stage,number,money,canBoost,unlocked,nextBoost,spinReward,report,reward,hearts,weights,maxTurns,reset,study,sample,ready,accept,position,launch,step,resolve,
    capNeeded,objective,status,adjust,preview,xAfter,cross,rebound,timeToLand,scale,spring,gateX};
}
// Historical scores have no stage history. Only attach a badge to a run
// whose reported bonus breakdown fits the total and the unlock thresholds.
function clearedStages(report,best){
  if(!report||!Number.isSafeInteger(report.total)||report.total>best||
    !Number.isSafeInteger(report.bottlePoints)||report.bottlePoints<1||
    !Array.isArray(report.ratings)||report.ratings.length>CLASSIC_STAGES.length)return 0;
  let sum=report.bottlePoints;
  for(let i=0;i<report.ratings.length;i++){
    const {at,bonus}=CLASSIC_STAGES[i],rating=report.ratings[i];
    if(!Number.isInteger(rating)||rating<0||rating>100||sum<at)return 0;
    sum+=bonus+Math.round(bonus*rating/100);
  }
  return sum===report.total?report.ratings.length:0;
}
if(typeof module!=='undefined')module.exports={CLASSIC_STAGES,createCampaign,flipControls,clearedStages};
