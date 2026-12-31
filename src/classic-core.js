// Shared by the browser, the WeChat build and the headless throw tests.
const CLASSIC_RULES={
  START_HEARTS:3,MAX_HEARTS:6,HEART_THRESHOLD:30000,REBIRTH_THRESHOLD:20000,CLUTCH_SECONDS:.2,
  DOUBLE_HEARTS:100000,TRIPLE_HEARTS:200000,FULL_HEARTS:300000
};
function classicVessels(){
    const VESSELS = [
      {
        id: 'mineral', name: '矿泉水', badge: '×1.0', mult: 1.0,
        H: 136, rBase: 26, rWaist: 21, rShoulder: 24, rCap: 13, mShell: 0.22,
        liquidColor: 'rgba(56, 189, 248, 0.74)', liquidTop: '#7dd3fc', capColor: '#0284c7', labelColor: '#0ea5e9', labelText: 'AQUA'
      },
      {
        id: 'icetea', name: '冰红茶', badge: '×1.2', mult: 1.2,
        H: 152, rBase: 26, rWaist: 24, rShoulder: 25, rCap: 13.5, mShell: 0.26,
        liquidColor: 'rgba(180, 83, 9, 0.80)', liquidTop: '#fbbf24', capColor: '#dc2626', labelColor: '#eab308', labelText: 'ICE TEA'
      },
      {
        id: 'can', name: '易拉罐', badge: '×1.15', mult: 1.15,
        H: 108, rBase: 25, rWaist: 26, rShoulder: 25, rCap: 21, mShell: 0.18, isCan: true,
        liquidColor: 'rgba(220, 38, 38, 0.76)', liquidTop: '#fca5a5', capColor: '#cbd5e1', labelColor: '#ef4444', labelText: 'COLA'
      },
      {
        id: 'flask', name: '保温杯', badge: '×1.5', mult: 1.5,
        H: 148, rBase: 21.5, rWaist: 21.5, rShoulder: 21.5, rCap: 14, mShell: 0.30, isFlask: true,
        liquidColor: 'rgba(16, 185, 129, 0.74)', liquidTop: '#6ee7b7', capColor: '#334155', labelColor: '#10b981', labelText: 'PRO'
      }
    ];

  return VESSELS;
}
function createClassicCore({bottle,world,gear,course,onBounce=()=>{},onSlide=()=>{},onTurn=()=>{},onImpact=()=>{},impactSound=()=>{},resolveAttempt,completeThrow=()=>{}}) {
    const GRAVITY=1420,TAU=2*Math.PI,STEP=1/120,SUBSTEPS=4;
    const GREEN_ARC=40,GOLD_ARC=19,ASSIST_ARC=60;
    let carry=0;
    function getMassProps() {
      const {v,fill:fillLevel}=gear();
      const mWater = fillLevel * 1.25;
      const totalM = v.mShell + mWater;
      const shellCom = v.H * 0.48;
      const minW = v.H * Math.max(0.11, fillLevel * 0.40);
      const maxW = v.H * (1 - Math.max(0.12, fillLevel * 0.35));
      const waterCom = minW + bottle.waterPos * (maxW - minW);
      const comH = (v.mShell * shellCom + mWater * waterCom) / totalM;

      const iShell = v.mShell * (v.H * v.H * 0.09) + v.mShell * Math.pow(shellCom - comH, 2);
      const iWater = mWater * (v.rBase * v.rBase * 0.35 + Math.pow(v.H * fillLevel * 0.22, 2)) + mWater * Math.pow(waterCom - comH, 2);
      return { totalM, mWater, comH, I: iShell + iWater };
    }

    function getHullVertices(comH) {
      const {v}=gear();
      const yBase = comH;
      const yHip = comH - v.H * 0.68;
      const yNeck = comH - v.H * 0.88;
      const yCap = comH - v.H;
      const local = [
        [-v.rBase, yBase], [ v.rBase, yBase], [ v.rShoulder, yHip], [ v.rCap + 2, yNeck],
        [ v.rCap, yCap], [-v.rCap, yCap], [-v.rCap - 2, yNeck], [-v.rShoulder, yHip]
      ];
      const c = Math.cos(bottle.angle);
      const s = Math.sin(bottle.angle);
      return local.map(([lx, ly]) => {
        const rx = lx * c - ly * s;
        const ry = lx * s + ly * c;
        return { rx, ry, wx: bottle.x + rx, wy: bottle.y + ry };
      });
    }

    function getOrientationErrors() {
      const twoPi = Math.PI * 2;
      const norm = ((bottle.angle % twoPi) + twoPi) % twoPi;
      const upDeg = Math.min(norm, twoPi - norm) * (180 / Math.PI);
      const capDeg = Math.abs(norm - Math.PI) * (180 / Math.PI);
      return { upDeg, capDeg };
    }

    function calcRotationBaseScore(flips) {
      const n = Math.max(1, Math.floor(flips));
      const table = [0, 100, 300, 800, 1800, 3600, 6000];
      if (n < table.length) return table[n];
      return 6000 + (n - 6) * 3000;
    }


    // Use the end resting on the table. A single point of contact counts.
    // Aim may supply the predicted center of a moving coaster.
    function footprint(x, target, cap=false, center=target.coasterX){
      const {v}=gear();
      const radius=cap?v.rCap:v.rBase;
      return {
        radius,
        onPad:Math.abs(x-center)<=target.coasterHalfW+radius+1e-9,
        out:x-radius<world.deskLeft||x+radius>world.deskRight
      };
    }
    function slidingOnPad(target){
      return bottle.state==='sliding'&&footprint(bottle.x,target,bottle.slideCap).onPad;
    }
    function scoreLanding(landing){
      const {success,cap=false,streak=0}=landing;
      const {v}=gear();
      const raw=Math.abs(bottle.airSpin)/TAU;
      const short=success?!cap&&raw<.62:!bottle.braked&&raw<.45&&bottle.y<=world.tableY+40;
      const stuck=!!success&&!short;
      const turns=cap?Math.max(.5,Math.round(raw*2)/2):Math.round(raw);
      const perfect=stuck&&!cap&&bottle.locked==='upright';
      const clutch=perfect&&bottle.firstImpactDone&&bottle.brakeAge<=CLASSIC_RULES.CLUTCH_SECONDS+1e-9;
      const onPad=stuck&&footprint(bottle.x,landing,cap).onPad;
      const flips=Math.max(1,Math.ceil(turns)),tags=[];
      const basePoints=stuck?Math.round(calcRotationBaseScore(flips)*v.mult):0;
      const precise=stuck&&bottle.locked===(cap?'cap':'upright');
      const chased=!!bottle.chased;
      const chaseWin=precise&&chased&&bottle.chaseHit;
      const pickup=stuck?bottle.pickup:'';
      let points=0;
      if(stuck){
        let base=calcRotationBaseScore(flips)*v.mult;
        if(v.mult>1)tags.push(v.name+'×'+v.mult);
        if(!bottle.braked){base*=1.5;tags.push('自然×1.5')}
        else if(perfect){base*=1.2;tags.push('完美×1.2')}
        else if(!cap)tags.push('普通×1.0');
        if(clutch){base*=1.5;tags.push('绝杀+50%')}
        if(cap){base*=3;tags.push('倒立×3')}
        if(onPad){base*=1.5;tags.push('杯垫×1.5')}
        if(bottle.maxWobbleDeg>=16){base*=1.4;tags.push('极限+40%')}
        else if(bottle.maxWobbleDeg<=3.8){base*=1.3;tags.push('秒稳+30%')}
        if(streak>0){
          base*=Math.min(3.5,1+streak*.3);
          tags.push((streak+1)+' 连立');
        }
        if(chaseWin){
          const bonus=[0,20,40,65][bottle.chaseTier];
          base*=1+bonus/100;tags.push('追旋+'+bonus+'%');
        }
        if(bottle.fire){base*=1.25;tags.push('火焰+25%')}
        if(pickup==='star'){base*=1.2;tags.push('星星+20%')}
        if(pickup==='diamond'){base+=3000;tags.push('钻石+3000')}
        points=Math.min(4800000,Math.round(base));
      }
      return {points,basePoints,precise,firstLock:bottle.firstLock,chased,chaseWin,pickup,clutch,perfect,flips,stuck,short,turns,tags,onPad,cap};
    }
    // Return the actual recovery. Only the highest tier applies to a landing.
    function heartReward(points,hearts,extra=0){
      const {HEART_THRESHOLD,REBIRTH_THRESHOLD,MAX_HEARTS,DOUBLE_HEARTS,TRIPLE_HEARTS,FULL_HEARTS}=CLASSIC_RULES;
      if(!Number.isFinite(points)||!Number.isInteger(hearts)||hearts<=0||hearts>=MAX_HEARTS)return null;
      const rebirth=hearts===1,full=points>=FULL_HEARTS||extra>=MAX_HEARTS;
      const tier=full?MAX_HEARTS:points>=TRIPLE_HEARTS?3:points>=DOUBLE_HEARTS?2:
        points>(rebirth?REBIRTH_THRESHOLD:HEART_THRESHOLD)?1:0;
      const gain=Math.min(tier+extra,MAX_HEARTS-hearts);
      if(!gain)return null;
      const title=rebirth?(full?'绝境重生 · 满心':'绝境重生'):full?'一投满心':extra?'通关补给':'高分续命';
      return {gain,rebirth,full,title};
    }
    function reset(){
      bottle.vx = 0; bottle.vy = 0; bottle.angle = 0; bottle.omega = 0;
      bottle.waterPos = 0; bottle.waterVel = 0; bottle.surfaceTilt = 0; bottle.surfaceVel = 0;
      bottle.state = 'ready'; bottle.airSpin = 0; bottle.announcedTurns = 0;
      bottle.passedApex = false; bottle.firstImpactDone = false;
      bottle.postImpactTimer = 0; bottle.stillTimer = 0; bottle.sideTimer = 0;
      bottle.maxWobbleDeg = 0; bottle.trail = [];
      bottle.braked = false;
      bottle.locked = '';
      bottle.brakeAge = 0;
      bottle.lateLock = false;

      bottle.x=world.launchX;
      bottle.y=world.tableY-getMassProps().comH;
      bottle.ax=0;bottle.bounced=false;bottle.firstTurns=0;
      bottle.slid=false;bottle.stopped=false;bottle.slideTime=0;
      bottle.anchored=false;
      Object.assign(bottle,{movieTick:0,firstLock:'',chased:false,chaseHit:false,chaseTier:0,chaseGoal:0,
        pickupTarget:null,pickup:'',fire:false});
      bottle.gravity=GRAVITY;bottle.airTime=0;bottle.duration=0;
      carry=0;
    }
    function vector(power,aim,extra=0){
      // Decouple direction from power. Spin stretches time along the
      // same arc, so height, aim and release are independently trainable.
      if(course&&!course.canBoost(extra))extra=0;
      const p=power/100;
      const speed=480+p*690;
      const normalTime=2*speed/GRAVITY;
      const duration=normalTime+.16*extra;
      const ratio=normalTime/duration;
      const omega=(7.7+19.5*p+(0.35-gear().fill)*3.0)*ratio+extra*TAU/duration;
      const vx=Math.max(-35,Math.min(370,140+73*p+1.62*aim))*world.horizScale*ratio;
      const cfg={footprint,step:STEP,substep:STEP/SUBSTEPS,lift:8,
        vx,vyUp:speed*ratio,omega,gravity:GRAVITY*ratio*ratio,duration,estTurns:omega*duration/TAU,power,aim,extra};
      return course?course.adjust(cfg):cfg;
    }
    function launch(cfg){
      if(course&&(!course.canBoost(cfg.extra)||!course.launch()))return false;
      reset();
      Object.assign(bottle,{state:'air',vx:cfg.vx,vy:-cfg.vyUp,omega:cfg.omega,
        surfaceVel:cfg.omega*.35,gravity:cfg.gravity,duration:cfg.duration});
      bottle.ax=cfg.ax||0;bottle.y-=cfg.lift;
      return true;
    }
    // Only release an upright lock while there is enough time for another
    // deliberate brake. A late swipe leaves the existing lock intact.
    function maxChase(){
      if(bottle.state!=='air'||!bottle.braked||bottle.locked!=='upright'||bottle.chased||
          bottle.firstImpactDone||(course?.stage()?.spring&&!bottle.bounced))return 0;
      const d=world.tableY-bottle.y-gear().v.H*.75;
      const v=bottle.vy,g=bottle.gravity;
      const time=(Math.sqrt(Math.max(0,v*v+2*g*d))-v)/g;
      return time>=.79?3:time>=.62?2:time>=.46?1:0;
    }
    function chase(tier){
      if(!Number.isInteger(tier)||tier<1||tier>3||tier>maxChase())return false;
      bottle.chased=true;bottle.chaseTier=tier;
      bottle.chaseGoal=bottle.angle/TAU+tier*.5;
      bottle.omega=tier*.5*TAU/[0,.33,.47,.60][tier];
      bottle.braked=false;bottle.locked='';bottle.lateLock=false;bottle.brakeAge=0;
      return true;
    }
    function windowAt(angle=bottle.angle) {
      const n=angle/TAU;
      if(n<.38||(bottle.chased&&n<bottle.chaseGoal-bottle.chaseTier*.5+.38))return '';
      const d=Math.abs(n-Math.round(n))*360;
      return d<=GREEN_ARC?'upright':180-d<=GOLD_ARC?'cap':'';
    }
    function brake(){
      if (bottle.state!=='air'||bottle.firstImpactDone||bottle.braked)return null;
      const timing=windowAt(),raw=bottle.angle/TAU;
      bottle.braked=true;
      if(timing){
        bottle.angle=Math.round(bottle.angle/Math.PI)*Math.PI;
        bottle.airSpin=bottle.firstTurns*TAU+bottle.angle;
        if(bottle.chased)bottle.chaseHit=Math.abs(bottle.angle/TAU-bottle.chaseGoal)<.001;
      }else if(!bottle.chased && raw>.5 && getOrientationErrors().upDeg<=ASSIST_ARC){
        const upright=Math.round(raw)*TAU;
        bottle.angle+=(upright-bottle.angle)*.5;
      }
      bottle.omega=0;
      bottle.surfaceVel+=2.5;
      bottle.locked=timing;
      return {timing,raw};
    }
    function settleSuccess(cap){
      if(course?.stage()?.ice&&!bottle.slid){
        bottle.state='sliding';bottle.slid=true;bottle.slideCap=cap;
        bottle.angle=cap?Math.PI:0;
        bottle.vx=144*course.scale();bottle.vy=bottle.omega=0;
        onSlide();return;
      }
      resolveAttempt(true,'',cap);
    }
    function stopSlide(manual=true){
      if(bottle.state!=='sliding')return false;
      bottle.stopped=manual;bottle.vx=0;
      settleSuccess(bottle.slideCap);
      return true;
    }
    function slide(dt){
      bottle.slideTime+=dt;
      bottle.x+=bottle.vx*dt;
      bottle.vx=Math.max(0,bottle.vx-114*course.scale()*dt);
      const v=gear().v,com=getMassProps().comH;
      bottle.y=world.tableY-(bottle.slideCap?v.H-com:com);
      if(bottle.x+(bottle.slideCap?v.rCap:v.rBase)>world.deskRight){
        resolveAttempt(false,'滑出冰面啦');return;
      }
      if(!bottle.vx)stopSlide(false);
    }
    function settleLocked(dt){
      bottle.postImpactTimer+=dt;
      const t=Math.min(1,bottle.postImpactTimer/.20);
      const cap=bottle.locked==='cap';
      bottle.waterPos=cap?1:0;
      const com=getMassProps().comH;
      bottle.y=world.tableY-(cap?gear().v.H-com:com)-Math.sin(t*Math.PI)*4*(1-t);
      if(t>=1)settleSuccess(cap);
    }
    function step(dt){
      // Fixed 120 Hz updates keep throws repeatable across refresh rates.
      carry+=Math.min(.1,Math.max(0,dt));
      while(carry>=STEP-1e-10){
        carry-=STEP;
        integrate(STEP);
      }
    }
    function integrate(dt) {
      const {v:currentVessel,fill:fillLevel}=gear();
      if (bottle.state === 'finished') return;
      if(bottle.state==='air'||bottle.state==='settling'||bottle.state==='sliding')bottle.movieTick++;
      if(course)course.step(dt);
      if(bottle.state==='sliding'){slide(dt);return}
      const waveTarget = Math.max(-0.45, Math.min(0.45, -bottle.omega * 0.03 - bottle.vx * 0.0008));
      bottle.surfaceVel += ((waveTarget - bottle.surfaceTilt) * 65 - bottle.surfaceVel * 5.5) * dt;
      bottle.surfaceTilt += bottle.surfaceVel * dt;

      if (bottle.state === 'ready') {
        bottle.y = world.tableY - getMassProps().comH;
        return;
      }

      if (bottle.state === 'celebrating') {
        bottle.resetTimer -= dt;
        if (bottle.resetTimer <= 0) {
          completeThrow();
        }
        return;
      }

      if(bottle.anchored){settleLocked(dt);return}
      const sweetSpot = Math.max(0, Math.sin(Math.pow(Math.min(1, fillLevel / 0.88), 0.75) * Math.PI));
      const h = dt / SUBSTEPS;

      for (let s = 0; s < SUBSTEPS; s++) {
        const p0 = getMassProps();
        const L = p0.I * bottle.omega;

        const gravAlong = (-GRAVITY * Math.cos(bottle.angle)) / currentVessel.H;
        const centrif = (bottle.omega * bottle.omega) * (bottle.waterPos - 0.32) * 0.18;
        bottle.waterVel += (gravAlong * 1.1 + centrif - bottle.waterVel * 9.0) * h;
        bottle.waterPos += bottle.waterVel * h;
        if (bottle.waterPos < 0) { bottle.waterPos = 0; bottle.waterVel *= -0.12; }
        if (bottle.waterPos > 1) { bottle.waterPos = 1; bottle.waterVel *= -0.12; }

        const p = getMassProps();
        if (!bottle.firstImpactDone&&!bottle.chased) bottle.omega = L / p.I;

        bottle.vy += bottle.gravity * h;
        if (bottle.vy > -30) bottle.passedApex = true;

        const oldX=bottle.x,oldY=bottle.y;
        if(!bottle.firstImpactDone)bottle.vx+=bottle.ax*h;
        bottle.x += bottle.vx * h;
        bottle.y += bottle.vy * h;
        if(course&&!bottle.firstImpactDone)course.cross(oldX,oldY);
        const item=bottle.pickupTarget;
        if(item&&!bottle.firstImpactDone&&!bottle.pickup&&
            Math.hypot(bottle.x-item.x,bottle.y-item.y)<=item.r)bottle.pickup=item.kind;
        bottle.angle += bottle.omega * h;

        if (!bottle.firstImpactDone) {
          bottle.airTime+=h;
          if (bottle.braked) bottle.brakeAge += h;
          bottle.airSpin += bottle.omega * h;
          const fullTurns = Math.floor((Math.abs(bottle.airSpin) + 0.08) / (Math.PI * 2));
          if (fullTurns > bottle.announcedTurns) {
            bottle.announcedTurns = fullTurns;
            onTurn(fullTurns);
          }
        }

        if (bottle.y > world.tableY + 170) {
          resolveAttempt(false, '飞出桌面啦！');
          return;
        }

        if (bottle.passedApex || bottle.firstImpactDone) {
          const verts = getHullVertices(p.comH);
          const contacts = verts.filter(v => v.wy >= world.tableY && v.wx >= world.deskLeft && v.wx <= world.deskRight && bottle.y < world.tableY + 35);

          if (contacts.length > 0) {
            const { upDeg, capDeg } = getOrientationErrors();

            if (!bottle.firstImpactDone) {
              const lock=bottle.locked;
              if(course?.rebound(p.comH)){bottle.firstLock=lock;onBounce();return}
              // Count simulation time up to the first touch, without the settling interval.
              // Interpolate the last substep so a frame boundary cannot cost a last-second save.
              if (bottle.locked === 'upright') {
                const travel = bottle.vy * h + p.comH - p0.comH;
                const overlap = bottle.y + p.comH - world.tableY;
                if (travel > 0) bottle.brakeAge -= h * Math.max(0, Math.min(1, overlap / travel));
              }
              bottle.firstImpactDone = true;
              bottle.state = 'settling';

              const impactSpeed = Math.abs(bottle.vy);
              onImpact(impactSpeed,upDeg < 38 || capDeg < 18);
              bottle.surfaceVel += 5.5;
              // A green/gold lock over a supported base should never turn
              // into a random tip during the impulse solver's contact jitter.
              const radius=bottle.locked==='cap'?currentVessel.rCap:currentVessel.rBase;
              if(bottle.locked && bottle.x-radius>=world.deskLeft && bottle.x+radius<=world.deskRight) {
                bottle.anchored=true;
                bottle.impactX=bottle.x;
                bottle.vy=bottle.vx=bottle.omega=0;
                settleLocked(0);
                return;
              }

              if (upDeg < 34) {
                bottle.waterPos *= (1 - 0.78 * sweetSpot);
                bottle.omega *= (0.20 + (1 - sweetSpot) * 0.45);
                bottle.vx *= 0.35;
              } else if (capDeg < 16 && !currentVessel.isCan) {
                bottle.waterPos = 1 - (1 - bottle.waterPos) * (1 - 0.70 * sweetSpot);
                bottle.omega *= (0.18 + (1 - sweetSpot) * 0.45);
                bottle.vx *= 0.30;
              }
            }

            if (upDeg < 40) bottle.maxWobbleDeg = Math.max(bottle.maxWobbleDeg, upDeg);

            let maxPen = 0;
            for (const ct of contacts) if (ct.wy - world.tableY > maxPen) maxPen = ct.wy - world.tableY;
            bottle.y -= maxPen;

            const rest = 0.22 * (1 - sweetSpot * 0.78);
            const mu = 0.68;

            for (const ct of contacts) {
              const vcy = bottle.vy + bottle.omega * ct.rx;
              if (vcy > 0) {
                if (vcy > 140) impactSound(vcy / 900, upDeg < 35);
                const denom = (1 / p.totalM) + (ct.rx * ct.rx) / p.I;
                const jn = ((1 + rest) * vcy) / (denom * contacts.length);
                bottle.vy -= jn / p.totalM;
                bottle.omega -= (ct.rx * jn) / p.I;

                const vcx2 = bottle.vx - bottle.omega * ct.ry;
                const denomT = (1 / p.totalM) + (ct.ry * ct.ry) / p.I;
                let jt = -vcx2 / (denomT * contacts.length);
                jt = Math.max(-mu * jn, Math.min(mu * jn, jt));
                bottle.vx += jt / p.totalM;
                bottle.omega -= (ct.ry * jt) / p.I;
              }
            }

            bottle.omega *= (1 - (1.8 + sweetSpot * 6.5) * h);
            bottle.vx *= (1 - 4.2 * h);
          }
        }
      }

      if (bottle.state === 'air') {
        bottle.trail.push({ x: bottle.x, y: bottle.y, angle: bottle.angle, alpha: 0.35 });
        if (bottle.trail.length > 18) bottle.trail.shift();
      }
      for (const tr of bottle.trail) tr.alpha *= 0.94;

      if (bottle.state === 'settling') {
        bottle.postImpactTimer += dt;
        const { upDeg, capDeg } = getOrientationErrors();
        const linSpd = Math.hypot(bottle.vx, bottle.vy);
        const angSpd = Math.abs(bottle.omega);

        if ((upDeg < 4.5 || capDeg < 4.5) && angSpd < 0.32 && linSpd < 22) {
          bottle.stillTimer += dt;
          if (bottle.stillTimer >= 0.25) {
            settleSuccess(capDeg < 4.5);
            return;
          }
        } else {
          bottle.stillTimer = 0;
        }

        if (upDeg > 66 && capDeg > 66 && angSpd < 2.2) {
          bottle.sideTimer += dt;
          if (bottle.sideTimer >= 0.23) {
            resolveAttempt(false, '啪嗒！倒了');
            return;
          }
        } else {
          bottle.sideTimer = 0;
        }

        if (bottle.postImpactTimer >= 2.5) {
          if (upDeg < 9) settleSuccess(false);
          else if (capDeg < 8) settleSuccess(true);
          else resolveAttempt(false, '没站稳！');
        }
      }
    }


    return {reset,launch,step,vector,brake,maxChase,chase,stopSlide,windowAt,getMassProps,getOrientationErrors,calcRotationBaseScore,scoreLanding,slidingOnPad,heartReward,GREEN_ARC,GOLD_ARC,ASSIST_ARC};
}
if(typeof module!=='undefined')module.exports={createClassicCore,classicVessels,CLASSIC_RULES};
