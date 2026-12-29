// Cache each illustrated environment at device resolution. Moving effects,
// the trajectory, the bottle, and all colliders share one arena transform.
function createSoloArt({ctx,view,bottle,drawBottleAt,core,reducedMotion,sky}) {
  const {TAU,ICE,SPRING,GATE,CAP,RUSH,clamp}=core;
  const scenes=[
    ['#070d32','#31247a','#a680f3','#152552','#967df1','#82e5ff'],
    ['#0b2448','#305687','#dd889e','#162242','#8eaecd','#55edfa'],
    ['#06193c','#096289','#b7e6ff','#193771','#a9e8ff','#6bffef'],
    ['#230f36','#823649','#ffa951','#431d37','#ee8c46','#45deff'],
    ['#070d26','#0d3867','#11688a','#101f42','#2299c4','#46fdef'],
    ['#140c3d','#582582','#ff9c94','#311245','#f6a569','#ffcf53'],
    ['#210e32','#85263b','#fc6540','#3b1126','#fe7948','#ffb133']
  ];
  let g=ctx,key='',w,h,floor,sx,sy,u,colors,level,quiet;
  const X=x=>w*.5+(x-215)*sx,Y=y=>floor-y*sy;
  function gradient(x1,y1,x2,y2,...stops){
    const b=g.createLinearGradient(x1,y1,x2,y2);
    stops.forEach((color,i)=>b.addColorStop(i/(stops.length-1),color));return b;
  }
  function box(x,y,width,height,fill,r=0){
    g.fillStyle=fill;
    if(!r){g.fillRect(x,y,width,height);return}
    g.beginPath();
    if(g.roundRect)g.roundRect(x,y,width,height,r);
    else{
      const d=Math.min(r,width/2,height/2),a=x+width,b=y+height;
      g.moveTo(x+d,y);g.arcTo(a,y,a,b,d);g.arcTo(a,b,x,b,d);
      g.arcTo(x,b,x,y,d);g.arcTo(x,y,a,y,d);g.closePath();
    }
    g.fill();
  }
  function poly(points,fill){
    g.fillStyle=fill;g.beginPath();
    for(let i=0;i<points.length;i+=2)g.lineTo(points[i],points[i+1]);
    g.closePath();g.fill();
  }
  function line(x1,y1,x2,y2,color,width=1){
    g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);
    g.lineWidth=width;g.strokeStyle=color;g.stroke();
  }
  function ellipse(x,y,rx,ry,tilt,a,b){
    if(g.ellipse)return g.ellipse(x,y,rx,ry,tilt,a,b);
    g.save();g.translate(x,y);g.rotate(tilt);g.scale(rx,ry);g.arc(0,0,1,a,b);g.restore();
  }
  function oval(x,y,rx,ry,fill,stroke,width=1,tilt=0){
    g.beginPath();ellipse(x,y,rx,ry,tilt,0,TAU);
    if(fill){g.fillStyle=fill;g.fill()}
    if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke()}
  }
  function glow(x,y,r,color){
    const radial=g.createRadialGradient(x,y,0,x,y,r);
    radial.addColorStop(0,color);radial.addColorStop(1,color.slice(0,7)+'00');
    box(x-r,y-r,r*2,r*2,radial);
  }
  function spark(x,y,r,color,n=4,inner=.32){
    const pts=[];
    for(let i=0;i<2*n;i++){
      const a=i*Math.PI/n-Math.PI/2,b=i%2?r*inner:r;
      pts.push(x+Math.cos(a)*b,y+Math.sin(a)*b);
    }
    poly(pts,color);
  }
  function caption(x,y,msg,color='#fff',size=12,plate=false) {
    g.save();g.font=`800 ${size}px -apple-system,system-ui,sans-serif`;
    const b=g.measureText(msg).width*.5;
    x=clamp(x,b+9,w-b-9);
    g.textAlign='center';g.textBaseline='middle';
    if(plate)box(x-b-7,y-size*.5-4,b*2+14,size+9,'#06142be3',7);
    g.fillStyle=color;g.fillText(msg,x,y);g.restore();
  }
  function background(){
    const id=[level,view.dpr,w,h].join('/');
    if(key===id)return;
    key=id;sky.width=Math.round(w*view.dpr);sky.height=Math.round(h*view.dpr);
    g=sky.getContext('2d');g.scale(view.dpr,view.dpr);
    let seed=(level+3)*91;
    const rng=()=>((seed=seed*16807%2147483647)/2147483647);
    const [top,mid,low,dark,light,accent]=colors;
    const moon=level===0,wind=level===1,ice=level===ICE,forge=level===SPRING,lab=level===GATE;
    const peak=level===CAP,fire=level===RUSH;
    box(0,0,w,h,gradient(0,0,0,floor,top,mid,low));
    const horizon=floor*.84;
    if(!lab&&!forge) {
      for(let i=0;i<165;i++){
        const x=rng()*w,y=rng()*horizon;
        g.globalAlpha=.18+rng()*.62;
        if(i%13===0)spark(x,y,1.7+rng()*2.2,'#fffbef',4,.15);
        else oval(x,y,.25+rng()*.9,.65,'#ebf8ff');
      }
      g.globalAlpha=1;
    }
    if(moon||peak){
      const x=w*.76,y=floor*.38,r=u*(moon?48:43);
      glow(x,y,r*2.6,moon?'#7192ff95':'#f3adff92');
      oval(x,y,r*1.72,r*.43,null,moon?'#81caffaf':'#ffd18aac',r*.103,-.33);
      const palette=moon?['#befff9','#50a9ef','#4a49be','#201553']:['#fff3b1','#ffbc87','#e05c8c','#71398d'];
      oval(x,y,r,r,gradient(x-r*.6,y-r,x+r*.47,y+r,...palette),'#fffdff70');
      g.save();g.clip();g.translate(x,y);g.rotate(-.32);
      for(let i=0;i<10;i++){
        const v=(rng()*1.7-.86)*r;
        g.fillStyle=i%2?'#f7ffff2d':'#30198022';
        g.beginPath();g.moveTo(-r*1.2,v);g.quadraticCurveTo(0,v+r*.35,r*1.2,v);
        g.quadraticCurveTo(0,v+r*(.28+rng()*.39),-r*1.2,v+r*.02);g.fill();
      }
      g.restore();
      for(const [size,b] of [[.45,4],[.53,1]]) {
        g.beginPath();ellipse(x,y,r*1.72,r*size,-.33,0,Math.PI);
        g.lineWidth=b*u;g.strokeStyle=peak?'#ffe1b9a6':'#afedffaa';g.stroke();
      }
      oval(w*.24,floor*.49,9*u,9*u,gradient(w*.24-7*u,floor*.49-7*u,w*.24+7*u,floor*.49+7*u,'#fff2bf','#c686cd','#745ba3'));
    }else if(fire||wind){
      const x=w*.73,y=floor*.5,r=u*(fire?55:34);
      glow(x,y,r*3.3,fire?'#ff7d25de':'#ffc78f93');
      oval(x,y,r,r,gradient(x,y-r,x,y+r,'#fff3bd','#ffc16d','#ff8064'));
      for(let i=0;i<5;i++)box(x-r,y+i*r*.18,2*r,(1+i*.6)*u,mid+'85');
    }else if(ice){
      for(let i=0;i<140;i++) {
        const x=w*(i/139),y=horizon*(.23+.11*Math.sin(i*.046)+.055*Math.cos(i*.097));
        box(x,y,w/139+1,140*u,gradient(x,y,x,y+140*u,'#67ffd600','#67ffd640','#a4e6ff00'));
      }
      oval(w*.76,horizon*.44,u*27,u*27,'#bbfffa');glow(w*.76,horizon*.44,u*68,'#aaffff60');
    }
    if(wind||forge){
      for(let plane=0;plane<3;plane++){
        for(let x=-30*u;x<w;){
          const bw=(25+rng()*45)*u;
          const y=horizon-u*(28+150*rng()-plane*40);
          const tint=[light+'70',mid+'cf',dark+'dc'][plane];
          box(x,y,bw,h-y,tint);
          box(x+4,y-8*u,bw*.47,8*u,tint);
          if(rng()>.6){line(x+bw*.35,y,x+bw*.35,y-44*u,tint,1.6);oval(x+bw*.35,y-44*u,1.6,1.6,'#ffa2a4')}
          for(let j=0;j<5;j++)if(rng()>.34)box(x+bw*.15,y+(9+j*11)*u,bw*.65,4*u,rng()<.5?'#abdded55':'#ffdaa87c');
          x+=bw+5*u;
        }
      }
    }
    if(moon||peak||ice||fire){
      for(let band=0;band<3;band++){
        const step=u*(band===0?89:65);
        for(let x=-step;x<w+step;x+=step*.75){
          const y=horizon-u*(45+110*rng()-band*38);
          const b=x+step*.8,foot=horizon+u*(40+band*26);
          const face=band===0?mid:band===1?dark:'#151637';
          poly([x-step,foot,b,y,x+step*2.5,foot,x+step*3,h,x-step,h],face+(band===0?'80':'bb'));
          poly([x-step,foot,b,y,b-step*.16,y+(foot-y)*.42,b+step*.04,foot],light+(ice?'80':'46'));
          if(ice||peak)poly([b-step*.51,y+(foot-y)*.294,b,y,b+step*.42,y+(foot-y)*.25,b+5*u,y+16*u,b-9*u,y+24*u],ice?'#e2f9ffcc':'#ffd9da66');
        }
      }
    }
    if(moon){
      g.fillStyle=gradient(0,floor-98*u,0,h,'#7967b3','#49357d','#1b1e4d');
      g.beginPath();g.moveTo(0,h);
      for(let j=0;j<=40;j++)g.lineTo(w*j/40,floor-u*(59+Math.cos(j*.36)*24+rng()*7));
      g.lineTo(w,h);g.fill();
      for(let j=0;j<36;j++){
        const x=rng()*w,y=floor+(rng()*.27-.07)*h,r=(5+rng()*24)*u;
        oval(x,y+1,r,r*.27,'#e1bdfa66');oval(x,y-1,r,r*.27,'#211c526b');
      }
      const y=floor-u*78,x=w*.63;
      for(const r of [52,33]){
        const a=x-(r-40)*3*u;
        g.beginPath();g.arc(a,y,r*u,Math.PI,TAU);
        g.fillStyle=gradient(a,y-r*u,a,y,'#a2f3fa','#6775ed','#403c8e');
        g.fill();g.strokeStyle='#b5d9fc';g.lineWidth=1;g.stroke();
        for(let i=-1;i<=1;i++)line(a+i*9*u,y-r*u*.76,a+i*21*u,y,'#483a94',2*u);
        box(a-r*u,y-5*u,2*r*u,24*u,'#403982',5*u);
        box(a-r*u*.64,y+4*u,1.28*r*u,3*u,'#a0edffab');
        for(let i=-1;i<=1;i++)box(a+i*r*.46*u-4*u,y+3*u,8*u,5*u,'#c3e9ff');
      }
    }
    if(forge||lab){
      const gap=44*u;
      if(lab){
        for(let i=-18;i<=18;i++){
          const x=w/2+i*gap;
          line(x,0,x,floor,'#b9feff10');
          line(w/2+i*gap*.4,floor*.62,w/2+i*gap*2,h,'#98faff20',1.3);
        }
        for(let y=0;y<h;y+=gap)line(0,y,w,y,'#a0f8ff17');
        for(const r of [92,104,113]){
          g.setLineDash(r>100?[u*10,u*7]:[]);
          oval(w*.5,horizon*.65,u*r,u*r,null,'#45e0fd36',2*u);
        }
        g.setLineDash([]);
      }
      for(const side of [1,-1]){
        g.save();
        if(side<0){g.translate(w,0);g.scale(-1,1)}
        for(let i=0;i<3;i++) {
          const x=i*u*13,y=(.23+i*.09)*horizon;
          box(x,0,11*u,h,gradient(x,0,x+11*u,0,dark,light+'99',dark));
          box(x,y,13*u,6*u,accent+'bb');box(x,horizon-y*.22,13*u,6*u,dark);
        }
        if(forge){
          box(0,horizon*.29,94*u,15*u,'#342239');box(0,horizon*.29+2*u,95*u,4*u,'#efad7299');
          line(82*u,horizon*.29,82*u,horizon*.41,'#322340',4*u);
          poly([77*u,horizon*.41,87*u,horizon*.41,100*u,horizon*.41+14*u,64*u,horizon*.41+14*u],'#322340');
          glow(82*u,horizon*.41+15*u,43*u,'#ffb746c4');box(67*u,horizon*.41+14*u,30*u,3*u,'#ffea9a');
        }
        g.restore();
      }
    }
    if(ice){
      for(let i=0;i<34;i++){
        const x=rng()*w,y=floor-8*u,hgt=(72+rng()*96)*u*Math.abs(x/w-.5)*1.6;
        poly([x-15*u,y,x,y-hgt,x+18*u,y],i%2?'#257aaf':'#1f548e');
        poly([x-15*u,y,x,y-hgt,x+3*u,y],i%2?'#8fffe5':'#80bcfe');
      }
    }
    if(peak) {
      for(const side of [-1,1]){
        const x=w*.5+side*w*.39,y=floor*.65;
        for(let j=0;j<3;j++){
          const top=y+j*48*u,rad=(32+j*10)*u;
          box(x-rad*.58,top,rad*1.16,h-top,'#331646');
          for(let k=-1;k<=1;k++)box(x+k*13*u-3*u,top+10*u,6*u,24*u,'#fc9764');
          poly([x-rad*1.4,top-10*u,x-rad*.8,top-7*u,x,top-34*u,x+rad*.8,top-7*u,x+rad*1.4,top-10*u,x+rad*.8,top+4*u,x-rad*.8,top+4*u],'#30194a');
          line(x-rad,top+1,x+rad,top+1,'#ce7a7b',2*u);
        }
      }
    }
    if(fire){
      const y=floor+12*u;
      box(0,y,w,h-y,gradient(0,y,0,h,'#ffbd57','#ff521b','#5d193c'));
      for(let i=0;i<42;i++){
        const x=w*rng(),yy=y+(h-y)*rng();
        line(x,yy,x+38*u*rng(),yy,'#ffd666ac',1.4);
      }
    }
    box(0,0,w,h,gradient(0,0,0,h,'#030b2288','#050d2312','#0a11300f','#05082428','#05091ee6'));
    g=ctx;
  }
  function weather(p,t) {
    const phase=quiet?0:t;
    if(level===1){
      const wind=p.s?p.s.wind:core.windAt(p.tick);
      for(const [x,y,r] of [[w*.19,floor*.64,48*u],[w*.8,floor*.71,34*u]]){
        poly([x-r*.12,floor,x-1,y,x+1,y,x+r*.12,floor],colors[3]+'be');
        g.save();g.translate(x,y);
        g.rotate(quiet?0:phase*.38-Math.cos(p.tick*.016+.35)*1.8);
        for(let j=0;j<3;j++) {
          g.rotate(TAU/3);poly([0,0,r*.11,-r*.4,0,-r,-r*.06,-r*.35],'#e3eaffbe');
        }
        oval(0,0,5*u,5*u,'#fff9fb');g.restore();
      }
      const a=clamp(wind/80,-1,1);
      for(let i=0;i<33;i++){
        const x=((i*87.25+phase*31-Math.cos(p.tick*.016+.35)*(quiet?0:190))%(w+165)+w+165)%(w+165)-70;
        const y=71+(i*61)%Math.max(1,floor-68);
        line(x,y,x+a*(36+i%3*12),y+8,'#bce6ff58',1.35*u);
      }
    }else if(level===SPRING) {
      for(const [x,y,r,sign] of [[w*.18,floor*.72,56*u,1],[w*.81,floor*.63,74*u,-1]]) {
        g.save();g.translate(x,y);g.rotate(sign*phase*.29);
        for(let i=0;i<12;i++){g.rotate(TAU/12);box(-r*.1,-r,r*.2,r*.24,'#42223aa6')}
        oval(0,0,r*.76,r*.76,null,'#492339d6',r*.22);
        for(let i=0;i<6;i++){g.rotate(TAU/6);line(0,0,0,-r*.7,'#492339d6',r*.115)}
        oval(0,0,r*.24,r*.24,'#452238','#d96a54',r*.05);g.restore();
      }
    }else if(level===ICE||level===RUSH||level===CAP){
      const fire=level===RUSH;
      g.save();
      for(let i=0;i<48;i++){
        const x=(i*69.4+15*Math.cos(i+phase*1.5))%w,y=(i*45.7+phase*(i%3+1)*18)%h;
        g.globalAlpha=.27+(i%6)*.095;
        if(fire)line(x,h-y,x+3,h-y-7,'#ffa23c',1.65);
        else if(level===ICE)oval(x,y,1.1*u,1.1*u,'#ffffff');
        else poly([x,y,x+5*u,y-4*u,x+8*u,y-2*u,x+3*u,y+2*u],'#ffbea5');
      }
      g.restore();
    }
    if(level===RUSH && (p.state.streak>=core.FEVER||p.state.deadline-p.tick<=500)){
      const c=p.state.streak>=core.FEVER?'#ffb020':'#ff304d';
      const r=22+5*Math.sin(phase*6);
      for(const side of [-1,1]){
        const x=side>0?w:0;
        box(side>0?w-r:0,0,r,h,gradient(x,0,x-side*r,0,c+'70',c+'00'));
      }
    }
  }
  function landing(l,r,launch=false){
    const x=X(l),size=X(r)-x,H=clamp(27*sy,12,34);
    const [,,,dark,light,accent]=colors;
    g.save();g.translate(x,floor);
    if(level===ICE&&!launch){
      for(let i=0;i<13;i++){
        const xx=size*(i+.3)/13;
        poly([xx-4*u,H,xx+7*u,H,xx,H+(4+i%5*3)*u],'#89ede6a8');
      }
    }
    poly([0,0,size,0,size-2,H*.74,size-H*.5,H,H*.5,H,1,H*.69],gradient(0,0,0,H,light,dark,'#0a0e2b'));
    box(0,0,size,Math.max(1.6,3*sy),launch?'#75f4ff':level===ICE?'#f6ffff':light,2);
    line(5,H-1,size-5,H-1,dark,2);
    for(let xx=9;xx<size-6;xx+=13*u)line(xx,5*u,xx+3*u,8*u,'#fffaf260',1.3);
    if(launch)box(size/2-16*u,H*.54,32*u,2*u,'#94f4ff87',1);
    if(!launch&&level===SPRING)line(5,H*.6,size-5,H*.6,accent+'9e',1);
    g.restore();
  }
  function pad(d,t){
    const x=X(d.x),r=d.pad*sx,y=floor;
    const dy=quiet?0:Math.sin(t*4)*3;
    box(x-r,y-41*u,r*2,41*u,gradient(0,y-41*u,0,y,'#ffce3000','#ffbd334c'));
    box(x-r,y-3*u,r*2,6*u,'#ffac28',3*u);
    box(x-r+1,y-3*u,r*2-2,2.5*u,'#fff7bd',2);
    oval(x,y-3*u,r*.8,3*u,null,'#ffe48b',1.5);
    oval(x,y-3*u,r*.35,2*u,null,'#fff9c1',1.2);
    poly([x-7*u,y-21*u+dy,x,y-14*u+dy,x+7*u,y-21*u+dy],'#fff493');
    if(sy>.52)caption(x,y+15*sy,level===RUSH?'加时':level===ICE?'停稳':'×1.5','#fff6be',Math.max(10,12*u));
  }
  function object(p,t) {
    if(level===0&&!p.picked) {
      const a=core.star,x=X(a.x),y=Y(a.y),r=a.r*sy*(quiet?1:1+Math.sin(t*4)*.05);
      glow(x,y,r*2.5,'#ffbd2b8a');
      g.setLineDash([4*u,4*u]);oval(x,y,r*1.5,r*1.5,null,'#fff5aaaf',1.4);g.setLineDash([]);
      spark(x,y,r+2,'#fffac0',5,.52);spark(x,y,r,'#ffb51d',5,.5);
      spark(x-r*.18,y-r*.18,r*.6,'#ffe767',5,.46);
    } else if(level===SPRING){
      const sp=core.spring,x=X(sp.x),size=sp.half*sx;
      const a=p.bounce?(p.age-p.s.duration):999;
      const y=floor+(quiet?0:Math.max(0,1-a/32)*10*Math.sin(a*.3)*sy);
      const b=floor+clamp(37*sy,13,44);
      g.save();
      for(let i=0;i<6;i++){
        const m=y+(b-y)*(i/6),n=y+(b-y)*(i+1)/6;
        const r=size*.64*(i%2?1:-1);
        line(x-r,m,x+r,n,'#103c6f',6*u);
        line(x-r,m,x+r,n,'#69f5ff',3*u);
      }
      box(x-size,b,size*2,6*u,'#0a243f',4);
      box(x-size,y-3*u,size*2,8*u,'#097bba',4);
      box(x-size,y-4*u,size*2,4*u,'#88fcff',3);
      for(let j=0;j<2;j++){
        const yy=y-(16+j*10+(quiet?0:3*Math.sin(t*4)))*sy;
        line(x-10*sy,yy,x,yy-6*sy,'#72f9ff',3);
        line(x,yy-6*sy,x+10*sy,yy,'#72f9ff',3);
      }
      g.restore();
    } else if(level===GATE){
      const a=core.gate,x=X(a.x),y=Y(a.y);
      for(const dir of [1,-1]){
        const v=Y(a.y+dir*a.half),len=dir>0?-v:floor+34*u-v;
        box(x-9*u,v,18*u,len,'#042646b0');
        box(x-4*u,v,8*u,len,'#fd3c8c');
        box(x-1.5*u,v,3*u,len,'#ffedfa');
        box(x-16*u,v-4*u,32*u,8*u,'#8d194e',4);
        box(x-14*u,v-2*u,28*u,4*u,'#ffd2ee',3);
        glow(x,v,27*u,'#ff198d88');
      }
      const r=a.center*sy;
      oval(x,y,r,r,null,'#75fff6',1.7);
      line(x-r*1.4,y,x+r*1.4,y,'#75fff6',1);
      line(x,y-r*1.4,x,y+r*1.4,'#75fff6',1);
    }
  }
  function path(s,row){
    const amber='#ffe176',blue='#8affff',red='#ff728c';
    const d=s.deck;
    const crossing=level===GATE?core.crossing(s,row):-1;
    const miss=(level===SPRING&&!s.bounce)||crossing>=0||Math.abs(s.last-d.x)>d.half-3;
    const drift=core.drift(s,s.land+(s.slideTicks||0),row);
    const color=miss?red:Math.abs(s.last+drift-d.x)<=d.pad?amber:blue;
    g.save();
    if(level===CAP||level===RUSH){
      const a=X(d.x);
      line(X(d.left),floor-4,X(d.right),floor-4,color+'94',2.2);
      oval(a,floor-6,d.pad*sx,5,null,color,1.6);
    }
    const end=crossing>=0?crossing:s.land;
    g.setLineDash([6,5]);g.lineWidth=2;g.strokeStyle=color;
    g.beginPath();
    for(let i=0;i<=end;i+=2){const a=core.arc(s,i);g.lineTo(X(a.x),Y(a.y))}
    const pt=core.arc(s,end),x=X(pt.x),y=Y(pt.y);
    g.lineTo(x,y);g.stroke();g.setLineDash([]);
    if(crossing<0){
      line(x,y,x,floor,color+'ab',1.2);
      poly([x-6,floor-9,x,floor-1,x+6,floor-9],color);
      if(drift){
        g.setLineDash([3,4]);
        line(x,floor-7,X(s.last+drift),floor-7,blue,2.4);
        g.setLineDash([]);oval(X(s.last+drift),floor-7,4,4,blue);
      }
    } else {
      line(x-5,y-5,x+5,y+5,red,3);line(x+5,y-5,x-5,y+5,red,3);
    }
    const estimate=core.rotation(s,s.land,row).angle.toFixed(1);
    const title=miss?(level===SPRING?'偏离弹簧':crossing>=0?'可能碰窗':'落点悬空'):
      level===ICE?'冰面滑行 →':s.bounce?'反弹 · '+estimate+' 圈':'约 '+estimate+' 圈';
    caption(x,Math.max(58,y-24*sy),title,color,12,true);
    g.restore();
  }
  function ring(x,y,pose,half){
    const locked=pose.braked?pose.hot:'';
    const color=pose.hot==='cap'?'#ffce43':'#67fbd3';
    const r=(half+18)*sy;
    g.save();g.translate(x,y);g.lineCap='round';
    if(locked){
      oval(0,0,r,r,null,color+'60',1.6);
      spark(0,-r,6,color);g.restore();return;
    }
    oval(0,0,r,r,'#0713281b','#e6fcff70',1.2);
    for(let i=0;i<2;i++) {
      const mid=(i ? .25 : -.25)*TAU,span=(i?core.GOLD:core.GREEN)*TAU;
      g.beginPath();g.arc(0,0,r,mid-span,mid+span);
      g.lineWidth=pose.hot===(i?'cap':'upright')?7:i&&level===CAP?6:4;
      g.strokeStyle=i?'#ffd95a':'#4fffc4';g.stroke();
    }
    g.rotate(pose.angle*TAU);
    oval(0,-r,5.6,5.6,'#fff','#141e37',1.6);g.restore();
  }
  function burst(x,y,t,gold=false){
    if(quiet||t<0||t>1)return;
    g.save();
    for(let i=0;i<20;i++) {
      const a=-.34-i*2.43/19,d=(.75+Math.sin(i*14)*.31)*160*sy*t;
      const c=[gold?'#ffe266':'#4ee9ff','#fffcc0','#ff956d','#c1a0ff'][i%4];
      g.globalAlpha=1-t;
      spark(x+d*Math.cos(a),y+d*Math.sin(a)+t*t*56*sy,(6-3*t)*u,c);
    }
    g.restore();
  }
  function draw(p,equipment,now){
    w=view.w;h=view.h;
    if(w<1||h<1)return;
    level=p.level;colors=scenes[level<0?6:level];quiet=reducedMotion.matches;
    floor=h-clamp(h*.16,41,110);
    sy=Math.min(w/423,Math.max(.225,(floor-(h<300?20:42))/411));
    sx=Math.min(w/430,sy*2.1);
    u=clamp(Math.min(w,h)/405,.6,1.34);
    background();
    g.save();g.scale(view.dpr,view.dpr);
    g.drawImage(sky,0,0,w,h);
    const t=now/1000;
    weather(p,t);
    const {s,r,row,preview,age}=p,feedback=p.noticeAt!==null;
    const after=feedback?(p.tick-p.noticeAt)/100:0;
    const surface=s&&age>=s.land?s.deck:core.platform(level,p.tick);
    landing(25,125,true);
    landing(surface.left,surface.right);
    pad(surface,t);
    object(p,t);
    if(preview)path(preview.s,preview.row);
    const half=core.gear[equipment[0]].height*.4;
    const pose=s?core.pose(s,age,row):{x:core.FROM,y:half,angle:0};
    const ice=level===ICE&&s&&age>=s.land;
    let x=X(pose.x),y=Y(pose.y);
    let angle=pose.angle*TAU;
    const air=s&&!feedback&&!ice;
    if(ice&&!feedback) {
      const d=core.drift(s,age,row);
      line(X(s.x),floor-2,x,floor-2,'#d8fbff',3);
      for(let i=0;i<=50;i+=10){
        const xx=X(s.x+i);
        line(xx,floor-1,xx,floor-11,i<=d?'#ffffff':'#5deaff91',1.8);
        if(i===50)spark(xx,floor-16,6,i<=d?'#ffd765':'#87c0ef',5,.5);
      }
      caption(x,y-half*sy-19,(d>=50?'★ 5 格':Math.floor(d/10)+' / 5 格')+' · 轻点止滑','#7effef',12,true);
    }
    if(feedback){
      if(r.safe) {
        angle=TAU*r.turns;
        if(!quiet)angle+=Math.sin(after*24)*.09*Math.exp(-after*9);
        y=Y(half);burst(x,y-half*sy,after/.72,r.pad||r.cap);
      } else {
        const f=clamp(after/.35,0,1);
        const falling=Math.abs(pose.x-surface.x)>surface.half||level===GATE&&r.event>=0||level===ICE&&r.slide>0;
        if(falling){y+=sy*206*f*f;angle+=f*2}
        else if(level!==CAP||r.cap){
          angle+=(Math.round(pose.angle-.25)+.25-pose.angle)*TAU*f;
          y=Y(s.radius+(s.half-s.radius)*Math.abs(Math.cos(angle)));
        }
      }
    }
    if(air){
      ring(x,y,pose,half);
      if(p.picked)burst(X(core.star.x),Y(core.star.y),(p.age-r.event)/48,true);
      if(p.bounce)burst(X(s.x),floor,(age-s.duration)/50);
      if(!quiet&&age>6){
        g.lineCap='round';
        for(let i=1;i<=11&&age>i*2;i++){
          const a=core.arc(s,age-i*2),b=core.arc(s,age-i*2+2);
          line(X(a.x),Y(a.y),X(b.x),Y(b.y),p.state.streak>=core.FEVER?'#ffad3877':'#7be6ff60',(12-i)*u);
        }
      }
    }
    if(!s){
      const a=quiet?0:Math.sin(t*3)*3;
      if(preview)angle=-.12;
      else for(let i=0;i<2;i++) {
        const dx=x+half*sy*.71,dy=y-i*10*sy+a;
        line(dx-6*sy,dy,dx,dy-6*sy,'#b8fff8',2);
        line(dx,dy-6*sy,dx+6*sy,dy,'#b8fff8',2);
      }
    }
    if(pose.x>=surface.left&&pose.x<=surface.right||!s)oval(x,floor+1,22*sy,3.4*sy,'#08113478');
    bottle.omega=air&&!pose.braked?(p.bounce?s.spin:s.rate)*TAU:0;
    bottle.waterPos=ice||feedback?(r.cap&&r.safe?1:0):air ? .36+.31*Math.sin(age*.076) : 0;
    bottle.surfaceTilt=air?Math.sin(age*.15)*.2:0;
    g.save();g.translate(x,y);g.scale(.8*sy,.8*sy);
    drawBottleAt(0,0,angle,1,true,half/.8);
    g.restore();
    if(air&&age>=6){
      const n=Math.floor(pose.angle*2)/2;
      if(n>=.5)caption(x,y-(half+18)*sy-18,n+' 圈',pose.hot==='cap'?'#ffe884':'#edffff',11,true);
    }
    g.restore();
  }
  return {draw};
}
if(typeof module!=='undefined')module.exports=createSoloArt;
