/* Coastal Reef (Act 1): the tide (A1MECH tide). Owner ruling, 3 Nov demo: "water never walkable;
   rising tide blocks and nudges the hero back". The water slowly rises and falls on a fixed cycle.
   At low tide a sand path to a tide-pool treasure is dry; as the tide comes in the water spreads
   over that low sand, blocks the way, and if it reaches her she is gently nudged back to the
   nearest dry sand. No damage, no swimming.

   DATA. a1-tide-zones.js (window.__QOK_A1TIDE_ZONES__) is baked offline from the floor art by
   scripts/acts/a1mech/tide_bake.py: per zone a signed distance field, in world px, from the PAINTED water through the
   walkable floor (negative inside the painted pool), on 8 px blocks, plus a per-block nudge
   direction. The tide level L(t) runs lo..hi; every point with field < L is under water.
   Every zone was checked in the bake: at high tide the stairs / boss stay reachable from the
   way in, no stairs, save crystal, sign or un-gated chest is touched, and the gated chests are
   reachable at low tide. So the tide never gates the stairs.

     coastalReef-f1  the lagoon below the north rocks: gates chest (37,14)
     coastalReef-f2  the west inlet: gates chest (16,55); the east inlet: gates chest (36,44)
     coastalReef-f3  the big north pool rises over its sand rim (ambient; the floor's other pools
                     lie on the only way to the boss, so nothing there is gated)

   TIMING (seconds; a cycle is low hold, rise, high hold, fall):
     default / grades 5-6 / no quiz grade:  4 + 2 + 2 + 2   = 10 s  (the demo's "about every 10 s")
     grades 3-4 (__QOK_KIDTIME__ tier mid): 5.5 + 2.25 + 2 + 2.25 = 12 s
     grades K-2 (tier young):               7 + 2.5 + 2 + 2.5 = 14 s
   The clock only runs while she can move (never during a message, menu or battle).

   HOOKS in dq-tiles.js (marked A1MECH tide): a1mFree asks wet(); a1mStep calls step() first
   (clock, drawing, and the nudge, which owns the frame while she is in the water);
   a1mNearbyInteract skips a chest whose cell is under water.
   Kill switch: localStorage 'qok-a1mech-tide' = '0' (no water, no blocking). */
