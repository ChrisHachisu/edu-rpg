'use strict';
// Fills the FURI_DATA block of public/ui-overhaul.js: the reading of every kanji word the game can show (owner 2026-12-09:
// "furigana for all kanji"; always on in kanji mode; mockup https://claude.ai/artifact/Hz5MRbdLFyP4wcVTBBxvj7).
//
//   NODE_PATH=<dir with kuromoji@0.1.2> node scripts/furigana/build_furigana.cjs <frozen bundle .js> [--report out.txt]
//
// Where readings come from, strongest first:
//   1. the game's own kana twin of a line (bundle tables Da/fs, quiz bank v2 kanji/kana records, T3(en, kana, kanji)
//      calls and {ja, kj} pairs in public/): the kanji line is matched against its kana line, so a reading is the one
//      the game already uses for that line
//   2. kuromoji (IPADIC) for kanji lines that have no kana twin, and for twins that do not line up word for word
//   3. HAND below, which wins over both (names, game words, readings kuromoji gets wrong)
// Output: { w: { run: reading }, c: { run + '|' + nextChar: reading } } where run is a whole run of kanji; c holds the
// runs whose reading changes with the kana right after them (上 うえ / 上がる あ).
// The generated block is committed, so the Mac build needs neither kuromoji nor this script.
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const BUNDLE = process.argv[2];
const REPORT = process.argv.includes('--report') ? process.argv[process.argv.indexOf('--report') + 1] : null;
const KJ = /[一-鿿々〆ヶ]/, KJRUN = /[一-鿿々〆ヶ]+/g;
const kata2hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));

// Hand readings: they win over everything. Key is a kanji run, or run|nextChar.
const HAND = {
  '一歩': 'いっぽ', '三角形': 'さんかくけい', '北南東西': 'きたみなみひがしにし', '声': 'こえ', '家': 'いえ', '本当': 'ほんとう', '章': 'しょう',
  '発掘中': 'はっくつちゅう', '盗賊': 'とうぞく', '獣': 'けもの', '茸': 'きのこ', '海星': 'ひとで', '捕食者': 'ほしょくしゃ', '館': 'やかた', '鉄鉱石': 'てっこうせき',
  '分速': 'ふんそく', '圧': 'あつ', '感圧': 'かんあつ', '鍛冶場': 'かじば', '鍛冶屋': 'かじや', '聖剣': 'せいけん', '聖物': 'せいぶつ', '水面': 'すいめん', '風車': 'ふうしゃ', '分': 'ふん',
};
// Context readings by hand (prev|run, run|next or prev|run|next). A HAND run keeps no generated context, only these.
const HAND_CTX = {
  'き|声': 'ごえ', 'び|声': 'ごえ', 'い|声': 'ごえ',
  // 分 after a number: 1, 3, 4, 6, 8, 0 read ぷん, 2, 5, 7, 9 read ふん; "3分の2" (a fraction) reads ぶん, 分かる わ
  '1|分': 'ぷん', '3|分': 'ぷん', '4|分': 'ぷん', '6|分': 'ぷん', '8|分': 'ぷん', '0|分': 'ぷん', '分|の': 'ぶん', '何|k': 'なん', '分|か': 'わ', '分|け': 'わ', '分|速': 'ふん',
};

// ---- collect lines ----
const pairs = [], lone = new Set();
function addPair(kj, kana) { if (typeof kj === 'string' && typeof kana === 'string' && KJ.test(kj)) pairs.push([kj, kana]); }
function addLone(s) { if (typeof s === 'string' && KJ.test(s)) lone.add(s); }

// 1a. bundle tables: kanji table Da and kana table fs share keys
const B = fs.readFileSync(BUNDLE, 'utf8');
function table(name) {
  const i = B.indexOf('\n    ' + name + ' = {'); if (i < 0) throw new Error('bundle table ' + name + ' not found');
  let d = 0; const j = B.indexOf('{', i);
  for (let k = j; k < B.length; k++) {
    const c = B[k];
    if (c === '"' || c === '`' || c === "'") { const e = c; k++; while (B[k] !== e) { if (B[k] === '\\') k++; k++; } continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (!d) return (0, eval)('(' + B.slice(j, k + 1) + ')'); }
  }
}
const Da = table('Da'), fsT = table('fs');
for (const k in Da) { if (fsT[k]) addPair(Da[k], fsT[k]); else addLone(Da[k]); }
// any other kanji literal in the bundle (monster lore, item text drawn by the bundle)
for (const m of B.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)) if (KJ.test(m[1])) addLone(m[1].replace(/\\n/g, '\n'));

