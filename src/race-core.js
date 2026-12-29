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
    const speed=legs[legAt(marker)].speed;
    const start=marker-speed*.42,end=marker+speed*(h?.075:.135);
    hazards.push({x,w,h,wide:w>170,marker,goal:center+span/2,apex,span,start,end});
    for(let i=0;i<n;i++){
      const f=.5+(i-(n-1)/2)*.279;
      stars.push({x:marker+span*f,y:22+4*apex*f*(1-f)});
    }
  }
  const runner=()=>({
    tick:0,x:0,y:0,jump:0,lift:0,origin:0,angle:0,turnStart:0,airtime:0,vx:0,vy:0,
    hold:-1,braked:false,brakeAt:0,brakeFrom:0,perfect:false,turns:0,landed:-100,bankedAt:-100,next:0,bank:0,leg:0,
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
    // One thumb, about 12–120 CSS pixels on a phone. Ignore small sideways
    // drift on a vertical flick without rounding off intentional diagonals.
    const range=clamp(scale*.31,94,162);
    if(up<range*.1)return null;
    const dead=range*.052;
    return [Math.round(clamp(up/range,0,1)*100),
      Math.round(clamp(Math.sign(dx)*Math.max(0,Math.abs(dx)-dead)/Math.max(range*.41,up*.78),-1,1)*100)||0];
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
  // On the approach strip, a relaxed upward flick follows the general shape
  // of the obstacle. Timing, height and direction still decide the landing.
  // Only ordinary power/aim integers go to the simulation and the server.
  function guide(r,power,aim) {
    const o=hazards[r.next],speed=legs[r.leg].speed;
    if(r.jump || !o || r.x<o.start-speed*.18 || r.x>o.x+7)return [power,aim];
    // Ease in before the strip so a moving preview never jumps at its edge.
    const weight=clamp(1+(r.x-o.start)/(speed*.18),0,1);
    const blend=(a,b)=>Math.round(a+weight*(b-a));
    const early=o.marker-r.x;
    const target=(o.apex-32)/1.06;
    const lift=clamp(blend(power,power*.65+target*.35+8),0,100);
    const flight=launch(r,lift,0),duration=flight.ticks/HZ;
    let distance=o.span+early*.52+(power-55)*.36+aim*.65;
    // Purple double arrows are the long jumps. A diagonal flick or an air
    // flip makes the difference here. No correction is applied in the air.
    const protect=clamp((aim+74)/42,0,1);
    if(o.wide)distance-=38;
    else if(o.h) {
      // Keep modest flicks clear of the two top corners of a barrier when
      // possible. The launch, gravity and hit box are never changed.
      const v=flight.vy;
      const t=(v-Math.sqrt(Math.max(0,v*v-2*gravity*o.h)))/gravity;
      const min=(o.x+o.w+9-r.x)*duration/(2*v/gravity-t);
      const max=(o.x-9-r.x)*duration/t;
      if(min<=max)distance+=protect*(clamp(distance,min,max)-distance);
    } else {
      distance+=protect*Math.max(0,o.x+o.w+3-r.x-distance);
    }
    const direction=(distance/duration/speed-1.08)*100/.76;
    return [lift,clamp(blend(aim,direction),-100,100)];
  }
  const copyRunner=r=>({...r,taken:r.taken.slice()});
  function touchdown(r) {
    if(!r.jump || r.fall || r.next>=hazards.length || r.lift+r.airtime-r.tick>24)return null;
    // The far lip of a long gap may still be under the bottle. Buffer only
    // when it will clear the lip. Otherwise the swipe must still rescue it.
    const at=advance(copyRunner(r),r.lift+r.airtime);
    return !at.fall && at.bank>r.bank && at.next<hazards.length ? at : null;
  }
  function linkStart(r,start,replace) {
    if(ended(r)||r.fall)return null;
    if(r.jump)return touchdown(r);
    const o=hazards[r.next];
    return o && r.x<o.start && (replace || start-r.bankedAt<=14) ? r : null;
  }
  function linkTarget(r) {
    const at=linkStart(r,r.tick,false);
    return at?hazards[at.next]:null;
  }
  // A flick at touchdown can arm exactly one following jump. Predict its
  // takeoff using the same fixed steps as a live race, including leg changes.
  function shot(r,power,aim,start=r.tick,replace=false) {
    if(ended(r)||r.fall)return null;
    // A swipe straddling landing (or begun just afterwards) behaves like one
    // made just before touchdown. In a lit strip a ground flick is immediate.
    const from=linkStart(r,start,replace),linked=!!from;
    let at=r;
    if(linked){
      const target=hazards[from.next];
      at=from===r?copyRunner(r):from;
      const line=target.marker-legs[legAt(target.marker)].speed*(target.wide?.16:.26);
      while(!ended(at)&&!at.fall&&at.x<line)step(at);
    } else if(r.jump===1&&!r.braked&&r.tick-r.lift<9) {
      at=advance(copyRunner(r),r.lift+9);
    }
    if(ended(at)||at.fall||at.braked||at.jump>=2)return null;
    const [p,a]=guide(at,power,aim);
    return {at:at.tick,x:at.x,power:p,aim:a,linked,wide:!!hazards[at.next]?.wide,plan:preview(at,p,a)};
  }
  // Keep reading old hold/cancel pairs so saved runs and older peers still
  // replay exactly. Live controls never send a hold while the finger is down.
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
      r.brakeAt=r.tick;r.brakeFrom=r.angle;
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
  // The existing wire format requires a hold before a ground throw. Issue
  // both at the same tick, as one network update, without a stationary step.
  function fire(r,power,aim,emit,log) {
    const ground=!r.jump&&r.hold<0;
    if(log && log.length+(ground?2:1)>MAX_INPUTS)return false;
    const grip=[r.tick,'hold'],throwing=[r.tick,'throw',power,aim];
    if(ground && !input(r,grip))return false;
    if(!input(r,throwing,emit)){
      if(ground)r.hold=-1;
      return false;
    }
    if(ground)log?.push(grip);
    log?.push(throwing);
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
      r.bankedAt=r.tick;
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
    let index=-1,misses=-1,launchAt=0,power=0,aim=0,brakeAt=Infinity;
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
        const error=retry?2:[28,18,7][skill];
        const jitter=()=>2*random()-1;
        launchAt=o.marker+error*.64*jitter();
        if(!retry && random()<[.045,.025,.01][skill])launchAt=o.x+22;
        power=clamp(Math.round((o.apex-32)/1.06+jitter()*error),0,100);
        const ticks=launch(r,power,0).ticks;
        aim=clamp(Math.round((o.span*HZ/ticks/legs[legAt(o.marker)].speed-1.08)*100/.76+error*1.21*jitter()),-100,100);
      }
      if(r.x<launchAt)return;
      if(fire(r,power,aim,emit,log)){
        brakeAt=random()<[.12,.35,.75][skill] ?
          r.tick+Math.round(r.airtime*(.962-random()*[.19,.09,.036][skill])):Infinity;
      }
    };
  }
  return {VERSION,HZ,LIMIT,FINISH,HOLD,MAX_INPUTS,reward,padRadius,legs,hazards,stars,runner,ended,
    result,compare,gesture,linkTarget,shot,launch,arc,preview,brakePreview,comboReward,gripping,inGreen,input,fire,advance,replay,validInputs,robot};
}
if(typeof module!=='undefined')module.exports=createRaceCore;
