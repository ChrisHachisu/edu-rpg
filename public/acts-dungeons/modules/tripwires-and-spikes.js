/* Bandit Hideout: trip wires and spike patches (mechanic id `tripwires-and-spikes`).

   WIRES (mechanic.wires[]: a straight run of cells, wall to wall). A wire is a hair-thin line
   between two small pegs, close to invisible; every GLINT_EVERY ms a glint runs along it, and it
   shows a little more once she is close. Only with her soles right at one of its END pegs (Chris
   2026-12-07, tightened 2026-12-10: within END_ALONG of the peg along the wire and END_SIDE across
   it, about half a tile each way) the prompt reads "Cut trip wire": cut = gone for good (flag
   wire<id>.cut). Walking through a live wire trips it (Chris 2026-12-10: damage, not a fight): a
   hit (WIRE_HIT of max HP, never the last point), a short hurt reaction (HURT_MS: she flashes red
   and cannot move), and the wire is spent (flag wire<id>.spent). No ambush battle.
   The end pegs are posts (MECH 22 Dec 2026): while the wire is live her soles cannot pass through one (POST_ALONG along
   the wire, POST_SIDE across), so a child who walks up to a peg is stopped beside it, inside the button's zone, instead
   of running over the wire before she can let go of the stick (the zone was 21 px deep: 0.1 s at walking speed).
   SPIKES (mechanic.spikePatches[]: 2x2 cells). A patch is a shade off the floor with rows of
   small holes. Stepping on it: a small hit (never the last hit point) and she is thrown back two
   tiles the way she came; from then on the spikes stay up and visible (flag spike<i>.sprung) and
   still bite. Nothing here is timed. */
