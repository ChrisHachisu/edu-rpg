/* Crystal Cave (Act 1): crystal order (owner ruling 3 Nov, built 2026-12-07, "A1MECH crystal").

   On every floor of crystalCave a crystal wall blocks the way to the stairs (or to the boss). A stone
   plaque right beside the wall shows the order of the coloured crystals on that floor. She touches the
   crystals (interact pill, like the other dungeon objects) in that order:
     the next crystal of the order  -> it lights and stays lit;
     any other crystal              -> every crystal goes dark again, a gentle message, no damage;
     the last crystal of the order  -> the wall melts away and stays gone (story flag, saved).
   Floor 1 has 2 crystals, floors 2-3 have 3, floors 4+ have 4.
   Grades K-2 (quizDifficulty <= 2): once she has read the plaque, a small "Order" panel sits at the top
   left and ticks off each crystal. Grade 3+ never gets it.

   HOW IT SITS ON TODAY'S FLOORS. Crystal Cave is the engine's procedural map, and its generation is
   off limits (AGENTS.md rule 6). Nothing here touches generation: after the engine has built a floor,
   this file reads it and swaps in a COPY of scene.mapData (a new array, which is also what makes
   dq-tiles redraw the window):
     * the generated crystal wall (tile 20, the old colored-keys wall) is the barrier; it becomes
       tile 23 (blocks in canMove, is drawn as plain floor by dq-tiles) and this file draws the wall;
     * the old pillars (23) are reused as crystal spots when they are on her side of the wall, the
       rest go back to floor; extra spots are dead-end cells on her side, each one checked to keep
       every cell on her side reachable (no soft-lock: the crystals and the plaque are always reachable
       without passing the wall);
     * the old plaque (18, on the wall) moves to a cell right beside the barrier, as a standing sign.
   The old puzzle is retired by emptying scene.crystalPillars (the engine's bump handler then does
   nothing on tile 23) and by never leaving a tile 18 on the floor.
   A floor the OLD puzzle already solved (flag pillars.crystalCave.f<N>.solved, the engine has
   already removed its wall) is left exactly as the engine built it.

   State (storyFlags): a1crystal.crystalCave.f<N>.solved, a1crystal.crystalCave.f<N>.read.
   Kill switch: localStorage 'qok-a1mech-crystal' = '0' -> this file does nothing (dq-tiles does not
   even load it), which is today's game with the old colored-keys puzzle.
   Art: acts-dungeons/modules/a1-art/crystal/ -- repainted 7 Dec 2026 (review2, Codex sheets the owner
   tapped "Looks right" on: crystal-pillars try3, crystal-plaque-barrier try1): crystals on cave-stone
   pedestals (dim and lit line up pixel for pixel), blank plaques (the wide one sits low in its frame, so
   plaqueTex places its gems lower), the crystal wall (fitted to the 229:128 frame) and the four gems.
   Same file names and frames as the 3 Nov demo art. */
