// Bottle silhouettes, liquid and the classic arena. The caller supplies
// the offscreen canvas so both a browser and a mini game can render it.
function createBottleArt({ctx,view,world,run,bottle,physics,clutchWindow,
  skyline,vessel,fill,light=()=>false,now=()=>Date.now()}) {
  const {getMassProps,GREEN_ARC,GOLD_ARC,ASSIST_ARC}=physics;
  function drawRoundRect(c, x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }

  function buildBottleContourPath(c, v, comH, inset = 0) {
    const yBase = comH - inset;
    const yWaistLow = comH - v.H * 0.34;
    const yWaistHigh = comH - v.H * 0.52;
    const yShoulder = comH - v.H * 0.72;
    const yNeck = comH - v.H * 0.87;
    const yCap = comH - v.H + inset;

    const rb = Math.max(4, v.rBase - inset);
    const rw = Math.max(4, v.rWaist - inset);
    const rs = Math.max(4, v.rShoulder - inset);
    const rn = Math.max(4, (v.isCan ? v.rCap : v.rCap + 1.5) - inset);

    c.beginPath();
    c.moveTo(-rb + 4, yBase);
    c.lineTo(rb - 4, yBase);
    c.quadraticCurveTo(rb, yBase, rb, yBase - 5);
    c.lineTo(rw, yWaistLow);
    c.lineTo(rw, yWaistHigh);
    c.quadraticCurveTo(rs, yShoulder, rn, yNeck);
    c.lineTo(rn, yCap);
    c.lineTo(-rn, yCap);
    c.lineTo(-rn, yNeck);
    c.quadraticCurveTo(-rs, yShoulder, -rw, yWaistHigh);
    c.lineTo(-rw, yWaistLow);
    c.lineTo(-rb, yBase - 5);
    c.quadraticCurveTo(-rb, yBase, -rb + 4, yBase);
    c.closePath();
  }

  function drawBottleAt(x, y, angle, alpha = 1, drawWater = true, pivot) {
    const v=vessel(), fillLevel=fill(), isLightTheme=light();
    const comH = pivot ?? getMassProps().comH;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(angle);

    buildBottleContourPath(ctx, v, comH, 0);
    if (v.isFlask) ctx.fillStyle = isLightTheme ? '#e2e8f0' : '#334155';
    else if (v.isCan) ctx.fillStyle = isLightTheme ? '#fee2e2' : '#451a1a';
    else ctx.fillStyle = isLightTheme ? 'rgba(224, 242, 254, 0.75)' : 'rgba(148, 163, 184, 0.24)';
    ctx.fill();

    if (drawWater) {
      ctx.save();
      buildBottleContourPath(ctx, v, comH, 2.2);
      ctx.clip();

      const yBase = comH - 2;
      const yCap = comH - v.H + 14;
      const bodyH = yBase - yCap;
      const liquidDepth = bodyH * fillLevel;
      const minCenterY = yBase - liquidDepth * 0.5;
      const maxCenterY = yCap + liquidDepth * 0.5;
      const lcY = minCenterY + bottle.waterPos * (maxCenterY - minCenterY);

      ctx.translate(0, lcY);
      const spinLock = Math.min(0.85, Math.abs(bottle.omega) / 24);
      const worldLevelAngle = -angle * (1 - spinLock) + bottle.surfaceTilt;
      ctx.rotate(worldLevelAngle);

      ctx.fillStyle = v.liquidColor;
      ctx.fillRect(-v.H, -liquidDepth * 0.48, v.H * 2, v.H * 1.6);

      ctx.strokeStyle = v.liquidTop;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-v.H * 0.6, -liquidDepth * 0.48);
      ctx.quadraticCurveTo(0, -liquidDepth * 0.48 + Math.sin(now() * 0.015) * 3, v.H * 0.6, -liquidDepth * 0.48);
      ctx.stroke();
      ctx.restore();
    }

    if (drawWater) {
      ctx.save();
      buildBottleContourPath(ctx,v,comH,1);
      ctx.clip();
      const glass = ctx.createLinearGradient(-v.rBase,0,v.rBase,0);
      glass.addColorStop(0,'#ffffff22');
      glass.addColorStop(.16,'#ffffff70');
      glass.addColorStop(.33,'#ffffff0c');
      glass.addColorStop(.75,'#0528601a');
      glass.addColorStop(.9,'#0d235453');
      glass.addColorStop(1,'#ffffff55');
      ctx.fillStyle = glass;
      ctx.fillRect(-v.rBase-2,comH-v.H,v.rBase*2+4,v.H);
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#ffffff55';
      for (let k of [.075,.12,.165,.64,.675]) {
        const y = comH-v.H*k;
        ctx.beginPath();
        ctx.moveTo(-v.rBase,y);
        ctx.quadraticCurveTo(0,y+3,v.rBase,y);
        ctx.stroke();
      }
      ctx.restore();
    }
    const yLabelTop = comH - v.H * 0.54;
    const labelH = v.H * 0.21;
    const label = ctx.createLinearGradient(-v.rWaist,0,v.rWaist,0);
    label.addColorStop(0,v.capColor);
    label.addColorStop(.3,v.labelColor);
    label.addColorStop(.67,v.labelColor);
    label.addColorStop(1,v.capColor);
    ctx.fillStyle = label;
    ctx.globalAlpha = alpha;
    ctx.fillRect(-v.rWaist + 1, yLabelTop, (v.rWaist - 1) * 2, labelH);
    ctx.fillStyle = '#ffffffa6';
    ctx.fillRect(-v.rWaist+1, yLabelTop+1, (v.rWaist-1)*2, 1);
    ctx.fillRect(-v.rWaist+1, yLabelTop+labelH-2, (v.rWaist-1)*2, 1);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 10px ui-monospace, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(v.labelText, 0, yLabelTop + labelH * 0.5);
    ctx.globalAlpha = alpha;

    const yCapTop = comH - v.H;
    const capH = v.isCan ? 6 : 14;
    ctx.fillStyle = v.capColor;
    drawRoundRect(ctx, -v.rCap, yCapTop, v.rCap * 2, capH, 3);
    ctx.fill();

    if (drawWater) {
      ctx.fillStyle = '#ffffff57';
      for (let dx= -v.rCap + 3; dx < v.rCap-1; dx += 3) {
        ctx.fillRect(dx,yCapTop+2,1,capH-4);
      }
      ctx.fillStyle = '#ffffff8c';
      ctx.fillRect(-v.rCap+1,yCapTop+capH+1,2*v.rCap-2,1.5);
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-v.rWaist * 0.52, comH - v.H * 0.76);
    ctx.lineTo(-v.rWaist * 0.52, yLabelTop-6);
    ctx.stroke();

    buildBottleContourPath(ctx, v, comH, 0);
    ctx.strokeStyle = isLightTheme ? '#4e6886' : '#d1efff';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
  }

  // Cache a layered rooftop skyline at canvas resolution, outside the physics camera.
  let skyKey = '';
  const skyColors = {
    classic: ['#091833','#244895','#df8b98','#ffe9ad','#4971aa','#293b77','#13264e','#081831'],
    light: ['#83cefc','#bfe9ff','#fff1d8','#fffce5','#9bc6dd','#82a9c7','#5a81a3','#abc7de']
  };

  function paintSky() {
    const {w,h}=view, isLightTheme=light();
    const key = [isLightTheme,w,h,view.dpr,world.tableY].join(':');
    if (skyKey === key) return;
    skyKey = key;
    skyline.width = Math.round(w*view.dpr);
    skyline.height = Math.round(h*view.dpr);
    const g = skyline.getContext('2d'), colors = skyColors[isLightTheme?'light':'classic'];
    g.scale(view.dpr,view.dpr);
    const horizon = view.oy + world.tableY * view.scale;
    const grad = g.createLinearGradient(0,0,0,horizon);
    grad.addColorStop(0,colors[0]); grad.addColorStop(.54,colors[1]); grad.addColorStop(.9,colors[2]); grad.addColorStop(1,colors[4]);
    g.fillStyle = grad;
    g.fillRect(0,0,w,h);
    let seed = 137;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const unit = Math.min(w,h)/480;
    const mx = w * .775, my = horizon * .345, r = unit * 32;
    const halo = g.createRadialGradient(mx,my,r*.92,mx,my,r*4.5);
    halo.addColorStop(0,'#ffdd994d'); halo.addColorStop(1,'#ffefb800');
    g.fillStyle = halo; g.fillRect(0,0,w,h);
    g.fillStyle = colors[3];
    g.beginPath(); g.arc(mx,my,r,0,Math.PI*2); g.fill();
    if (!isLightTheme) {
      g.fillStyle = '#f7c98f60';
      for (let i=0; i<9; i++) {
        const a = random()*Math.PI*2, d = random()*r*.77;
        g.beginPath(); g.arc(mx+Math.cos(a)*d,my+Math.sin(a)*d,(.04+random()*.11)*r,0,Math.PI*2); g.fill();
      }
    }
    if (!isLightTheme) {
      for (let i=0; i<110; i++) {
        const x = random()*w, y = random()*horizon*.68, rad = .4+random()*1.1;
        if (Math.hypot(x-mx,y-my) < r+4) continue;
        g.fillStyle = `rgba(246,249,255,${random()*.64+.16})`;
        g.beginPath(); g.arc(x,y,rad,0,Math.PI*2); g.fill();
        if (i%12 === 0) {
          g.fillRect(x-.45, y-3*rad, .9, 6*rad); g.fillRect(x-2.5*rad, y-.45, 5*rad, .9);
        }
      }
    }
    // Bands of thin, backlit clouds.
    for (let i=0; i<15; i++) {
      let x = random() * w, y = (.34 + random()*.38)*horizon, span = (38+random()*96)*unit;
      if (!i) { x = mx + r*.55; y = my + r*.63; span = r*2.4; }
      g.fillStyle = isLightTheme ? '#ffffff77' : i%2 ? '#fac3c538' : '#fee3ce22';
      g.beginPath(); g.moveTo(x-span,y);
      g.lineTo(x-span*.36,y-3*unit); g.quadraticCurveTo(x-span*.24,y-10*unit,x,y-5*unit);
      g.quadraticCurveTo(x+span*.18,y-19*unit,x+span*.43,y-4*unit);
      g.lineTo(x+span,y); g.closePath(); g.fill();
    }
    for (let plane=0; plane<3; plane++) {
      const base = horizon * (.87+plane*.088), step = (34 + plane*17)*unit;
      for (let x=-8; x<w;) {
        const bw = Math.round(step*(.55+random()*.97));
        const edge = Math.pow(Math.abs(x/w-.5)*2,2);
        const bh = (.055+random()*.15+edge*.14)*horizon;
        const y = Math.floor(base-bh);
        g.fillStyle = colors[4+plane];
        g.fillRect(x,y,bw+1,h-y);
        if (random() > .5) g.fillRect(x+bw*.22,y-7*unit,bw*.48,8*unit);
        if (bw>24 && random()>.65) {
          const mid = Math.round(x+bw*.52);
          g.fillRect(mid,y-28*unit,1.7,30*unit);
          g.fillStyle = '#ff8c94'; g.fillRect(mid-1,y-29*unit,3,3);
        }
        g.fillStyle = '#15152a22'; g.fillRect(x,y,bw*.24,h-y);
        const pitch = Math.max(5,(6+plane*3)*unit);
        for (let wy=y+pitch; wy<base && wy<horizon; wy+=pitch*1.25) {
          for (let wx=x+pitch*.55; wx<x+bw-pitch*.68; wx+=pitch) {
            const light = random();
            if (light<.42) continue;
            g.fillStyle = !isLightTheme && light>.85 ? '#ffda8cbb' : light>.68 ? '#8dc8fd66' : '#16254542';
            g.fillRect(wx,wy,pitch*.47,pitch*.56);
          }
        }
        x+=bw+Math.round(random()*unit*5);
      }
    }
    // Silhouetted rail and rooftop below the play surface.
    g.fillStyle = colors[7];
    const ground = horizon + (h-horizon)*.29;
    g.fillRect(0,ground,w,h-ground);
    g.fillRect(0,horizon-31*unit,w,5*unit);
    for(let x=0; x<w; x+=unit*78) g.fillRect(x,horizon-31*unit,4*unit,ground-horizon+36*unit);
    const fog = g.createLinearGradient(0,horizon*.67,0,h);
    fog.addColorStop(0,'#08112500'); fog.addColorStop(1,isLightTheme?'#91c4e744':'#050f29a8');
    g.fillStyle = fog; g.fillRect(0,0,w,h);
  }

  function drawPlatform() {
    const {deskLeft:left, deskRight:right, tableY:y} = world, w = right-left;
    ctx.save();
    ctx.fillStyle = '#151934';
    for (let x of [left+25,right-46]) {
      ctx.fillRect(x, y+22,21,160);
      ctx.fillStyle = '#303659'; ctx.fillRect(x+3,y+25,4,160);
      ctx.fillStyle = '#151934';
    }
    const surface = ctx.createLinearGradient(0,y,0,y+25);
    surface.addColorStop(0,'#a26243'); surface.addColorStop(.18,'#743c37');
    surface.addColorStop(.91,'#3b2538'); surface.addColorStop(1,'#2c1e35');
    ctx.fillStyle = surface;
    drawRoundRect(ctx,left,y,w,25,6); ctx.fill();
    ctx.fillStyle = '#f6b572'; ctx.fillRect(left+3,y,w-6,3);
    ctx.fillStyle = '#ffc58355';
    for (let x=left+14; x<right-6; x+=18) ctx.fillRect(x,y+5,1.5,4);
    ctx.fillStyle = '#84eaff'; ctx.fillRect(world.launchX-32,y-2,64,4);

    const x = run.coasterX, radius = run.coasterHalfW;
    ctx.translate(x,y);
    const shine = ctx.createLinearGradient(0,-55,0,0);
    shine.addColorStop(0,'#ffd86200'); shine.addColorStop(1,'#ffca4790');
    ctx.fillStyle = shine; ctx.fillRect(-radius,-55,2*radius,55);
    ctx.shadowColor = '#ffbe33'; ctx.shadowBlur = 10;
    ctx.fillStyle = '#fba932';
    drawRoundRect(ctx,-radius,-5,radius*2,7,4); ctx.fill();
    ctx.fillStyle = '#ffffbd'; ctx.fillRect(-radius+3,-5,radius*2-6,2);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 2;
    for (let i=0;i<2;i++) {
      ctx.beginPath();
      ctx.save();ctx.translate(0,-4);ctx.scale(radius*(.78-i*.33),4-i);
      ctx.arc(0,0,1,0,Math.PI*2);ctx.restore();ctx.stroke();
    }
    if (bottle.state === 'ready' || bottle.state === 'air') {
      const dy = -24 + 4*Math.sin(now()*.004);
      ctx.beginPath(); ctx.moveTo(-8,dy-6); ctx.lineTo(0,dy); ctx.lineTo(8,dy-6); ctx.stroke();
    }
    ctx.fillStyle = '#fff0b0'; ctx.font = '800 12px -apple-system,sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('杯垫 ×1.5',0,18);
    ctx.restore();
  }

  function drawBrakeRing() {
    if (bottle.state !== 'air') return;
    const {comH} = getMassProps();
    const r = Math.max(comH,vessel().H-comH) + 10;
    const hot = bottle.braked ? bottle.locked : physics.windowAt();
    const green = GREEN_ARC*Math.PI/180, gold = GOLD_ARC*Math.PI/180;
    ctx.save(); ctx.translate(bottle.x,bottle.y);
    if (clutchWindow() || bottle.lateLock) {
      ctx.strokeStyle = '#ffcf69'; ctx.lineWidth = 2;
      ctx.setLineDash([3,6]);
      ctx.beginPath(); ctx.arc(0,0,r+10,0,Math.PI*2); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (bottle.braked) ctx.globalAlpha = .5;
    ctx.lineWidth = 2; ctx.strokeStyle = hot ? '#66ffd1' : '#ffffff55';
    ctx.beginPath(); ctx.arc(0,0,r,0,Math.PI*2); ctx.stroke();
    {
      const limit = ASSIST_ARC*Math.PI/180;
      ctx.strokeStyle = '#6cc5ff'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0,0,r,-Math.PI/2-limit,-Math.PI/2+limit); ctx.stroke();
    }
    ctx.strokeStyle = '#60ffcb'; ctx.lineWidth = hot === 'upright' ? 7 : 4;
    ctx.beginPath(); ctx.arc(0,0,r,-Math.PI/2-green,-Math.PI/2+green); ctx.stroke();
    ctx.strokeStyle = '#ffdd6e'; ctx.lineWidth = hot === 'cap' ? 7 : 4;
    ctx.beginPath(); ctx.arc(0,0,r,Math.PI/2-gold,Math.PI/2+gold); ctx.stroke();
    ctx.rotate(bottle.angle);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#0c2141';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0,-r,6,0,Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function drawAim(preview) {
    const {vx, vyUp, estTurns} = preview;
    const time = preview.duration;
    const x = bottle.x + vx*time;
    ctx.save();
    ctx.strokeStyle = '#d5fbffcc'; ctx.lineWidth = 2; ctx.setLineDash([3,7]);
    ctx.beginPath();
    ctx.moveTo(bottle.x,bottle.y-8);
    ctx.quadraticCurveTo(bottle.x+vx*time/2,bottle.y-8-vyUp*time/2,x,bottle.y-8);
    ctx.stroke();
    ctx.setLineDash([]);
    const onPad = Math.abs(x-run.coasterX) < run.coasterHalfW;
    const out=x-vessel().rBase<world.deskLeft||x+vessel().rBase>world.deskRight;
    ctx.fillStyle = out?'#ff9c9e':onPad?'#fde047':'#83edff';
    const tx = Math.max(48,Math.min(world.w-48,x));
    ctx.beginPath(); ctx.moveTo(x,world.tableY-9); ctx.lineTo(x-7,world.tableY-22); ctx.lineTo(x+7,world.tableY-22); ctx.fill();
    drawRoundRect(ctx,tx-40,world.tableY-77,80,26,10);ctx.fill();
    ctx.fillStyle = '#0f253e'; ctx.font = '800 13px -apple-system,sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(out?'落点危险':`约 ${estTurns.toFixed(1)} 圈`,tx,world.tableY-59);
    ctx.restore();
  }
  return {drawBottleAt,drawBrakeRing,drawPlatform,drawAim,paintSky,skyline};
}
if(typeof module!=='undefined')module.exports=createBottleArt;