(function boot(){
  'use strict';
  var K=window.__QOK_D2KIT_A__; if(!K){ setTimeout(boot,40); return; }
  var TILE=K.TILE, CUT_REACH=2*TILE, PEG_IN=5, END_ALONG=28, END_SIDE=28, WIRE_HIT=0.12, HURT_MS=450, GLINT_EVERY=3200, GLINT_MS=520, BAND=7, THROW=2*TILE, THROW_MS=260, SPIKE_HIT=0.06, POST_ALONG=22, POST_SIDE=11;
  // Painted pictures (review2, Chris 2026-12-07): the wire-end peg and the sprung spikes, shipped at 2x in r2-art/ and
  // shown at the drawn size. The drawn pictures below stand in until a PNG has loaded (and for the hidden patch, which
  // stays drawn). localStorage 'qok-r2-sprites' = '0': the drawn pictures only.
  var R2=(function(){ var on=true, I={}; try{ on=window.localStorage.getItem('qok-r2-sprites')!=='0'; }catch(e){}
    function im(f){ var o=I[f]; if(!o&&on&&typeof Image==='function'){ o=I[f]=new Image(); o.onload=function(){ o.__ok=true; }; o.src='acts-dungeons/modules/r2-art/'+f; } return o; }
    return { pre:function(l){ for(var i=0;i<l.length;i++) im(l[i]); },
      key:function(sc,f){ var o=im(f); if(!o||!o.__ok) return null; var k='r2_'+f; try{ if(!sc.textures.exists(k)) sc.textures.addImage(k,o); }catch(e){ return null; } return k; } }; })();
  R2.pre(['peg.png','spikes-up.png']);
  var PEG_W=20, PEG_H=26, PEG_OY=0.46;                      // the painted peg (a touch bigger than the drawn 14x20, which was a bare post): the cord's cut end (where the wire starts) at its right edge, 46% down
  function pegLook(sc,o,x,y,flip){                          // the painted peg once loaded, its cord end on the wire's end point; else the drawn one
    var k=R2.key(sc,'peg.png'); if(!k){ return; } if(o.__r2) return;
    o.__r2=true; o.setTexture(k); o.setFlipX(!!flip); o.setOrigin(flip?0:1,PEG_OY); o.setDisplaySize(PEG_W,PEG_H); o.setPosition(x,y); }
  function spikeLook(sc,r){                                 // sprung: the painted patch once loaded
    var k=r.up&&R2.key(sc,'spikes-up.png'); if(!k){ r.img.setTexture(texSpikes(sc,r.up)); return; }
    if(r.img.texture.key!==k){ r.img.setTexture(k); r.img.setDisplaySize(96,96); } }
  function texPeg(sc){ return K.tex(sc,'d2a_peg',14,20,function(g){
    K.shadow(g,7,17,6,2.5,0.4);
    g.fillStyle='#17161a'; g.fillRect(4,3,6,14); g.fillStyle='#4a4a54'; g.fillRect(5,4,4,12); g.fillStyle='#7c7c8a'; g.fillRect(5,4,1,12);
    g.fillStyle='#17161a'; g.fillRect(3,1,8,4); g.fillStyle='#6a6a78'; g.fillRect(4,2,6,2);
    g.fillStyle='#8a6a2c'; g.fillRect(3,7,8,3); g.fillStyle='#d2a94e'; g.fillRect(4,7,6,1); }); }
  function texSpikes(sc,up){ return K.tex(sc,'d2a_spikes_'+(up?'u':'h'),96,96,function(g){
    g.fillStyle=up?'rgba(20,14,10,0.30)':'rgba(20,14,10,0.13)'; g.fillRect(3,3,90,90);
    g.fillStyle=up?'rgba(0,0,0,0.35)':'rgba(0,0,0,0.10)'; g.fillRect(3,3,90,2); g.fillRect(3,3,2,90);
    for(var j=0;j<4;j++) for(var i=0;i<4;i++){ var x=14+i*23, y=16+j*22;
      g.fillStyle=up?'rgba(8,6,5,0.8)':'rgba(8,6,5,0.34)'; g.fillRect(x-3,y-1,7,4);
      if(up){ g.fillStyle='#1c1d22'; g.beginPath(); g.moveTo(x-4,y+2); g.lineTo(x+0.5,y-13); g.lineTo(x+5,y+2); g.closePath(); g.fill();
        g.fillStyle='#b9bcc8'; g.beginPath(); g.moveTo(x-2.5,y+1); g.lineTo(x+0.5,y-10); g.lineTo(x+1,y+1); g.closePath(); g.fill();
        g.fillStyle='#6d707c'; g.beginPath(); g.moveTo(x+1,y+1); g.lineTo(x+0.5,y-10); g.lineTo(x+3.5,y+1); g.closePath(); g.fill(); } } }); }
  function wireGeom(w){                                     // the wire as a segment through its cells' centres, wall to wall
    var c=w.cells, x0=1e9,y0=1e9,x1=-1,y1=-1, i;
    for(i=0;i<c.length;i++){ x0=Math.min(x0,c[i][0]); y0=Math.min(y0,c[i][1]); x1=Math.max(x1,c[i][0]); y1=Math.max(y1,c[i][1]); }
    var vert=(x0===x1);
    return vert ? {id:w.id, cells:c, vert:true,  line:x0*TILE+TILE/2, a0:y0*TILE, a1:(y1+1)*TILE}
                : {id:w.id, cells:c, vert:false, line:y0*TILE+TILE/2, a0:x0*TILE, a1:(x1+1)*TILE};
  }
  function wireOff(G,px,py){ return (G.vert?px:py)-G.line; }               // signed px across the wire
  function wireAlong(G,px,py){ var a=G.vert?py:px; return a>=G.a0 && a<G.a1; }
  function wireDist(G,px,py){ var a=G.vert?py:px, d=Math.abs(wireOff(G,px,py)), e=a<G.a0?G.a0-a:(a>G.a1?a-G.a1:0); return Math.sqrt(d*d+e*e); }
  function pegAt(G,j){ return j?G.a1-PEG_IN:G.a0+PEG_IN; }              // the end peg's spot along the wire (where its cord starts)
  function pegZone(G,j,px,py){                              // her soles right at end j's peg? -> {along,off} px, else null
    var al=Math.abs((G.vert?py:px)-pegAt(G,j)), off=Math.abs(wireOff(G,px,py));
    return (al<=END_ALONG && off<=END_SIDE) ? {along:al, off:off} : null; }
  function patchRect(cells){ var x0=1e9,y0=1e9,x1=-1,y1=-1;
    for(var i=0;i<cells.length;i++){ x0=Math.min(x0,cells[i][0]); y0=Math.min(y0,cells[i][1]); x1=Math.max(x1,cells[i][0]); y1=Math.max(y1,cells[i][1]); }
    return {x0:x0*TILE, y0:y0*TILE, x1:(x1+1)*TILE, y1:(y1+1)*TILE}; }
  function inRect(r,px,py,grow){ grow=grow||0; return px>=r.x0-grow && px<r.x1+grow && py>=r.y0-grow && py<r.y1+grow; }
  K.ready(function(K,D){ D.register('tripwires-and-spikes',{
    load:function(ctx){
      var sc=ctx.scene, st=ctx.state, M=ctx.mechanic||{}, ws=M.wires||[], ps=M.spikePatches||[], i;
      st.wires=[]; st.patches=[]; st.t=0; st.pending=null; st.push=null; st.prev=null; st.grace=350;
      st.gfx=ctx.own(sc.add.graphics().setDepth(2.6));
      for(i=0;i<ws.length;i++){ var G=wireGeom(ws[i]); G.live=!(K.get(ctx,'wire'+G.id+'.cut')||K.get(ctx,'wire'+G.id+'.spent')); G.show=0;
        var ex=G.vert?[G.line,G.a0+PEG_IN,G.line,G.a1-PEG_IN]:[G.a0+PEG_IN,G.line,G.a1-PEG_IN,G.line];
        G.p=ex; G.pegs=[K.img(ctx,texPeg(sc),ex[0],ex[1]-5,2.7), K.img(ctx,texPeg(sc),ex[2],ex[3]-5,2.7)];
        pegLook(sc,G.pegs[0],ex[0],ex[1],false); pegLook(sc,G.pegs[1],ex[2],ex[3],true);
        st.wires.push(G); }
      for(i=0;i<ps.length;i++){ var r=patchRect(ps[i]); r.id=i; r.up=K.get(ctx,'spike'+i+'.sprung');
        r.img=K.img(ctx,texSpikes(sc,r.up),(r.x0+r.x1)/2,(r.y0+r.y1)/2,2.5); spikeLook(sc,r); st.patches.push(r); }
    },
    _draw:function(ctx,so){
      var st=ctx.state, g=st.gfx, i; g.clear();
      for(i=0;i<st.wires.length;i++){ var Gp=st.wires[i]; if(!Gp.pegs[1].__r2){ pegLook(ctx.scene,Gp.pegs[0],Gp.p[0],Gp.p[1],false); pegLook(ctx.scene,Gp.pegs[1],Gp.p[2],Gp.p[3],true); } }
      for(i=0;i<st.patches.length;i++) if(st.patches[i].up) spikeLook(ctx.scene,st.patches[i]);
      for(i=0;i<st.wires.length;i++){ var G=st.wires[i], p=G.p;
        if(!G.live){                                         // cut or sprung: two limp ends at the pegs
          g.lineStyle(1,0xc9a45a,0.45); var dx=(p[2]-p[0]), dy=(p[3]-p[1]), l=Math.sqrt(dx*dx+dy*dy)||1, ux=dx/l, uy=dy/l;
          g.beginPath(); g.moveTo(p[0],p[1]); g.lineTo(p[0]+ux*10+uy*3,p[1]+uy*10+Math.abs(ux)*5+3); g.strokePath();
          g.beginPath(); g.moveTo(p[2],p[3]); g.lineTo(p[2]-ux*10+uy*3,p[3]-uy*10+Math.abs(ux)*5+3); g.strokePath();
          continue; }
        var near=so && wireDist(G,so.x,so.y)<=CUT_REACH; G.show+=((near?1:0)-G.show)*0.12;
        g.lineStyle(1,0xe6dcc0,0.10+0.24*G.show); g.beginPath(); g.moveTo(p[0],p[1]); g.lineTo(p[2],p[3]); g.strokePath();
        var ph=(st.t+G.id*870)%GLINT_EVERY;
        if(ph<GLINT_MS){ var k=ph/GLINT_MS, gx=p[0]+(p[2]-p[0])*k, gy=p[1]+(p[3]-p[1])*k, a=Math.sin(k*Math.PI);
          g.fillStyle(0xffffff,0.85*a); g.fillCircle(gx,gy,2.2); g.fillStyle(0xfff2c0,0.35*a); g.fillCircle(gx,gy,5);
          g.lineStyle(1,0xffffff,0.55*a); g.beginPath(); g.moveTo(gx-(p[2]-p[0])*0.06,gy-(p[3]-p[1])*0.06); g.lineTo(gx+(p[2]-p[0])*0.06,gy+(p[3]-p[1])*0.06); g.strokePath(); } }
    },
    _hazard:function(ctx,px,py,skip){                        // a spot the throw must not carry her onto
      var st=ctx.state, i; if(!ctx.maskFree(px,py)) return true;
      for(i=0;i<st.patches.length;i++) if(st.patches[i]!==skip && inRect(st.patches[i],px,py,2)) return true;
      for(i=0;i<st.wires.length;i++){ var G=st.wires[i]; if(G.live && wireAlong(G,px,py) && Math.abs(wireOff(G,px,py))<=BAND+4) return true; }
      return false;
    },
    tick:function(ctx,dt){
      var sc=ctx.scene, st=ctx.state, self=this, i; if(!st.wires||!K.onField(ctx)) return;
      st.t+=Math.min(dt,100);
      var so=K.soles(ctx); self._draw(ctx,so); if(!so) return;
      if(st.push){ var P=st.push; P.t+=dt; var k=Math.min(1,P.t/THROW_MS), e=1-(1-k)*(1-k);
        K.placeSoles(ctx,P.fx+(P.tx-P.fx)*e,P.fy+(P.ty-P.fy)*e-Math.sin(k*Math.PI)*10,P.dir);
        if(k>=1){ K.placeSoles(ctx,P.tx,P.ty,P.dir); st.push=null; st.grace=200; st.prev={x:P.tx,y:P.ty};
          if(!K.get(ctx,'spikes.told')){ K.set(ctx,'spikes.told',true); ctx.say(K.S('bandit.spikes')); } }
        return; }
      if(st.pending){ st.pending.t-=dt;                      // tripped: a short hurt reaction (red flash, she stands still), no fight
        var hs=sc.hero; try{ if(hs&&hs.setTint){ if(st.pending.t>0 && ((st.pending.t/90)|0)%2===0) hs.setTint(0xff6a6a); else hs.clearTint(); } }catch(e1){}
        if(st.pending.t>0) return;
        try{ if(hs&&hs.clearTint) hs.clearTint(); }catch(e3){}
        st.pending=null; st.grace=250; st.prev={x:so.x,y:so.y}; return; }
      var prev=st.prev||{x:so.x,y:so.y}; st.prev={x:so.x,y:so.y};
      if(st.grace>0){ st.grace-=dt; return; }
      if(ctx.busy()) return;
      for(i=0;i<st.wires.length;i++){ var G=st.wires[i]; if(!G.live) continue;
        var o1=wireOff(G,so.x,so.y), o0=wireOff(G,prev.x,prev.y);
        var hit=(wireAlong(G,so.x,so.y) && Math.abs(o1)<=BAND) || (o0*o1<0 && Math.abs(o0)<TILE && wireAlong(G,(so.x+prev.x)/2,(so.y+prev.y)/2));
        if(!hit) continue;
        G.live=false; K.set(ctx,'wire'+G.id+'.spent',true); st.wireDmg=(st.wireDmg||0)+K.hurt(ctx,WIRE_HIT); st.wireHits=(st.wireHits||0)+1; K.sfx('hit'); try{ sc.cameras.main.shake(180,0.008); }catch(e2){}
        st.pending={t:HURT_MS}; ctx.say(K.S('bandit.tripped')); return; }
      for(i=0;i<st.patches.length;i++){ var r=st.patches[i]; if(!inRect(r,so.x,so.y,-3)) continue;
        var dx=so.x-prev.x, dy=so.y-prev.y;
        if(Math.abs(dx)+Math.abs(dy)<0.5){ var f=[[0,1],[-1,0],[1,0],[0,-1]][so.dir||0]; dx=f[0]; dy=f[1]; }
        // back out of the patch the way she came, then two tiles more. Tried in order: against her main heading,
        // against her side heading (she came in on a slant), then the two ways left; the first that gives the full
        // two tiles wins, else the one that carries her farthest (a wall behind her must not pin her on the spikes).
        var ax=Math.abs(dx)>=Math.abs(dy), c1=ax?[dx>0?-1:1,0]:[0,dy>0?-1:1], c2=ax?[0,dy>0?-1:1]:[dx>0?-1:1,0];
        var cands=[c1,c2,[-c2[0],-c2[1]],[-c1[0],-c1[1]]], best=null, ci;
        for(ci=0;ci<cands.length;ci++){ var bx=cands[ci][0], by=cands[ci][1];
          var depth=bx<0?so.x-r.x0:bx>0?r.x1-so.x:by<0?so.y-r.y0:r.y1-so.y, want=depth+THROW, d=0, s;
          for(s=4;s<=want;s+=4){ if(s>depth+2 && self._hazard(ctx,so.x+bx*s,so.y+by*s,r)) break; if(s>depth+2) d=s; }
          var gain=d-depth; if(!best || gain>best.gain+1){ best={gain:gain,x:so.x+bx*d,y:so.y+by*d}; }
          if(gain>=THROW-6) break; }
        var x=so.x, y=so.y; if(best && best.gain>0){ x=best.x; y=best.y; } else { x=prev.x; y=prev.y; }
        if(!r.up){ r.up=true; K.set(ctx,'spike'+r.id+'.sprung',true); spikeLook(sc,r); }
        st.hits=(st.hits||0)+1; K.hurt(ctx,SPIKE_HIT); K.sfx('hit');
        st.push={fx:so.x,fy:so.y,tx:x,ty:y,t:0,dir:so.dir}; return; }
    },
    input:function(ctx){ if(ctx.state.pending||ctx.state.push) return null; },
    step:function(ctx){ if(ctx.state.pending||ctx.state.push) return false; },
    interact:function(ctx,px,py,best){
      // Only right at a wire's END peg (Chris 2026-12-07; 2026-12-10 "much closer to the edges"): her soles within
      // END_ALONG of the peg along the wire and within END_SIDE across it (either side). One step further: no button.
      var st=ctx.state, G=null, bd=1e9, end=0, i, j, d; if(!st.wires||st.pending||st.push) return null;
      for(i=0;i<st.wires.length;i++){ var W=st.wires[i]; if(!W.live) continue;
        for(j=0;j<2;j++){ var z=pegZone(W,j,px,py); if(!z) continue; d=Math.sqrt(z.along*z.along+z.off*z.off); if(d<bd){ bd=d; G=W; end=j; } } }
      if(!G || (best && bd>TILE)) return null;               // an engine object within arm's reach comes first unless the wire end is right there
      var c=end?G.cells[G.cells.length-1]:G.cells[0];
      return K.pill(px,py,{x:c[0],y:c[1]},K.S('verb.cut'),function(){
        if(!G.live) return; G.live=false; K.set(ctx,'wire'+G.id+'.cut',true); K.sfx('confirm'); ctx.say(K.S('bandit.cut')); });
    },
    free:function(ctx,px,py){                                // a live wire's end peg is a post: she stops beside it
      var st=ctx.state, i, j; if(!st.wires||st.push) return;
      for(i=0;i<st.wires.length;i++){ var G=st.wires[i]; if(!G.live || Math.abs(wireOff(G,px,py))>POST_SIDE) continue;
        for(j=0;j<2;j++) if(Math.abs((G.vert?py:px)-pegAt(G,j))<=POST_ALONG) return false; }
    },
    _debug:{ wireGeom:wireGeom, patchRect:patchRect, pegZone:pegZone, pegAt:pegAt, CUT_REACH:CUT_REACH, END_ALONG:END_ALONG, END_SIDE:END_SIDE, BAND:BAND, POST_ALONG:POST_ALONG, POST_SIDE:POST_SIDE, WIRE_HIT:WIRE_HIT, HURT_MS:HURT_MS }
  }); });
})();