(function boot(){
  'use strict';
  try{ if(window.localStorage.getItem('qok-a1mech-crystal')==='0') return; }catch(e){}
  if(window.__QOK_A1CRYSTAL__) return;
  var MAP='crystalCave', TILE=48, ART='acts-dungeons/modules/a1-art/crystal/';
  var BLOCK={1:1,4:1,5:1,7:1,14:1,18:1,20:1,23:1,28:1};          // canMove()'s dungeon blockers (+ the wall)
  var KINDS=['blue','red','green','gold'];                       // art index = kind: 0 diamond, 1 circle, 2 hexagon, 3 star
  var GLOW=[[96,156,255],[255,86,104],[84,232,134],[255,206,72]];
  var STR={
    en:{ touch:'Touch', read:'Read', look:'Look', title:'Order',
      blue:'Blue', red:'Red', green:'Green', gold:'Yellow',
      readMsg:'The plaque shows the crystal order:\n{list}\nTouch the crystals in this order.',
      lit:'{color} crystal lit! ({n} of {N})',
      wrong:'The crystals went dark. Let\'s try again! Touch them in the order on the plaque by the crystal wall.',
      solved:'All the crystals shine! The crystal wall melts away.',
      wall:'A wall of crystal blocks the way. The plaque beside it shows the order.',
      hum:'The crystal glows softly.', close:'Tap to close' },
    ja:{ touch:'さわる', read:'よむ', look:'しらべる', title:'じゅんばん',
      blue:'あお', red:'あか', green:'みどり', gold:'きいろ',
      readMsg:'せきばんに クリスタルの じゅんばんが ある。\n{list}\nこの じゅんばんで クリスタルに さわろう。',
      lit:'{color}の クリスタルが ひかった！（{n}/{N}）',
      wrong:'クリスタルの ひかりが きえた。もういちど！ かべの よこの せきばんの じゅんばんで さわろう。',
      solved:'すべての クリスタルが かがやいた！ クリスタルの かべが とけて きえた。',
      wall:'クリスタルの かべが みちを ふさいでいる。よこの せきばんに じゅんばんが かいてある。',
      hum:'クリスタルが しずかに ひかっている。', close:'タップで とじる' },
    jaKanji:{ touch:'触る', read:'読む', look:'調べる', title:'順番',
      blue:'青', red:'赤', green:'緑', gold:'黄色',
      readMsg:'石板に クリスタルの 順番が ある。\n{list}\nこの 順番で クリスタルに 触ろう。',
      lit:'{color}の クリスタルが 光った！（{n}/{N}）',
      wrong:'クリスタルの 光が 消えた。もう一度！ 壁の 横の 石板の 順番で 触ろう。',
      solved:'すべての クリスタルが 輝いた！ クリスタルの 壁が 溶けて 消えた。',
      wall:'クリスタルの 壁が 道を ふさいでいる。横の 石板に 順番が 書いてある。',
      hum:'クリスタルが 静かに 光っている。', close:'タップで 閉じる' }
  };
  function Q(){ return window.__QOK; }
  function gs(){ try{ return Q().state(); }catch(e){ return window.__GAME_STATE__||null; } }
  function pst(){ var t=gs(); return t&&t.player&&t.player.state; }
  function loc(){ var l='en'; try{ l=Q().loc()||'en'; }catch(e){} if(l!=='ja') return 'en'; var s=pst(); return (s&&s.kanjiMode)?'jaKanji':'ja'; }
  function S(k,v){ var t=STR[loc()], s=(t&&t[k]!==undefined)?t[k]:STR.en[k]; if(v) for(var n in v) s=s.split('{'+n+'}').join(v[n]); return s; }
  function flags(){ var s=pst(); if(!s) return {}; if(!s.storyFlags) s.storyFlags={}; return s.storyFlags; }
  function fk(floor,n){ return 'a1crystal.'+MAP+'.f'+floor+'.'+n; }
  function grade(){ var s=pst(), g=s&&s.quizDifficulty; if(g==='k'||g==='K') return 0; var n=parseInt(g,10); return isNaN(n)?99:n; }
  function sfx(n){ try{ var a=Q().audio; if(a&&a.playSfx) a.playSfx(n); }catch(e){} }
  function countFor(floor){ return floor<=1?2:(floor<=3?3:4); }

  // ---- art ---------------------------------------------------------------------------------------
  var IMG={}, NAMES=['barrier','plaque-blank','plaque-blank-wide','dim0','dim1','dim2','dim3','lit0','lit1','lit2','lit3','gem0','gem1','gem2','gem3'];
  NAMES.forEach(function(n){ var im=new Image(); im.onload=function(){ im.__ok=true; }; im.src=ART+n+'.png'; IMG[n]=im; });
  function artReady(){ for(var i=0;i<NAMES.length;i++) if(!IMG[NAMES[i]].__ok) return false; return true; }
  function texOf(scene,n){ var key='a1c_'+n; if(!scene.textures.exists(key)){ try{ scene.textures.addImage(key,IMG[n]); }catch(e){} } return key; }
  // ONE crystal design for every colour (Chris 10 Dec: "the crystals in the sequence can all be the same design"):
  // the painted blue crystal (dim0 / lit0) recoloured. Its bright glass (value > ~0.5) takes the colour, its dark
  // stone pedestal keeps the paint. On the floor: three shared layers (stone as painted, the glass in grey that is
  // tinted per colour, a white shine), so every crystal uses the same textures; in the popup, the order HUD and the
  // floor plaque: the same recolour baked into a small canvas per colour.
  var RC={};
  function rcBase(st){ var key='b'+st; if(RC[key]) return RC[key];
    var im=IMG[st+'0'], W=im.width, H=im.height, c=document.createElement('canvas'); c.width=W; c.height=H;
    var g=c.getContext('2d'); g.drawImage(im,0,0); var d=g.getImageData(0,0,W,H).data, n=W*H, w=new Float32Array(n), L=new Float32Array(n), vals=[], i;
    for(i=0;i<n;i++){ var r=d[i*4], gg=d[i*4+1], b=d[i*4+2], a=d[i*4+3], V=Math.max(r,gg,b)/255;
      w[i]=Math.max(0,Math.min(1,(V-0.42)/0.16)); L[i]=(0.3*r+0.59*gg+0.11*b)/255; if(a>40&&w[i]>0.5) vals.push(L[i]); }
    vals.sort(function(p,q){ return p-q; }); var m=vals.length?vals[Math.floor(vals.length*0.98)]:1;
    for(i=0;i<n;i++) L[i]=Math.max(0,Math.min(1.15,L[i]/m));
    return (RC[key]={W:W,H:H,d:d,w:w,L:L});
  }
  function rcCanvas(st,layer,k){                                 // layer: 'full' (needs k) | 'stone' | 'glass' | 'shine'
    var key=st+layer+(layer==='full'?k:''); if(RC[key]) return RC[key];
    var B=rcBase(st), c=document.createElement('canvas'); c.width=B.W; c.height=B.H;
    var g=c.getContext('2d'), out=g.createImageData(B.W,B.H), o=out.data, d=B.d, col=GLOW[k||0];
    for(var i=0;i<B.W*B.H;i++){ var w=B.w[i], Ln=B.L[i], a=d[i*4+3], p=i*4, ch;
      if(layer==='full'){ var hi=Math.max(0,Ln-0.85)*255*0.8;
        for(ch=0;ch<3;ch++) o[p+ch]=Math.max(0,Math.min(255,d[p+ch]*(1-w)+w*(Ln*col[ch]+hi))); o[p+3]=a; }
      else if(layer==='stone'){ o[p]=d[p]; o[p+1]=d[p+1]; o[p+2]=d[p+2]; o[p+3]=a*(1-w); }
      else if(layer==='glass'){ var gv=Math.min(1,Ln)*255; o[p]=o[p+1]=o[p+2]=gv; o[p+3]=w>0.01?a:0; }
      else { o[p]=o[p+1]=o[p+2]=255; o[p+3]=a*w*Math.max(0,Math.min(1,(Ln-0.85)/0.3))*0.35; } }
    g.putImageData(out,0,0); return (RC[key]=c);
  }
  function rcTex(scene,st,layer){ var key='a1c_x'+layer+'_'+st; if(!scene.textures.exists(key)){ try{ scene.textures.addCanvas(key,rcCanvas(st,layer)); }catch(e){} } return key; }
  function rcURL(k){ var key='url'+k; return RC[key]||(RC[key]=rcCanvas('lit','full',k).toDataURL()); }
  function tintOf(k){ var c=GLOW[k]; return (c[0]<<16)|(c[1]<<8)|c[2]; }
  function glowTex(scene,k){ var key='a1c_glow'+k; if(scene.textures.exists(key)) return key;
    var t=scene.textures.createCanvas(key,128,128), g=t.getContext(), c=GLOW[k], gr=g.createRadialGradient(64,64,2,64,64,64);
    gr.addColorStop(0,'rgba('+c+',0.85)'); gr.addColorStop(0.45,'rgba('+c+',0.32)'); gr.addColorStop(1,'rgba('+c+',0)');
    g.fillStyle=gr; g.fillRect(0,0,128,128); t.refresh(); return key; }
  // The plaque: the blank stone sign with this floor's gems cut in, left to right, and 1..n order dots under them.
  function plaqueTex(scene,kinds){
    var key='a1c_plaque_'+kinds.join(''); if(scene.textures.exists(key)) return key;
    // 10 Dec: only the stone frame (no post), so on the floor it reads as a plate set in the ground
    var wide=kinds.length>3, base=IMG[wide?'plaque-blank-wide':'plaque-blank'], W=base.width, H=wide?101:97;
    var t=scene.textures.createCanvas(key,W,H), g=t.getContext(); g.drawImage(base,0,0);
    // the plain face of each blank (review2 art, 7 Dec): gems across x0..x1 centred at gy (size s), order dots at dy.
    // The wide blank sits low in its frame (its art is wider than the frame's aspect), so its face is lower.
    var F=wide?{x0:26,x1:W-26,gy:55,dy:79,s:31}:{x0:24,x1:W-24,gy:44,dy:69,s:34};
    var x0=F.x0, x1=F.x1, n=kinds.length, pitch=(x1-x0)/n, gy=F.gy, dy=F.dy;
    // 10 Dec: the one crystal design in each colour (not four gem shapes), standing on the face, left to right
    for(var i=0;i<n;i++){ var cx=x0+pitch*(i+0.5), cr=rcCanvas('lit','full',kinds[i]), ch=Math.min(dy+6-(gy-F.s/2)+8,pitch*1.25*157/125), cw=ch*125/157;
      g.drawImage(cr,cx-cw/2,dy+8-ch,cw,ch); }
    t.refresh(); return key;
  }

  // ---- layout (deterministic from the generated floor) -------------------------------------------
  function rng(seed){ var s=seed>>>0||1; return function(){ s=(s*1664525+1013904223)>>>0; return s/4294967296; }; }
  function flood(map,starts,blocked){
    var H=map.length, W=map[0].length, seen=new Uint8Array(W*H), q=[], i;
    for(i=0;i<starts.length;i++){ var s=starts[i]; if(!seen[s[1]*W+s[0]]){ seen[s[1]*W+s[0]]=1; q.push(s); } }
    while(q.length){ var c=q.shift(), d=[[1,0],[-1,0],[0,1],[0,-1]];
      for(i=0;i<4;i++){ var x=c[0]+d[i][0], y=c[1]+d[i][1]; if(x<0||y<0||x>=W||y>=H) continue; var k=y*W+x;
        if(seen[k]||blocked(x,y)) continue; seen[k]=1; q.push([x,y]); } }
    return seen;
  }
  function find(map,t){ var o=[]; for(var y=0;y<map.length;y++) for(var x=0;x<map[y].length;x++) if(map[y][x]===t) o.push([x,y]); return o; }
  function layout(map,floor){
    var W=map[0].length, H=map.length, bars=find(map,20); if(!bars.length) return null;
    var up=find(map,6)[0], goal=find(map,9)[0]||find(map,7)[0]; if(!up) return null;
    var isBar={}; bars.forEach(function(b){ isBar[b[0]+','+b[1]]=1; });
    var old23=find(map,23), old18=find(map,18), oldSet={};
    old23.concat(old18).forEach(function(c){ oldSet[c[0]+','+c[1]]=1; });
    // her side of the wall, with the old puzzle's objects counted as floor (they are cleared below)
    function base(x,y){ var t=map[y][x]; if(oldSet[x+','+y]||isBar[x+','+y]) return false; return !!BLOCK[t]; }   // the wall itself is judged by blk
    var taken={};
    function blk(x,y){ return isBar[x+','+y] || taken[x+','+y] || base(x,y); }
    var R=flood(map,[up],blk), rc=0, i; for(i=0;i<R.length;i++) rc+=R[i];
    function inR(x,y){ return x>=0&&y>=0&&x<W&&y<H&&R[y*W+x]===1; }
    // a cell can take a blocking object if, with it, every other cell of her side is still reachable from the stairs
    // and, with the wall open, the goal still is
    function safe(x,y){
      taken[x+','+y]=1;
      var s=flood(map,[up],blk), n=0, k; for(k=0;k<s.length;k++) n+=s[k];
      var ok=(n===rc-Object.keys(taken).length);
      if(ok && goal){ var s2=flood(map,[up],function(a,b){ if(a===goal[0]&&b===goal[1]) return false; return taken[a+','+b]||base(a,b); });   /* the boss (7) is solid: reaching its cell = standing beside it */ ok=!!s2[goal[1]*W+goal[0]]; }
      if(!ok) delete taken[x+','+y];
      return ok;
    }
    function nb(x,y){ var n=0, d=[[1,0],[-1,0],[0,1],[0,-1]]; for(var k=0;k<4;k++) if(inR(x+d[k][0],y+d[k][1])) n++; return n; }
    function objNear(x,y){ for(var dy=-1;dy<=1;dy++) for(var dx=-1;dx<=1;dx++){ var r=map[y+dy], t=r&&r[x+dx]; if(t===4||t===8||t===14||t===7||t===9||t===6) return true; } return false; }   // never crowd a chest, a crystal, the stairs or the boss
    function nearStairs(x,y){ return Math.abs(x-up[0])+Math.abs(y-up[1])<=2 || (goal&&Math.abs(x-goal[0])+Math.abs(y-goal[1])<=2); }
    // plaque: right beside the wall, on her side
    var cand=[], x, y;
    for(y=0;y<H;y++) for(x=0;x<W;x++){ if(!inR(x,y)||(x===up[0]&&y===up[1])||nearStairs(x,y)||objNear(x,y)) continue;
      var dmin=99, front=false; bars.forEach(function(b){ var d=Math.max(Math.abs(b[0]-x),Math.abs(b[1]-y)); if(d<dmin) dmin=d;
        if(Math.abs(b[0]-x)+Math.abs(b[1]-y)===1) front=true; });
      if(dmin>3) continue;
      cand.push({x:x,y:y,s:dmin*10+(front?6:0)+(oldSet[x+','+y]&&map[y][x]===18?-2:0)+(4-nb(x,y))*-1}); }
    cand.sort(function(a,b){ return a.s-b.s || a.y-b.y || a.x-b.x; });
    var plaque=null; for(i=0;i<cand.length&&!plaque;i++) if(safe(cand[i].x,cand[i].y)) plaque=[cand[i].x,cand[i].y];
    // crystals: the old pillars on her side first, then dead ends far from the stairs, spread apart
    var N=countFor(floor), dist=flood(map,[up],blk), crys=[];
    var bd=(function(){ var Wd=new Int32Array(W*H).fill(-1), q=[up]; Wd[up[1]*W+up[0]]=0;
      while(q.length){ var c=q.shift(), d=[[1,0],[-1,0],[0,1],[0,-1]]; for(var k=0;k<4;k++){ var a=c[0]+d[k][0], b=c[1]+d[k][1];
        if(!inR(a,b)||Wd[b*W+a]>=0) continue; Wd[b*W+a]=Wd[c[1]*W+c[0]]+1; q.push([a,b]); } } return Wd; })();
    function far(x,y,min){ for(var k=0;k<crys.length;k++) if(Math.abs(crys[k][0]-x)+Math.abs(crys[k][1]-y)<min) return false;
      if(plaque && Math.abs(plaque[0]-x)+Math.abs(plaque[1]-y)<3) return false;
      for(k=0;k<bars.length;k++) if(Math.abs(bars[k][0]-x)+Math.abs(bars[k][1]-y)<2) return false; return true; }
    old23.forEach(function(c){ if(crys.length<N && inR(c[0],c[1]) && !nearStairs(c[0],c[1]) && !objNear(c[0],c[1]) && far(c[0],c[1],5) && safe(c[0],c[1])) crys.push(c); });
    var ends=[], rest=[];
    for(y=0;y<H;y++) for(x=0;x<W;x++){ if(!inR(x,y)||taken[x+','+y]||nearStairs(x,y)||objNear(x,y)) continue; (nb(x,y)<=1?ends:rest).push([x,y,bd[y*W+x]]); }
    ends.sort(function(a,b){ return b[2]-a[2]||a[1]-b[1]||a[0]-b[0]; }); rest.sort(function(a,b){ return b[2]-a[2]||a[1]-b[1]||a[0]-b[0]; });
    [8,5,3,2].forEach(function(min){ [ends,rest].forEach(function(L){ for(var k=0;k<L.length&&crys.length<N;k++){ var c=L[k];
      if(!taken[c[0]+','+c[1]] && far(c[0],c[1],min) && safe(c[0],c[1])) crys.push([c[0],c[1]]); } }); });
    if(crys.length<2) return null;
    // colours and order: seeded by the floor, so the same floor always asks the same order
    var r=rng(floor*7919+W*31+H), kinds=crys.length>3?[0,1,2,3]:[0,1,2], k2, j, tmp;
    for(k2=kinds.length-1;k2>0;k2--){ j=Math.floor(r()*(k2+1)); tmp=kinds[k2]; kinds[k2]=kinds[j]; kinds[j]=tmp; }
    var C=crys.map(function(c,ix){ return {x:c[0],y:c[1],kind:kinds[ix]}; });
    var seq=C.map(function(c,ix){ return ix; });
    function straight(q){ var up1=true, dn=true; for(var a=1;a<q.length;a++){ if(q[a]!==q[a-1]+1) up1=false; if(q[a]!==q[a-1]-1) dn=false; } return up1||dn; }
    for(var tries=0;tries<8&&(tries===0||(seq.length>2&&straight(seq)));tries++)      // not simply "along the corridor" (the spots come sorted by distance)
      for(k2=seq.length-1;k2>0;k2--){ j=Math.floor(r()*(k2+1)); tmp=seq[k2]; seq[k2]=seq[j]; seq[j]=tmp; }
    return { bars:bars, up:up, goal:goal, plaque:plaque, crystals:C, seq:seq, old23:old23, old18:old18, R:R, W:W, H:H };
  }

  // ---- A1D2 (11 Dec): a floor on the acts-dungeons system carries its puzzle in the plan --------------
  // mechanic {id:'a1-crystal-order', gate:[[x,y]..], crystals:[{x,y,color}], order:[crystal index..], plaque:[x,y]}.
  // Nothing is searched for on such a floor: no tile 20, no old pillars, no seeded spots.
  function planOwned(scene){ var id=''; try{ var h=window.__A1MECH_HOST__, fl=h&&h.floor(scene); id=fl&&fl.mechanic&&fl.mechanic.id; }catch(e){} return !!id; }
  function planFloor(scene){
    try{ var h=window.__A1MECH_HOST__, fl=h&&h.floor(scene), me=fl&&fl.mechanic;
      return (me&&me.id==='a1-crystal-order'&&me.gate&&me.crystals)?fl:null; }catch(e){ return null; }
  }
  function layoutPlan(map,fl){
    var me=fl.mechanic, W=map[0].length, H=map.length, A=fl.assets||[], up=null, goal=null, i;
    for(i=0;i<A.length&&!up;i++) if(A[i].kind==='stairsUp'||(A[i].kind==='mouth'&&!A[i].extra)) up=[A[i].x,A[i].y];
    for(i=0;i<A.length&&!goal;i++) if(A[i].kind==='stairsDown'||A[i].kind==='boss') goal=[A[i].x,A[i].y];
    if(!up) return null;
    var bars=me.gate.map(function(c){ return [c[0],c[1]]; }), isBar={}; bars.forEach(function(b){ isBar[b[0]+','+b[1]]=1; });
    var C=me.crystals.map(function(c){ var k=KINDS.indexOf(c.color); return {x:c.x,y:c.y,kind:k<0?0:k}; }), isC={};
    C.forEach(function(c){ isC[c.x+','+c.y]=1; });
    var R=flood(map,[up],function(x,y){ return isBar[x+','+y]||isC[x+','+y]||(!!BLOCK[map[y][x]]&&!(x===up[0]&&y===up[1])); });
    var seq=(me.order&&me.order.length===C.length)?me.order.slice():C.map(function(c,ix){ return ix; });
    return { bars:bars, up:up, goal:goal, plaque:me.plaque||null, crystals:C, seq:seq, old23:[], old18:[], R:R, W:W, H:H, plan:true };
  }

  // ---- runtime -----------------------------------------------------------------------------------
  var L=null;            // the live floor
  var pillEl=null, pillTarget=null, panelEl=null;
  function teardown(){
    if(L){ (L.objs||[]).forEach(function(o){ try{ o.destroy(); }catch(e){} }); }
    L=null; pillHide(); panelDrop(); tabletClose();
  }
  function solvedFlag(floor){ return !!flags()[fk(floor,'solved')]; }
  function apply(scene){
    var floor=scene.currentFloor||1, src=scene.mapData;
    teardown();
    if(!src||!src.length) return;
    if(flags()['pillars.'+MAP+'.f'+floor+'.solved']){ L={scene:scene,floor:floor,mapRef:src,none:true,objs:[]}; return; }   // the old puzzle opened it already
    var pf=planFloor(scene), lay=pf?layoutPlan(src,pf):(planOwned(scene)?null:layout(src,floor));
    if(!lay){ L={scene:scene,floor:floor,mapRef:src,none:true,objs:[]}; return; }
    var m=src.map(function(r){ return r.slice(); }), solved=solvedFlag(floor);
    lay.old23.forEach(function(c){ m[c[1]][c[0]]=0; }); lay.old18.forEach(function(c){ m[c[1]][c[0]]=0; });
    lay.bars.forEach(function(c){ m[c[1]][c[0]]=solved?0:23; });
    lay.crystals.forEach(function(c){ m[c.y][c.x]=23; });
    // the plaque is a plate in the floor now (10 Dec): its cell stays walkable, it blocks no route
    scene.crystalPillars=[]; scene.crystalSequence=[]; scene.crystalActivated=[]; scene.crystalSequenceColors=[];
    scene.mapData=m;
    L={ scene:scene, floor:floor, mapRef:m, lay:lay, solved:solved, n:0, lit:lay.crystals.map(function(){ return false; }),
        objs:[], t0:Date.now(), clock:0, checked:false, read:!!flags()[fk(floor,'read')] };
    build();
  }
  function nudge(scene,hx,hy){
    var m=scene.mapData, best=null, bd=1e9;
    for(var y=Math.max(0,hy-4);y<=Math.min(m.length-1,hy+4);y++) for(var x=Math.max(0,hx-4);x<=Math.min(m[0].length-1,hx+4);x++){
      if(BLOCK[m[y][x]]) continue; var d=Math.abs(x-hx)+Math.abs(y-hy); if(d<bd){ bd=d; best=[x,y]; } }
    if(!best) return;
    scene.heroTileX=best[0]; scene.heroTileY=best[1]; scene.hero.x=best[0]*TILE+TILE/2; scene.hero.y=best[1]*TILE+TILE/2;
    if(L&&L.lay&&L.lay.plan){ try{ scene.hero.y-=window.__A1MECH_HOST__.footDy(scene); }catch(e){} }   // A1D2: her soles on that cell
    try{ scene.updatePosition(); scene.updateCamera(); }catch(e){}
  }
  function build(){
    if(!L||L.none||L.built||!artReady()) return;
    var sc=L.scene, lay=L.lay; L.built=true;
    // crystals: glow (under), dim, lit
    L.cv=lay.crystals.map(function(c,i){
      var cx=c.x*TILE+TILE/2, by=c.y*TILE+TILE+2;
      var glow=sc.add.image(cx,by-28,glowTex(sc,c.kind)).setDepth(3.4).setAlpha(0).setScale(1.25); try{ glow.setBlendMode('ADD'); }catch(e){}
      // one design: the same three layers for every crystal, the glass tinted in its colour (dim under, lit over)
      function layers(st,base){ return ['glass','stone','shine'].map(function(ly,j){ var im=sc.add.image(cx,by,rcTex(sc,st,ly)).setOrigin(0.5,1).setDisplaySize(60,75).setDepth(base+j*0.001);
        if(ly==='glass') im.setTint(tintOf(c.kind)); im.__by=c.y; im.__ly=ly; im.__k=c.kind; L.objs.push(im); return im; }); }
      L.objs.push(glow);
      var dimL=layers('dim',3.5), litL=layers('lit',3.51); litL.forEach(function(o){ o.setAlpha(0); });
      return {glow:glow,dim:dimL[0],lit:litL[0],dimL:dimL,litL:litL,k:0};
    });
    // the wall: one sprite per straight run of barrier cells
    L.bv=[];
    if(!L.solved){ var runs=runsOf(lay.bars);
      runs.forEach(function(r){ var x0=r[0][0], y0=r[0][1], x1=r[r.length-1][0], y1=r[r.length-1][1], horiz=(y0===y1);
        var w=horiz?(x1-x0+1)*TILE+26:TILE+26, h=w*128/229;
        var cx=(x0+x1+1)*TILE/2, by=(Math.max(y0,y1)+1)*TILE+4;
        var im=sc.add.image(cx,by,texOf(sc,'barrier')).setOrigin(0.5,1).setDisplaySize(w,horiz?h:Math.max(h,(y1-y0+1)*TILE+20)).setDepth(3.5);
        var gl=sc.add.image(cx,by-h*0.5,glowTex(sc,0)).setDepth(3.4).setAlpha(0.35).setScale(w/90,h/90); try{ gl.setBlendMode('ADD'); }catch(e){}
        im.__by=Math.max(y0,y1); L.objs.push(gl,im); L.bv.push({im:im,gl:gl,w:w,h:h}); }); }
    // the plaque
    if(lay.plaque){ var px=lay.plaque[0]*TILE+TILE/2, pby=lay.plaque[1]*TILE+TILE+2, kinds=lay.seq.map(function(i){ return lay.crystals[i].kind; });
      // 10 Dec ("way too in the way and way too large"): a small plate set flush in the floor, one cell, walkable;
      // reading it opens the big tablet popup
      var key=plaqueTex(sc,kinds), wide=kinds.length>3, w2=wide?46:44;
      var pq=sc.add.image(px,lay.plaque[1]*TILE+TILE/2+2,key).setOrigin(0.5,0.5).setDisplaySize(w2,w2*(wide?101:97)/(wide?201:161)).setDepth(3.3).setAlpha(0.92);
      pq.__by=lay.plaque[1]; L.objs.push(pq); L.pq=pq; }
    paint();
  }
  function runsOf(cells){
    var s=cells.slice().sort(function(a,b){ return a[1]-b[1]||a[0]-b[0]; }), out=[], used={};
    s.forEach(function(c){ if(used[c]) return; var run=[c]; used[c]=1; var nx=c[0]+1;
      while(s.some(function(d){ return d[0]===nx&&d[1]===c[1]; })){ var d=[nx,c[1]]; used[d]=1; run.push(d); nx++; }
      if(run.length===1){ var ny=c[1]+1; while(s.some(function(d){ return d[0]===c[0]&&d[1]===ny&&!used[d]; })){ var e=[c[0],ny]; used[e]=1; run.push(e); ny++; } }
      out.push(run); });
    return out;
  }
  function paint(){ if(!L||!L.cv) return; L.cv.forEach(function(v,i){ var on=L.solved||L.lit[i]; v.on=on; }); }
  function open(quiet){
    var sc=L.scene, m=sc.mapData;
    L.lay.bars.forEach(function(c){ m[c[1]][c[0]]=0; });
    L.solved=true; var F=flags(); F[fk(L.floor,'solved')]=true;
    try{ var SV=window.__QOK_SAVES__; if(!(SV&&SV.autoSaveNow&&SV.autoSaveNow(true))) gs().saveGame(); }catch(e){ try{ gs().saveGame(); }catch(e2){} }   // dungeon saves are auto saves
    (L.bv||[]).forEach(function(b){
      if(quiet){ try{ b.im.destroy(); b.gl.destroy(); }catch(e){} return; }
      try{ sc.tweens.add({targets:b.im,alpha:0,scaleY:b.im.scaleY*0.6,duration:1400,ease:'Sine.easeIn',onComplete:function(){ try{ b.im.destroy(); }catch(e){} }});
           sc.tweens.add({targets:b.gl,alpha:0.9,duration:500,yoyo:true,onComplete:function(){ try{ b.gl.destroy(); }catch(e){} }}); }catch(e){}
      for(var j=0;j<16;j++) (function(j){ try{ var p=sc.add.image(b.im.x+(Math.random()-0.5)*b.w,b.im.y-b.h*0.4,glowTex(sc,j%4)).setDepth(10.6).setScale(0.12); p.setBlendMode('ADD');
        sc.tweens.add({targets:p,y:p.y-50-Math.random()*50,alpha:0,duration:900+Math.random()*700,delay:j*50,onComplete:function(){ p.destroy(); }}); }catch(e){} })(j);
    });
    L.bv=[];
    if(!quiet){ try{ sc.cameras.main.flash(400,220,235,255); }catch(e){} sfx('confirm'); }
  }
  function touch(i){
    if(!L||L.none) return 'none';
    var sc=L.scene, c=L.lay.crystals[i]; if(!c) return 'none';
    if(L.solved){ sc.showMessage(S('hum')); return 'hum'; }
    if(L.lit[i]) return 'already';
    if(L.lay.seq[L.n]===i){
      L.lit[i]=true; L.n++; paint(); sfx('confirm');
      var v=L.cv&&L.cv[i]; if(v){ try{ var ring=sc.add.image(v.dim.x,v.dim.y-10,glowTex(sc,c.kind)).setDepth(10.6).setScale(0.3).setAlpha(0.9); ring.setBlendMode('ADD');
        sc.tweens.add({targets:ring,scale:2.2,alpha:0,duration:700,onComplete:function(){ ring.destroy(); }}); }catch(e){} }
      if(L.n>=L.lay.seq.length){ open(false); sc.showMessage(S('solved')); return 'solved'; }
      floatText(sc,c,S('lit',{color:S(KINDS[c.kind]),n:L.n,N:L.lay.seq.length}));
      return 'lit';
    }
    // wrong: every crystal goes dark, nothing else happens to her
    L.lit=L.lit.map(function(){ return false; }); L.n=0; paint(); sfx('error');
    try{ sc.cameras.main.shake(160,0.004); }catch(e){}
    sc.showMessage(S('wrong'));
    return 'wrong';
  }
  function floatText(sc,c,txt){
    try{ var t=sc.add.text(c.x*TILE+TILE/2,c.y*TILE-40,txt,{fontSize:'15px',fontFamily:'sans-serif',color:'#ffffff',stroke:'#10131c',strokeThickness:4}).setOrigin(0.5,1).setDepth(11);
      sc.tweens.add({targets:t,y:t.y-24,alpha:0,delay:900,duration:700,onComplete:function(){ t.destroy(); }}); L.objs.push(t); }catch(e){}
  }
  function readPlaque(){
    if(!L||L.none) return;
    var lay=L.lay, names=lay.seq.map(function(i){ return S(KINDS[lay.crystals[i].kind]); });
    flags()[fk(L.floor,'read')]=true; L.read=true;
    tabletOpen(lay.seq.map(function(i){ return lay.crystals[i].kind; }),S('readMsg',{list:names.join(' → ')}));
  }
  // ---- the big tablet popup (10 Dec): the painted plaque, large, the order in big crystals over the screen;
  //      a tap anywhere or any step closes it ------------------------------------------------------------
  var tabEl=null, tabAt=null, tabT=0;
  function tabletOpen(kinds,text){
    tabletClose(); pillEnsure(); var sc=L.scene;
    var el=document.createElement('div'); el.id='a1cTablet'; el.setAttribute('role','dialog');
    var h='<div class="t" style="background-image:url('+ART+'plaque-blank-wide.png)"><div class="row">';
    kinds.forEach(function(k,i){ h+='<div class="c" data-kind="'+KINDS[k]+'"><img data-base="crystal" alt="'+S(KINDS[k])+'" src="'+rcURL(k)+'"><b>'+(i+1)+'</b></div>'; if(i<kinds.length-1) h+='<i>›</i>'; });
    h+='</div></div><p class="m"></p><p class="h"></p>';
    el.innerHTML=h; var ln=text.split('\n'); el.querySelector('.m').textContent=ln.length>1?ln[1]:text; el.querySelector('.h').textContent=S('close');
    el.__text=text;
    var close=function(e){ if(Date.now()-tabT<250) return; if(e){ e.preventDefault(); e.stopPropagation(); } tabletClose(); };
    el.addEventListener('pointerdown',close);
    (document.getElementById('touch-controls')||document.body).appendChild(el);
    tabEl=el; tabT=Date.now(); tabAt=heroCell(sc); sfx('confirm');
  }
  function tabletClose(){ if(tabEl){ try{ tabEl.parentNode.removeChild(tabEl); }catch(e){} } tabEl=null; tabAt=null; }
  window.addEventListener('keydown',function(e){ if(tabEl&&Date.now()-tabT>250&&/^(Arrow\w+|[wasdzx ]|Enter|Escape)$/i.test(e.key||'')) tabletClose(); },true);
  // ---- the interact pill: the same look and place as dq-tiles' #a1mInteract -----------------------
  function pillEnsure(){
    if(pillEl) return pillEl;
    var st=document.createElement('style');
    st.textContent='#a1cInteract{position:fixed;left:50%;bottom:calc(260px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);'+
      'padding:10px 22px;border-radius:999px;background:rgba(21,22,28,.88);border:1px solid rgba(201,169,97,.55);color:#f0e6c8;'+
      'font-size:15px;font-weight:500;letter-spacing:.02em;white-space:nowrap;box-shadow:0 0 10px rgba(0,0,0,.4);opacity:0;pointer-events:none;'+
      'transition:opacity .12s ease;touch-action:manipulation;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;z-index:5;}'+
      '#a1cInteract.a1c-show{opacity:1;pointer-events:auto;}#a1cInteract:active{background:rgba(46,38,20,.94);}'+
      '#a1cOrder{position:fixed;left:7px;padding:6px 10px 6px 10px;border-radius:12px;background:rgba(10,12,22,.84);border:1px solid rgba(255,255,255,.22);'+
      'color:#cfd4ea;font-size:11px;font-weight:600;letter-spacing:.06em;display:flex;align-items:center;gap:6px;z-index:5;pointer-events:none;'+
      'box-shadow:0 0 10px rgba(0,0,0,.4);transform-origin:left center;animation:a1cPop .35s ease-out;}'+
      '#a1cOrder .g{position:relative;width:26px;height:26px;display:inline-block;}#a1cOrder .g img{width:26px;height:26px;opacity:.6;}'+
      '#a1cOrder .g.next img{opacity:1;filter:drop-shadow(0 0 5px rgba(255,255,255,.9));}#a1cOrder .g.done img{opacity:1;}'+
      '#a1cOrder .g.done:after{content:"";position:absolute;left:7px;top:17px;width:12px;height:6px;border-left:3px solid #8fe0ad;border-bottom:3px solid #8fe0ad;transform:rotate(-45deg);}'+
      '#a1cTablet{position:fixed;inset:0;z-index:30;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(6,8,16,.6);animation:a1cFade .28s ease-out;touch-action:manipulation;}'+
      '#a1cTablet .t{position:relative;width:min(92vw,560px);aspect-ratio:201/134;background-size:100% 100%;filter:drop-shadow(0 8px 18px rgba(0,0,0,.6));}'+
      '#a1cTablet .row{position:absolute;left:12%;right:12%;top:13%;height:52%;display:flex;align-items:center;justify-content:center;gap:2%;}'+
      '#a1cTablet .c{position:relative;height:100%;flex:0 1 auto;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;}'+
      '#a1cTablet .c img{height:84%;max-width:100%;object-fit:contain;filter:drop-shadow(0 0 8px rgba(255,255,255,.35));}'+
      '#a1cTablet .c b{position:absolute;bottom:-14%;left:50%;transform:translateX(-50%);width:1.6em;height:1.6em;line-height:1.6em;border-radius:50%;background:rgba(20,22,30,.85);color:#f0e6c8;font-size:clamp(13px,3.6vw,20px);text-align:center;}'+
      '#a1cTablet i{color:#3a3c44;font-style:normal;font-weight:700;font-size:clamp(18px,6vw,34px);}'+
      '#a1cTablet .m{margin:18px 16px 4px;color:#f0e6c8;font-size:17px;font-weight:600;text-align:center;text-shadow:0 1px 3px #000;}'+
      '#a1cTablet .h{margin:4px;color:#cfd4ea;font-size:13px;opacity:.8;}@keyframes a1cFade{0%{opacity:0;transform:scale(.96)}100%{opacity:1;transform:scale(1)}}'+
      '#a1cOrder .a{opacity:.5;font-size:12px;}@keyframes a1cPop{0%{transform:scale(.8);opacity:0}70%{transform:scale(1.08);opacity:1}100%{transform:scale(1)}}';
    document.head.appendChild(st);
    var el=document.createElement('div'); el.id='a1cInteract'; el.setAttribute('role','button');
    el.addEventListener('pointerdown',function(e){ e.preventDefault(); e.stopPropagation(); var t=pillTarget; pillHide(); if(t) t.act(); });
    (document.getElementById('touch-controls')||document.body).appendChild(el);
    return (pillEl=el);
  }
  function pillShow(t){ var el=pillEnsure(); pillTarget=t; if(el.textContent!==t.verb) el.textContent=t.verb; el.classList.add('a1c-show'); }
  function pillHide(){ if(pillEl) pillEl.classList.remove('a1c-show'); pillTarget=null; }
  // A1D2: on a new floor she moves freely; the cell her SOLES stand on is what "beside" means (heroTileY
  // can name the cell of her waist, one row north). The old procedural floors keep heroTileX/Y.
  function heroCell(sc){
    if(L&&L.lay&&L.lay.plan&&sc.hero){ try{ var h=window.__A1MECH_HOST__; return [Math.floor(sc.hero.x/TILE),Math.floor((sc.hero.y+h.footDy(sc))/TILE)]; }catch(e){} }
    return [sc.heroTileX,sc.heroTileY];
  }
  function nearTarget(sc){
    var hc=heroCell(sc), hx=hc[0], hy=hc[1], lay=L.lay, d=[[0,1],[-1,0],[1,0],[0,-1]], f=d[sc.heroDir]||[0,0], best=null, bs=1e9;
    // A1D2: on a new floor "beside" is how close her soles are to the object's cell (any side, diagonals
    // too), as the free mover never stops on a cell grid; facing it wins a tie
    var sx=0, sy=0; if(lay.plan){ try{ sx=sc.hero.x; sy=sc.hero.y+window.__A1MECH_HOST__.footDy(sc); }catch(e){ sx=hx*TILE+TILE/2; sy=hy*TILE+TILE/2; } }
    function consider(x,y,o){ var dx=x-hx, dy=y-hy;
      if(lay.plan){ var ex=Math.max(Math.abs(sx-(x*TILE+TILE/2))-TILE/2,0), ey=Math.max(Math.abs(sy-(y*TILE+TILE/2))-TILE/2,0), dd=Math.sqrt(ex*ex+ey*ey);
        if(dd>22) return; var s2=dd+((Math.sign(dx)===f[0]&&Math.sign(dy)===f[1])?0:10); if(s2<bs){ bs=s2; best=o; } return; }
      if(Math.abs(dx)+Math.abs(dy)!==1) return; var s=(dx===f[0]&&dy===f[1])?0:1; if(s<bs){ bs=s; best=o; } }
    lay.crystals.forEach(function(c,i){ consider(c.x,c.y,{verb:S('touch'),act:function(){ touch(i); },kind:'crystal',i:i}); });
    if(lay.plaque){ var pt={verb:S('read'),act:readPlaque,kind:'plaque'};                 // a floor plate: standing on it, or beside it
      if(lay.plaque[0]===hx&&lay.plaque[1]===hy){ best=pt; bs=-1; } else consider(lay.plaque[0],lay.plaque[1],pt); }
    if(!L.solved) lay.bars.forEach(function(b){ consider(b[0],b[1],{verb:S('look'),act:function(){ sc.showMessage(S('wall')); },kind:'wall'}); });
    return best;
  }
  // ---- the order panel (grades K-2, after reading, until the wall is open) -------------------------
  function panelDrop(){ if(panelEl){ try{ panelEl.parentNode.removeChild(panelEl); }catch(e){} panelEl=null; } }
  function panelUpdate(){
    var want=L&&!L.none&&L.read&&!L.solved&&!tabEl&&grade()<=2&&onField(L.scene);
    if(!want){ panelDrop(); return; }
    pillEnsure();
    var lay=L.lay, sig=L.floor+':'+L.n+':'+loc();
    if(!panelEl){ panelEl=document.createElement('div'); panelEl.id='a1cOrder'; (document.getElementById('touch-controls')||document.body).appendChild(panelEl); panelEl.__sig=''; }
    var q=document.getElementById('qfh-quest')||document.getElementById('qfh-map'), top=314;
    if(q){ var r=q.getBoundingClientRect(); if(r.height>0) top=Math.round(r.bottom+8); }
    panelEl.style.top=top+'px';
    if(panelEl.__sig===sig) return; panelEl.__sig=sig;
    var h='<span>'+S('title').toUpperCase()+'</span>';
    lay.seq.forEach(function(ci,k){ var c=lay.crystals[ci], cls=k<L.n?'done':(k===L.n?'next':'');
      if(k) h+='<span class="a">›</span>';
      h+='<span class="g '+cls+'" data-kind="'+KINDS[c.kind]+'"><img data-base="crystal" alt="'+S(KINDS[c.kind])+'" src="'+rcURL(c.kind)+'"></span>'; });
    panelEl.innerHTML=h;
  }
  function onField(sc){ try{ var g=window.__PHASER_GAME__; return g.scene.isActive('WorldMapScene') && !g.scene.isPaused('WorldMapScene') && !g.scene.isActive('BattleScene'); }catch(e){ return true; } }
  function halted(sc){ return !!(sc.showingMessage||sc.itemOverlayOpen||sc.healerOverlayOpen||sc.warpOverlayOpen||sc.midCrystalOverlayOpen||sc.questOverlayOpen||tabEl); }
  // ---- per frame ---------------------------------------------------------------------------------
  function tick(sc,dt){
    if(sc.currentMapId!==MAP){ if(L) teardown(); return; }
    if(!L || L.scene!==sc || L.mapRef!==sc.mapData || L.floor!==(sc.currentFloor||1)) apply(sc);
    if(!L||L.none){ pillHide(); panelDrop(); return; }
    build(); if(!L.built) return;
    L.clock+=dt;
    // arriving on the far side of a wall she has not opened (a warp, an old save): the wall is not hers to fight, open it
    if(!L.checked && !L.solved && Date.now()-L.t0>900 && !sc.isMoving && !halted(sc)){
      L.checked=true; var hc0=heroCell(sc), hx=hc0[0], hy=hc0[1];
      if(sc.mapData[hy]&&sc.mapData[hy][hx]===23){ nudge(sc,hx,hy); hc0=heroCell(sc); hx=hc0[0]; hy=hc0[1]; }   // a save written with the switch off: she cannot stand inside a cell that became solid
      if(hx>=0&&hy>=0&&hx<L.lay.W&&hy<L.lay.H && !L.lay.R[hy*L.lay.W+hx] && !BLOCK[sc.mapData[hy][hx]]) open(true); }
    // look: lit crystals fade in and pulse; objects sort over her when she stands north of them
    var hy2=sc.heroTileY, i;
    for(i=0;i<L.cv.length;i++){ var v=L.cv[i], want=v.on?1:0; v.k+=(want-v.k)*Math.min(1,dt/180); if(Math.abs(v.k-want)<0.02) v.k=want;
      if(v.lit.alpha!==v.k) v.litL.forEach(function(o){ o.setAlpha(v.k); }); v.glow.setAlpha(v.k*(0.55+0.15*Math.sin(L.clock/300+i)));
      var dd=(hy2<v.dim.__by)?10.5:3.5; if(v.dim.depth!==dd){ v.dimL.forEach(function(o,j){ o.setDepth(dd+j*0.001); }); v.litL.forEach(function(o,j){ o.setDepth(dd+0.01+j*0.001); }); } }
    (L.bv||[]).forEach(function(b){ var d=(hy2<b.im.__by)?10.5:3.5; if(b.im.depth!==d) b.im.setDepth(d); b.gl.setAlpha(0.22+0.08*Math.sin(L.clock/450)); });
    // the tablet popup closes on any step (and leaves with the field: a battle, a menu)
    if(tabEl&&(!onField(sc)||sc.isMoving||!tabAt||heroCell(sc)[0]!==tabAt[0]||heroCell(sc)[1]!==tabAt[1])&&Date.now()-tabT>250) tabletClose();
    // the pill
    if(halted(sc)||!onField(sc)) pillHide();
    else { var t=nearTarget(sc); if(t) pillShow(t); else pillHide(); }
    panelUpdate();
  }
  // ---- install on the WorldMapScene --------------------------------------------------------------
  var last=0;
  function install(){
    var g=window.__PHASER_GAME__, sc=g&&g.scene&&g.scene.getScene&&g.scene.getScene('WorldMapScene');
    if(sc && !sc.__a1cPatched && sc.sys && sc.sys.events && typeof sc.loadMap==='function'){
      sc.__a1cPatched=true;
      var orig=sc.loadMap;
      sc.loadMap=function(){ var r=orig.apply(this,arguments); try{ if(this.currentMapId===MAP) apply(this); else teardown(); }catch(e){ if(window.__DQ_DEBUG__) console.log('a1crystal '+e); } return r; };
      sc.sys.events.on('update',function(){ var now=performance.now(), dt=last?Math.min(100,now-last):16; last=now; try{ tick(sc,dt); }catch(e){ if(window.__DQ_DEBUG__) console.log('a1crystal '+e); } });
      sc.sys.events.on('shutdown',function(){ teardown(); });
      sc.sys.events.on('sleep',function(){ pillHide(); panelDrop(); });
    }
    setTimeout(install,500);
  }
  install();
  // probes only
  window.__QOK_A1CRYSTAL__={ version:1, layout:layout, touch:touch, read:readPlaque, countFor:countFor,
    state:function(){ if(!L) return null; if(L.none) return {none:true,floor:L.floor};
      return { floor:L.floor, solved:L.solved, n:L.n, lit:L.lit.slice(), read:L.read, built:!!L.built,
        crystals:L.lay.crystals.map(function(c){ return {x:c.x,y:c.y,kind:KINDS[c.kind]}; }), seq:L.lay.seq.slice(),
        order:L.lay.seq.map(function(i){ return KINDS[L.lay.crystals[i].kind]; }),
        plaque:L.lay.plaque, bars:L.lay.bars, up:L.lay.up, goal:L.lay.goal,
        pill:pillTarget?{verb:pillTarget.verb,kind:pillTarget.kind,i:pillTarget.i}:null, panel:!!panelEl, tablet:!!tabEl }; } };
})();
