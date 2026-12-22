/* Haunted Forest: nine rooms (mechanic id `forest-rooms`).

   One floor of 60 x 45 cells is nine rooms of params.roomTiles (20 x 15) with tree walls two
   cells thick between them and a three-cell path through each gap (mechanic.exits). The camera
   stays inside the room she is in; when she walks through a gap it slides across to the next
   room (she keeps walking through the gap while it slides) and stays there. What lies outside
   the room is deep forest: dark. No stairs and no lights: the bundle's five generated floors
   and its fog are not used.

   Rooms of their own sizes (10 Dec 2026, owner: a small first room, every next one larger): when
   params.rooms lists the rooms ({id, rect:[x0,y0,x1,y1]} in cells, wall to wall; neighbours share
   their wall), those rectangles are the rooms and a room's id is its listed id. She changes room
   when she crosses the middle of the shared wall. Without params.rooms: the grid above, as before.

   Nothing to persist: the room is where she stands. */
(function boot(){
  'use strict';
  var K=window.__QOK_D2KIT_A__; if(!K){ setTimeout(boot,40); return; }
  var TILE=K.TILE, SLIDE=460;
  function find(st,r){ for(var i=0;i<st.list.length;i++){ var q=st.list[i]; if(q.id[0]===r[0]&&q.id[1]===r[1]) return q; } return null; }
  // a listed room's own part of the floor (px): out to the middle of a shared wall, to the map's edge on the rim
  function core(st,q){ var x0=q.x0+(q.x0>0?0.5:0), y0=q.y0+(q.y0>0?0.5:0), x1=q.x1+1-(q.x1<st.W-1?0.5:0), y1=q.y1+1-(q.y1<st.H-1?0.5:0);
    return {x:x0*TILE, y:y0*TILE, w:(x1-x0)*TILE, h:(y1-y0)*TILE}; }
  function roomAt(st,px,py){
    if(st.list){ var best=null, bd=1e9, i, q, c, d;
      for(i=0;i<st.list.length;i++){ q=st.list[i]; c=core(st,q);
        d=Math.max(c.x-px,0,px-c.x-c.w)+Math.max(c.y-py,0,py-c.y-c.h); if(d<bd){ bd=d; best=q; } }
      return best.id.slice(); }
    var cx=Math.floor(px/(st.rw*TILE)), cy=Math.floor(py/(st.rh*TILE));
    return [Math.max(0,Math.min(st.nx-1,cx)), Math.max(0,Math.min(st.ny-1,cy))]; }
  function rect(st,r){ if(st.list){ var q=find(st,r); return {x:q.x0*TILE, y:q.y0*TILE, w:(q.x1-q.x0+1)*TILE, h:(q.y1-q.y0+1)*TILE}; }
    return {x:r[0]*st.rw*TILE, y:r[1]*st.rh*TILE, w:st.rw*TILE, h:st.rh*TILE}; }
  function own(st,r){ return st.list ? core(st,find(st,r)) : rect(st,r); }       // where the room changes hands
  // the way from room a to room b when they are neighbours (they share a wall), else null
  function step(st,a,b){
    if(!st.list){ var dx=b[0]-a[0], dy=b[1]-a[1]; return Math.abs(dx)+Math.abs(dy)===1 ? [dx,dy] : null; }
    var A=core(st,find(st,a)), B=core(st,find(st,b)), e=1, ov=function(p,q,r,s){ return Math.min(q,s)-Math.max(p,r)>e; };
    if(Math.abs(A.x+A.w-B.x)<e && ov(A.y,A.y+A.h,B.y,B.y+B.h)) return [1,0];
    if(Math.abs(B.x+B.w-A.x)<e && ov(A.y,A.y+A.h,B.y,B.y+B.h)) return [-1,0];
    if(Math.abs(A.y+A.h-B.y)<e && ov(A.x,A.x+A.w,B.x,B.x+B.w)) return [0,1];
    if(Math.abs(B.y+B.h-A.y)<e && ov(A.x,A.x+A.w,B.x,B.x+B.w)) return [0,-1];
    return null; }
  // scroll target that frames a room: follow her inside it; a room smaller than the view is centred
  function frame(R,cam,hx,hy){
    var vw=cam.width/(cam.zoom||1), vh=cam.height/(cam.zoom||1), x, y;
    if(R.w<=vw) x=R.x-(vw-R.w)/2; else x=Math.max(R.x,Math.min(R.x+R.w-vw,hx-vw/2));
    if(R.h<=vh) y=R.y-(vh-R.h)/2; else y=Math.max(R.y,Math.min(R.y+R.h-vh,hy-vh/2));
    // POLISH (22 Dec 2026): in a room's lowest rows the room's edge would hold her under the joystick, and in its top rows
    // under the map panel. There the view goes on past the edge (it is dark out there) so that she stays near the middle.
    var up=Math.min(vh*0.5,Math.max(vh*0.42,300/(cam.zoom||1)));
    y=Math.max(hy-vh*0.56,Math.min(hy-up,y));
    var off=(cam.width-vw)/2, offy=(cam.height-vh)/2;      // Phaser scroll is measured from the unzoomed viewport
    return {x:x-off,y:y-offy};
  }
  // the dark outside a room: the cave darkness's own near-black (a greener one drew a visible rectangle), and a soft inner
  // edge of FEATHER px, so neither the room's wall nor the light of a doorway ends in a ruled line
  var DARK=0x05060a, ALPHA=0.97, FEATHER=36, BANDS=18;
  function shade(st,a,b,f){                                 // dark outside room a (and b while sliding from a to b)
    var g=st.dark, W=st.W*TILE, H=st.H*TILE, m=2000; g.clear();
    function hole(R,alpha){ g.fillStyle(DARK,alpha);
      g.fillRect(-m,-m,W+2*m,R.y+m); g.fillRect(-m,R.y+R.h,W+2*m,H-R.y-R.h+m); g.fillRect(-m,R.y,R.x+m,R.h); g.fillRect(R.x+R.w,R.y,W-R.x-R.w+m,R.h);
      var n=FEATHER/BANDS, i, k, d; for(i=0;i<BANDS;i++){ k=1-(i+0.5)/BANDS; d=i*n; g.fillStyle(DARK,alpha*k*k);   // rings, darkest at the edge
        g.fillRect(R.x+d,R.y+d,R.w-2*d,n); g.fillRect(R.x+d,R.y+R.h-d-n,R.w-2*d,n); g.fillRect(R.x+d,R.y+d+n,n,R.h-2*d-2*n); g.fillRect(R.x+R.w-d-n,R.y+d+n,n,R.h-2*d-2*n); } }
    if(!b){ hole(a,ALPHA); return; }
    var U={x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.max(a.x+a.w,b.x+b.w)-Math.min(a.x,b.x),h:Math.max(a.y+a.h,b.y+b.h)-Math.min(a.y,b.y)};
    hole(U,ALPHA); g.fillStyle(DARK,ALPHA*f); g.fillRect(a.x,a.y,a.w,a.h);   // the room she left closes behind her
  }
  K.ready(function(K,D){ D.register('forest-rooms',{
    load:function(ctx){
      var st=ctx.state, P=ctx.mechanic.params||{}, rt=P.roomTiles||[20,15];
      st.rw=rt[0]; st.rh=rt[1]; st.W=ctx.plan.width; st.H=ctx.plan.height; st.nx=Math.max(1,Math.round(st.W/st.rw)); st.ny=Math.max(1,Math.round(st.H/st.rh));
      st.list=Array.isArray(P.rooms)&&P.rooms.length ? P.rooms.map(function(r){ return {id:r.id.slice(), x0:r.rect[0], y0:r.rect[1], x1:r.rect[2], y1:r.rect[3]}; }) : null;
      st.room=null; st.slide=null; st.rooms=0;
      st.dark=ctx.own(ctx.scene.add.graphics().setDepth(40));
    },
    tick:function(ctx,dt){
      var st=ctx.state, s=K.soles(ctx); if(!s||!st.dark) return;
      if(!st.room){ st.room=roomAt(st,s.x,s.y); shade(st,rect(st,st.room)); return; }   // arrival, or Continue: the room she stands in
      if(st.slide){ st.slide.t+=Math.min(dt,100); var f=Math.min(1,st.slide.t/SLIDE);
        shade(st,rect(st,st.slide.from),rect(st,st.room),f);
        if(f>=1){ st.slide=null; shade(st,rect(st,st.room)); } return; }
      if(ctx.scene.__a1dEntryWaiting) return;
      var r=roomAt(st,s.x,s.y);
      if(r[0]===st.room[0]&&r[1]===st.room[1]) return;
      var R=own(st,r), inside=Math.min(s.x-R.x,R.x+R.w-s.x,s.y-R.y,R.y+R.h-s.y);
      if(inside<6) return;                                   // a few px in before the room changes hands: no flicker on the line
      var dir=step(st,st.room,r);
      st.slide={from:st.room,t:dir?0:SLIDE,dir:dir}; st.room=r; st.rooms++;   // not a neighbour (a warp, a rescue): cut, do not slide
    },
    input:function(ctx,stick){                               // through the gap on her own while the camera slides
      var sl=ctx.state.slide; if(sl&&sl.dir&&sl.t<SLIDE*0.75) return {x:sl.dir[0],y:sl.dir[1],m:1};
    },
    step:function(ctx){ if(ctx.state.slide) return false; },   // nothing jumps her mid-slide
    camera:function(ctx,tx,ty,cam){
      var st=ctx.state, h=ctx.hero(); if(!st.room||!h) return null;
      var cb=cam._bounds; if(cam.useBounds&&cb&&cb.y>-400){ try{ cam.setBounds(cb.x,-400,cb.width,cb.height+cb.y+400); }catch(e){} }   // room above the top row (see frame)
      var to=frame(rect(st,st.room),cam,h.x,h.y);
      if(st.slide){ var f=Math.min(1,st.slide.t/SLIDE), e=f*f*(3-2*f), fr=frame(rect(st,st.slide.from),cam,h.x,h.y);
        return {x:fr.x+(to.x-fr.x)*e,y:fr.y+(to.y-fr.y)*e}; }
      return to;
    },
    _debug:{ roomAt:roomAt, rect:rect, frame:frame, own:own, step:step }
  }); });
})();