// 1b. public/ overrides: T3 calls, {ja, kj} objects, and every kanji literal
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f), st = fs.statSync(p); if (st.isDirectory()) { if (f !== 'assets' && f !== 'node_modules') walk(p); } else if (/\.js$/.test(f) && true) files.push(p); } })(path.join(ROOT, 'public'));
const LIT = String.raw`'((?:[^'\\\n]|\\.)*)'`;
for (const f of files) {
  let s = fs.readFileSync(f, 'utf8');
  if (/ui-overhaul\.js$/.test(f)) s = s.replace(/var FURI_DATA = .*;\n/, '');
  for (const m of s.matchAll(new RegExp(String.raw`T3\(\s*` + LIT + String.raw`\s*,\s*` + LIT + String.raw`\s*,\s*` + LIT, 'g'))) addPair(m[3], m[2]);
  for (const m of s.matchAll(new RegExp(String.raw`\bja\s*:\s*` + LIT + String.raw`\s*,\s*kj\s*:\s*` + LIT, 'g'))) addPair(m[2], m[1]);
  for (const m of s.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)) addLone((m[1] || m[2] || '').replace(/\\n/g, '\n'));
}

// 1c. quiz bank v2: run the bank and keep each question's kanji/kana pair
{
  const t = fs.readFileSync(path.join(ROOT, 'public/dq-tiles.js'), 'utf8');
  const a = t.indexOf('  var QZ2=(function(){'), b = t.indexOf('try{ window.__QOK_QUIZ2__=QZ2; }catch(e){}');
  const win = { localStorage: { getItem: () => null } };
  let seed = 20261209; const rnd = Math.random; Math.random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);   // the same sample every build
  const QZ2 = new Function('window', t.slice(a, b) + ';return QZ2;')(win);
  const zones = ['greenhollow-plains', 'iron-mountains', 'desert-tomb', 'magma-tunnels', 'demon-castle'];
  for (const g of ['k', '1', '2', '3', '4', '5', '6']) for (const z of zones) for (let i = 0; i < 300; i++) {
    const q = QZ2.question({ difficulty: g, getEffectiveGrade: () => g }, z, i % 7 === 0); if (q && q.qz2) addPair(q.qz2.kanji, q.qz2.kana);
  }
  Math.random = rnd;
}

// ---- 2. align a kanji line with its kana twin ----
// Every way of cutting the kana line between the kanji runs is tried; the cut that agrees with kuromoji's reading on
// the most runs wins (a lazy regex took "炎の巨人 / ほのおのきょじん" as 炎=ほ, 巨人=おのきょじん). A line whose best cut still
// disagrees with kuromoji on more than one run is not used (its twin is worded differently): kuromoji reads it instead.
function align(kj, kana, kuro) {
  const norm = s => s.replace(/[\s　~]+/g, '');
  const parts = norm(kj).split(/([一-鿿々〆ヶ]+)/).filter(Boolean), K0 = norm(kana), K = kata2hira(K0);
  const lit = parts.map(p => KJ.test(p) ? null : kata2hira(p));
  let best = null, nodes = 0;
  (function go(i, pos, acc, score, ri) {
    if (++nodes > 20000 || (best && score >= best.score)) return;
    if (i === parts.length) { if (pos === K.length) best = { acc: acc.slice(), score }; return; }
    if (lit[i] !== null) { if (K.startsWith(lit[i], pos)) go(i + 1, pos + lit[i].length, acc, score, ri); return; }
    const run = parts[i], max = Math.min(K.length - pos, run.length * 4 + 2);
    for (let L = 1; L <= max; L++) {
      const rd = K.slice(pos, pos + L); if (!/^[ぁ-ゖー]+$/.test(rd)) break;
      // a katakana word in the twin is a different word (暗黒騎士 / ダークナイト), not a reading; a reading that starts with a
      // particle kuromoji does not have is a mis-cut
      const kr = kuro[ri], kata = /[ァ-ヶ]/.test(K0.slice(pos, pos + L)), stray = /^[のがをはにへとでもや]/.test(rd) && !(kr && kr.charAt(0) === rd.charAt(0));
      const pen = (kr && kr !== rd ? 1 : 0) + (kata ? 2 : 0) + (stray ? 2 : 0);
      acc.push([run, rd, (parts[i + 1] || '').charAt(0), (parts[i - 1] || '').slice(-1)]);
      go(i + 1, pos + L, acc, score + pen, ri + 1); acc.pop();
    }
  })(0, 0, [], 0, 0);
  return best && best.score <= 1 ? best.acc : null;
}

