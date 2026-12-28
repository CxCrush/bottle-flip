// One deterministic simulation for browsers and the Pages worker. Events carry
// integer 10 ms ticks, upward power and horizontal aim, never client scores.
function createRaceCore() {
  const VERSION=2, HZ=100, LIMIT=90*HZ, FINISH=6500, HOLD=200, MAX_INPUTS=640;
  const TAU=Math.PI*2, gravity=960, padRadius=22, brakeFactor=.58;
  const reward={star:100,pass:200,turn:100,pad:300,brake:300,chainStep:50,maxChain:200,second:20};
  const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));
  const legs=[
    {at:0,name:'晨光港口',speed:146},
    {at:1860,name:'落日天桥',speed:169},
    {at:4000,name:'星夜之巅',speed:188}
  ];
  const legAt=x=>x<legs[1].at?0:x<legs[2].at?1:2;
  // Left edge, width, obstacle height (0 = gap), stars, target arc height, span.
  // Distinct arcs make long low throws and short high flips equally useful.
  const course=[
    [230,30,31,3,96,144], [565,70,0,1,69,165], [889,34,48,3,121,138],
    [1196,100,0,1,97,194], [1584,43,42,2,78,148],
    [2080,110,0,3,89,210], [2420,36,62,1,128,142], [2700,197,0,3,130,283],
    [3160,40,32,1,62,161], [3420,113,0,3,104,223], [3780,64,49,1,109,179],
    [4220,48,61,3,130,162], [4490,127,0,1,82,210], [4810,74,43,2,77,163],
    [5110,232,0,3,134,314], [5630,44,58,1,122,153], [5850,140,0,3,84,236], [6210,62,40,2,105,197]
  ];
  const hazards=[],stars=[];
  for(const [x,w,h,n,apex,span] of course) {
    const center=x+w/2, marker=center-span/2;
    hazards.push({x,w,h,wide:w>170,marker,goal:center+span/2,apex,span});
    for(let i=0;i<n;i++){
      const f=.5+(i-(n-1)/2)*.279;
      stars.push({x:marker+span*f,y:22+4*apex*f*(1-f)});
    }
  }
  const runner=()=>({
    tick:0,x:0,y:0,jump:0,lift:0,origin:0,angle:0,turnStart:0,airtime:0,vx:0,vy:0,
    hold:-1,braked:false,perfect:false,turns:0,landed:-100,next:0,bank:0,leg:0,
    fall:null,fails:0,stars:0,taken:Array(stars.length).fill(false),starStart:0,
    score:0,pads:0,chain:0,bestChain:0,locks:0,flips:0,cleared:0,bonus:0,
    finish:0,cursor:0,quit:false
  });
  const ended=r=>!!r.finish||r.tick>=LIMIT||r.quit;
  const result=r=>r.finish?{score:r.score,raw:r.finish*10,stars:r.stars,fails:r.fails,
    pads:r.pads,chain:r.bestChain,locks:r.locks,flips:r.flips,bonus:r.bonus}:null;
  const compare=(a,b)=>b.score-a.score||a.raw-b.raw;
  const gripping=r=>r.hold>=0 && r.tick-r.hold<HOLD;
  const inGreen=r=>r.jump && !r.braked && r.angle/TAU>=.8 && Math.abs(r.angle/TAU-Math.round(r.angle/TAU))<=.165;
  const arc=(start,v,t)=>start+v*t-gravity*t*t/2;
  const stepsToLand=(start,v)=>Math.ceil(HZ*(v+Math.sqrt(v*v+2*gravity*start))/gravity-1e-9);
  function gesture(dx,up,scale) {
    // Normalize by the short side so the same relative swipe works on phones and tablets.
    const range=clamp(scale*.395,112,202);
    if(up<range*.095)return null;
    return [Math.round(clamp(up/range,0,1)*100),
      Math.round(clamp(dx/Math.max(range*.28,up*.84),-1,1)*100)];
  }
  function launch(r,power,aim) {
    const extra=!!r.jump;
    const rise=extra?Math.min(18+.53*power,Math.max(0,148-r.y)):32+power*1.06;
    const vy=Math.sqrt(2*gravity*rise);
    const base=legs[r.leg].speed;
    const speed=base*(1.08+.76*aim/100);
    const vx=extra?r.vx*.24+speed*.76:speed;
    const ticks=stepsToLand(r.y,vy);
    const turns=extra?r.turns+1:power<40?1:power<80?2:3;
    return {vx,vy,ticks,turns,height:r.y+rise,distance:vx*ticks/HZ};
  }
  function hits(o,x,y) {
    const dx=x-o.x;
    return o.h ? dx>-8 && dx<o.w+8 && y<o.h-2 : dx>7 && dx<o.w-6 && y<=0;
  }
  const past=(o,x)=>x>=o.x+o.w+(o.h?8:-6);
  const comboReward=chain=>Math.min(reward.maxChain,Math.max(0,chain-1)*reward.chainStep);
  function landingPoints(crossed,turns,chain,lock) {
    if(!crossed)return 0;
    return crossed*reward.pass+turns*reward.turn+(chain?reward.pad:0)+(lock?reward.brake:0)+comboReward(chain);
  }
  // Follow the exact same steps as the simulation. A preview quotes only the
  // landing reward; collecting a star scores independently, even on a miss.
  function project(r,plan,age=0,lock=false) {
    let next=r.next,x=r.x;
    plan.stop=plan.ticks;
    plan.status='safe';
    plan.points=0;
    for(let i=1;i<=plan.ticks;i++){
      x+=plan.vx/HZ;
      const y=i===plan.ticks?0:Math.max(0,arc(plan.origin,plan.vy,(i+age)/HZ)),o=hazards[next];
      if(!o)break;
      if(hits(o,x,y)){
        plan.stop=i;plan.status=o.h?'hit':'pit';return plan;
      }
      if(past(o,x))next++;
    }
    const gold=next>r.bank && Math.abs(r.x+plan.distance-hazards[next-1].goal)<=padRadius;
    if(gold)plan.status='gold';
    else if(next===r.bank && next<hazards.length)plan.status='short';
    plan.points=landingPoints(next-r.bank,plan.turns,gold?r.chain+1:0,lock);
    return plan;
  }
  function preview(r,power,aim) {
    const plan=launch(r,power,aim);
    plan.origin=r.y;
    return project(r,plan);
  }
  function brakePreview(r) {
    const age=r.tick-r.lift;
    if(!r.jump || r.braked || r.fall || age<5)return null;
    const vx=r.vx*brakeFactor,ticks=r.airtime-age;
    return project(r,{vx,vy:r.vy,origin:r.origin,ticks,turns:Math.round(r.angle/TAU),
      distance:vx*ticks/HZ},age,inGreen(r));
  }
  // A press plants the bottle for up to two seconds, but never stops the clock.
  // A second swipe in flight adds lift. A tap trades that option for a shorter landing.
  function input(r,entry,emit) {
    if(ended(r)||r.fall||entry[0]!==r.tick)return false;
    const [,op,power,aim]=entry;
    if(op==='hold' && !r.jump && r.hold<0){
      r.hold=r.tick;return true;
    }
    if(op==='cancel' && r.hold>=0){
      r.hold=-1;return true;
    }
    if(op==='brake' && r.jump && !r.braked && r.tick-r.lift>=5){
      r.perfect=!!inGreen(r);
      r.braked=true;
      r.vx*=brakeFactor;
      r.turns=Math.max(0,Math.round(r.angle/TAU));
      r.angle=r.turns*TAU;
      emit?.('brake',r.perfect);
      return true;
    }
    if(op!=='throw'||r.jump>=2||r.braked||
       (!r.jump&&r.hold<0)||(r.jump&&r.tick-r.lift<9))return false;
    const v=launch(r,power,aim);
    r.jump++;r.lift=r.tick;r.origin=r.y;r.turnStart=r.angle;
    r.vx=v.vx;r.vy=v.vy;r.airtime=v.ticks;r.turns=v.turns;r.hold=-1;
    emit?.('flip',r.jump);
    return true;
  }
  function resetFlight(r) {
    r.y=r.jump=r.angle=r.vx=r.vy=r.turns=0;
    r.braked=r.perfect=false;r.hold=-1;r.landed=r.tick;
  }
  function land(r,emit) {
    const crossed=r.next-r.bank;
    if(crossed>0) {
      const gold=Math.abs(r.x-hazards[r.next-1].goal)<=padRadius;
      r.bank=r.next;
      r.cleared+=crossed;
      if(gold)r.pads++;
      r.chain=gold?r.chain+1:0;
      r.bestChain=Math.max(r.bestChain,r.chain);
      if(r.perfect)r.locks++;
      r.flips+=r.turns;
      const points=landingPoints(crossed,r.turns,r.chain,r.perfect);
      const combo=comboReward(r.chain);
      r.score+=points;
      emit?.('bank',{points,gold,combo,chain:r.chain,turns:r.turns,lock:r.perfect});
    }
    resetFlight(r);
    emit?.('land');
  }
  function step(r,emit) {
    r.tick++;
    const o=hazards[r.next];
    if(r.fall) {
      if(r.tick-r.fall.at>=68){
        const prev=hazards[r.next-1];
        r.x=Math.max(legs[r.leg].at,prev?prev.x+prev.w+18:0,o.marker-legs[r.leg].speed*.82);
        while(r.starStart>0 && stars[r.starStart-1].x>=r.x-34)r.starStart--;
        r.fall=null;resetFlight(r);
        emit?.('respawn');
      }
      return;
    }
    if(gripping(r))return;
    const flight=r.jump>0;
    r.x+=(flight?r.vx:legs[r.leg].speed)/HZ;
    if(flight){
      const age=r.tick-r.lift, t=age/HZ;
      r.y=age>=r.airtime?0:Math.max(0,arc(r.origin,r.vy,t));
      if(!r.braked)r.angle=r.turnStart+(r.turns*TAU-r.turnStart)*Math.min(1,age/r.airtime);
    }
    if(o){
      if(hits(o,r.x,r.y)){
        r.fall={at:r.tick,pit:!o.h};
        r.fails++;r.chain=0;r.hold=-1;r.bank=r.next;
        emit?.('fall',r.fall.pit);
        return;
      }
      if(past(o,r.x))r.next++;
    }
    if(flight && r.y<=0)land(r,emit);
    while(r.starStart<stars.length && stars[r.starStart].x<r.x-34)r.starStart++;
    for(let i=r.starStart;i<stars.length && stars[i].x<r.x+34;i++){
      if(r.taken[i])continue;
      const star=stars[i];
      if((r.x-star.x)**2+(r.y+22-star.y)**2<26**2){
        r.taken[i]=true;r.stars++;r.score+=reward.star;
        emit?.('star',i);
      }
    }
    if(legAt(r.x)!==r.leg){r.leg=legAt(r.x);emit?.('gate',r.leg)}
    if(r.x>=FINISH) {
      if(r.jump)land(r,emit);
      r.x=FINISH;r.finish=r.tick;
      r.bonus=Math.floor((LIMIT-r.tick)*reward.second/HZ);
      r.score+=r.bonus;emit?.('finish');
    }
  }
  function advance(r,target,inputs,emit) {
    target=Math.min(LIMIT,Math.floor(target));
    while(r.tick<target && !ended(r)){
      while(inputs && inputs[r.cursor]?.[0]===r.tick)input(r,inputs[r.cursor++],emit);
      step(r,emit);
    }
    return r;
  }
  const replay=(inputs,target=LIMIT)=>advance(runner(),target,inputs);
  function validInputs(inputs,through=LIMIT){
    return Array.isArray(inputs) && inputs.length<=MAX_INPUTS && inputs.every((entry,i)=>{
      if(!Array.isArray(entry))return false;
      const [t,op,p,d]=entry;
      if(!Number.isInteger(t)||t<0||t>=LIMIT||t>through||(i>0&&t<inputs[i-1][0]))return false;
      if(op==='throw')return entry.length===4&&Number.isInteger(p)&&p>=0&&p<=100&&Number.isInteger(d)&&Math.abs(d)<=100;
      return entry.length===2&&['hold','cancel','brake'].includes(op);
    });
  }

  // AI chooses a takeoff position, height, angle and optional brake. The same
  // commands are accepted for people and robots, including on retries.
  function robot(skill=1,random=Math.random){
    let index=-1,misses=-1,launchAt=0,power=0,aim=0,release=0,brakeAt=Infinity;
    return (r,emit,log)=>{
      if(r.fall||ended(r))return;
      const act=(...args)=>{
        const entry=[r.tick,...args];
        if(input(r,entry,emit))log?.push(entry);
      };
      if(r.jump){
        if(!r.braked && r.tick>=brakeAt)act('brake');
        return;
      }
      const o=hazards[r.next];
      if(!o)return;
      if(index!==r.next || misses!==r.fails){
        const retry=index===r.next;
        index=r.next;misses=r.fails;
        const error=retry?2:[27,17,7][skill];
        const jitter=()=>2*random()-1;
        launchAt=o.marker+error*.64*jitter();
        if(!retry && random()<[.24,.12,.035][skill])launchAt=o.x+22;
        power=clamp(Math.round((o.apex-32)/1.06+jitter()*error),0,100);
        const ticks=launch(r,power,0).ticks;
        aim=clamp(Math.round((o.span*HZ/ticks/legs[legAt(o.marker)].speed-1.08)*100/.76+error*1.21*jitter()),-100,100);
        release=0;
      }
      if(r.x<launchAt)return;
      if(!release){
        act('hold');
        release=r.tick+[41,30,22][skill]+Math.round(random()*18);
      } else if(r.tick>=release){
        act('throw',power,aim);
        brakeAt=random()<[.12,.35,.75][skill] ?
          r.tick+Math.round(r.airtime*(.962-random()*[.19,.09,.036][skill])):Infinity;
      }
    };
  }
  return {VERSION,HZ,LIMIT,FINISH,HOLD,MAX_INPUTS,reward,padRadius,legs,hazards,stars,runner,ended,
    result,compare,gesture,launch,arc,preview,brakePreview,comboReward,gripping,inGreen,input,advance,replay,validInputs,robot};
}
if(typeof module!=='undefined')module.exports=createRaceCore;
