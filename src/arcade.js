// Rules and Canvas effects shared by the web and native WeChat arenas.
function createArcade({world,run,bottle,physics,course}){
  const items=[
    ['star','星星 +20%','#ffe378',50,10],
    ['heart','红心 +1','#ff799b',58,18],
    ['ice','慢镜 +1','#75efff',46,36],
    ['diamond','钻石 +3000','#b699ff',66,-8],
    ['fire','下投 +25%','#ff934f',61,6]
  ];
  const names=['','蓝焰','烈火','鎏金','雷霆','传奇'];
  const colors=['','#56dcff','#ff9036','#ffd757','#d4acff','#ffda64'];
  const level=n=>n>=20?5:n>=15?4:n>=10?3:n>=5?2:n>=3?1:0;
  const title=n=>level(n)>level(n-1)?names[level(n)]+' · '+n+' 连立':'';
  const idef=kind=>items.find(i=>i[0]===kind);
  function target(){
    if(course.s.practice||!run.streak||run.streak%2||run.over||course.s.notice)return null;
    // A reachable point on a reference throw. Independent of the actual
    // swipe; missing it never changes the trajectory or costs a heart.
    const [kind,label,color,p,a]=items[(run.streak/2-1)%items.length];
    const cfg=physics.vector(p,a),t=.47*cfg.duration;
    const x=course.xAfter(cfg,t);
    const y=world.tableY-physics.getMassProps().comH-cfg.lift-t*(cfg.vyUp-.5*cfg.gravity*(t+cfg.substep));
    return {x,y,r:30* Math.min(1.3,course.scale()),kind,label,color};
  }
  function start(){
    bottle.pickupTarget=target();
    bottle.fire=!!run.fire;run.fire=false;
    return {item:bottle.pickupTarget?.kind||'',fire:bottle.fire};
  }
  function settle(landing,stage){
    if(!landing.stuck||stage?.farming||course.s.practice)return 0;
    if(landing.pickup==='fire'){run.fire=true;landing.tags.push('下投+25%')}
    if(landing.pickup==='heart'&&stage?.hearts!==6){
      landing.tags.push(run.hearts<6?'拾取红心':'红心已满');return 1;
    }
    return 0;
  }
  function tier(dx,dy){
    return dy<=-20&&-dy>Math.abs(dx)*.6?Math.min(physics.maxChase(),dy<=-108?3:dy<=-62?2:1):0;
  }
  function hint(choice=0){
    if(bottle.state!=='air')return '';
    const max=physics.maxChase();
    if(max){
      const t=Math.min(choice,max);
      if(t)return '松手追 '+t*.5+' 圈 · 再点'+(t%2?'金':'绿')+'区 +'+[0,20,40,65][t]+'%';
      return '已锁稳 · 上划追旋最多 '+max*.5+' 圈';
    }
    if(bottle.chased&&!bottle.braked)return '追旋到 '+bottle.chaseGoal+' 圈 · 再点'+(bottle.chaseTier%2?'金':'绿')+'区';
    if(bottle.pickup)return '已碰到'+idef(bottle.pickup)[1].split(' ')[0]+' · 立住兑现';
    return '';
  }
  const tau=2*Math.PI;
  function icon(c,it,now,quiet){
    const {x,y,kind,color,label}=it;
    c.save();c.translate(x,y);
    const r=quiet?21:21+1.6*Math.sin(now*.005);
    c.fillStyle='#0b193af2';c.strokeStyle=color;c.lineWidth=2;
    c.beginPath();c.arc(0,0,r,0,tau);c.fill();c.stroke();
    c.fillStyle=color;
    c.beginPath();
    if(kind==='heart'){
      c.moveTo(0,12);c.bezierCurveTo(-28,-5,-7,-19,0,-7);
      c.bezierCurveTo(7,-19,28,-5,0,12);
    }else if(kind==='fire'){
      c.moveTo(0,13);c.bezierCurveTo(-18,9,-8,-7,-6,-8);c.lineTo(-4,1);
      c.quadraticCurveTo(2,-6,-1,-14);c.bezierCurveTo(11,-6,16,9,0,13);
    }else if(kind==='diamond'){
      for(const [a,b] of [[-14,-4],[-8,-10],[8,-10],[14,-4],[0,13]])c.lineTo(a,b);
    }else{
      const n=kind==='ice'?12:10;
      for(let i=0;i<n;i++){
        const a=tau*i/n,r=i%2?(n===12?4:6):14;
        c.lineTo(Math.sin(a)*r,-Math.cos(a)*r);
      }
    }
    c.closePath();c.fill();
    c.font='bold 14px sans-serif';c.textAlign='center';c.textBaseline='middle';
    c.fillStyle='#0b193ae8';c.fillRect(-46,27,92,21);
    c.fillStyle=color;c.fillText(label,0,38);c.restore();
  }
  function draw(c,now,quiet=false){
    const z=level(run.streak),flying=bottle.state==='air';
    const item=flying?bottle.pickupTarget:bottle.state==='ready'?target():null;
    if(z||bottle.fire&&flying||run.fire){
      const color=(flying?bottle.fire:run.fire)?colors[2]:colors[z];
      c.save();c.fillStyle=color;c.strokeStyle=color;c.lineCap='round';
      if(z>=3){
        c.globalAlpha=.09;c.fillRect(0,-world.h,world.w,world.h+world.tableY);
        if(z>=4&&!quiet){
          c.globalAlpha=.5;c.lineWidth=2;
          for(let i=0;i<(z===5?12:6);i++){
            const y=(now*.23+i*137)%(world.tableY+100)-80;
            const x=(i*173+world.w-y*.36)%world.w;
            c.beginPath();c.moveTo(x,y);c.lineTo(x+15,y-34);
            if(z===4){c.lineTo(x+6,y-30);c.lineTo(x+20,y-53)}
            c.stroke();
          }
        }
      }
      if(flying&&!quiet){
        const tail=bottle.trail;
        for(let i=1;i<tail.length;i+=2){
          c.globalAlpha=.08+.55*i/18;c.lineWidth=4+i*.74;
          c.beginPath();c.moveTo(tail[i-1].x,tail[i-1].y);
          c.lineTo(tail[Math.min(i+1,tail.length-1)].x,tail[Math.min(i+1,tail.length-1)].y);c.stroke();
        }
      }
      c.restore();
    }
    if(item&&!bottle.pickup)icon(c,item,now,quiet);
    if(flying&&physics.maxChase()){
      c.save();c.translate(bottle.x,bottle.y);
      c.strokeStyle='#63ffcd';c.lineWidth=3;c.globalAlpha=quiet?.7:.7+.25*Math.sin(now*.018);
      for(const x of [-52,52]){
        c.beginPath();c.moveTo(x-7,3);c.lineTo(x,-5);c.lineTo(x+7,3);c.stroke();
      }
      c.restore();
    }
  }
  function ruler(c,x,y,up,width,height){
    const d=Math.max(118,Math.min(215,Math.min(width,height)*.51))*.5;
    const mark=y-d,lit=Math.abs(up-d)<=.15*d;
    if(mark<15||mark>height-12)return;
    const left=x>width/2?-1:1;
    c.save();c.translate(x,mark);
    c.fillStyle=lit?'#68ffce':'#b5ecff';c.strokeStyle=c.fillStyle;c.lineWidth=2;
    c.beginPath();c.moveTo(-28,0);c.lineTo(28,0);c.stroke();
    c.fillRect(left*60-31,-11,62,22);
    c.font='bold 12px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#08233e';
    c.fillText(lit?'松手':'50%',left*60,1);c.restore();
  }
  return {tier,hint,level,title,target,start,settle,draw,ruler};
}
if(typeof module!=='undefined')module.exports=createArcade;