// ---- 3. kuromoji ----
function tokenizer() {
  return new Promise((res, rej) => require('kuromoji').builder({ dicPath: path.join(path.dirname(require.resolve('kuromoji')), '../dict') }).build((e, t) => e ? rej(e) : res(t)));
}
// split a kuromoji token (surface 食べ物, reading たべもの) into kanji runs with readings
function tokenRuns(surface, reading) {
  const parts = surface.split(/([一-鿿々〆ヶ]+)/).filter(Boolean);
  if (parts.length === 1) return [[surface, reading]];
  const esc = s => kata2hira(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp('^' + parts.map(p => KJ.test(p) ? '(.+?)' : esc(p)).join('') + '$').exec(reading);
  if (!m) return null;
  let g = 1; return parts.filter(p => KJ.test(p)).map(p => [p, m[g++]]);
}

(async () => {
  const T = await tokenizer();
  const votes = {}; // key -> reading -> count, keys: run, run|next, prev|run, prev|run|next
  const vote = (run, next, prev, rd, w) => {
    if (!rd || !/^[ぁ-ゖー]+$/.test(rd)) return;
    for (const k of [run, run + '|' + next, prev + '|' + run, prev + '|' + run + '|' + next]) { const v = votes[k] = votes[k] || {}; v[rd] = (v[rd] || 0) + w; }
  };
  // kuromoji's reading of each kanji run of a line, in order (null where it has none)
  const kuroRuns = s => {
    const out = [], toks = T.tokenize(s.replace(/\{[a-zA-Z0-9_]+\}/g, '〇'));
    let pending = null;
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i], sf = t.surface_form;
      if (!KJ.test(sf)) { if (pending) { out.push(pending); pending = null; } continue; }
      const rd = kata2hira(t.reading && t.reading !== '*' ? t.reading : ''), runs = rd ? tokenRuns(sf, rd) : null;
      const pieces = runs || (sf.match(KJRUN) || []).map(r => [r, null]);
      pieces.forEach(([run, r], j) => {
        const startsRun = j > 0 || !KJ.test(sf.charAt(0)) || !pending;
        if (!startsRun && pending) { pending = [pending[0] + run, pending[1] && r ? pending[1] + r : null]; }
        else { if (pending) out.push(pending); pending = [run, r]; }
        if (j < pieces.length - 1 || !KJ.test(sf.slice(-1))) { out.push(pending); pending = null; }
      });
    }
    if (pending) out.push(pending);
    return out;
  };
  let aligned = 0, unaligned = [];
  const viaKuromoji = s => {
    const norm = s.replace(/\{[a-zA-Z0-9_]+\}/g, '〇'), runs = kuroRuns(s); let pos = 0;
    for (const [run, rd] of runs) {
      const at = norm.indexOf(run, pos); if (at < 0) continue; pos = at + run.length;
      if (rd) vote(run, norm.charAt(pos), norm.charAt(at - 1), rd, 1);
    }
  };
  for (const [kj, kana] of pairs) {
    const kr = kuroRuns(kj).map(x => x[1]);
    const a = align(kj, kana, kr);
    if (a) { aligned++; for (const [run, rd, next, prev] of a) vote(run, next, prev, rd, 5); }
    else { unaligned.push(kj + ' | ' + kana); viaKuromoji(kj); }
  }
  for (const s of lone) viaKuromoji(s);
  for (const k in HAND) votes[k] = Object.assign({}, votes[k] || {}, { [HAND[k]]: 1e6 });   // hand readings win as the run's own; contexts are kept
  // ---- decide: the run's own top reading, plus a context key wherever the context's top reading differs ----
  const w = {}, c = {}, conflicts = [];
  const top = v => Object.keys(v).sort((x, y) => v[y] - v[x])[0];
  for (const k in votes) if (!k.includes('|')) w[k] = top(votes[k]);
  for (const k in votes) {
    if (!k.includes('|')) continue;
    const bits = k.split('|'), run = bits.length === 3 ? bits[1] : (KJ.test(bits[0]) ? bits[0] : bits[1]);
    const t = top(votes[k]), n = votes[k][t], sum = Object.values(votes[k]).reduce((x, y) => x + y, 0);
    if (t === w[run] || HAND[run] || n < 5 || n / sum < 0.7) continue;                 // weak evidence: one kuromoji guess is not a context
    if (bits.some((b2, i) => b2 !== run && (b2 === '' || /^\s$/.test(b2)))) continue;      // an edge or a space says nothing about the word
    // a wider key only where its narrower keys disagree too
    if (bits.length === 3 && (c[run + '|' + bits[2]] === t || c[bits[0] + '|' + run] === t)) continue;
    c[k] = t;
  }
  Object.assign(c, HAND_CTX);
  for (const k in votes) if (!k.includes('|') && Object.keys(votes[k]).length > 1) conflicts.push(k + ' ' + JSON.stringify(votes[k]));
  const data = { w, c };
  // written into ui-overhaul.js between its FURI-DATA markers (a new file would need the ship gate's manifest redone)
  const UI = path.join(ROOT, 'public/ui-overhaul.js'), ui = fs.readFileSync(UI, 'utf8');
  const A = '/* FURI-DATA-BEGIN (generated: do not edit by hand) */\n', Z = '  /* FURI-DATA-END */';
  const i0 = ui.indexOf(A), i1 = ui.indexOf(Z);
  if (i0 < 0 || i1 < i0) throw new Error('FURI-DATA markers not found in ui-overhaul.js');
  const out = '  var FURI_DATA = ' + JSON.stringify(data) + ';\n';
  fs.writeFileSync(UI, ui.slice(0, i0 + A.length) + out + ui.slice(i1));
  // coverage: every kanji of every collected line, looked up as the game will (ui-overhaul.js read/pieces)
  const read = (run, p, n) => c[p + '|' + run + '|' + n] || c[run + '|' + n] || c[p + '|' + run] || w[run] || null;
  const miss = {};
  for (const s0 of [...pairs.map(x => x[0]), ...lone]) {
    const t = s0; let m; const re = new RegExp(KJRUN.source, 'g');
    while ((m = re.exec(t))) {
      const run = m[0], p = t.charAt(m.index - 1), n = t.charAt(m.index + run.length); if (read(run, p, n)) continue;
      let i = 0; while (i < run.length) { let j = run.length, got = null; for (; j > i; j--) { got = read(run.slice(i, j), i ? run.charAt(i - 1) : p, j < run.length ? run.charAt(j) : n); if (got) break; }
        if (got) i = j; else { miss[run.charAt(i)] = (miss[run.charAt(i)] || 0) + 1; i++; } }
    }
  }
  const msg = `lines: ${pairs.length} with a kana twin (${aligned} aligned), ${lone.size} kanji-only; runs ${Object.keys(w).length}, context keys ${Object.keys(c).length}, conflicts ${conflicts.length}; ${out.length} bytes; kanji with no reading: ${Object.keys(miss).length} ${Object.keys(miss).join('')}`;
  console.log(msg);
  if (REPORT) fs.writeFileSync(REPORT, msg + '\n\nCONFLICTS\n' + conflicts.join('\n') + '\n\nUNALIGNED PAIRS\n' + unaligned.join('\n') + '\n\nREADINGS\n' + Object.keys(w).sort().map(k => k + ' ' + w[k]).join('\n'));
})().catch(e => { console.error(e); process.exit(1); });
