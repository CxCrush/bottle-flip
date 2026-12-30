// Shared practice, timing and unlock rules. Measured time below is in ms.
function createTrainingCore(){
  const SPEED=.18, SLOW_MS=2850, WINDOW=510;
  const slowThreshold=mode=>mode==='classic'?10000:2500;
  function slowTarget(mode){
    const n=slowThreshold(mode);
    return (n%10000===0?n/10000+'万':n)+'分';
  }
  function slowRule(mode){
    const scope=mode==='trail'?'可带到下一关。':mode==='daily'?'仅限本轮。':'';
    return '单投达 '+slowTarget(mode)+'，下一投落地前自动放慢。'+scope+'提前刹车也会消耗，奖励投不能再赚慢镜。';
  }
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
  function count(stats,r){
    stats.shots++;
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
  function timing(turns,capOnly=false,lock=''){
    const nearestHalf=Math.floor(turns)+.5;
    const cap=capOnly||lock==='cap';
    const center=cap?nearestHalf:Math.max(1,Math.round(turns));
    const diff=Math.round((turns-center)*360);
    const good=!!lock&&(!capOnly||lock==='cap');
    return {cap,center,diff,good,lock,error:good?'':diff>0?'late':'early'};
  }
  function correction(result,hit){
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
    const zone=hit.cap?'金区':'绿区';
    const late=hit.error==='late';
    return (late?'晚了 ':'早了 ')+Math.abs(hit.diff)+'° · 下次'+(late?'提前':'稍晚')+'点'+zone;
  }
  const speeds=['慢镜','半速','原速'];
  // Progress is linked to a physical launch, not its tap or final score.
  // Each mode retains its most recently practiced trajectory.
  function drill(book,key,shot,state,precision){
    const signature=JSON.stringify([shot.power,shot.aim,shot.extra,shot.gear,shot.fill,shot.at,shot.target,
      key==='daily'?shot.day:null]);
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
  function createClock(){
    const c={};
    // A successful trail throw closes the stage. Keep that one reward for
    // the next ranked trail launch, even if the player practices in between.
    let trailReward=false;
    function reset(practice=false,mode='classic'){
      Object.assign(c,{practice,mode,armed:practice||mode==='trail'&&trailReward,
        rate:SPEED,left:0,bonus:false,used:false,active:false,flying:false});
    }
    function toggle(){
      if(!c.practice)return false;
      if(!c.armed){c.rate=SPEED;c.armed=true}
      else if(c.rate===SPEED)c.rate=.5;
      else {c.rate=SPEED;c.armed=false}
      return true;
    }
    function activate(){
      if(!c.flying||c.used)return false;
      c.left=c.rate===SPEED?SLOW_MS:WINDOW/c.rate;c.active=true;c.used=true;
      return true;
    }
    function use(){return c.practice&&activate()}
    function stop(){c.left=0;c.active=false}
    function start(){
      stop();c.flying=true;c.used=false;
      // Spend at launch, even if an early brake skips the slow window.
      c.bonus=!c.practice&&c.armed;
      if(!c.practice){
        c.armed=false;
        if(c.mode==='trail')trailReward=false;
      }
    }
    // Only the simulation advances slowly. Positions, collision tests, the
    // survival clock and replay input times all use the resulting delta.
    function advance(ms,toLand,canBrake=true){
      if(!canBrake){stop();return ms}
      let normal=0;
      if(c.flying&&(c.armed||c.bonus)&&!c.used&&toLand>0&&toLand-ms<=WINDOW){
        normal=Math.min(ms,Math.max(0,toLand-WINDOW));
        activate();
      }
      if(!c.active)return ms;
      const slow=Math.min(ms-normal,c.left);
      c.left-=slow;
      if(c.left<=0)stop();
      return ms-slow*(1-c.rate);
    }
    function reward({success,points,final=false}){
      if(!c.flying)return false;
      stop();c.flying=false;
      // Reward throws can still heal, but cannot earn another slow window.
      const earned=!c.practice&&!c.bonus&&!final&&success&&Number.isFinite(points)&&points>=slowThreshold(c.mode);
      c.bonus=false;
      if(!earned)return false;
      c.armed=true;
      if(c.mode==='trail')trailReward=true;
      return true;
    }
    function finish(){
      // Survival may time out while an earned reward is still waiting.
      if(!c.practice&&c.mode!=='trail')c.armed=false;
    }
    reset();
    return {state:c,reset,start,stop,use,toggle,advance,reward,finish};
  }
  return {slowThreshold,slowTarget,slowRule,SPEED,SLOW_MS,WINDOW,skins,drill,progress,goal,count,unlocked,createStats,timing,correction,createClock};
}
if(typeof module!=='undefined')module.exports=createTrainingCore;
