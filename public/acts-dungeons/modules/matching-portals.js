/* Twilight Realm: matching portals (mechanic id `matching-portals`).

   Portals come in coloured pairs. Step onto one and she stands on its twin; every pair works both
   ways. The pad she arrives on is asleep until she steps off it and on again. While she is near a
   portal its twin shines, so a twin in sight shows where the step leads.
   Nothing persistent: the game saves where she stands, and a portal she loads on is asleep until
   she steps off. The bundle's own shadow portals (cells of the generated floor) are switched off.

   THE HOP (Chris 2026-12-10: "the transitions can be a little smoother and a little slower"). It was a
   jump cut: she was set down on the twin at once, under a 220 ms colour flash, and the camera's own
   follow (25% a frame) swung after her in about 0.2 s. Now it takes HOP_MS (~1 s, about twice as long)
   in three eased parts, and the stick does nothing meanwhile:
     out  (OUT_MS)  she fades out (eased in) as the pad's colour washes over the screen;
     pan  (PAN_MS)  hidden (the short hold), she is set down on the twin and the camera glides there
                    (Sine in-out, through mod.camera: no snap);
     in   (IN_MS)   she fades in on the twin (eased out) as the colour clears. */
(function () {
  'use strict';
  var D = window.__QOK_DNG2__; if (!D || !D.register) return;
  var T = 48, ON = 20, OFF = 36, NEAR = 3.2 * T;                            // px: on the pad, off the pad, "near"
  var OUT_MS = 320, PAN_MS = 380, IN_MS = 320, HOP_MS = OUT_MS + PAN_MS + IN_MS, WASH = 0.32;   // the hop's three parts; the colour wash's top alpha
  function eIn(k) { return 1 - Math.cos(k * Math.PI / 2); }                     // Sine.easeIn
  function eOut(k) { return Math.sin(k * Math.PI / 2); }                        // Sine.easeOut
  function eInOut(k) { return (1 - Math.cos(k * Math.PI)) / 2; }                // Sine.easeInOut
  var COL = { cyan: 0x4fe3ff, gold: 0xffd24a, violet: 0xb06cff, pink: 0xff7ac8, green: 0x6cf08a, orange: 0xff9a3c };
  function kit() { return window.__QOK_D2KIT_B__; }

  function model(ctx) {
    var ps = ctx.mechanic.pairs || [], pads = [], i;
    for (i = 0; i < ps.length; i++) { var p = ps[i], c = COL[p.colour] || 0xffffff;
      var a = { pair: p.pair, colour: p.colour, tint: c, x: p.a[0], y: p.a[1], px: p.a[0] * T + T / 2, py: p.a[1] * T + T / 2 };
      var b = { pair: p.pair, colour: p.colour, tint: c, x: p.b[0], y: p.b[1], px: p.b[0] * T + T / 2, py: p.b[1] * T + T / 2 };
      a.twin = b; b.twin = a; pads.push(a, b); }
    return pads;
  }
  function padAt(pads, x, y, r) { for (var i = 0; i < pads.length; i++) { var dx = pads[i].px - x, dy = pads[i].py - y; if (dx * dx + dy * dy <= r * r) return pads[i]; } return null; }

  function ready(ctx) {
    var S = ctx.state; if (S.ok) return true;
    var K = kit(); if (!K) return false;
    S.K = K; S.pads = model(ctx); S.asleep = null; S.first = true; S.spr = null; S.t = 0; S.hops = 0; K.quiet(ctx.scene);
    S.ok = true; return true;
  }
  // Day 4 (DC-23): the swirl only breathed (its alpha moved by a tenth, and not at all on the pad she stood on),
  // so in a still or at a glance the portal did not move. The pool in the middle of the swirl picture now turns:
  // the picture is split into its pool (seen flat: the picture's ellipse stretched to a circle, soft-edged) and
  // the rest (the rune lights round it, which stay on their stones); the pool is drawn turning inside a holder
  // that squeezes it back to the ellipse, so it turns in the floor's plane. Slow while asleep, faster when its
  // twin is near her. localStorage 'qok-d4-looks' = '0': the old still picture.
  var LOOKS = (function () { try { return window.localStorage.getItem('qok-d4-looks') !== '0'; } catch (e) { return true; } })();
  var POOL = { cx: 55, cy: 39, rx: 24, ry: 15.5, r: 27 };                     // the pool inside the 104 x 87 swirl picture; r: the flat pool's radius with its soft edge
  function poolTex(sc, ks) {
    var key = 'd2b_portal_pool'; if (sc.textures.exists(key)) return key;
    try { var src = sc.textures.get(ks).getSourceImage(), n = POOL.r * 2, t = sc.textures.createCanvas(key, n, n), g = t.getContext();
      g.save(); g.translate(POOL.r, POOL.r); g.scale(1, POOL.rx / POOL.ry); g.drawImage(src, -POOL.cx, -POOL.cy); g.restore();
      var m = g.createRadialGradient(POOL.r, POOL.r, POOL.rx - 4, POOL.r, POOL.r, POOL.r); m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalCompositeOperation = 'destination-in'; g.fillStyle = m; g.fillRect(0, 0, n, n); g.globalCompositeOperation = 'source-over';
      t.refresh(); return key; } catch (e) { return null; }
  }
  function rimTex(sc, ks) {                                                   // the swirl picture without its pool
    var key = 'd2b_portal_rim'; if (sc.textures.exists(key)) return key;
    try { var src = sc.textures.get(ks).getSourceImage(), t = sc.textures.createCanvas(key, src.width, src.height), g = t.getContext();
      g.drawImage(src, 0, 0);
      g.save(); g.translate(POOL.cx, POOL.cy); g.scale(1, POOL.ry / POOL.rx);
      var m = g.createRadialGradient(0, 0, POOL.rx - 4, 0, 0, POOL.r); m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = m; g.beginPath(); g.arc(0, 0, POOL.r, 0, Math.PI * 2); g.fill(); g.restore();
      t.refresh(); return key; } catch (e) { return null; }
  }
  function build(ctx) {
    var S = ctx.state, K = S.K, sc = ctx.scene, kr = K.art(sc, 'portal-ring'), ks = K.art(sc, 'portal-swirl'); if (!kr || !ks) return;
    var kp = LOOKS ? poolTex(sc, ks) : null, km = kp ? rimTex(sc, ks) : null, turning = !!(kp && km), q = 86 / 104;
    S.spr = [];
    for (var i = 0; i < S.pads.length; i++) { var p = S.pads[i], dg = ctx.depth.ground;
      S.spr.push({ halo: ctx.own(sc.add.circle(p.px, p.py + 2, 40, p.tint, 0).setDepth(dg + 0.15)),
        ring: ctx.own(sc.add.image(p.px, p.py + 4, kr).setDisplaySize(86, 72).setDepth(dg + 0.2)),
        swirl: ctx.own(sc.add.image(p.px, p.py + 2, turning ? km : ks).setDisplaySize(86, 72).setDepth(dg + 0.3).setTint(p.tint)) });
      try { S.spr[i].halo.setBlendMode(1); S.spr[i].swirl.setBlendMode(1); } catch (e) {}
      if (turning) { try {                                                    // the pool, turning in the floor's plane
        var pool = sc.add.image(0, 0, kp).setTint(p.tint); pool.setBlendMode(1);
        var hold = ctx.own(sc.add.container(p.px + (POOL.cx - 52) * q, p.py + 2 + (POOL.cy - 43.5) * q, [pool]).setDepth(dg + 0.31)); hold.setScale(q, q * POOL.ry / POOL.rx);
        S.spr[i].pool = pool; S.spr[i].hold = hold; S.spr[i].turn = i * 1.7; } catch (e) {} } }
  }
  function paint(ctx, s) {
    var S = ctx.state; if (!S.spr) { build(ctx); if (!S.spr) return; }
    var t = S.t / 1000, i;
    for (i = 0; i < S.pads.length; i++) { var p = S.pads[i], e = S.spr[i], shine = !!p.shine, sleep = S.asleep === p;
      var a = sleep ? 0.30 : shine ? 0.95 + 0.05 * Math.sin(t * 10) : 0.62 + 0.10 * Math.sin(t * 2.4 + i);
      e.swirl.setAlpha(a); e.swirl.setScale((86 / Math.max(1, e.swirl.width)) * (shine ? 1.10 + 0.06 * Math.sin(t * 8) : 1), (72 / Math.max(1, e.swirl.height)) * (shine ? 1.10 + 0.06 * Math.sin(t * 8) : 1));
      e.halo.setFillStyle(p.tint, shine ? 0.30 + 0.10 * Math.sin(t * 8) : 0.0); e.halo.setScale(shine ? 1.25 : 1);
      if (e.pool) { var k = shine ? 1.10 + 0.06 * Math.sin(t * 8) : 1, dt = Math.min(0.1, Math.max(0, t - (S.tPaint === undefined ? t : S.tPaint)));
        e.turn += dt * (sleep ? 0.5 : shine ? 2.6 : 1.3);                     // radians a second: a turn in about five seconds, two and a half when her step leads here
        e.pool.setRotation(e.turn).setAlpha(Math.min(1, a + (sleep ? 0.12 : 0.18))); e.hold.setScale(86 / 104 * k, 86 / 104 * k * POOL.ry / POOL.rx); } }
    S.tPaint = t;
  }
  function heroAlpha(ctx, a) { try { var h = ctx.scene.hero; if (h && h.setAlpha) h.setAlpha(a); } catch (e) {} }
  function hop(ctx, from) {                                                   // starts the hop; hopTick runs it
    var S = ctx.state, sc = ctx.scene, to = from.twin, wash = null;
    S.asleep = to;                                                            // the twin is asleep from the start: she lands on it without hopping back
    try { var cam = sc.cameras.main; wash = ctx.own(sc.add.rectangle(cam.width / 2, cam.height / 2, cam.width * 3, cam.height * 3, from.tint).setScrollFactor(0).setDepth(199).setAlpha(0)); try { wash.setBlendMode(1); } catch (e) {} } catch (e) { wash = null; }
    S.hop = { from: from, to: to, t: 0, placed: false, wash: wash, c0: null };
    try { var q = window.__QOK; if (q && q.audio && q.audio.playSfx) q.audio.playSfx('crystal_obtain'); } catch (e) {}
  }
  function hopTick(ctx, dt) {
    var S = ctx.state, K = S.K, H = S.hop, sc = ctx.scene; if (!H) return;
    H.t += Math.min(dt, 50); var t = H.t, a, w;
    if (t < OUT_MS) { var k = Math.min(1, t / (OUT_MS * 0.85)); a = 1 - eIn(k); w = WASH * eOut(k); }   // gone a moment before she is moved
    else if (t < OUT_MS + PAN_MS) { a = 0; w = WASH; }
    else { var k2 = Math.min(1, (t - OUT_MS - PAN_MS) / IN_MS); a = eOut(k2); w = WASH * (1 - eIn(k2)); }
    if (!H.placed && t >= OUT_MS) {                                           // hidden: set her down on the twin; the camera glides after
      // placing her re-centres the engine's camera on her (updatePosition): put the view back where it was, so the glide starts from there
      var cm = null, cx = 0, cy = 0; try { cm = sc.cameras.main; cx = cm.scrollX; cy = cm.scrollY; } catch (e) {}
      H.placed = true; K.placeSoles(ctx, H.to.px, H.to.py); S.hops++;
      if (cm) try { cm.scrollX = cx; cm.scrollY = cy; } catch (e) {} S.last = [H.from.pair, H.from.colour];
      try { if (sc.fogEnabled && sc.updateFogVisibility) sc.updateFogVisibility(); } catch (e) {}
      if (H.wash) try { H.wash.setFillStyle(H.to.tint, 1); } catch (e) {} }
    heroAlpha(ctx, a); H.alpha = a; if (H.wash) H.wash.setAlpha(w);
    if (t >= HOP_MS) { heroAlpha(ctx, 1); if (H.wash) try { H.wash.destroy(); } catch (e) {} S.hop = null; S.hopsDone = (S.hopsDone || 0) + 1; }
  }

  D.register('matching-portals', {
    logic: { model: model, padAt: padAt, COL: COL, OUT_MS: OUT_MS, PAN_MS: PAN_MS, IN_MS: IN_MS, HOP_MS: HOP_MS, eInOut: eInOut },
    load: function (ctx) { ready(ctx); },
    tick: function (ctx, dt) {
      if (!ready(ctx)) return;
      var S = ctx.state, K = S.K; K.quiet(ctx.scene); S.t += dt;
      var s = K.soles(ctx), i;
      if (S.hop) { hopTick(ctx, dt); s = K.soles(ctx); }
      if (s && !S.hop) {
        if (S.first) { S.first = false; S.asleep = padAt(S.pads, s.x, s.y, OFF); }      // loaded (or landed) on a pad: it sleeps until she steps off
        if (S.asleep && !padAt([S.asleep], s.x, s.y, OFF)) S.asleep = null;
        for (i = 0; i < S.pads.length; i++) S.pads[i].shine = false;
        for (i = 0; i < S.pads.length; i++) { var p = S.pads[i], dx = p.px - s.x, dy = p.py - s.y; if (dx * dx + dy * dy <= NEAR * NEAR) p.twin.shine = true; }
        if (K.onField(ctx)) { var on = padAt(S.pads, s.x, s.y, ON); if (on && on !== S.asleep) { hop(ctx, on); hopTick(ctx, 0); } }
      }
      paint(ctx, s);
    },
    step: function (ctx) {                                                    // no ambush on the pad she has just arrived on
      if (!ready(ctx)) return undefined;
      return ctx.state.asleep || ctx.state.hop ? false : undefined;
    },
    input: function (ctx) { if (ctx.state && ctx.state.hop) return null; return undefined; },   // the stick waits while she is between portals
    camera: function (ctx, tx, ty) {                                          // the glide: from where the view was to the twin, eased in and out
      var H = ctx.state && ctx.state.hop; if (!H) return null;
      if (!H.placed) { H.c0 = { x: tx, y: ty }; return null; }
      if (!H.c0) return null;
      var k = eInOut(Math.min(1, (H.t - OUT_MS) / PAN_MS)); H.cam = k;
      return { x: H.c0.x + (tx - H.c0.x) * k, y: H.c0.y + (ty - H.c0.y) * k };
    }
  });
})();
