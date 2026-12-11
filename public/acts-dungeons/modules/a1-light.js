/* Act 1 light mechanics (A1MECH woods + misty), approved in the 3 Nov demo, built 2026-12-07.
   Loaded once by dq-tiles.js (block "A1MECH light") the first time she stands in an Act 1 cave;
   dq-tiles hands over the few things it owns through window.__A1MECH_HOST__ and asks this file,
   from updateFog, for her light radius and the extra lights to cut into the darkness.

   WOODS  Whispering Woods Cave, owner ruling 3 Nov: "firefly glow pulses from the cave middle to
          the stairs on a fixed beat, no trigger." On every floor a wave of fireflies starts at the
          walkable cell nearest the middle of the cave and runs along the shortest walkable route
          to the stairs down (last floor: to the boss), then fades. Beat 3.2 s, the wave runs the
          route in 1.5 s and each firefly fades over 1.5 s (the demo's numbers). Drawn above the
          fog (depth 9) and each firefly also lights the fog under it. Off: qok-a1mech-woods='0'.
   MISTY  Misty Grotto: "torches are pickups that grow the light." Each floor already has three
          torches painted lying on the floor (the 'torch' assets of act1-dungeon-floors.json, on
          walkable cells). Walking over one picks it up (sound + message), the painted torch is
          covered with nearby floor, and her light grows (numbers and Chris's 7 Dec ruling at MISTY below:
         every floor starts pitch black, light per floor, last torch lights most of the floor; Chris 10 Dec).
          Off: qok-a1mech-misty='0'. */