(function(){
  'use strict';
  if(window.__QOK_A1TIDE__) return;
  var TILE=48, MARGIN=6, NUDGE=140;                       // MARGIN: px her soles keep from the drawn edge; NUDGE: px/s
  var DIRS=[[0,0],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
  var FOAM=[150,196,206], WLT=[58,116,170], WATER=[30,72,128];   // dq-tiles.js palette P.foam / P.water_lt / P.water
  var KT = window.__QOK_KIDTIME__ || (window.__QOK_KIDTIME__ = {
    warnMs: 1500,
    calmMs: 1000,
    gustShare: 6,
    mid: { warnMs: 1250, calmMs: 1600, gustShare: 5, gustWarnMs: 1000 },
    high: { warnMs: 700, calmMs: 600, gustShare: 0 },
    tier: function () {
      try { if (window.localStorage && window.localStorage.getItem('qok-kid-timing') === '0') return null; } catch (e) {}
      var q; try { q = String(window.__GAME_STATE__.player.state.quizDifficulty).toLowerCase(); } catch (e) { return null; }
      if (q === 'k' || q === '0' || q === '1' || q === '2') return 'young';
      if (q === '3' || q === '4') return 'mid';
      if (q === '5' || q === '6') return 'high';
      return null;
    },
    young: function () { return this.tier() !== null; },
    cfg: function () { var t = this.tier(); return t === 'mid' ? this.mid : (t === 'high' ? this.high : this); },
    warnTicks: function (planTicks, ms, kind) { var c = this.cfg(); return Math.max(planTicks, Math.round(((kind === 'gust' && c.gustWarnMs) || c.warnMs) / ms)); },
    calmTicks: function (ms) { return Math.round(this.cfg().calmMs / ms); },
    share: function () { return this.cfg().gustShare; }
  });
  var TIMING={ base:{low:4,rise:2,high:2,fall:2}, mid:{low:5.5,rise:2.25,high:2,fall:2.25}, young:{low:7,rise:2.5,high:2,fall:2.5} };
  function timing(){ var t=null; try{ t=KT.tier(); }catch(e){} return t==='young'?TIMING.young:(t==='mid'?TIMING.mid:TIMING.base); }
  var offC={v:false,at:0};                                  // the kill switch, re-read at most every 300 ms (a1mFree asks per substep)
  function off(){ var n=Date.now(); if(n-offC.at>300){ offC.at=n; try{ offC.v=window.localStorage.getItem('qok-a1mech-tide')==='0'; }catch(e){ offC.v=false; } } return offC.v; }
  function smooth(k){ k=k<0?0:(k>1?1:k); return k*k*(3-2*k); }
  // 0 = low water, 1 = high water, at t seconds into the cycle
  function wOf(t,T){ var P=T.low+T.rise+T.high+T.fall; t=((t%P)+P)%P;
    if(t<T.low) return 0; t-=T.low;
    if(t<T.rise) return smooth(t/T.rise); t-=T.rise;
    if(t<T.high) return 1; t-=T.high;
    return 1-smooth(t/T.fall); }
  function phaseName(t,T){ var P=T.low+T.rise+T.high+T.fall; t=((t%P)+P)%P;
    return t<T.low?'low':(t<T.low+T.rise?'rising':(t<T.low+T.rise+T.high?'high':'falling')); }

  // ---- zones -------------------------------------------------------------------------------------
  var Z=null;                                               // key -> [zone]
  function b64(s){ var b=atob(s), u=new Uint8Array(b.length); for(var i=0;i<b.length;i++) u[i]=b.charCodeAt(i); return u; }
  function zones(key){
    var s1=window.__QOK_A1TIDE_ZONES__, s2=window.__QOK_A1TIDE_ZONES_D2__, zn=(s1?s1.length:0)+(s2?s2.length:0);
    if(Z&&Z.__n!==zn) Z=null;                                  // a zones file that landed after the first ask
    if(!Z){ var src=(s1||[]).concat(s2||[]); if(!src.length) return null; Z={}; Object.defineProperty(Z,'__n',{value:zn});
      src.forEach(function(z){ var f=b64(z.field), d=b64(z.dirs), n=z.w*z.h, F=new Float32Array(n), cap=z.hi+48;
        for(var i=0;i<n;i++) F[i]=f[i]===255?cap:Math.min(cap,f[i]*2-128);
        (Z[z.key]=Z[z.key]||[]).push({key:z.key,G:z.G,x0:z.x0,y0:z.y0,w:z.w,h:z.h,lo:z.lo,hi:z.hi,gate:z.gate,chests:z.chests||[],F:F,D:d}); }); }
    return Z[key]||null;
  }
  // field at a world point: bilinear over the block centres; outside the zone: never wet
  function fieldAt(z,wx,wy){
    var gx=wx/z.G-z.x0-0.5, gy=wy/z.G-z.y0-0.5;
    if(gx<-0.5||gy<-0.5||gx>z.w-0.5||gy>z.h-0.5) return 1e9;
    var ix=Math.floor(gx), iy=Math.floor(gy), fx=gx-ix, fy=gy-iy;
    function at(x,y){ x=x<0?0:(x>=z.w?z.w-1:x); y=y<0?0:(y>=z.h?z.h-1:y); return z.F[y*z.w+x]; }
    return (at(ix,iy)*(1-fx)+at(ix+1,iy)*fx)*(1-fy)+(at(ix,iy+1)*(1-fx)+at(ix+1,iy+1)*fx)*fy;
  }
  function dirAt(z,wx,wy){
    var bx=Math.floor(wx/z.G)-z.x0, by=Math.floor(wy/z.G)-z.y0;
    if(bx<0||by<0||bx>=z.w||by>=z.h) return 0; return z.D[by*z.w+bx];
  }

  // ---- the clock (per floor; restarts at the turn of the tide on every arrival) -----------------
  var S={ key:null, t:0, frozen:false, scene:null, views:[], gfx:null, lastDraw:0, nudging:0, nudges:0, stuck:0, bang:0 };
  // A1D2: a floor on the acts-dungeons system (plan mechanic a1-tide) reads the zones baked from ITS art
  // (a1-tide-zones-d2.js, keys '<floor>#d2'); the old baked floors keep a1-tide-zones.js.
  function isD2(scene){ try{ var h=window.__A1MECH_HOST__, fl=h&&h.floor(scene); return !!(fl&&fl.mechanic&&fl.mechanic.id==='a1-tide'); }catch(e){ return false; } }
  function keyOf(scene){ try{ return scene.currentMapId+'-f'+(scene.currentFloor||1)+(isD2(scene)?'#d2':''); }catch(e){ return null; } }
  function level(z,t){ return z.lo+(z.hi-z.lo)*wOf(t===undefined?S.t:t,timing()); }
  function live(scene){ if(off()||!scene||scene.currentMapId!=='coastalReef') return null; var k=keyOf(scene); return zones(k)?k:null; }
  function wetAt(key,wx,wy,margin){
    var zs=zones(key); if(!zs) return false;
    for(var i=0;i<zs.length;i++){ var z=zs[i]; if(fieldAt(z,wx,wy)<level(z)+(margin===undefined?MARGIN:margin)) return z; }
    return false;
  }

  // ---- drawing: the overworld's water (act1-water-r2 material, crest cross-fade on 2.4 s, foam
  //      pulse on 3.3 s; see dq-tiles.js a1aSea / a1aWalkBehindTick), clipped to the flood ----------
  var TEX={ img:null, req:false };
  function waterImg(){ if(!TEX.req){ TEX.req=true; var im=new Image(); im.onload=function(){ TEX.img=im; }; im.src='act1-hifi/materials/act1-water-r2.png'; } return TEX.img; }
  function dropViews(){ S.views.forEach(function(v){ try{ v.img.destroy(); }catch(e){} try{ if(v.scene.textures.exists(v.tk)) v.scene.textures.remove(v.tk); }catch(e){} }); S.views=[];
    try{ if(S.gfx) S.gfx.destroy(); }catch(e){} S.gfx=null; }
  function buildViews(scene,key){
    dropViews(); var zs=zones(key)||[];
    zs.forEach(function(z,i){
      var cw=z.w*z.G/2|0, ch=z.h*z.G/2|0, tk='a1tide_'+key+'_'+i;
      try{ if(scene.textures.exists(tk)) scene.textures.remove(tk); }catch(e){}
      var tex=scene.textures.createCanvas(tk,cw,ch), img=scene.add.image(z.x0*z.G,z.y0*z.G,tk).setOrigin(0,0).setScale(2).setDepth(3.2);
      var Fu=new Float32Array(cw*ch);                         // the field at canvas resolution (2 world px)
      for(var y=0;y<ch;y++) for(var x=0;x<cw;x++) Fu[y*cw+x]=fieldAt(z,z.x0*z.G+x*2+1,z.y0*z.G+y*2+1);
      var m=document.createElement('canvas'); m.width=cw; m.height=ch;
      var e=document.createElement('canvas'); e.width=cw; e.height=ch;
      S.views.push({scene:scene,z:z,tk:tk,tex:tex,img:img,cw:cw,ch:ch,Fu:Fu,m:m,mg:m.getContext('2d'),md:null,e:e,eg:e.getContext('2d'),ed:null});
    });
    S.gfx=scene.add.graphics().setDepth(10.2);
  }
  function drawView(v,now){
    var z=v.z, L=level(z), cw=v.cw, ch=v.ch, Fu=v.Fu, t=now/1000;
    if(!v.md){ v.md=v.mg.createImageData(cw,ch); v.ed=v.eg.createImageData(cw,ch); }
    var md=v.md.data, ed=v.ed.data, fa=0.775+0.225*Math.sin(now*2*Math.PI/3300), X0=z.x0*z.G, Y0=z.y0*z.G;
    for(var y=0;y<ch;y++){ var wy=Y0+y*2;
      for(var x=0;x<cw;x++){ var i=y*cw+x, o=i*4, wx=X0+x*2;
        var d=L-Fu[i]+2.2*Math.sin(wx*0.045+wy*0.03+t*1.8)+1.4*Math.sin(wx*0.085-wy*0.055-t*2.6);
        if(d<-10){ md[o+3]=0; ed[o+3]=0; continue; }
        if(d<0){                                            // damp sand just past the edge
          md[o+3]=0; ed[o]=40; ed[o+1]=50; ed[o+2]=55; ed[o+3]=0.28*(1+d/10)*255; continue; }
        md[o+3]=(0.62+0.3*Math.min(1,d/40))*255;            // deeper water reads darker and more solid
        if(d<3){ ed[o]=FOAM[0]; ed[o+1]=FOAM[1]; ed[o+2]=FOAM[2]; ed[o+3]=0.9*fa*255; }
        else if(d<22){ var k=1-(d-3)/19; ed[o]=WLT[0]; ed[o+1]=WLT[1]; ed[o+2]=WLT[2]; ed[o+3]=0.45*k*255; }
        else ed[o+3]=0;
      } }
    v.mg.putImageData(v.md,0,0); v.eg.putImageData(v.ed,0,0);
    var g=v.tex.getContext(); g.save(); g.clearRect(0,0,cw,ch); g.globalCompositeOperation='source-over';
    var im=waterImg();
    if(im){                                                 // world-phase pattern, 2 texels per world px (96 per 48 px cell)
      var cp=(now/2400*3)%3, ci=Math.floor(cp), cf=cp-ci;
      for(var pass=0;pass<2;pass++){
        var fr=(ci+pass)%3, pat=g.createPattern(im,'repeat');
        var sh=fr*37;                                       // three crest frames: the sheet slid a little each
        try{ pat.setTransform(new DOMMatrix([0.25,0,0,0.25,(-X0*2+sh)*0.25,(-Y0*2+sh*0.6)*0.25])); }catch(e){}
        g.globalAlpha=pass?cf:1; g.fillStyle=pat; g.fillRect(0,0,cw,ch);
      }
      g.globalAlpha=1;
    } else { g.fillStyle='rgb('+WATER.join(',')+')'; g.fillRect(0,0,cw,ch); }
    g.globalCompositeOperation='destination-in'; g.drawImage(v.m,0,0);
    g.globalCompositeOperation='source-over'; g.drawImage(v.e,0,0);
    g.restore(); try{ v.tex.refresh(); }catch(e){}
  }

  // spray at her heels (and a "!" over her) while the sea pushes her back; a fades it out
  function spray(gfx,x,y,sy,dv,now,a,bang){
    var tt=now/1000, ax=Math.abs(dv[1]), ay=Math.abs(dv[0]);
    for(var r=0;r<6;r++){ var k=((tt*3+r/6)%1); gfx.fillStyle(0xebfcff,0.7*(1-k)*a);
      gfx.fillCircle(x-dv[0]*(14+k*10)+(r-3)*4*ax, sy-2-k*12+(r-3)*3*ay, 2.2); }
    if(bang){ gfx.fillStyle(0xffffff,a); gfx.lineStyle(2,0x2c3a45,a); gfx.fillCircle(x+18,y-44,11); gfx.strokeCircle(x+18,y-44,11);
      gfx.fillStyle(0x2c3a45,a); gfx.fillRect(x+16.5,y-51,3,9); gfx.fillRect(x+16.5,y-39.5,3,3); }
  }
  // ---- per frame, from a1mStep -------------------------------------------------------------------
  // freeDry(x,y): a1mFree for the sprite centre with the tide ignored. Returns true when it moved
  // her this frame (a1mStep then skips the stick).
  function step(scene,m,dtms,halted,freeDry,footDy){
    var key=live(scene);
    if(!key){ if(S.views.length) dropViews(); S.key=null; return false; }
    if(S.key!==key||S.scene!==scene||!S.views.length||!S.views[0].img.scene){
      var T0=timing(); S.key=key; S.scene=scene; S.t=T0.low+T0.rise+T0.high; S.nudging=0; buildViews(scene,key); }
    var dt=Math.min(0.12,(dtms||16)/1000);
    if(!halted&&!S.frozen) S.t+=dt;
    var now=Date.now();
    if(now-S.lastDraw>=60){ S.lastDraw=now; for(var i=0;i<S.views.length;i++) try{ drawView(S.views[i],now); }catch(e){ if(window.__DQ_DEBUG__) console.log('a1 tide draw '+e); } }
    var hero=scene.hero, gfx=S.gfx; if(gfx) gfx.clear();
    if(halted||!hero) return false;
    var x=hero.x, y=hero.y, sy=y+footDy, z=wetAt(key,x,sy);
    if(!z){ if(S.nudging){ S.nudging=0; S.splash={at:now,dv:S.dv}; try{ hero.setFrame(scene.heroDir*3); }catch(e){} }
      if(gfx&&S.splash&&now-S.splash.at<700) spray(gfx,x,y,sy,S.splash.dv,now,1-(now-S.splash.at)/700,true);   // the spray settles after the push
      return false; }
    // in the water: carried toward dry sand, along the baked direction, a little at a time
    var c=dirAt(z,x,sy), dv=DIRS[c]||DIRS[0], len=Math.sqrt(dv[0]*dv[0]+dv[1]*dv[1]);
    if(!len){ var best=null, bf=-1e9;                       // no baked step here: up the field
      for(var k=1;k<9;k++){ var f=fieldAt(z,x+DIRS[k][0]*8,sy+DIRS[k][1]*8); if(f>bf){ bf=f; best=DIRS[k]; } }
      if(!best) return false; dv=best; len=Math.sqrt(dv[0]*dv[0]+dv[1]*dv[1]); }
    var s=NUDGE*dt, nx=x+dv[0]/len*s, ny=y+dv[1]/len*s, moved=false;
    if(freeDry(nx,ny)){ x=nx; y=ny; moved=true; }
    else if(dv[0]&&freeDry(nx,y)){ x=nx; moved=true; }
    else if(dv[1]&&freeDry(x,ny)){ y=ny; moved=true; }
    if(!moved && c){                                           // A1D2: the baked step is blocked by a lip of the mask: the same way, turned 45 then 90 degrees
      var rot=[1,-1,2,-2]; for(var r3=0;r3<rot.length&&!moved;r3++){ var c3=((c-1+rot[r3]+8)%8)+1, a3=DIRS[c3], l3=Math.sqrt(a3[0]*a3[0]+a3[1]*a3[1]);
        var ax=x+a3[0]/l3*s, ay=y+a3[1]/l3*s; if(freeDry(ax,ay)){ x=ax; y=ay; moved=true; dv=a3; len=l3; } } }
    if(!moved){ S.stuck+=dt; if(S.stuck>0.6){ S.stuck=0; return false; } } else S.stuck=0;   // let a1mStep's own unstick find her a spot
    hero.x=x; hero.y=y; S.nudging+=dt; if(S.nudging<=dt) S.nudges++;
    try{ hero.setFrame(scene.heroDir*3+((S.nudging*8|0)%2?1:2)); }catch(e){}
    S.dv=[dv[0]/len,dv[1]/len];
    if(gfx) spray(gfx,x,y,sy,S.dv,now,1,S.nudging<1.4);
    return true;
  }
  function wet(scene,wx,wy){ var k=live(scene); return !!(k&&wetAt(k,wx,wy)); }
  function wetCell(scene,tx,ty){ var k=live(scene); return !!(k&&wetAt(k,tx*TILE+TILE/2,ty*TILE+TILE/2,0)); }
  window.__QOK_A1TIDE__={ version:1, wet:wet, wetCell:wetCell, step:step,
    // probes
    state:function(){ var T=timing(), P=T.low+T.rise+T.high+T.fall, zs=S.key?zones(S.key):null;
      return { off:off(), key:S.key, t:S.t, period:P, timing:T, phase:phaseName(S.t,T), w:wOf(S.t,T), nudges:S.nudges, nudging:S.nudging>0, views:S.views.length,
        zones:(zs||[]).map(function(z){ return {lo:z.lo,hi:z.hi,gate:z.gate,level:level(z),chests:z.chests,x0:z.x0,y0:z.y0,w:z.w,h:z.h,G:z.G}; }) }; },
    zonesFor:function(key){ return (zones(key)||[]).map(function(z){ return {lo:z.lo,hi:z.hi,gate:z.gate,chests:z.chests,x0:z.x0,y0:z.y0,w:z.w,h:z.h,G:z.G}; }); },
    fieldAt:function(key,i,wx,wy){ var zs=zones(key); return zs&&zs[i]?fieldAt(zs[i],wx,wy):null; },
    levelAt:function(key,i,t){ var zs=zones(key); return zs&&zs[i]?level(zs[i],t):null; },
    wOf:function(t){ return wOf(t,timing()); },
    setT:function(t){ S.t=t; }, freeze:function(f){ S.frozen=!!f; } };
})();
