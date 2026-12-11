# Bake the Coastal Reef tide zones -> public/acts-dungeons/modules/a1-tide-zones.js (A1MECH tide).
# Reads the floor art (coastalReef-fN-props.png: painted water = blue >= red) and walk masks, and for each zone
# writes a signed distance field from the painted water and the nudge directions; asserts that at high tide the
# stairs/boss stay reachable from the way in and no stairs/save/sign is touched, and the gated chest is reachable
# at low tide. Run from the repo root: python3 scripts/acts/a1mech/tide_bake.py   (numpy + Pillow, ~10 s)
import os
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..','..'))
import json, numpy as np, collections
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
P=os.path.join(ROOT,'public/act1-dungeon-art/coastalReef-f%d-%s.png')
FL=json.load(open(os.path.join(ROOT,'public/act1-dungeon-floors.json')))['floors']
G=8; T=48; FOOT=12
def shift_and(a,r):
  out=a.copy(); H,W=a.shape
  for dy in range(-r,r+1):
    for dx in range(-r,r+1):
      if dx*dx+dy*dy>r*r: continue
      s=np.zeros_like(a); 
      ys=slice(max(0,dy),H+min(0,dy)); yd=slice(max(0,-dy),H+min(0,-dy))
      xs=slice(max(0,dx),W+min(0,dx)); xd=slice(max(0,-dx),W+min(0,-dx))
      s[yd,xd]=a[ys,xs]; out&=s
  return out
def bfs(legal,seeds,block=None):
  H,W=legal.shape; d=np.full((H,W),-1,np.int32); q=collections.deque()
  for (y,x) in seeds:
    if legal[y,x] and (block is None or not block[y,x]): d[y,x]=0; q.append((y,x))
  while q:
    y,x=q.popleft()
    for dy,dx in ((1,0),(-1,0),(0,1),(0,-1)):
      ny,nx=y+dy,x+dx
      if 0<=ny<H and 0<=nx<W and d[ny,nx]<0 and legal[ny,nx] and (block is None or not block[ny,nx]):
        d[ny,nx]=d[y,x]+1; q.append((ny,nx))
  return d
import heapq
def dij(area,seeds):
  H,W=area.shape; d=np.full((H,W),np.inf); hq=[]
  for (y,x) in seeds: d[y,x]=0; hq.append((0.0,y,x))
  heapq.heapify(hq); NB=[(1,0,1),(-1,0,1),(0,1,1),(0,-1,1),(1,1,1.4142),(1,-1,1.4142),(-1,1,1.4142),(-1,-1,1.4142)]
  while hq:
    c,y,x=heapq.heappop(hq)
    if c>d[y,x]: continue
    for dy,dx,w in NB:
      ny,nx=y+dy,x+dx
      if 0<=ny<H and 0<=nx<W and area[ny,nx] and c+w<d[ny,nx]: d[ny,nx]=c+w; heapq.heappush(hq,(c+w,ny,nx))
  return d