(function(){
  'use strict';
  if(window.__A1LIGHT__) return;
  var T=48;
  var WOODS={ beat:3.2, run:1.5, fade:1.5, perCell:0.75, minFlies:13 };
  // Chris 7 Dec (review kit comment): "The darkness area is not set or way too wide. The dungeon can
  // start pitch black if the first torch is nearby." So the grotto starts almost pitch black (a small
  // glow around her body: dark fog px), the first torch (2 cells from the f1 mouth, on the only way in)
  // lifts it to a playable first light, and every further torch adds a step. The light she earns is
  // CARRIED through the whole grotto (torches picked on any floor count), because the first torch on
  // f2 and f3 is 33-37 cells from the stairs: those floors must not start pitch black.
  // 1 fog px = 6 screen px. today's dungeon light is 34.
  // Chris 10 Dec (in-game review): "Why did switching floors not reset the darkness? The visible range
  // increase is also too gradual. First increase can be small, but the final one needs to light up most
  // of the dungeon." So the light is now PER FLOOR: every floor starts pitch black (dark), each torch on
  // that floor grows it from a small first step (first) towards mid, and the floor's LAST torch lifts the
  // fog off almost the whole screen (full). f2 and f3 get an extra torch a few steps from the stairs
  // (EXTRA, stamped from that floor's own painted torch) so no floor starts with a long walk in the dark.
  var MISTY={ dark:8, first:18, mid:34, full:110, ease:0.6 };
  var EXTRA={ 'mistyGrotto-f2':[43,5], 'mistyGrotto-f3':[8,5] };
  var STR={ en:'You picked up a torch! Your light grows.',
            ja:'たいまつを ひろった！ あかりが ひろがった。',
            jaKanji:'たいまつを 拾った！ 明かりが 広がった。' };
  function on(name){ try{ return window.localStorage.getItem('qok-a1mech-'+name)!=='0'; }catch(e){ return true; } }
  function H(){ return window.__A1MECH_HOST__||null; }
  function loc(){ var Q=window.__QOK, l='en'; try{ l=(Q&&Q.loc&&Q.loc())||'en'; }catch(e){}
    if(l!=='ja') return 'en';
    var st=null; try{ st=window.__GAME_STATE__.player.state; }catch(e){}
    return (st&&st.kanjiMode)?'jaKanji':'ja'; }
  function flags(){ try{ var p=window.__GAME_STATE__.player.state; if(!p.storyFlags) p.storyFlags={}; return p.storyFlags; }catch(e){ return null; } }
  function sfx(n){ try{ var a=window.__QOK&&window.__QOK.audio; if(a&&a.playSfx) a.playSfx(n); }catch(e){} }
  // The field toast, shown the way ui-overhaul.js shows the field quest banner (#qok-town-quest-toast):
  // on the body, because #qok-ui is hidden while she walks, wearing the overlay's own theme.
  function toast(text){
    try{ var t=document.createElement('div'), ui=document.getElementById('qok-ui'), th=ui?getComputedStyle(ui):null;
      t.className='qok-a1mech-toast'; t.textContent=text; t.setAttribute('data-a1mech','torch');
      t.style.cssText='position:fixed;left:50%;bottom:17%;transform:translateX(-50%);z-index:151;pointer-events:none;'+
        'background:#15161cf2;border:1px solid var(--gold-line,rgba(201,169,97,.40));border-radius:12px;padding:12px 20px;max-width:80%;'+
        'color:var(--ink,#e8e2d4);font-family:var(--font,system-ui,sans-serif);font-weight:700;font-size:15px;line-height:1.35;text-align:center;'+
        'box-shadow:0 8px 22px rgba(0,0,0,.5);animation:qok-toast 2.2s ease forwards;';
      if(th) ['--ink','--font','--gold-line'].forEach(function(n){ var v=th.getPropertyValue(n); if(v) t.style.setProperty(n,v); });
      var old=document.querySelectorAll('.qok-a1mech-toast'); for(var i=0;i<old.length;i++) old[i].remove();
      document.body.appendChild(t); setTimeout(function(){ try{ t.remove(); }catch(e){} },2300); }catch(e){}
  }
  function onField(sc){ try{ var g=sc.game; return g.scene.isActive('WorldMapScene') && !g.scene.isPaused('WorldMapScene') && !g.scene.isActive('BattleScene') && !sc.showingMessage; }catch(e){ return false; } }

  var S={ scene:null, key:null, map:null, floor:0, epoch:0, woods:null, misty:null, R:null, lights:[], pulses:0, frame:0 };

  // ---- shared textures ---------------------------------------------------------------------
  function glowTex(sc){
    var k='a1mechGlow'; if(sc.textures.exists(k)) return k;
    var c=sc.textures.createCanvas(k,64,64), g=c.context, gr=g.createRadialGradient(32,32,0,32,32,32);
    gr.addColorStop(0,'rgba(255,255,255,1)'); gr.addColorStop(0.35,'rgba(255,255,255,0.35)'); gr.addColorStop(1,'rgba(255,255,255,0)');
    g.fillStyle=gr; g.fillRect(0,0,64,64); c.refresh(); return k;
  }
  function add(sc,x,y,tint,depth){ var im=sc.add.image(x,y,glowTex(sc)); im.setBlendMode(1); im.setTint(tint); im.setDepth(depth); im.setVisible(false); S.objs.push(im); return im; }
  S.objs=[];
  function clear(){ for(var i=0;i<S.objs.length;i++){ try{ S.objs[i].destroy(); }catch(e){} } S.objs=[]; S.woods=null; S.misty=null; S.lights=[]; S.R=null; }

  // ---- walkable grid -------------------------------------------------------------------------
  // A cell is walkable when the floor plan says floor AND the game's own mover lets her soles
  // stand at its centre (host.free asks a1mFree with the sprite position, soles footDy below).
  function grid(sc,fl){
    var h=H(), fd=h.footDy(sc), W=fl.width, Hh=fl.height, g=[], x, y;
    for(y=0;y<Hh;y++){ g.push([]); for(x=0;x<W;x++){ var ch=(fl.rows[y]||'').charAt(x);
      g[y].push(ch!=='#' && ch!=='' && !!h.free(sc,x*T+24,y*T+24-fd)); } }
    return { g:g, W:W, H:Hh, fd:fd };
  }
  function step(G,sc,ax,ay,bx,by){ var h=H(); return !!h.free(sc,(ax+bx)*T/2+24,(ay+by)*T/2+24-G.fd); }   // the midpoint too: no squeezing through a wall
  function bfs(G,sc,from,to){
    var W=G.W, prev=new Int32Array(W*G.H).fill(-2), q=[from[1]*W+from[0]], end=to[1]*W+to[0]; prev[q[0]]=-1;
    for(var hd=0;hd<q.length;hd++){ var c=q[hd]; if(c===end) break; var cx=c%W, cy=(c/W)|0;
      for(var k=0;k<4;k++){ var nx=cx+[1,-1,0,0][k], ny=cy+[0,0,1,-1][k]; if(nx<0||ny<0||nx>=W||ny>=G.H) continue;
        var n=ny*W+nx; if(prev[n]!==-2) continue; if(!(G.g[ny][nx]||n===end)) continue; if(!step(G,sc,cx,cy,nx,ny)&&n!==end) continue;
        prev[n]=c; q.push(n); } }
    if(prev[end]===-2) return null;
    var out=[], c2=end; while(c2!==-1){ out.push([c2%W,(c2/W)|0]); c2=prev[c2]; } return out.reverse();
  }

  // ---- WOODS: the firefly pulse ------------------------------------------------------------------
  // A1D2 (11 Dec): a floor on the acts-dungeons system names its route in the plan
  // (mechanic.fireflies {origin,target,route}); the old baked floors still search for it below.
  function planOf(fl,id){ var me=fl&&fl.mechanic; return (me&&me.id===id)?me:null; }
  function woodsSetup(sc,fl){
    var a=fl.assets||[], tgt=null, i, me=planOf(fl,'a1-light-woods'), ff=me&&me.fireflies;
    if(ff&&ff.origin){                                         // the plan's start; its route only if her mover agrees with every cell
      for(i=0;i<a.length;i++) if(a[i].kind==='stairsDown') tgt={kind:'stairsDown',x:a[i].x,y:a[i].y};
      if(!tgt) for(i=0;i<a.length;i++) if(a[i].kind==='boss') tgt={kind:'boss',x:a[i].x,y:a[i].y};
      if(tgt){ var G0=grid(sc,fl), rt=ff.route||[], ok=rt.length>1, e=rt[rt.length-1];
        ok=ok&&e[0]===tgt.x&&e[1]===tgt.y;
        for(i=0;ok&&i<rt.length-1;i++) ok=!!(G0.g[rt[i][1]]&&G0.g[rt[i][1]][rt[i][0]]) && (!i||step(G0,sc,rt[i-1][0],rt[i-1][1],rt[i][0],rt[i][1]));
        var p0=ok?rt.map(function(c){ return [c[0],c[1]]; }):bfs(G0,sc,ff.origin,[tgt.x,tgt.y]);
        if(p0&&p0.length>1) return woodsBuild(sc,tgt,ff.origin.slice(),p0); } }
    for(i=0;i<a.length;i++) if(a[i].kind==='stairsDown'){ tgt={kind:'stairsDown',x:a[i].x,y:a[i].y}; }
    if(!tgt) for(i=0;i<a.length;i++) if(a[i].kind==='boss'){ tgt={kind:'boss',x:a[i].x,y:a[i].y}; }
    if(!tgt) return null;
    var G=grid(sc,fl), sx=0, sy=0, n=0, x, y;
    for(y=0;y<G.H;y++) for(x=0;x<G.W;x++) if(G.g[y][x]){ sx+=x; sy+=y; n++; }
    if(!n) return null; sx/=n; sy/=n;
    // the middle of the cave: the walkable cell nearest the centre of all walkable cells that has a route to the target
    var cand=[]; for(y=0;y<G.H;y++) for(x=0;x<G.W;x++) if(G.g[y][x]) cand.push([x,y,(x-sx)*(x-sx)+(y-sy)*(y-sy)]);
    cand.sort(function(p,q){ return p[2]-q[2]; });
    var path=null, origin=null;
    for(i=0;i<cand.length&&i<40&&!path;i++){ path=bfs(G,sc,[cand[i][0],cand[i][1]],[tgt.x,tgt.y]); if(path) origin=[cand[i][0],cand[i][1]]; }
    if(!path||path.length<2) return null;
    return woodsBuild(sc,tgt,origin,path);
  }
  function woodsBuild(sc,tgt,origin,path){
    var i, pts=path.map(function(c){ return [c[0]*T+24,c[1]*T+24]; }), cum=[0];
    for(i=1;i<pts.length;i++) cum.push(cum[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));
    var L=cum[cum.length-1], M=Math.max(WOODS.minFlies,Math.round(path.length*WOODS.perCell)), flies=[];
    for(i=0;i<M;i++){ var r1=rnd(i,3), r2=rnd(i,5);
      flies.push({ d:(i+0.4)/M*L, ph:r1*6.283, jx:(r2-0.5)*18, ground:add(sc,0,0,0xbeff78,9), halo:add(sc,0,0,0xc8ff6e,9.05), core:add(sc,0,0,0xffffdc,9.1) }); }
    var bloom=add(sc,pts[0][0],pts[0][1]-6,0xc8ff78,9);
    return { target:tgt, origin:origin, path:path, pts:pts, cum:cum, L:L, flies:flies, bloom:bloom, lit:0 };
  }
  function rnd(i,s){ var h=Math.sin(i*91.7+s*17.3)*43758.5; return h-Math.floor(h); }
  function along(W2,d){ var c=W2.cum, p=W2.pts, i=1; while(i<c.length-1&&c[i]<d) i++; var seg=c[i]-c[i-1]||1, k=Math.max(0,Math.min(1,(d-c[i-1])/seg));
    return [p[i-1][0]+(p[i][0]-p[i-1][0])*k, p[i-1][1]+(p[i][1]-p[i-1][1])*k]; }
  function woodsFrame(sc,now){
    var W2=S.woods, t=(now-S.epoch)/1000, lt=((t%WOODS.beat)+WOODS.beat)%WOODS.beat, V=W2.L/WOODS.run, lights=[], lit=0;
    S.pulses=Math.floor(t/WOODS.beat)+1; S.phase=lt;
    var ok=lt<0.6?lt/0.6:1; W2.bloom.setVisible(lt<0.6); if(lt<0.6){ W2.bloom.setScale((30+50*ok)/32); W2.bloom.setAlpha(0.35*(1-ok)); }
    for(var j=0;j<W2.flies.length;j++){ var f=W2.flies[j], u=lt-f.d/V;
      var live=u>=0&&u<=WOODS.fade; f.ground.setVisible(live); f.halo.setVisible(live); f.core.setVisible(live);
      if(!live) continue; lit++;
      var a=u<0.18?u/0.18:Math.pow(1-(u-0.18)/(WOODS.fade-0.18),2), p=along(W2,f.d);
      var x=p[0]+Math.sin(t*1.6+f.ph)*7+f.jx, y=p[1]-8+Math.cos(t*2.1+f.ph)*5-u*6;
      f.ground.setPosition(p[0],p[1]).setScale(40/32).setAlpha(0.3*a);
      f.halo.setPosition(x,y).setScale(26/32).setAlpha(0.75*a);
      f.core.setPosition(x,y).setScale(6/32).setAlpha(a);
      lights.push({ x:p[0], y:p[1], r:40, a:0.55*a });
    }
    W2.lit=lit; return lights;
  }

  // ---- MISTY: torches that grow the light ------------------------------------------------------
  function tflag(map,f,x,y){ return 'a1mech.torch.'+map+'.f'+f+'.'+x+'.'+y; }
  // A1D2: on a new floor the torches are the plan's mechanic objects (fl.mech, kind torch), the art
  // carries no torch, so each one is a live sprite (the Act 1 torch asset) that goes when picked; no EXTRA.
  var TORCH={ img:null, req:false };
  function torchTex(sc){ var k='a1mechTorchSprite'; if(sc.textures.exists(k)) return k;
    if(!TORCH.req){ TORCH.req=true; var im=new Image(); im.onload=function(){ TORCH.img=im; }; im.src='act1-dungeon-art/assets/asset-torch.png'; }
    if(!TORCH.img) return null; try{ sc.textures.addImage(k,TORCH.img); }catch(e){ return null; } return k; }
  function mistySetup(sc,fl){
    var me=planOf(fl,'a1-light-misty'), a=me?(fl.mech||[]).concat(fl.assets||[]):(fl.assets||[]), list=[], F=flags()||{};
    for(var i=0;i<a.length;i++) if(a[i].kind==='torch'){
      var t={ x:a[i].x, y:a[i].y, cx:a[i].x*T+24, cy:a[i].y*T+24, flag:tflag(S.map,S.floor,a[i].x,a[i].y), live:!!me };
      t.picked=!!F[t.flag]; t.glow=add(sc,t.cx+7,t.cy-10,0xffb050,9); t.spark=add(sc,t.cx+7,t.cy-10,0xfff0c0,9.05); t.cover=null;
      list.push(t); }
    var ex=me?null:EXTRA[S.map+'-f'+S.floor];
    if(ex && list.length){ var e={ x:ex[0], y:ex[1], cx:ex[0]*T+24, cy:ex[1]*T+24, flag:tflag(S.map,S.floor,ex[0],ex[1]), extra:true, src:list[0] };
      e.picked=!!F[e.flag]; e.glow=add(sc,e.cx+7,e.cy-10,0xffb050,9); e.spark=add(sc,e.cx+7,e.cy-10,0xfff0c0,9.05); e.cover=null;
      list.unshift(e); }
    var M2={ torches:list, fl:fl, picks:0, shown:null };
    M2.shown=radiusFor(countPicked(M2),list.length);
    return M2;
  }
  function countPicked(M2){                                   // torches picked on THIS floor (Chris 10 Dec: each floor resets)
    var F=flags()||{}, n=0, pre='a1mech.torch.'+S.map+'.f'+S.floor+'.'; for(var k in F) if(F[k] && k.indexOf(pre)===0) n++;
    for(var i=0;i<M2.torches.length;i++) if(M2.torches[i].picked && !F[M2.torches[i].flag]) n++;   // picked, flag not yet stored
    return n; }
  function baseR(){ var h=H(); return h&&h.baseR?h.baseR():34; }
  function radiusFor(n,tot){                                  // n of this floor's tot torches picked
    tot=tot||(S.misty&&S.misty.torches.length)||3;
    if(n<=0) return MISTY.dark;
    if(n>=tot) return MISTY.full;                              // the last torch lights most of the floor
    return tot<=2 ? MISTY.first : MISTY.first + (MISTY.mid-MISTY.first)*(n-1)/(tot-2); }
  // Hide the painted torch under a feathered patch of the floor beside it (the picture is the
  // floor's own art, so the cover is the same stone in the same light).
  function stamp(sc,t){                                       // the extra torch: a copy of this floor's own painted torch
    if(t.art) return; var h=H(), img=h.art(sc); if(!img||!img.width) return;
    var key='a1mechTorch_'+S.key+'_'+t.x+'_'+t.y; if(sc.textures.exists(key)) sc.textures.remove(key);
    var c=sc.textures.createCanvas(key,56,56), g=c.context;
    g.drawImage(img,t.src.x*T-4,t.src.y*T-4,56,56,0,0,56,56);
    g.globalCompositeOperation='destination-in';
    var gr=g.createRadialGradient(28,28,16,28,28,28); gr.addColorStop(0,'rgba(0,0,0,1)'); gr.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=gr; g.fillRect(0,0,56,56); c.refresh();
    t.art=sc.add.image(t.x*T+24,t.y*T+24,key).setDepth(1.5); S.objs.push(t.art);
  }
  function cover(sc,t){
    if(t.live){ if(t.spr) t.spr.setVisible(false); t.cover=true; return; }
    if(t.extra){ if(t.art) t.art.setVisible(false); t.cover=true; return; }
    if(t.cover) return; var h=H(), img=h.art(sc); if(!img||!img.width) return;
    var fl=S.misty.fl, rows=fl.rows, best=null, dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1],[2,0],[-2,0],[0,2],[0,-2]];
    function floor(x,y){ var c=(rows[y]||'').charAt(x); return c&&c!=='#'; }
    for(var i=0;i<dirs.length&&!best;i++){ var x=t.x+dirs[i][0], y=t.y+dirs[i][1], all=true;
      for(var dy=-1;dy<=1;dy++) for(var dx=-1;dx<=1;dx++) if(!floor(x+dx,y+dy)) all=false;
      if(all) best=[x,y]; }
    if(!best) for(var k=0;k<4&&!best;k++){ var x2=t.x+dirs[k][0], y2=t.y+dirs[k][1]; if(floor(x2,y2)) best=[x2,y2]; }
    if(!best) return;
    var key='a1mechCover_'+S.key+'_'+t.x+'_'+t.y; if(sc.textures.exists(key)) sc.textures.remove(key);
    var c=sc.textures.createCanvas(key,56,56), g=c.context;
    g.drawImage(img,best[0]*T-4,best[1]*T-4,56,56,0,0,56,56);
    g.globalCompositeOperation='destination-in';
    var gr=g.createRadialGradient(28,28,14,28,28,28); gr.addColorStop(0,'rgba(0,0,0,1)'); gr.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=gr; g.fillRect(0,0,56,56); c.refresh();
    t.cover=sc.add.image(t.x*T+24,t.y*T+22,key).setDepth(1.5); S.objs.push(t.cover);
  }
  function mistyFrame(sc,now,dt){
    var M2=S.misty, h=H(), hero=sc.hero, lights=[], fd=h.footDy(sc), t=now/1000;
    if(hero && onField(sc) && !sc.__a1dEntryWaiting){
      var sx=hero.x, sy=hero.y+fd;
      for(var i=0;i<M2.torches.length;i++){ var tc=M2.torches[i]; if(tc.picked) continue;
        if(Math.abs(sx-tc.cx)<=22 && Math.abs(sy-tc.cy)<=22){            // her soles on the torch's cell
          tc.picked=true; var F=flags(); if(F) F[tc.flag]=true; M2.picks++;
          sfx('treasure_open'); toast(STR[loc()]||STR.en); } } }
    var want=radiusFor(countPicked(M2),M2.torches.length), k=Math.min(1,dt/1000/MISTY.ease*3);
    M2.shown+= (want-M2.shown)*k; if(Math.abs(want-M2.shown)<0.05) M2.shown=want;
    for(var j=0;j<M2.torches.length;j++){ var o=M2.torches[j];
      if(o.extra && !o.picked && !o.art) stamp(sc,o);
      if(o.live && !o.picked && !o.spr){ var tk=torchTex(sc); if(tk){ o.spr=sc.add.image(o.cx,o.cy+20,tk).setOrigin(0.5,1).setDisplaySize(35,41).setDepth(3.5); S.objs.push(o.spr); } }
      if(o.picked){ o.glow.setVisible(false); o.spark.setVisible(false); if(!o.cover) cover(sc,o); continue; }
      var fl=0.8+0.2*Math.sin(t*11+j*2.3)*Math.sin(t*7+j), gl=0.5+0.5*Math.sin(t*2.4+j);
      o.glow.setVisible(true).setScale(26/32*fl).setAlpha(0.32+0.12*gl);
      o.spark.setVisible(true).setScale(7/32*fl).setAlpha(0.75);
      lights.push({ x:o.cx+2, y:o.cy-2, r:13, a:0.9 });   // Chris 10 Dec: torches stay visible in the dark (r 13); was r 7: only the flame peeks through the fog (r 26 lit a whole room: Chris 7 Dec "darkness way too wide")
    }
    return lights;
  }

  // ---- per frame -------------------------------------------------------------------------------
  var last=0;
  function frame(sc){
    var h=H(); if(!h) return;
    var now=performance.now(), dt=last?Math.min(200,now-last):16; last=now;
    var map=sc.currentMapId, f=sc.currentFloor||1, key=map+'-f'+f;
    var want=(map==='whisperingWoodsCave'&&on('woods'))?'woods':((map==='mistyGrotto'&&on('misty'))?'misty':null);
    if(S.key!==key+':'+want || S.scene!==sc){ clear(); S.key=key+':'+want; S.scene=sc; S.map=map; S.floor=f; S.epoch=now; S.pulses=0; S.ready=false; }
    if(!want) return;
    if(!S.ready){ var fl=h.floor(sc); if(!fl||!h.ready(sc)||!sc.hero) return;
      if(want==='woods') S.woods=woodsSetup(sc,fl); else S.misty=mistySetup(sc,fl);
      S.ready=true; S.epoch=now; }
    S.frame++;
    if(S.woods){ S.lights=woodsFrame(sc,now); S.R=null; }
    else if(S.misty){ S.lights=mistyFrame(sc,now,dt); S.R=S.misty.shown; }
    else { S.lights=[]; S.R=null; }
  }
  function hook(sc){
    if(!sc||sc.__a1lightHooked||!sc.events) return; sc.__a1lightHooked=true;
    sc.events.on('update',function(){ try{ frame(sc); }catch(e){ if(window.__DQ_DEBUG__) console.log('a1-light '+e+(e&&e.stack||'')); } });
  }

  window.__A1LIGHT__={ version:1, WOODS:WOODS, MISTY:MISTY, radiusFor:radiusFor,
    // dq-tiles updateFog: { R: her radius in fog px or null for today's, lights: [{x,y,r,a}] world px }
    fog:function(sc){ hook(sc); if(S.scene!==sc||!S.ready) return null; return { R:S.R, lights:S.lights }; },
    hook:hook,
    // probes
    state:function(){ var w=S.woods, m=S.misty;
      return { key:S.key, ready:!!S.ready, R:S.R, base:baseR(), pulses:S.pulses, phase:S.phase, frame:S.frame, lights:S.lights.length,
        woods:w?{ target:w.target, origin:w.origin, path:w.path, L:w.L, flies:w.flies.length, lit:w.lit,
          visible:w.flies.filter(function(f){ return f.core.visible; }).map(function(f){ return { x:f.core.x, y:f.core.y, a:f.core.alpha, depth:f.core.depth }; }) }:null,
        misty:m?{ torches:m.torches.map(function(t){ return { x:t.x, y:t.y, picked:t.picked, covered:!!t.cover, glow:t.glow.visible }; }), picked:countPicked(m), shown:m.shown, want:radiusFor(countPicked(m),m.torches.length) }:null }; },
    route:function(sc,from,to){ var fl=H().floor(sc); if(!fl) return null; return bfs(grid(sc,fl),sc,from,to); },
    walkable:function(sc,x,y){ var h=H(), fd=h.footDy(sc); return !!h.free(sc,x*T+24,y*T+24-fd); }
  };
})();
