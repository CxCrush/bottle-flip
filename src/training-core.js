// Shared practice, timing and unlock rules. Measured time below is in ms.
function createTrainingCore(){
  const SPEED=.18, SLOW_MS=2850, WINDOW=510;
  const slowThreshold=10000,slowCapacity=3;
  const slowTarget=()=>slowThreshold/10000+'万分';
  const slowRule=()=>'碰到冰晶并立稳、首次通过第 1 关或单投翻瓶达 '+slowTarget()+' 可得 1 个，每投最多得 1 个，最多存 '+slowCapacity+' 个。空中点慢镜立即放慢，也可出手前预选落地慢镜，再点取消。生效时才扣，蓝条耗尽或刹车、触地时结束。使用当投不再补充。跨局保留，练习不消耗也不补充。';
  const skins=[
    {name:'清泉',goal:'初始瓶身',color:'#4cbcff',label:'AQUA'},
    {name:'青柠汽水',goal:'立住第一瓶',color:'#00bd94',label:'LIME'},
    {name:'莓果冰沙',goal:'精准刹车立住 3 次',color:'#ef5488',label:'BERRY'},
    {name:'极光',goal:'连续立住 2 次',color:'#9366fb',label:'AURA'},
    {name:'日落橘',goal:'转满 6 圈立住',color:'#f16e29',label:'SUN'},
    {name:'星尘金',goal:'用瓶盖倒立一次',color:'#d79c1e',label:'STAR'},
    {name:'深海',goal:'转满 16 圈立住',color:'#1672ca',label:'DEEP'},
    {name:'晴空',goal:'同投三档都达标',color:'#42c8df',label:'SKY'}
  ];
  const createStats=()=>({shots:0,sticks:0,locked:0,early:0,late:0,caps:0,maxChain:0,maxTurns:0,mastered:false,recent:[]});
  const unlocked=s=>[true,s.sticks>=1,s.locked>=3,s.maxChain>=2,s.maxTurns>=6,s.caps>=1,s.maxTurns>=16,!!s.mastered];
  function goal(s){
    const i=unlocked(s).indexOf(false);
    if(i<0)return '图鉴已集齐，挑战自己的最高分';
    if(i===2)return '精准刹车 '+s.locked+' / 3 · 莓果冰沙';
    if(i===3)return '连续立住 '+s.maxChain+' / 2 · 极光';
    return skins[i].goal+' · '+skins[i].name;
  }
  // Teach one action at a time. Once the course asks for an obstacle or
  // moving target, its own instructions take priority over the tutorial.
  function lesson(stats,{streak=0,extra=0,unlocked=0,aimCap=false,stage=0}={}){
    if(stage>=4)return '';
    if(aimCap)return '白点进金区时轻点 · 倒立得分 ×3';
    if(stage>=2){
      if(unlocked===4&&!extra&&!stats.boosted)return stage===2?
        '试试加旋 +4 · 向右斜划上金垫':'试试加旋 +4 · 限时内立住两次';
      return '';
    }
    if(!stats.sticks&&!stats.shots)return '直上划到 50% 力度 · 松手出瓶';
    if(!stats.sticks||!stats.locked)return '用 50% 力度 · 白点进绿区就点';
    if(stats.maxChain<2)return streak===1?'立住了！保持力度，再立一瓶':'记住上划长度 · 试试连立两瓶';
    if(stats.maxTurns<3)return '多转得分高 · 等第 3 圈再刹车';
    if(!stats.caps)return '再多半圈点金区 · 倒立得分 ×3';
    if(unlocked===4&&!extra&&!stats.boosted)return '点加旋选 +4 · 多转四圈不改落点';
    return '';
  }
  // Read before count() so existing saves need no separate tutorial flags.
  function milestone(stats,r){
    if(!r.success)return '';
    if(r.cap&&!stats.caps)return '首次倒立 ×3';
    if(!stats.sticks)return '首次立住';
    if(r.streak>=2&&stats.maxChain<2)return '首次两连立';
    if(r.turns>=3&&stats.maxTurns<3)return '首次转满三圈';
    return '';
  }
  function count(stats,r){
    stats.shots++;
    if(r.extra>0)stats.boosted=true;
    if(r.mastered)stats.mastered=true;
    if(r.success){
      stats.sticks++;
      if(r.lock)stats.locked++;
      if(r.cap)stats.caps++;
      stats.maxChain=Math.max(stats.maxChain,r.streak);
      stats.maxTurns=Math.max(stats.maxTurns,r.turns);
    }else if(r.error==='early'||r.error==='late')stats[r.error]++;
    stats.recent.push(r.success?1:0);
    if(stats.recent.length>20)stats.recent.shift();
  }
  // Half-widths of the lock windows in createClassicCore, in degrees.
  const arc=cap=>cap?19:40;
  function timing(turns,capOnly=false,lock=''){
    const upright=Math.max(1,Math.round(turns)),inverted=Math.floor(turns)+.5;
    // Compare distance to a valid window, not to the center of the next
    // whole turn. A near miss at 1.44 turns is an early cap attempt.
    const closerToCap=Math.abs(turns-inverted)*360-arc(true)<Math.abs(turns-upright)*360-arc(false);
    // An immediate tap on release is too soon to suggest a cap trick.
    const cap=capOnly||lock==='cap'||(!lock&&turns>=.25&&closerToCap);
    const center=cap?inverted:upright;
    const diff=Math.round((turns-center)*360);
    const good=!!lock&&(!capOnly||lock==='cap');
    const gap=good?0:Math.max(1,Math.abs(diff)-arc(cap));
    return {cap,center,diff,gap,good,lock,error:good?'':diff>0?'late':'early'};
  }
  function readout(hit){
    if(hit.good)return hit.cap?'倒立锁定':'正立锁定';
    if(hit.lock==='upright'&&hit.cap)return '这投要倒立';
    if(hit.diff< -180)return '太早了';
    return (hit.cap?'倒立':'正立')+(hit.diff>0?'晚 ':'早 ')+hit.gap+'°';
  }
  // A visual lead-in, not extra time to lock. Project from the current
  // angular speed and cap the lead to leave a rest between rotations.
  const minimum=(stage,bottle)=>bottle.bounced?stage?.second||0:stage?.min||0;
  function cue(turns,omega,cap=false,rate=1,toLand=Infinity,chaseGoal=0,min=0){
    const speed=omega*rate/(Math.PI*2);
    const target=cap?Math.max(.5,Math.ceil(min-.5)+.5):Math.max(1,Math.ceil(min));
    const half=arc(cap)/360;
    // A +1.5 chase crosses the gold zone twice. Only the second pays out.
    const center=chaseGoal||target+Math.max(0,Math.ceil(turns-target-half));
    const ms=speed>0?Math.max(0,(center-half-turns)*1000/speed):Infinity;
    const lead=Math.min(180,620/speed);
    const ready=ms>0&&ms<=lead&&ms*rate<=toLand;
    const waiting=!!(chaseGoal||min)&&turns<(chaseGoal||target)-half;
    return {ready,progress:ready?1-ms/lead:0,ms,center,waiting};
  }
  function correction(result,hit){
    if(hit?.cap&&hit.lock==='upright')return '这投要倒立 · 白点进金区再点';
    if(result.success){
      if(result.cap)return '瓶盖倒立！试试再多转一圈';
      if(result.turns<2)return '立住了！下次晚一圈再刹';
      if(!hit)return '自然立住 · 记住这次上划长度';
      return '这次立稳了 · 再来一次练连立';
    }
    if(result.error==='short')return '上划再长一些，让白点转过一圈';
    if(result.error==='distance'||result.error==='obstacle')return result.hint;
    if(!hit)return result.aimCap?'白点进金区时轻点 · 这关要倒立':'白点到绿区时，轻点画面刹车';
    if(hit.diff < -180)return '还没转够一圈 · 下次稍晚点';
    if(hit.good)return '时机正确 · 试试把落点往桌内收';
    return readout(hit)+' · 下次'+(hit.error==='late'?'提前':'稍晚')+'点'+(hit.cap?'金区':'绿区');
  }
  const speeds=['慢镜','半速','原速'];
  // Progress is linked to a physical launch, not its tap or final score.
  function drill(book,key,shot,state,precision){
    const signature=JSON.stringify([shot.power,shot.aim,shot.extra,shot.gear,shot.fill,shot.at,shot.target,
      shot.course||null]);
    const entry=book[key]?.signature===signature?book[key]:(book[key]={signature,mask:0});
    const speed=!state.used?2:state.rate===.5?1:0;
    const earned=precision&&!(entry.mask&(1<<speed));
    if(earned)entry.mask|=1<<speed;
    const next=speeds.find((_,i)=>!(entry.mask&(1<<i)));
    return {mask:entry.mask,earned,speed:speeds[speed],next,mastered:entry.mask===7};
  }
  function progress(entry){
    return '同投特训　'+speeds.map((s,i)=>(entry?.mask&(1<<i)?'✓':'○')+s).join('　');
  }
  // On-device feedback for the player's first minutes. Only count live
  // campaign throws. The last ten results are enough to measure change.
  function createLearningLog(records){
    const saved=records.learning;
    if(!saved||!['ms','days','n','start'].every(k=>Number.isFinite(saved[k])&&saved[k]>=0)||
        !Array.isArray(saved.latest)||saved.latest.length>10||!saved.latest.every(n=>n===0||n===1)||
        (saved.first!==undefined&&!Number.isInteger(saved.first))){
      records.learning={ms:0,days:0,n:0,start:0,latest:[]};
    }
    const p=records.learning;
    let idle=20000;
    function tick(ms){
      if(idle>=20000)return;
      const dt=Math.min(Math.max(0,ms),20000-idle);
      idle+=dt;p.ms+=dt;
    }
    function launch(day=Math.floor((Date.now()+28800000)/86400000)){
      idle=0;
      if(!Number.isInteger(p.day)||p.day<day){p.day=day;p.days++}
    }
    function land(ok){
      if(ok&&p.first===undefined)p.first=Math.max(1,Math.ceil(p.ms/1000));
      p.n++;
      if(p.n<=10&&ok)p.start++;
      p.latest.push(Number(ok));if(p.latest.length>10)p.latest.shift();
      if(p.ms<=600000&&p.n>=20)p.ten=p.latest.reduce((a,b)=>a+b,0);
    }
    function lines(){
      const intro=p.first?'首次立住 '+p.first+' 秒':'目标 · 立住第一瓶';
      const latest=p.latest.reduce((a,b)=>a+b,0);
      const compare=p.n<20?'已投 '+p.n+' / 20 次 · 满 20 投对比立住率':
        '前 10 投 '+p.start*10+'% · 近 10 投 '+latest*10+'%';
      const middle=p.ms>=600000&&p.ten!==undefined?' · 10 分钟时 '+p.ten*10+'%':'';
      return [intro+' · 活跃 '+p.days+' 天',compare+middle];
    }
    return {launch,land,tick,lines,pause:()=>{idle=20000}};
  }
  function createClock(records={},onSpend=()=>{}){
    const c={};
    function restoreStock(){
      const n=records.slowStock;
      c.stock=c.practice||!Number.isInteger(n)?0:Math.max(0,Math.min(slowCapacity,n));
      if(!c.practice){
        records.slowStock=c.stock;
        if(!c.stock)c.armed=false;
      }
    }
    function reset(practice=false){
      Object.assign(c,{practice,armed:practice,earned:false,canCollect:false,
        rate:SPEED,left:0,used:false,active:false,flying:false});
      restoreStock();
    }
    // Selecting the landing window reserves no charge. An early brake,
    // canceled selection or missed spring leaves the item in the pocket.
    function toggle(){
      if(c.flying)return false;
      if(!c.practice){
        if(!c.stock)return false;
        c.armed=!c.armed;
      }else if(!c.armed){c.rate=SPEED;c.armed=true}
      else if(c.rate===SPEED)c.rate=.5;
      else {c.rate=SPEED;c.armed=false}
      return true;
    }
    const duration=()=>c.rate===SPEED?SLOW_MS:WINDOW/c.rate;
    const fraction=()=>c.active?c.left/duration():0;
    function use(){
      if(!c.flying||c.used||(!c.practice&&!c.stock))return false;
      c.left=duration();c.active=true;c.used=true;
      if(!c.practice){
        c.armed=false;
        records.slowStock=--c.stock;
        // Persist on activation, even when the page closes before landing.
        onSpend(records);
      }
      return true;
    }
    function stop(){c.left=0;c.active=false}
    function start(){
      stop();c.flying=true;c.used=false;c.earned=false;c.canCollect=false;
    }
    // Only the simulation advances slowly. Positions, collision tests, the
    // challenge clock and replay input times all use the resulting delta.
    function advance(ms,toLand,canBrake=true){
      if(!canBrake){stop();return ms}
      let normal=0;
      if(c.flying&&c.armed&&!c.used&&toLand>0&&toLand-ms<=WINDOW){
        normal=Math.min(ms,Math.max(0,toLand-WINDOW));
        use();
      }
      if(!c.active)return ms;
      const slow=Math.min(ms-normal,c.left);
      c.left-=slow;
      if(c.left<=0)stop();
      return ms-slow*(1-c.rate);
    }
    function collect(){
      if(!c.canCollect||c.earned||c.used||c.practice||c.stock>=slowCapacity)return false;
      records.slowStock=++c.stock;c.earned=true;
      return true;
    }
    function grant(){
      if(!collect())return false;
      onSpend(records);
      return true;
    }
    function reward({success,points,slow=0,farming=false}){
      if(!c.flying)return false;
      stop();c.flying=false;
      if(c.practice)return false;
      c.armed=false;
      c.canCollect=!!success&&!farming&&Number.isFinite(points)&&points>0;
      // A pickup after landing shares the one-item allowance with the
      // high-score and first-clear rewards saved by the ordinary landing.
      return (!!slow||points>=slowThreshold)&&collect();
    }
    function canUse(canBrake,waiting){
      if(c.active||(!c.practice&&!c.stock))return false;
      return c.flying?canBrake&&!c.used:waiting;
    }
    function label(){
      const count='×'+c.stock;
      if(c.practice){
        const speed=c.armed?(c.rate===.5?'半速':'慢镜'):'原速';
        return [c.active?(c.rate===.5?'半速中':'慢镜中'):speed+' ∞',''];
      }
      const name='慢镜 '+count;
      if(c.active)return [name,'慢镜中'];
      if(c.flying&&c.used)return [name,'本投已用'];
      if(c.armed)return [name,c.flying?'点按立即用':'已预选 · 取消'];
      if(!c.stock)return [name,'单投1万 +1'];
      if(c.flying)return [name,'点按立即用'];
      return [name,'预选落地慢镜'];
    }
    reset();
    return {state:c,reset,restoreStock,start,stop,use,toggle,advance,reward,grant,canUse,label,fraction};
  }
  return {createLearningLog,slowThreshold,slowCapacity,slowTarget,slowRule,SPEED,SLOW_MS,WINDOW,skins,drill,progress,goal,lesson,milestone,count,unlocked,createStats,timing,readout,cue,minimum,correction,createClock};
}
if(typeof module!=='undefined')module.exports=createTrainingCore;
