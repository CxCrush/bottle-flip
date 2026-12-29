// Both the game and Pages replay these inputs. Positions are in a 430-unit
// arena, heights above the landing surface, time in active 10 ms ticks.
function createSoloCore() {
  const VERSION=1, HZ=100, TAU=2*Math.PI, FROM=77, ICE=2, SPRING=3, GATE=4, CAP=5, RUSH=-1;
  const GREEN=40/360, GOLD=19/360;
  const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
  const int=(x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max;
  const count=m=>(m&1)+((m>>1)&1)+((m>>2)&1);
  const levels=[
    {name:'月球基地',goals:['翻转立住','摘星','转满 4 圈'],hint:'低重力让飞行更久。上划出手，白点进绿区时轻点刹车。',tip:'让瓶身碰到空中的星星。拉长上划可以增加圈数，向右斜划能飞得更远。'},
    {name:'暴风天台',goals:['飞越楼顶','逆风立住','命中金垫'],hint:'看风向出手，逆风时向右多划一点',tip:'风力随时间变化，出手时的风会持续推着瓶子。风标向左且显示「逆风」时起跳可以拿逆风星。'},
    {name:'冰雪世界',goals:['冰面立住','滑过 5 格','停入金垫'],hint:'先空中刹车，落冰后再点一下止滑',tip:'落冰后还会滑行。蓝色刻度从落点开始，滑过五格就能拿距离星。轻点或按空格止滑，试着停入金垫。'},
    {name:'弹簧工厂',goals:['反弹立住','再转 2 圈','命中金垫'],hint:'先落在弹簧上，弹起后可以再刹一次',tip:'蓝色弹簧会把瓶子弹向右边。越靠近中心，弹得越高。第二段单独计算圈数，手指轻点重新锁转。'},
    {name:'精密实验室',goals:['穿窗立住','穿过靶心','倒立落地'],hint:'看虚线调高度，整个瓶身都要穿过光窗',tip:'白色准星是窗口中心。瓶身擦到上下激光会失败。让瓶子横着过窗，或早点锁转后穿过。'},
    {name:'极限之巅',goals:['瓶盖倒立','命中金垫','转满 4.5 圈'],hint:'预判移动台，白点进底部金区时轻点倒立',tip:'只有倒立才能过关。落地时平台会停住，以首次接触的位置判定。虚线末端的光环预告平台位置。'}
  ];
  const gear=[
    {height:136,radius:26,rate:1,mult:1},{height:152,radius:26,rate:1.075,mult:1.2},
    {height:108,radius:25,rate:1.045,mult:1.15},{height:148,radius:21.5,rate:1.13,mult:1.5}
  ];
  const star={x:208,y:252,r:17}, gate={x:215,y:227,half:84,center:16};
  const spring={x:203,half:42};
  const windAt=t=>Math.round(94*Math.sin(t*.016+.35));
  const isHeadwind=t=>windAt(t)<=-32;
  function platform(level,t) {
    let x=282, half=122, pad=30;
    switch(level) {
      case 0: x=266;half=144;break;
      case 1: x=286;half=105;pad=26;break;
      case ICE: x=307;half=104;pad=24;break;
      case SPRING: x=333;half=78;pad=23;break;
      case GATE: x=328;half=82;pad=26;break;
      case CAP: x=280+55*Math.sin(t*.019);half=71;pad=24;break;
      case RUSH:return survivalPlatform(t);
    }
    return {x,half,pad,left:x-half,right:x+half};
  }
  function gesture(dx,up,size) {
    const span=clamp(size*.51,118,215);
    if(up<Math.max(11,span*.07))return null;
    const angle=Math.sign(dx)*Math.max(0,Math.abs(dx)-span*.035)/Math.max(span*.43,up*.73);
    return [clamp(Math.round(up/span*100),7,100),clamp(Math.round(angle*100),-100,100)||0];
  }
  // Input tuple [release, power, direction, vessel, fill %, first brake,
  // rebound brake, ice brake]. All brakes are relative to release.
  // Version 1 rows remain playable. An optional ninth field encodes
  // deliberately selected extra turns, never points or a landing result.
  const boosts=[0,4,8,12,16];
  const command=(at,power,aim,vessel,fill,extra=0)=>[at,power,aim,vessel,fill,-1,-1,-1,...(extra?[extra]:[])];
  const validRow=row=>Array.isArray(row)&&(row.length===8||(row.length===9&&boosts.includes(row[8])))&&int(row[0],0,8640000)&&
    int(row[1],7,100)&&int(row[2],-100,100)&&int(row[3],0,gear.length-1)&&int(row[4],10,80)&&
    row.slice(5,8).every(v=>int(v,-1,650));
  function launch(level,row) {
    const [at,power,aim,index,fill]=row;
    const v=gear[index],moon=level===0;
    const half=v.height*.4, radius=v.radius*.8;
    const peak=(moon?64:49)+power*(moon?2.51:2.37);
    const g=moon?610:1120;
    const travel=Math.round(HZ*Math.sqrt(8*peak/g));
    const extra=row[8]||0;
    const duration=travel+16*extra;
    const time=travel/HZ;
    const vx=(116+.62*power+1.14*aim)*(moon ? .8 : 1);
    const wind=level===1?windAt(at):0;
    const x=FROM+vx*time+wind*time*time*.5;
    const offset=Math.abs(fill-35)/45;
    const normal=(1.10+.027*power+Math.abs(aim)*.002)*v.rate*(1+(35-fill)*.005);
    const rate=extra?(normal*travel+extra*HZ)/duration:normal;
    const s={level,at,fill,half,radius,rate,mult:v.mult,offset,vx,wind,peak,duration,travel,extra,x,last:x,land:duration,bounce:false};
    if(level===SPRING && Math.abs(x-spring.x)<=spring.half) {
      const center=1-Math.abs(x-spring.x)/spring.half;
      s.bounce=true;
      s.rise=122+72*center;
      s.land+=Math.round(HZ*Math.sqrt(8*s.rise/g));
      s.last=x+(102+vx*.112)*(s.land-duration)/HZ;
      s.spin=2.48+.68*center;
    }
    if(level===ICE) {
      s.slideTicks=Math.round(54+Math.abs(vx)*.16);
      s.glide=Math.max(0,vx)*(.9+(35-fill)*.003);
    }
    s.deck=platform(level,at+s.land);
    return s;
  }
  function windowAt(turns) {
    const n=Math.round(turns*2)/2;
    if(n<.5)return '';
    const cap=n%1!==0;
    return Math.abs(n-turns)<=(cap?GOLD:GREEN)?(cap?'cap':'upright'):'';
  }
  function rotation(s,t,row,first=false) {
    const second=!first && s.bounce && t>=s.duration;
    const stop=second?row[6]:row[5],braked=stop>=0&&t>=stop;
    const age=(braked?stop:t)-(second?s.duration:0);
    const delta=(second?s.spin:s.rate)*age/HZ;
    let n=delta;
    // The spring preserves the angle on impact, then applies a fresh impulse.
    if(second)n+=rotation(s,s.duration,row,true).angle;
    const hot=windowAt(n);
    return {angle:braked&&hot?Math.round(n*2)/2:n,braked,hot,delta};
  }

  function arc(s,t) {
    if(s.bounce && t>=s.duration){
      const u=clamp((t-s.duration)/(s.land-s.duration),0,1);
      return {x:s.x+(s.last-s.x)*u,y:s.half+4*s.rise*u*(1-u)};
    }
    const u=clamp(t/s.duration,0,1),seconds=u*s.travel/HZ;
    return {x:FROM+s.vx*seconds+s.wind*seconds*seconds*.5,y:s.half+4*s.peak*u*(1-u)};
  }
  function drift(s,t,row) {
    if(s.level!==ICE || t<s.land)return 0;
    const u=clamp((Math.min(t,row[7]<0?t:row[7])-s.land)/s.slideTicks,0,1);
    return s.glide*s.slideTicks/HZ*(u-u*u/2);
  }
  function pose(s,t,row) {
    const pt=arc(s,t);
    return {x:pt.x+drift(s,t,row),y:pt.y,...rotation(s,Math.min(t,s.land),row)};
  }
  // The spinning silhouette is a capsule, tested against the star or each
  // laser tip. Nearby segments only, to keep replays cheap on the Worker.
  function crossing(s,row) {
    const moon=s.level===0;
    if(!moon&&s.level!==GATE)return -1;
    const tx=moon?star.x:gate.x, segment=s.half-s.radius;
    for(let i=1;i<s.land;i++){
      const p=arc(s,i);
      if(Math.abs(p.x-tx)>s.half+star.r)continue;
      const a=rotation(s,i,row).angle*TAU,cs=Math.cos(a),sn=Math.sin(a);
      const dx=tx-p.x;
      if(moon){
        const dy=star.y-p.y,along=clamp(dx*sn+dy*cs,-segment,segment);
        if((dx-along*sn)**2+(dy-along*cs)**2<=(s.radius+star.r)**2)return i;
      } else {
        const d=s.radius+3;
        if(Math.abs(dx)>Math.abs(sn)*segment+d)continue;
        for(const sign of [-1,1]){
          const dy=gate.y+sign*gate.half-p.y;
          const along=clamp(dx*sn+dy*cs,-segment,segment);
          if((dx-along*sn)**2+(dy-along*cs)**2<=d*d)return i;
          // Detect a length of the bottle intersecting the vertical beam.
          const end=segment*sign*Math.sign(cs);
          if(sign*(end*cs-dy)>=0 && Math.abs(end*sn-dx)<=d)return i;
          if(Math.abs(sn)>.0001) {
            const mid=clamp(dx/sn,-segment,segment);
            if(sign*(mid*cs-dy)>=0 && Math.abs(mid*sn-dx)<=d)return i;
          }
        }
      }
    }
    return -1;
  }
  const on=(s,x)=>Math.abs(x-s.deck.x)<=s.deck.half-3;
  function evaluate(s,row) {
    const rot=rotation(s,s.land,row),level=s.level;
    const n=Math.round(rot.angle*2)/2, cap=n%1!==0;
    const error=Math.abs(n-rot.angle);
    const stable=n>=.5 && error<=(cap ? .030 : .061)*(1-.45*s.offset);
    let end=s.land,why='',event=crossing(s,row);
    if(level===GATE && event>=0){end=event;why='碰到激光了'}
    else if(level===SPRING && !s.bounce)why=s.x<spring.x?'没够到弹簧':'越过弹簧了';
    else if(!on(s,s.last))why=s.last<s.deck.x?'差一点才够到':'飞过平台了';
    else if(!stable)why=n<.5?'再多转一点':rot.braked?'没锁准，等白点进色环':'没站稳，试试空中刹车';
    else if(level===CAP&&!cap)why='这关要用瓶盖倒立';
    else if(level===ICE)end=row[7]>=0?row[7]:s.land+s.slideTicks;
    if(level===ICE && !why && !on(s,s.x+drift(s,end,row))) {
      why='滑出冰面了，落冰后轻点止滑';
      while(end>s.land&&!on(s,s.x+drift(s,end-1,row)))end--;
    }
    const slide=drift(s,end,row),x=s.last+slide;
    const safe=!why, distance=Math.abs(x-s.deck.x), pad=distance<=s.deck.pad;
    const turns=safe?n:0, natural=row[5]<0&&row[6]<0;
    const late=rot.braked && s.land-(s.bounce?row[6]:row[5])<=20;
    let mask=0;
    if(safe && level!==RUSH){
      const goals=[
        [event>=0,turns>=4],
        [isHeadwind(s.at),pad],
        [slide>=50,pad],
        [rot.delta>=1.95,pad],
        [Math.abs(arc(s,(gate.x-FROM)/s.vx*HZ*s.duration/s.travel).y-gate.y)<=gate.center,cap],
        [pad,turns>=4.5]
      ][level];
      mask=1+(goals[0]?2:0)+(goals[1]?4:0);
    }
    const precision=Math.max(0,600-Math.round(12*distance));
    const base=100+100*turns*(turns+1)+precision;
    const points=safe?Math.round(base*s.mult*(cap?2:1)*(pad?1.5:1)*(natural?1.5:late?1.25:1)):0;
    return {end,why,safe,mask,points,turns,cap,pad,natural,late,slide,x,event};
  }
  function advice(s,r,row){
    if(r.safe)return {};
    const hints={
      '碰到激光了':'调整上划幅度，让虚线穿过光窗中心',
      '差一点才够到':'差一点 · 下次稍微向右划',
      '飞过平台了':'飞太远 · 下次稍微向左收',
      '没够到弹簧':'稍向右划，让虚线落在蓝色弹簧上',
      '越过弹簧了':'缩短上划，让虚线落在蓝色弹簧上',
      '滑出冰面了，落冰后轻点止滑':'落冰后再点一下，提前止滑',
      '这关要用瓶盖倒立':'等白点进金区，轻点锁定倒立'
    };
    if(hints[r.why])return {error:r.why.includes('平台')||r.why.includes('够到')?'distance':'obstacle',hint:hints[r.why]};
    if(!row.slice(5,7).some(n=>n>0)&&r.why==='再多转一点')return {error:'short'};
    return {};
  }
  function legal(s,row) {
    const [, , , , ,a,b,i]=row;
    return (a===-1||int(a,1,s.duration-1))&&
      (b===-1||(s.bounce&&int(b,s.duration+1,s.land-1)))&&
      (i===-1||(s.level===ICE&&int(i,s.land,s.land+s.slideTicks-1)));
  }
  function trial(level,row) {
    if(!int(level,0,levels.length-1)||!validRow(row))return null;
    const s=launch(level,row);
    return legal(s,row)?evaluate(s,row):null;
  }
  // Keep a best shot plus, at most, one different proof per optional star.
  function improveStage(saved,row,result) {
    if(!result?.safe)return null;
    const mask=(saved?.mask||0)|result.mask;
    const high=result.points>(saved?.points||0);
    if(!high&&saved.mask===mask)return null;
    const proofs=high?[row]:[saved.proofs[0]];
    let seen=high?result.mask:saved.proofMasks[0];
    const proofMasks=[seen];
    if(!high && (result.mask&~seen)){proofs.push(row);proofMasks.push(result.mask);seen|=result.mask}
    for(let i=0;i<(saved?.proofs.length||0);i++) {
      const old=saved.proofMasks[i];
      if(old&~seen){proofs.push(saved.proofs[i]);proofMasks.push(old);seen|=old}
    }
    return {mask,points:high?result.points:saved.points,proofs,proofMasks};
  }
  function tally(stages) {
    return {value:stages.reduce((n,s)=>n+count(s.mask),0),points:stages.reduce((n,s)=>n+s.points,0),clears:stages.length,chain:0};
  }
  // A second tab may have unlocked a different optional goal. Replaying
  // into a copy also lets a failed validation leave the old stages intact.
  function campaign(proofs,previous=[]) {
    if(!Array.isArray(proofs)||!int(proofs.length,1,levels.length))return null;
    const stages=previous.slice();
    for(const [level,rows] of proofs.entries()) {
      if(!Array.isArray(rows)||!int(rows.length,1,3))return null;
      let stage=stages[level];
      for(const row of rows){
        const r=trial(level,row);
        if(!r?.safe)return null;
        stage=improveStage(stage,row,r)||stage;
      }
      stages[level]=stage;
    }
    return {stages,record:tally(stages)};
  }

  // Survival time is the initial bank plus time actually earned. Pausing,
  // waiting between throws or watching a celebration never adds to it.
  const INITIAL=1500, FEVER=3, MAX_ROWS=300;
  const heat=t=>clamp((t-800)/4800,0,1)**.8;
  function survivalPlatform(t) {
    const h=heat(t);
    const half=128-87*h;
    const x=268+Math.sin(t*.012+t*t*.0000016)*79*h;
    return {x,half,pad:29-13*h,left:x-half,right:x+half};
  }
  function survival() {
    return {deadline:INITIAL,readyAt:0,points:0,streak:0,chain:0,sticks:0,attempts:0};
  }
  function scoreRun(state,s,row) {
    const r=evaluate(s,row);
    const streak=r.safe?state.streak+1:0;
    const fever=streak>=FEVER;
    const readyAt=s.at+r.end;
    // Heat makes the last seconds hard to win indefinitely, even for a
    // perfect player. All grants are tenths of a second, never below 0.5s.
    // A charged turn takes 160 ms longer and grants at most that much
    // extra time. The high-risk boost is a score play, not free survival.
    const base=.7+.48*r.turns-.32*Math.min(r.turns,s.extra)+(r.pad ? .6 : 0)+(r.cap ? .9 : 0);
    const factor=clamp(1-Math.max(0,readyAt-1800)/8200,.10,1);
    // Large early streaks shouldn't buy a minute of idle play. The extra
    // discount disappears as soon as the reserve drops back to 20 seconds.
    const reserve=clamp(1-Math.max(0,state.deadline-readyAt-2000)/1200,.1,1);
    const added=r.safe?Math.max(5,Math.round(base*factor*reserve*10))*10:0;
    const gain=fever?r.points*2:r.points;
    const after={deadline:state.deadline+added,readyAt,points:state.points+gain,
      streak,chain:Math.max(streak,state.chain),sticks:state.sticks+(r.safe?1:0),attempts:state.attempts+1};
    return {...r,added,fever,gain,after};
  }
  function record(state) {
    return state.sticks?{value:state.deadline,points:state.points,clears:state.sticks,chain:state.chain}:null;
  }
  function replay(rows) {
    if(!Array.isArray(rows)||!int(rows.length,1,MAX_ROWS))return null;
    let state=survival();
    for(const row of rows) {
      if(!validRow(row)||row[0]<state.readyAt||row[0]>=state.deadline||
          (!state.attempts&&row[0]!==0))return null;
      const s=launch(RUSH,row);
      if(!legal(s,row))return null;
      state=scoreRun(state,s,row).after;
    }
    return record(state);
  }
  // A negative result means a ranks higher. Earliest achieved is the
  // final (database) tie break, not another personal improvement.
  const compare=(a,b)=>b.value-a.value||b.points-a.points;
  const dayAt=ms=>Math.floor((ms+8*3600000)/86400000);
  // Stable UTC+8 rotation. A daily run uses one vessel, one fill and the
  // same initial arena phase on all three throws on every device.
  function daily(day) {
    const [level,vessel,fill,phase]=[
      [0,0,35,0],[1,2,30,200],[2,1,42,0],[3,0,35,0],
      [0,3,38,0],[4,2,35,0],[5,0,35,0]
    ][(day+3)%7];
    return {day,level,vessel,fill,phase};
  }
  function dailyRecord(day,rows) {
    if(!int(day,1,1e6)||!Array.isArray(rows)||rows.length!==3)return null;
    const {level,vessel,fill,phase}=daily(day);
    const r={value:0,points:0,clears:0,chain:0};
    for(const row of rows) {
      const result=trial(level,row);
      if(!result||row[0]!==phase||row[3]!==vessel||row[4]!==fill)return null;
      if(result.safe){
        r.clears++;
        r.points+=result.points;
        r.value=Math.max(r.value,result.points);
        r.chain=Math.max(r.chain,Math.round(result.turns*2));
      }
    }
    return r.clears?r:null;
  }
  return {VERSION,HZ,FROM,ICE,SPRING,GATE,CAP,RUSH,GREEN,GOLD,TAU,INITIAL,FEVER,MAX_ROWS,
    boosts,dayAt,daily,dailyRecord,validRow,
    clamp,count,levels,gear,star,gate,spring,windAt,isHeadwind,platform,gesture,command,
    launch,windowAt,rotation,arc,drift,pose,crossing,evaluate,advice,trial,improveStage,tally,campaign,
    heat,survival,scoreRun,record,replay,compare};
}
if(typeof module!=='undefined')module.exports=createSoloCore;
