// A throw is a launch and a handful of inputs on the core's 120 Hz clock.
// Playback, retry and shared challenges never step the caller's game.
function createHighlights({records,world,bottle,run,save=()=>{},share,onClose=()=>{},makeCanvas}){
  const cjs=typeof module!=='undefined';
  const engine=cjs?require('./classic-core.js'):{createClassicCore,classicVessels};
  const campaign=cjs?require('./campaign.js'):{createCampaign,CLASSIC_STAGES,flipControls};
  const paint=cjs?require('./bottle-art.js'):createBottleArt;
  const burst=cjs?paint.drawCelebration:drawCelebration;
  const arcade=cjs?require('./arcade.js'):createArcade;
  const coach=(cjs?require('./training-core.js'):createTrainingCore)();
  const vessels=engine.classicVessels(),stages=campaign.CLASSIC_STAGES;
  const TAU=2*Math.PI,LIMIT=1200;
  const pickups={star:'星星',fire:'火焰',heart:'爱心',diamond:'钻石',ice:'冰晶'};
  const money=n=>n.toLocaleString('en-US');
  let pending,miss,session,skyline,latest;
  let buttons=[];

  // Versioned, bounded and numeric. No names, accounts, scores or rewards
  // cross devices. The receiving game derives the opponent's score locally.
  function decode(code){
    if(typeof code!=='string'||code.length>128||!/^1(?:\.\d{1,15}){11,19}$/.test(code))return null;
    const [,w,y,power,direction,gear,fill,extra,n,phase,flags,target,...events]=code.split('.').map(Number);
    const stage=n-1,v=stages[stage];
    if(w===430?y<418||y>718:w!==760||y!==392)return null;
    if(power<7||power>100||direction>200||gear>=vessels.length||fill<10||fill>80||
      !campaign.flipControls.boosts.includes(extra)||n>stages.length||flags>3||
      (flags&2)&&!v?.alternate||phase&&!v?.travel)return null;
    if(v?.pad?target!==0:w===430?target<212||target>352:target<350||target>605)return null;
    if(events.some((e,i)=>e>=LIMIT*4||Math.floor(e/4)<Math.floor(events[i-1]/4)))return null;
    return {w,y,power,aim:direction-100,gear,fill,extra,target,events,
      course:{stage,phase:phase/1e9,cap:!!(flags&1),reverse:!!(flags&2)}};
  }
  function reset(){
    pending=null;latest=null;miss=null;
  }
  function begin({power,aim,gear,fill,extra=0,course,target=run.coasterX,fire}){
    const {stage,phase=0,cap,reverse}=course;
    const head=[1,world.w,world.tableY,power,aim+100,gear,fill,extra,stage+1,
      Math.round(phase*1e9),(cap?1:0)+(reverse?2:0),stages[stage]?.pad?0:Math.round(target)];
    pending={head,fire};
    miss=null;
  }
  function action(tier=0){
    if(pending)pending.head.push(bottle.movieTick*4+tier);
  }
  function finish({stuck,turns,points,clutch,cap,rebirth,first,ranked,pickup,chaseWin,streak=run.streak}){
    if(!pending)return;
    const {head,fire}=pending;
    pending=null;
    if(ranked===false)return;
    const code=head.join('.');
    if(!decode(code))return;
    if(!stuck){miss=code;return}
    const item=Object.prototype.hasOwnProperty.call(pickups,pickup)?pickups[pickup]:'';
    const badge=streak===20?'20 连立':rebirth?'绝境重生':clutch?'极限绝杀':chaseWin?'追旋成功':
      points>=1000000?'百万单投':turns>=20?'突破 20 圈':first?'个人新高':cap?'倒立锁定':fire?'火焰加成':
      item?'拾取'+item:'漂亮落地';
    latest={code,points,turns,badge,streak,fire:!!fire,pickup:item};
    if(!valid(latest))return;
    // Keep a bounded set of moments. An ordinary total-score record on
    // each throw must not erase the player's best single or first cap.
    const old=hasReplay()?records.highlight:null;
    const best=!old||points>old.points;
    const slots={};
    if(streak===20&&(!valid(old?.twenty)||points>old.twenty.points))slots.twenty=latest;
    const moments=[
      ['firstCap',cap,'首次倒立'],['spin',turns>=20,'突破 20 圈'],
      ['million',points>=1000000,'百万单投'],['clutch',clutch,'极限绝杀'],
      ['revive',rebirth,'绝境重生'],['chase',chaseWin,'追旋成功']
    ];
    for(const [key,hit,label] of moments){
      if(hit&&(!valid(old?.[key])||(key!=='firstCap'&&points>old[key].points)))
        slots[key]={...latest,badge:label};
    }
    if(best||Object.keys(slots).length){
      records.highlight={...old,...(best?latest:{}),...slots};
      save();
    }
    return latest;
  }
  function valid(h){
    return !!(Number.isSafeInteger(h?.points)&&h.points>0&&typeof h.badge==='string'&&decode(h.code));
  }
  function hasReplay(){return valid(records.highlight)}
  // Capture latest() before an asynchronous rank request. A late reply
  // must never attach a crown to the next bottle.
  function crown(card=latest){
    if(!valid(card)||!hasReplay())return false;
    const best=records.highlight;
    if(valid(best.crown)&&best.crown.points>=card.points)return false;
    const {code,points,turns,streak,fire,pickup}=card;
    const badge=card.badge==='20 连立'?'No.1 · 20 连立':'No.1';
    best.crown={code,points,turns,badge,streak,fire,pickup};
    save();
    return true;
  }
  function replays(){
    const best=records.highlight;
    return [best.crown,best.twenty,best.revive,best.million,best.spin,best.chase,best.clutch,best.firstCap,best].filter(valid).filter((c,i,a)=>
      a.findIndex(v=>v.code===c.code&&v.points===c.points)===i).sort((a,b)=>b.points-a.points);
  }

  // This copy only has a practice campaign. In particular it has no
  // checkpoint, inventory, telemetry or leaderboard callbacks.
  function simulator(shot){
    const {w,y:tableY}=shot,phone=w===430;
    const world={w,tableY,h:tableY+(phone?122:88),deskLeft:phone?18:46,deskRight:phone?412:714,
      launchX:phone?104:185,horizScale:phone?.56:1};
    const bottle={},run={coasterX:shot.target,coasterHalfW:phone?44:54,score:0,streak:0};
    const gear=()=>({v:vessels[shot.gear],fill:shot.fill/100});
    const course=campaign.createCampaign({world,bottle,run,records:{bestCleared:stages.length}});
    course.reset(true,shot.course);
    const physics=engine.createClassicCore({world,bottle,gear,course,resolveAttempt,
      onBounce(){sim.hit=null;mark('弹簧起跳')},onSlide(){mark('落冰')}});
    physics.reset();
    const cfg=physics.vector(shot.power,shot.aim,shot.extra);
    const sim={world,bottle,run,gear,course,physics,cfg,play,tick,input,result:null,index:0,feedback:'',anchors:{}};
    sim.arcade=arcade(sim);
    function resolveAttempt(success,reason,cap=false){
      // Local fire and streak cosmetics never enter the skill score.
      bottle.fire=false;
      const result=physics.scoreLanding({...run,success,cap,streak:0});
      sim.result=result;
      bottle.state='finished';
      if(result.stuck){
        bottle.angle=cap?Math.PI:0;
        const com=physics.getMassProps().comH;
        bottle.y=world.tableY-(cap?gear().v.H-com:com);
      }
      const out=bottle.x<world.deskLeft||bottle.x>world.deskRight||bottle.y>tableY+80;
      sim.feedback=out?'落点超出桌面 · 回到正式局调整方向':
        coach.correction({success:result.stuck,cap,turns:result.turns,aimCap:course.capNeeded()},sim.hit);
    }
    function mark(label){sim.mark={label,tick:bottle.movieTick}}
    function input(tier=0){
      if(tier){
        if(!physics.chase(tier))return false;
        sim.hit=null;
        mark('追旋 +'+tier*.5+' 圈');
        return true;
      }
      if(bottle.state==='sliding'){mark('冰面点停');return physics.stopSlide()}
      const lock=physics.brake();
      if(!lock)return false;
      const target=bottle.chased?!!(bottle.chaseTier%2):course.aimCap(lock.timing);
      sim.anchors[phase(bottle)]=lock.raw;
      sim.hit=coach.timing(lock.raw,target,lock.timing);
      mark(coach.readout(sim.hit));
      return true;
    }
    function play(){return physics.launch(cfg)}
    function tick(auto){
      if(bottle.movieTick>=LIMIT)return false;
      if(auto){
        while(Math.floor(shot.events[sim.index]/4)===bottle.movieTick){
          if(sim.result||!input(shot.events[sim.index++]%4))return false;
        }
      }
      if(!sim.result)physics.step(1/120);
      return true;
    }
    return sim;
  }
  function start(mode,code,card){
    const shot=decode(code);
    if(!shot)return false;
    const original=simulator(shot);
    if(!original.play())return false;
    // A bounded dry run validates every brake, chase and ice stop, and
    // measures the replay length independently of device frame rate.
    for(let i=0;!original.result;i++){
      if(i>=LIMIT||!original.tick(true))return false;
    }
    if(original.index!==shot.events.length||(mode!=='retry'&&!original.result.stuck))return false;
    session={mode,shot,code,card,goal:original.result,total:original.bottle.movieTick,
      rate:mode==='retry'?.5:1,elapsed:0,anchors:original.anchors};
    restart(mode==='replay',mode==='replay');
    return true;
  }
  function restart(auto,launch){
    const s=session;
    s.sim=simulator(s.shot);
    s.auto=auto;s.credit=0;s.art=null;s.landed=null;
    if(launch)s.sim.play();
    if(auto&&s.card){
      s.sim.run.streak=s.card.streak||0;
      s.sim.bottle.fire=!!s.card.fire;
    }
    buttons=[];
  }
  function open(mode){
    if(session)return false;
    if(mode==='retry')return !!miss&&start(mode,miss);
    if(mode!=='replay'||!hasReplay())return false;
    const card=replays()[0];
    return start(mode,card.code,card);
  }
  function close(){
    if(!session)return;
    session=null;
    buttons=[];
    onClose();
  }

  const phase=b=>(b.bounced?2:0)+(b.chased?1:0);
  // A brake, including an ice stop, fires on finger-down just like the
  // real throw. Keep buttons and chase swipes on finger-up.
  function press(x,y){
    if(!session||session.auto||buttons.some(b=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h))return false;
    const b=session.sim.bottle;
    if(b.state!=='sliding'&&(b.state!=='air'||b.braked))return false;
    session.sim.input();return true;
  }
  function tap(x,y){
    if(!session)return false;
    const button=buttons.find(b=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h);
    if(button)button.press();
    else if(!session.auto&&!session.sim.result&&session.sim.bottle.state!=='ready')session.sim.input();
    return true;
  }
  function swipe(dx,dy){
    if(!session||session.auto||session.sim.result||-dy<20||-dy<=Math.abs(dx)*.6)return false;
    const tier=session.sim.arcade.tier(dx,dy);
    if(tier)session.sim.input(tier);
    return true;
  }
  function captions(s,card){
    const {mode,shot,sim,goal,auto}=s,{result,bottle,mark}=sim;
    const duel=mode==='duel';
    if(result){
      if(!auto&&duel){
        const title=!result.stuck?'再试一次':result.points>goal.points?'超越好友！':
          result.points===goal.points?'平分！':'再追一圈';
        return [title,'本次 '+money(result.points)+' 技巧分  ·  好友 '+money(goal.points)];
      }
      if(!auto)return [result.stuck?'立住了！':'再试一次',sim.feedback];
      if(!result.stuck)return ['上次没站稳',sim.feedback];
      const tags=result.tags.slice();
      if(card?.streak>1)tags.push(card.streak+' 连立');
      if(card?.fire)tags.push('火焰');
      if(card?.pickup)tags.push(card.pickup);
      return [duel?'好友演示结束':'精彩定格',tags.join('  ·  ')];
    }
    if(bottle.state==='ready'){
      const direction=(shot.aim>0?'+':'')+shot.aim;
      return ['沿用这一投，自己掌握刹车时机','力度 '+shot.power+'%  ·  方向 '+direction+'  ·  加旋 +'+shot.extra];
    }
    if(auto){
      const title=mark&&bottle.movieTick-mark.tick<36?mark.label:'自动回放';
      const detail=bottle.state==='sliding'?'冰面滑行':bottle.locked==='cap'?'倒立锁定':
        bottle.locked?'正立锁定':bottle.braked?'已刹车':bottle.chaseGoal?'追旋中':'观察白点和刹车时机';
      return [title,detail];
    }
    const hint=bottle.state==='sliding'?'滑到金垫上，轻点止滑':
      bottle.state==='settling'?'即将落稳':sim.arcade.hint()||
      (bottle.braked?'已刹车':bottle.bounced?'弹起了！再点一次刹车':'白点进绿区点刹车，进金区可倒立');
    return [hint,shot.events.length?'金线标记原投操作  ·  右上角切换速度':'轻点右上角切换速度'];
  }
  function frame(ctx,{w,h,top=0,bottom=0},dtMs){
    const s=session;
    if(!s)return;
    const {sim,mode,shot,goal,auto}=s;
    const {world,bottle,course,physics}=sim;
    const ready=bottle.state==='ready',replay=mode==='replay',duel=mode==='duel';
    const ms=Math.max(0,Math.min(100,dtMs||0));
    s.elapsed+=ms;
    if(!ready&&!sim.result){
      s.credit+=ms*.12*s.rate;
      while(s.credit>=1-1e-10&&!sim.result){
        s.credit--;
        if(!sim.tick(auto)){close();return}
      }
    }
    const result=sim.result;
    const usable=h-bottom-top,small=usable<500;
    const padding=Math.min(17,w*.04),width=Math.min(w-2*padding,680),x=(w-width)/2;
    const btnH=small?36:45,by=h-bottom-btnH-(small?6:14);
    const sy=top+(small?76:105),sh=Math.max(40,by-sy-(small?48:67));
    const accent='#72f9d5',gold='#ffdc83',light='#eaf5ff',soft='#b0c4e5';
    buttons=[];
    function text(value,cx,cy,size,color,max=width,weight=700,align='center'){
      ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='middle';
      ctx.font=weight+' '+size+'px -apple-system, sans-serif';
      ctx.fillText(value,cx,cy,max);
    }
    function box(x,y,w,h,r,color){
      ctx.beginPath();ctx.moveTo(x+r,y);
      ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);
      ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);
      ctx.closePath();
      if(color){ctx.fillStyle=color;ctx.fill()}
    }
    function button(title,left,y,bw,bh,press,primary=false){
      box(left,y,bw,bh,Math.min(15,bh/2),primary?accent:'#223c62');
      text(title,left+bw/2,y+bh/2,primary?16:14,primary?'#092738':light,bw-12);
      buttons.push({x:left,y,w:bw,h:bh,press});
    }

    ctx.save();
    ctx.fillStyle='#08152f';ctx.fillRect(0,0,w,h);
    const row=top+(small?20:31);
    const title=duel?'好友同场':replay?'精彩回放':'原地再练';
    const cards=replay?replays():[];
    const idx=cards.findIndex(c=>c.code===s.code&&c.points===s.card.points);
    const card=cards[idx]||s.card;
    const detail=replay?card.badge:course.stage()?.name||'普通重力';
    text(title,x,row,small?18:21,light,width*.32,900,'left');
    if(cards.length>1){
      const next=cards[(idx+1)%cards.length];
      button(detail+'  ›',x+width*.32,row-17,width*.40,34,()=>start('replay',next.code,next));
    }else text(detail,x+width*.45,row,13,gold,width*.26);
    button('返回',x+width-64,row-17,64,34,close);

    const headline=replay?'单投 '+money(card.points)+' 分':
      duel?'好友 '+money(goal.points)+' 技巧分':'这次只练刹车';
    const context=replay?goal.turns+' 圈  ·  技巧分 '+money(goal.points):
      duel?'同一投  ·  无连立和道具加成':'不扣心  ·  不消耗道具';
    text(headline,x,sy-22,small?15:17,accent,width*.48,800,'left');
    text(context,x+width,sy-22,13,soft,width*.48,600,'right');

    // The tabletop stays fixed at the bottom. Fit the full arc, including
    // extra height on moon stages, even when watching a desktop shot on a phone.
    const cfg=sim.cfg;
    const ceiling=Math.max(cfg.lift+cfg.vyUp**2/(2*cfg.gravity),course.stage()?.spring?215:0)+186;
    const scale=Math.min(width/world.w,(sh-15)/(ceiling+48));
    const oy=sh-44*scale-world.tableY*scale;
    if(!s.art){
      skyline=skyline||makeCanvas();
      s.view={dpr:1};
      s.art=paint({ctx,view:s.view,world,bottle,course,physics,run:sim.run,skyline,
        clutchWindow:()=>bottle.state==='air'&&!bottle.braked&&bottle.vy>0&&course.timeToLand()<=200,
        vessel:()=>sim.gear().v,fill:()=>sim.gear().fill,now:()=>s.elapsed});
    }
    Object.assign(s.view,{w:width,h:sh,scale,oy});
    s.art.paintSky();
    ctx.save();ctx.translate(x,sy);
    box(0,0,width,sh,18);ctx.clip();
    ctx.drawImage(skyline,0,0,width,sh);
    ctx.save();ctx.translate((width-world.w*scale)/2,oy);ctx.scale(scale,scale);
    ctx.textBaseline='alphabetic';
    s.art.drawPlatform();
    if(ready)s.art.drawAim(cfg);
    sim.arcade.draw(ctx,s.elapsed);
    if(!result&&sim.run.streak<3)for(const p of bottle.trail){
      ctx.fillStyle='#a0fff99c';
      ctx.beginPath();ctx.arc(p.x,p.y,2+6*p.alpha,0,TAU);ctx.fill();
    }
    s.art.drawBrakeRing();
    s.art.drawBottleAt(bottle.x,bottle.y,bottle.angle);
    ctx.restore();
    if(result&&result.stuck){
      if(s.landed===null)s.landed=s.elapsed;
      if(s.elapsed-s.landed<1600)burst(ctx,width,sh,(s.elapsed-s.landed)/1000);
    }
    const spins=result?result.turns:(bottle.airSpin/TAU).toFixed(1);
    const chip=ready?vessels[shot.gear].name+'  '+shot.fill+'%':spins+' 圈';
    box(10,10,96,30,15,'#061326ba');text(chip,58,25,14,light,84);
    const rateText=s.rate===1?'原速':s.rate===.5?'半速':'慢镜';
    ctx.restore();

    button(rateText,x+width-74,sy+8,64,34,()=>{s.rate=s.rate===1?.5:s.rate===.5?.25:1});
    let [status,sub]=captions(s,card);
    if(!auto&&bottle.state==='air'&&!bottle.braked){
      const cap=bottle.chased?!!(bottle.chaseTier%2):course.aimCap();
      const angle=bottle.angle/TAU,zone=cap?gold:accent;
      const cue=coach.cue(angle,bottle.omega,cap,s.rate,course.timeToLand(),bottle.chaseGoal,coach.minimum(course.stage(),bottle));
      const hot=physics.windowAt()===(cap?'cap':'upright')&&!cue.waiting&&(!bottle.chased||Math.abs(angle-bottle.chaseGoal)<.25);
      const pos=n=>x+width/2+(width-54)*(n-(cap?.5:0)-Math.round(n-(cap?.5:0)));
      const center=x+width/2,cy=sy+sh-33,span=(width-54)*(cap?physics.GOLD_ARC:physics.GREEN_ARC)/180;
      box(x+12,cy-12,width-24,24,12,'#081c3bea');
      box(x+27,cy-3,width-54,6,3,'#617ca0');
      box(center-span/2,cy-5,span,10,4,zone);
      const old=s.anchors[phase(bottle)];
      if(Number.isFinite(old)){
        ctx.strokeStyle=gold;ctx.lineWidth=2;ctx.beginPath();ctx.arc(pos(old),cy,8,0,TAU);ctx.stroke();
      }
      ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(pos(angle),cy,5,0,TAU);ctx.fill();
      if(hot||cue.ready)status=(hot?'现在点！':'准备点')+' · '+(cap?'金区倒立':'绿区正立');
      if(Number.isFinite(old))sub='空心圈是原投刹车位置 · 金线是操作时机';
    }
    const track=sy+sh-4;
    ctx.fillStyle='#ffffff44';ctx.fillRect(x+14,track,width-28,3);
    ctx.fillStyle=accent;ctx.fillRect(x+14,track,(width-28)*Math.min(1,bottle.movieTick/s.total),3);
    for(const e of shot.events){
      const px=x+14+(width-28)*Math.floor(e/4)/s.total;
      ctx.fillStyle=gold;ctx.fillRect(px-1.5,track-4,3,9);
    }
    text(status,w/2,by-(small?32:43),small?15:18,result?.stuck?accent:light,width,800);
    text(sub,w/2,by-(small?13:19),12,soft,width,500);
    const secondary=duel?'好友演示':replay?'再看一次':'看上次';
    const shareable=replay&&typeof share==='function';
    const bw=(width-8)/(shareable?3:2);
    if(shareable)button('邀好友',x,by,bw-4,btnH,
      ()=>share(s.code,'这投拿了 '+money(card.points)+' 分！同场挑战，能超过我的 '+money(goal.points)+' 技巧分吗？'));
    button(secondary,x+(shareable?bw:0),by,bw,btnH,()=>restart(true,true));
    const active=!ready&&!auto&&!result;
    const locked=active&&bottle.state!=='sliding'&&(bottle.braked||bottle.state==='settling');
    const label=locked?'重新出手':active?(bottle.state==='sliding'?'点停':'轻点刹车'):
      ready?'出手':auto?'我来试试':duel?'再挑战':'再练一次';
    button(label,x+width-bw,by,bw,btnH,()=>{
      if(active&&!locked)sim.input();
      else restart(false,true);
    },true);
    ctx.restore();
  }
  return {reset,begin,action,finish,crown,latest:()=>latest,hasReplay,canRetry:()=>!!miss,open,
    receive:code=>!session&&start('duel',code),
    active:()=>!!session,press,tap,swipe,frame,close};
}
if(typeof module!=='undefined')module.exports=createHighlights;