def load(f):
  im=np.asarray(Image.open(P%(f,'props')).convert('RGB')).astype(np.float32)
  wk=np.asarray(Image.open(P%(f,'walk')).convert('L'))>127
  H,W=wk.shape; h,w=H//G,W//G
  blk=im[:h*G,:w*G].reshape(h,G,w,G,3).mean(axis=(1,3))
  wb=wk[:h*G,:w*G].reshape(h,G,w,G).min(axis=(1,3))
  legal=shift_and(wb,(FOOT+G-1)//G)   # sole clearance approx
  water=((blk[...,2]-blk[...,0])>-2)&(wk[:h*G,:w*G].reshape(h,G,w,G).mean(axis=(1,3))>0.5)
  # blocked prop cells
  fl=FL['coastalReef-f%d'%f]; prop=np.zeros((h,w),bool)
  for a in fl['assets']:
    if a['kind'] in ('chest','save','boss','sign'):
      prop[a['y']*6:(a['y']+1)*6, a['x']*6:(a['x']+1)*6]=True
  for a in fl['assets']:
    water[max(0,a['y']*6-6):(a['y']+2)*6, max(0,a['x']*6-6):(a['x']+2)*6]=False
  # drop small specks (< 24 blocks, 4-connected)
  lab=np.zeros((h,w),np.int32); n=0
  for y,x in zip(*np.nonzero(water)):
    if lab[y,x]: continue
    n+=1; st=[(y,x)]; lab[y,x]=n; comp=[]
    while st:
      cy,cx=st.pop(); comp.append((cy,cx))
      for dy,dx in ((1,0),(-1,0),(0,1),(0,-1)):
        ny,nx=cy+dy,cx+dx
        if 0<=ny<h and 0<=nx<w and water[ny,nx] and not lab[ny,nx]: lab[ny,nx]=n; st.append((ny,nx))
    if len(comp)<24:
      for cy,cx in comp: water[cy,cx]=False
  return dict(fl=fl,legal=legal&~prop,water=water,prop=prop,h=h,w=w,wb=wb)
def near_cell(D,cx,cy,reach):
  h,w=D['h'],D['w']; ys,xs=np.mgrid[0:h,0:w]; px=xs*G+G/2; py=ys*G+G/2
  ex=np.maximum(np.abs(px-(cx*T+T/2))-T/2,0); ey=np.maximum(np.abs(py-(cy*T+T/2))-T/2,0)
  return (np.sqrt(ex*ex+ey*ey)<=reach)&D['legal']
def nearest_legal(D,cx,cy):
  h,w=D['h'],D['w']; ys,xs=np.nonzero(D['legal']); d=(xs*G+4-cx*T-24)**2+(ys*G+4-cy*T-24)**2; i=d.argmin(); return (ys[i],xs[i])
def field(D,box):
  # signed geodesic field in px, inside box only (others = big)
  x0,y0,x1,y1=box; h,w=D['h'],D['w']
  inb=np.zeros((h,w),bool); inb[y0*6:(y1+1)*6, x0*6:(x1+1)*6]=True
  wat=D['water']&inb; area=(D['wb']|D['water'])
  out=dij(area,list(zip(*np.nonzero(wat))))   # dist from water through floor
  edge=area&~wat; nb=np.zeros_like(wat)
  nb[1:]|=edge[:-1]; nb[:-1]|=edge[1:]; nb[:,1:]|=edge[:,:-1]; nb[:,:-1]|=edge[:,1:]
  inn=dij(wat,list(zip(*np.nonzero(wat&nb))))  # dist inside water to its edge
  F=np.full((h,w),9999.0)
  m=np.isfinite(out)&(out>0); F[m]=out[m]*G
  m=wat&np.isfinite(inn); F[m]=-inn[m]*G
  return F,inb

import base64, json, sys
DIRS=[(0,0),(1,0),(1,1),(0,1),(-1,1),(-1,0),(-1,-1),(0,-1),(1,-1)]
def finish(D,F,hi,lo,gate,gated,S,goal,A,key,label,escape=False,near=None):
  h,w=D['h'],D['w']
  wetmax=(F<hi+24)
  ys,xs=np.nonzero(wetmax); y0,y1,x0,x1=ys.min()-2,ys.max()+3,xs.min()-2,xs.max()+3
  y0=max(0,y0);x0=max(0,x0);y1=min(h,y1);x1=min(w,x1)
  sub=F[y0:y1,x0:x1]
  enc=np.where(sub>=hi+24,255,np.clip(np.round((sub+128)/2),0,254)).astype(np.uint8)
  # nudge directions: ascend F among legal blocks; fallback: descend escape distance to always-dry legal
  L=D['legal']; dry=L&(F>=hi+16)
  if near is not None:                # A1D2: real open sand on the floor's main side (not the wall-side sliver by the zone, not the cut-off pocket)
    dry&=~near; dry&=(bfs(L,[S],F<hi)>=0)
  E=dij(L,list(zip(*np.nonzero(dry))))
  dirs=np.zeros((y1-y0,x1-x0),np.uint8)
  for yy in range(y0,y1):
    for xx in range(x0,x1):
      if F[yy,xx]>=hi+16: continue
      best=0; bv=F[yy,xx]
      if not escape:
        for k,(dx,dy) in enumerate(DIRS[1:],1):
          ny,nx=yy+dy,xx+dx
          if 0<=ny<h and 0<=nx<w and L[ny,nx] and F[ny,nx]>bv+0.01: bv=F[ny,nx]; best=k
      # A1D2 (escape=True): the zone is bounded by rock, so up the water field can end in a corner that floods
      # last but still floods; the way out is down the walking distance to sand that never floods
      if best==0 and np.isfinite(E[yy,xx]):
        be=E[yy,xx]
        for k,(dx,dy) in enumerate(DIRS[1:],1):
          ny,nx=yy+dy,xx+dx
          if 0<=ny<h and 0<=nx<w and L[ny,nx] and E[ny,nx]<be: be=E[ny,nx]; best=k
      dirs[yy-y0,xx-x0]=best
  # sanity
  dh=bfs(D['legal'],[S],F<hi); dl=bfs(D['legal'],[S],F<lo)
  ok=dict(goalHigh=bool((dh[goal]>=0).any()),startDry=bool(F[S]>=hi),assetsDry=all(not (F[a['y']*6:(a['y']+1)*6,a['x']*6:(a['x']+1)*6]<hi).any() for a in A if a['kind']!='chest'),
          gatedLow=all((dl[near_cell(D,g[0],g[1],12)]>=0).any() for g in gated))
  print(key,label,'gate',gate,'lo',lo,'hi',hi,'gated',gated,'box',(x0,y0,x1-x0,y1-y0),ok)
  assert all(ok.values()), ok
  return dict(key=key,G=G,x0=int(x0),y0=int(y0),w=int(x1-x0),h=int(y1-y0),lo=int(lo),hi=int(hi),gate=(None if gate is None else int(gate)),
     chests=gated,field=base64.b64encode(enc.tobytes()).decode(),dirs=base64.b64encode(dirs.tobytes()).decode())

if '--d2' in sys.argv:
  # A1D2 (11 Dec): the reef on the acts-dungeons system. Water = the plan's 'w' cells (never walkable);
  # each tideZone is sand that floods from the water it touches; its 'gates' chests wait for low tide.
  # Reads the plans (D2_PLANS or pending/act1), the exported floors (manifest) and walk masks
  # (public/acts-dungeons/coastalReef/) -> public/acts-dungeons/modules/a1-tide-zones-d2.js (keys '<floor>#d2').
  PL=os.environ.get('D2_PLANS') or os.path.join(ROOT,'scripts/acts/dungeons2/pending/act1')
  MAN=json.load(open(os.path.join(ROOT,'public/acts-dungeons/manifest.json')))['floors']
  out=[]
  for f in (1,2,3):
    key='coastalReef-f%d'%f; p=json.load(open(os.path.join(PL,key+'.json'))); fl=MAN[key]; A=fl['assets']
    wk=np.asarray(Image.open(os.path.join(ROOT,'public/acts-dungeons/coastalReef/%s-walk.png'%key)).convert('L'))>127
    H,W=wk.shape; h,w=H//G,W//G; K=T//G
    wb=wk[:h*G,:w*G].reshape(h,G,w,G).min(axis=(1,3))
    legal=shift_and(wb,(FOOT+G-1)//G); prop=np.zeros((h,w),bool)
    for a in A:
      if a['kind'] in ('chest','save','boss','sign'): prop[a['y']*K:(a['y']+1)*K, a['x']*K:(a['x']+1)*K]=True
    wc=np.array([[c=='w' for c in r] for r in p['rows']])
    D=dict(fl=fl,legal=legal&~prop,prop=prop,h=h,w=w,wb=wb)
    st=[a for a in A if a['kind'] in ('mouth','stairsUp') and not a.get('extra')][0]; go=[a for a in A if a['kind'] in ('stairsDown','boss')][0]
    S=nearest_legal(D,st['x'],st['y']); goal=near_cell(D,go['x'],go['y'],30)
    for z in p['zones']:
      if z['kind']!='tideZone': continue
      zc=np.zeros_like(wc)
      for x,y in z['cells']: zc[y,x]=True
      # the water this zone rises from: every 'w' pool (4-connected) that touches the zone
      seen=np.zeros_like(wc); pool=np.zeros_like(wc)
      for y,x in zip(*np.nonzero(wc)):
        if seen[y,x]: continue
        st2=[(y,x)]; seen[y,x]=True; comp=[]
        while st2:
          cy,cx=st2.pop(); comp.append((cy,cx))
          for dy,dx in ((1,0),(-1,0),(0,1),(0,-1)):
            ny,nx=cy+dy,cx+dx
            if 0<=ny<wc.shape[0] and 0<=nx<wc.shape[1] and wc[ny,nx] and not seen[ny,nx]: seen[ny,nx]=True; st2.append((ny,nx))
        if any(zc[max(0,cy-1):cy+2,max(0,cx-1):cx+2].any() for cy,cx in comp):
          for cy,cx in comp: pool[cy,cx]=True
      assert pool.any(), (key,z['id'],'zone touches no water')
      up=lambda c: np.kron(c,np.ones((K,K),bool))[:h,:w]
      wat=up(pool); zb=up(zc)&wb; area=wat|zb
      outd=dij(area,list(zip(*np.nonzero(wat))))
      edge=area&~wat; nb=np.zeros_like(wat)
      nb[1:]|=edge[:-1]; nb[:-1]|=edge[1:]; nb[:,1:]|=edge[:,:-1]; nb[:,:-1]|=edge[:,1:]
      inn=dij(wat,list(zip(*np.nonzero(wat&nb))))
      F=np.full((h,w),9999.0); m=zb&np.isfinite(outd); F[m]=outd[m]*G
      m=wat&np.isfinite(inn); F[m]=-inn[m]*G
      hi=int(np.ceil(F[zb&np.isfinite(outd)].max()))+8; lo=-8
      gated=[list(g) for g in z.get('gates',[])]; gate=None
      if gated:
        Ac=near_cell(D,gated[0][0],gated[0][1],12)
        for R in range(-64,hi+4,4):
          d=bfs(D['legal'],[S],F<R)
          if not (d[Ac]>=0).any(): gate=R; break
        if gate is not None: hi=gate+56; lo=min(-8,gate-48)   # as the old bake: the water rises just past the gate, so the chest's low-tide window is a child's walk
      out.append(finish(D,F,hi,lo,gate,gated,S,goal,A,key+'#d2',z['id'],escape=True,near=~shift_and(~zb,K)))
  hdr='/* GENERATED by the reef tide bake (scripts/acts/a1mech/tide_bake.py --d2): Coastal Reef tidal zones of the\n   acts-dungeons floors (A1D2). Same encoding as a1-tide-zones.js; keys <floor>#d2. */\n'
  open(os.path.join(ROOT,'public/acts-dungeons/modules/a1-tide-zones-d2.js'),'w').write(hdr+'window.__QOK_A1TIDE_ZONES_D2__='+json.dumps(out,separators=(',',':'))+';\n')
  sys.exit(0)

ZONES=[(1,dict(chest=(37,14))),(2,dict(chest=(16,55))),(2,dict(chest=(36,44))),(3,dict(box=(28,9,41,24),hi=56,lo=-8))]
out=[]
for f,z in ZONES:
  D=load(f); A=D['fl']['assets']; h,w=D['h'],D['w']
  st=[a for a in A if a['kind'] in ('mouth','stairsUp')][0]; go=[a for a in A if a['kind'] in ('stairsDown','boss')][0]
  S=nearest_legal(D,st['x'],st['y']); goal=near_cell(D,go['x'],go['y'],30); base=bfs(D['legal'],[S])
  gated=[]
  if 'chest' in z:
    cx,cy=z['chest']; Ac=near_cell(D,cx,cy,12); bx=(cx-8,cy-8,cx+8,cy+8)
    for it in range(2):
      F,inb=field(D,bx)
      for R in range(-64,240,4):
        d=bfs(D['legal'],[S],F<R)
        if not (d[Ac]>=0).any(): gate=R; break
      pocket=(base>=0)&(d<0); ys,xs=np.nonzero(pocket); bx=(xs.min()//6-3, ys.min()//6-3, xs.max()//6+3, ys.max()//6+3)
    hi=gate+56; lo=min(-8,gate-48)
    dh=bfs(D['legal'],[S],F<hi)
    gated=[[cx,cy]]   # the chest the zone is built for (the coarse 8 px model also flags f1 (29,24), which the live mover reaches dry: a1-tide probe)
  else:
    bx=z['box']; F,inb=field(D,bx); hi=z['hi']; lo=z['lo']; gate=None
  out.append(finish(D,F,hi,lo,gate,gated,S,goal,A,'coastalReef-f%d'%f,'F%d %s'%(f,z)))
hdr='/* GENERATED by the reef tide bake (scripts/acts/a1mech/tide_bake.py): Coastal Reef tidal zones.\n   field: uint8 per 8x8 world-px block, value v -> signed px from the painted water = v*2-128 (255 = never floods).\n   dirs: per block 0 = none, 1..8 = E,SE,S,SW,W,NW,N,NE: which neighbour block the water nudges her to. */\n'
open(os.path.join(ROOT,'public/acts-dungeons/modules/a1-tide-zones.js'),'w').write(hdr+'window.__QOK_A1TIDE_ZONES__='+json.dumps(out,separators=(',',':'))+';\n')
