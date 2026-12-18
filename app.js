'use strict';
/* =========================================================================
   Splits · HYROX training tracker
   Your watch records. Splits names the laps and tracks every station.
   ========================================================================= */
const VERSION = '2.0.0';
const KEY = 'splits.v2';

/* ---------- official standards (HYROX rulebook, season 26/27) ---------- */
const DIV = {
  doubles: { label: "Men's Doubles / Men's Open", w: { push: 152, pull: 103, farm: 24, lunge: 20, wb: 6 } },
  pro:     { label: "Men's Pro / Pro Doubles",    w: { push: 202, pull: 153, farm: 32, lunge: 30, wb: 9 } }
};
const ST = {
  run:   { n: 'Run',               ab: 'RUN', unit: 'm',    amt: 1000, w: null,
           rules: ['1 km before every station, 8 km in total.',
                   'Doubles: you run every kilometre together. From 26/27 the gap between partners can be no more than 10 seconds, checked at the Roxzone.',
                   'Each 1 km is split into laps of the hall, depending on the venue.'] },
  ski:   { n: 'SkiErg',            ab: 'SKI', unit: 'm',    amt: 1000, w: null,
           rules: ['1000 m. The damper is preset to 6; only the working athlete may change it.',
                   'Both feet stay on the platform. Jumping is allowed if both feet land back on it.',
                   'Doubles: one partner works at a time. No passing the handles to each other.'] },
  push:  { n: 'Sled Push',         ab: 'PSH', unit: 'm',    amt: 50,   w: 'push',
           rules: ['50 m as 4 lengths of 12.5 m. Weight includes the sled.',
                   'The whole sled must pass the 12.5 m line before you turn it around.',
                   'From 26/27 you must face the direction you are pushing.',
                   'Each missed length is a 3 minute penalty.'] },
  pull:  { n: 'Sled Pull',         ab: 'PLL', unit: 'm',    amt: 50,   w: 'pull',
           rules: ['50 m as 4 lengths of 12.5 m, pulled with the rope. Weight includes the sled.',
                   'Stay standing and inside the athlete box. Don\'t step on its solid lines.',
                   'Walk to the other end and pull the sled back for the next length.',
                   'Doubles: the resting partner may not touch the rope. Each missed length is 3 minutes.'] },
  bbj:   { n: 'Burpee Broad Jumps', ab: 'BBJ', unit: 'm',   amt: 80,   w: null,
           rules: ['80 m.',
                   'Chest touches the ground at the bottom of every burpee.',
                   'Jump and land with both feet together. From 26/27 up to 5 cm of stagger is allowed. No extra steps or shuffles.',
                   'Your feet must not land past your hands when you come up. Both feet must cross the finish line.'] },
  row:   { n: 'Row',               ab: 'ROW', unit: 'm',    amt: 1000, w: null,
           rules: ['1000 m. The damper is preset to 6; only the working athlete may change it.',
                   'From 26/27 you stay seated until the judge confirms your distance.',
                   'Doubles: no passing the handle or adjusting the rower for your partner.'] },
  farm:  { n: 'Farmers Carry',     ab: 'FRM', unit: 'm',    amt: 200,  w: 'farm', pair: true,
           rules: ['200 m with two kettlebells, arms straight at your sides.',
                   'You may put them down, but they must not move forward while down.',
                   'Doubles: hand over sideways or backwards, never forwards. Each missed lap is 3 minutes.'] },
  lunge: { n: 'Sandbag Lunges',    ab: 'LNG', unit: 'm',    amt: 100,  w: 'lunge',
           rules: ['100 m of walking lunges with the sandbag on both shoulders.',
                   'Back knee touches the ground on every rep. No steps between reps.',
                   'From 26/27 each drop of the sandbag is a 15 second penalty.',
                   'Doubles: hand over sideways or backwards, never forwards.'] },
  wb:    { n: 'Wall Balls',        ab: 'WB',  unit: 'reps', amt: 100,  w: 'wb',
           rules: ['100 reps to a 3.00 m target (men).',
                   'Hips go below your knees at the bottom of each squat. The ball must hit the target zone.',
                   'Catch the ball or let it bounce before the next rep.',
                   'Doubles: throwing to your partner mid-squat is a no-rep. Each missing rep is 15 seconds.'] }
};
const ORDER = ['run', 'ski', 'push', 'pull', 'bbj', 'row', 'farm', 'lunge', 'wb'];
const STATIONS = ORDER.filter(k => k !== 'run');

/* ---------- utils ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
function ymd(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function parseYmd(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function addDays(s, n) { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); }
function nice(s) { return parseYmd(s).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }); }
function niceShort(s) { return parseYmd(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); }
function fmt(sec, showH) { if (sec == null || isNaN(sec)) return '–'; sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return (h || showH ? h + ':' + pad(m) : m) + ':' + pad(s); }
function fmtD(sec) { sec = Math.round(sec); return (sec > 0 ? '+' : sec < 0 ? '−' : '±') + fmt(Math.abs(sec)); }
function parseTime(str) { str = String(str || '').trim(); if (!str) return null; const p = str.split(':').map(x => x.trim()); if (p.length > 3 || p.some(x => x === '' || isNaN(x))) return null; let s = 0; for (const x of p) s = s * 60 + Number(x); return p.length === 1 ? s * 60 : s; }
function toast(msg, ms) { const t = $('#toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toast._t); toast._t = setTimeout(() => t.style.display = 'none', ms || 2400); }
function wStd(st) { const k = ST[st].w; return k ? DIV[S.settings.div].w[k] : null; }
function wLabel(st, w) { if (w == null || w === '') return ''; return ST[st].pair ? `2 × ${w} kg` : `${w} kg`; }
function amtLabel(st, a) { if (a == null || a === '') return ''; if (ST[st].unit === 'reps') return `${a} reps`; if (a >= 1000) return (a % 1000 === 0 ? a / 1000 : (a / 1000).toFixed(2)) + ' km'; return `${a} m`; }
function spec(st) { const w = wStd(st); return amtLabel(st, ST[st].amt) + (w ? ' · ' + wLabel(st, w) : '') + (st === 'wb' ? ' · 3 m' : ''); }
function pace(t, m) { return m ? t / (m / 1000) : null; }

/* ---------- state ---------- */
function blank() { return { v: 2, settings: { div: 'doubles', url: '', key: '' }, sessions: [], garmin: { acts: {}, last: 0, err: '' }, hidden: {}, meta: { lastBackup: 0, dirty: false } }; }
let S;
try { S = JSON.parse(localStorage.getItem(KEY)) || blank(); } catch (e) { S = blank(); }
S = Object.assign(blank(), S); S.settings = Object.assign(blank().settings, S.settings); S.garmin = Object.assign(blank().garmin, S.garmin); S.meta = Object.assign(blank().meta, S.meta); S.hidden = S.hidden || {};
function save(noBackup) { if (!noBackup) S.meta.dirty = true; localStorage.setItem(KEY, JSON.stringify(S)); if (!noBackup) scheduleBackup(); }

/* ---------- FIT reader (laps + workout steps only) ----------
   A small reader for the public FIT file format. It keeps the messages
   this app needs: session (18), lap (19), workout (26), workout_step (27). */
const FIT_BASE = { 0: 1, 1: 1, 2: 1, 3: 2, 4: 2, 5: 4, 6: 4, 7: 1, 8: 4, 9: 8, 10: 1, 11: 2, 12: 4, 13: 1, 14: 8, 15: 8, 16: 8 };
const KEEP = {
  18: { 2: 'start', 5: 'sport', 7: 'elapsed', 8: 'timer', 9: 'dist', 16: 'avgHR', 17: 'maxHR' },
  19: { 254: 'index', 2: 'start', 7: 'elapsed', 8: 'timer', 9: 'dist', 15: 'avgHR', 16: 'maxHR', 24: 'trigger', 25: 'sport', 39: 'subSport', 71: 'step' },
  26: { 8: 'name', 4: 'sport' },
  27: { 254: 'index', 0: 'name', 1: 'durType', 2: 'durValue', 7: 'intensity', 8: 'notes', 10: 'cat', 11: 'ex', 12: 'weight', 13: 'wUnit' }
};
const SCALE = { elapsed: 1000, timer: 1000, dist: 100, weight: 100 };
function readFit(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const out = { session: [], lap: [], workout: [], step: [] };
  const NAMES = { 18: 'session', 19: 'lap', 26: 'workout', 27: 'step' };
  let off = 0;
  while (off + 12 <= u8.length) {
    const hSize = u8[off];
    if (hSize < 12 || String.fromCharCode(u8[off + 8], u8[off + 9], u8[off + 10], u8[off + 11]) !== '.FIT') throw new Error('Not a FIT file');
    const dataSize = dv.getUint32(off + 4, true);
    let p = off + hSize; const end = p + dataSize; const defs = {};
    while (p < end) {
      const h = u8[p++]; let local, isDef = false, dev = false;
      if (h & 0x80) local = (h >> 5) & 3; else { local = h & 0x0f; isDef = !!(h & 0x40); dev = !!(h & 0x20); }
      if (isDef) {
        p++; const little = u8[p++] === 0; const g = little ? dv.getUint16(p, true) : dv.getUint16(p, false); p += 2;
        const n = u8[p++]; const fields = [];
        for (let i = 0; i < n; i++) { fields.push({ num: u8[p], size: u8[p + 1], type: u8[p + 2] & 0x1f }); p += 3; }
        let devSize = 0; if (dev) { const nd = u8[p++]; for (let i = 0; i < nd; i++) { devSize += u8[p + 1]; p += 3; } }
        defs[local] = { g, little, fields, devSize }; continue;
      }
      const d = defs[local]; if (!d) throw new Error('Damaged FIT file');
      const keep = KEEP[d.g]; const rec = keep ? {} : null;
      for (const f of d.fields) {
        if (rec && keep[f.num] !== undefined) { const v = readVal(dv, u8, p, f, d.little); if (v != null) rec[keep[f.num]] = v; }
        p += f.size;
      }
      p += d.devSize;
      if (rec) { for (const k in SCALE) if (typeof rec[k] === 'number') rec[k] /= SCALE[k]; out[NAMES[d.g]].push(rec); }
    }
    off = end + 2;
  }
  return out;
}
function readVal(dv, u8, p, f, little) {
  if (f.type === 7) { let s = ''; const bytes = []; for (let i = 0; i < f.size && u8[p + i]; i++) bytes.push(u8[p + i]); try { s = new TextDecoder().decode(new Uint8Array(bytes)); } catch (e) { s = String.fromCharCode(...bytes); } return s || null; }
  const bs = FIT_BASE[f.type] || 1; if (f.size < bs) return null;
  let v;
  switch (f.type) {
    case 0: case 2: case 10: case 13: v = u8[p]; if ((f.type === 10 && v === 0) || (f.type !== 10 && v === 0xff)) return null; return v;
    case 1: v = dv.getInt8(p); return v === 0x7f ? null : v;
    case 3: v = dv.getInt16(p, little); return v === 0x7fff ? null : v;
    case 4: case 11: v = dv.getUint16(p, little); if ((f.type === 11 && v === 0) || (f.type === 4 && v === 0xffff)) return null; return v;
    case 5: v = dv.getInt32(p, little); return v === 0x7fffffff ? null : v;
    case 6: case 12: v = dv.getUint32(p, little); if ((f.type === 12 && v === 0) || (f.type === 6 && v === 0xffffffff)) return null; return v;
    case 8: v = dv.getFloat32(p, little); return isFinite(v) ? v : null;
    case 9: v = dv.getFloat64(p, little); return isFinite(v) ? v : null;
    default: return null;
  }
}

/* ---------- naming laps ---------- */
// Garmin exercise codes (FIT profile): category → exercise
const CAT = { cardio: 2, carry: 3, lunge: 17, plyo: 20, row: 23, squat: 28, totalBody: 29, run: 32, indoorRow: 42, sandbag: 44, sled: 45, runIndoor: 52 };
function guessFromStep(step) {
  if (!step) return '';
  const txt = ((step.name || '') + ' ' + (step.notes || '')).toLowerCase();
  if (step.intensity === 1 || step.intensity === 4 || /\brest\b|recover/.test(txt)) return 'rest';
  const byText = guessFromText(txt); if (byText) return byText;
  const c = step.cat, e = step.ex;
  if (c === CAT.sled) return (e === 3 || e === 4) ? 'push' : 'pull';
  if (c === CAT.carry) return 'farm';
  if (c === CAT.sandbag || c === CAT.lunge) return 'lunge';
  if (c === CAT.squat && (e === 83 || e === 97)) return 'wb';
  if (c === CAT.totalBody && [0, 1, 2, 3, 4, 6, 13, 15, 16, 17, 18, 19, 20].includes(e)) return 'bbj';
  if (c === CAT.indoorRow) return 'row';
  if (c === CAT.run || c === CAT.runIndoor) return 'run';
  if (c === CAT.cardio) return 'ski';            // Garmin has no SkiErg exercise; its HYROX guide uses Cardio
  return '';
}
function guessFromText(t) {
  if (/ski/.test(t)) return 'ski';
  if (/sled\s*-?\s*push|push.*sled/.test(t)) return 'push';
  if (/sled\s*-?\s*pull|pull.*sled|drag/.test(t)) return 'pull';
  if (/burpee|bbj|broad/.test(t)) return 'bbj';
  if (/farmer|carry/.test(t)) return 'farm';
  if (/lunge/.test(t)) return 'lunge';
  if (/wall\s*-?\s*ball|wb\b/.test(t)) return 'wb';
  if (/\brow/.test(t)) return 'row';
  if (/\brun/.test(t)) return 'run';
  return '';
}
function itemsFromFit(fit) {
  const steps = {}; fit.step.forEach(s => { if (s.index != null) steps[s.index] = s; });
  const laps = fit.lap.slice().sort((a, b) => (a.start || 0) - (b.start || 0));
  const items = laps.map(l => {
    const step = l.step != null ? steps[l.step] : null;
    let st = guessFromStep(step);
    if (!st && (l.sport === 1) && (l.dist || 0) >= 300) st = 'run';
    if (!st && !step && (l.dist || 0) >= 300 && l.timer && l.dist / l.timer > 1.6) st = 'run';
    const t = Math.round(l.timer || l.elapsed || 0);
    const it = { st: st || '', t, hr: l.avgHR || null, hrMax: l.maxHR || null, dist: l.dist != null ? Math.round(l.dist) : null, rpe: 0, stepName: step ? (step.name || '') : '' };
    if (step && step.weight && ST[st] && ST[st].w) it.wt = step.wUnit === 2 ? Math.round(step.weight * 0.4536) : Math.round(step.weight); // FIT units: 1 = kilogram, 2 = pound
    applyDefaults(it, true);
    return it;
  }).filter(it => it.t > 0);
  return { items, workoutName: (fit.workout[0] && fit.workout[0].name) || '', hasSteps: fit.step.length > 0 };
}
function applyDefaults(it, fresh) {
  if (!ST[it.st]) { it.amt = null; it.wt = null; return; }
  if (it.st === 'run') it.amt = it.dist ? Math.round(it.dist / 10) * 10 : (fresh || it.amt == null ? 1000 : it.amt);
  else if (fresh || it.amt == null) it.amt = ST[it.st].amt;
  if (ST[it.st].w) { if (fresh || it.wt == null || it.wt === '') it.wt = it.wt || wStd(it.st); } else it.wt = null;
}

/* ---------- stats ---------- */
function sessionsAsc() { return S.sessions.slice().sort((a, b) => a.date.localeCompare(b.date) || (a.created || 0) - (b.created || 0)); }
function efforts(st) {
  const out = [];
  sessionsAsc().forEach(s => {
    let prev = null;
    s.items.forEach((it, i) => {
      if (it.st === st && it.t) out.push(Object.assign({ sid: s.id, date: s.date, sname: s.name, after: st === 'run' ? prev : null, idx: i }, it));
      if (it.st && it.st !== 'rest') prev = it.st;
    });
  });
  return out;
}
function isFull(e) {
  if (e.st === 'run') return e.amt >= 950 && e.amt <= 1100;
  if (!(e.amt >= ST[e.st].amt)) return false;
  return !ST[e.st].w || (Number(e.wt) || 0) >= wStd(e.st);
}
function metric(e) { return e.st === 'run' ? pace(e.t, e.amt) : e.t; }
function stationStats(st) {
  const all = efforts(st); const full = all.filter(e => st === 'run' ? e.amt >= 400 : isFull(e));
  let best = null; full.forEach(e => { if (!best || metric(e) < metric(best)) best = e; });
  const last = all[all.length - 1] || null;
  const lastFull = full[full.length - 1] || null, prevFull = full[full.length - 2] || null;
  return { all, full, best, last, delta: lastFull && prevFull ? metric(lastFull) - metric(prevFull) : null };
}
function sessionTotals(s) { let tot = 0, run = 0, sta = 0, rest = 0; s.items.forEach(i => { tot += i.t || 0; if (i.st === 'run') run += i.t || 0; else if (i.st === 'rest') rest += i.t || 0; else if (i.st) sta += i.t || 0; }); return { tot, run, sta, rest }; }

/* ---------- Google script (Garmin + backup) ---------- */
const connected = () => !!(S.settings.url && S.settings.key);
async function callScript(action, payload) {
  if (!connected()) throw new Error('Garmin isn\'t connected yet (Settings)');
  const r = await fetch(S.settings.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ key: S.settings.key, action }, payload || {})) });
  let j; try { j = await r.json(); } catch (e) { throw new Error('The script didn\'t answer. Check the URL and that it\'s deployed for "Anyone".'); }
  if (!j.ok) throw new Error(j.error || 'Script error'); return j;
}
let syncing = false;
async function syncGarmin(manual) {
  if (!connected() || syncing) return; syncing = true; renderSync();
  try {
    const since = S.garmin.last ? addDays(ymd(new Date(S.garmin.last)), -3) : addDays(ymd(), -90);
    const j = await callScript('garmin', { since });
    for (const a of j.activities || []) S.garmin.acts[String(a.id)] = a;
    S.garmin.last = Date.now(); S.garmin.err = ''; save(true);
    if (manual) toast('Synced with Garmin');
  } catch (e) { S.garmin.err = String(e.message || e); save(true); if (manual) toast('Sync failed: ' + S.garmin.err, 4000); }
  syncing = false; render();
}
let bkTimer = null;
function scheduleBackup() { if (!connected()) return; clearTimeout(bkTimer); bkTimer = setTimeout(backupNow, 2500); }
async function backupNow(manual) {
  if (!connected()) return;
  try { await callScript('backup', { state: Object.assign({}, S, { settings: Object.assign({}, S.settings, { key: '' }) }) }); S.meta.lastBackup = Date.now(); S.meta.dirty = false; save(true); if (manual) toast('Backed up to your Sheet'); }
  catch (e) { if (manual) toast('Backup failed: ' + (e.message || e), 4000); }
}
window.addEventListener('online', () => { if (S.meta.dirty) backupNow(); });
function b64ToBytes(b64) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }

/* ---------- garmin list helpers ---------- */
function acts() { return Object.values(S.garmin.acts).sort((a, b) => (b.start || '').localeCompare(a.start || '')); }
function actDate(a) { return (a.start || '').slice(0, 10); }
function reviewedIds() { const s = new Set(); S.sessions.forEach(x => x.garminId && s.add(String(x.garminId))); return s; }
function prettyType(t) { return (t || 'activity').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()); }
function actLine(a) { const b = []; if (a.dur) b.push(fmt(a.dur, a.dur >= 3600)); if (a.dist > 50) b.push((a.dist / 1000).toFixed(1) + ' km'); if (a.avgHR) b.push(Math.round(a.avgHR) + ' bpm'); return b.join(' · '); }

/* ---------- routing ---------- */
let tab = localStorage.getItem('splits.tab') || 'sessions';
let stationView = null, showOlder = false;
function openSheet(html, onMount) { $('#sheetBody').innerHTML = html; $('#scrim').style.display = 'block'; $('#sheet').style.display = 'flex'; $('#sheet .pane').scrollTop = 0; onMount && onMount($('#sheetBody')); }
function closeSheet() { $('#scrim').style.display = 'none'; $('#sheet').style.display = 'none'; $('#sheetBody').innerHTML = ''; }
$('#scrim').onclick = () => { if (!$('#sheetBody [data-modal]')) closeSheet(); };
document.querySelectorAll('nav.tabs button').forEach(b => b.onclick = () => { tab = b.dataset.tab; stationView = null; localStorage.setItem('splits.tab', tab); render(); window.scrollTo(0, 0); });
function ago(t) { const m = Math.round((Date.now() - t) / 60000); if (m < 1) return 'just now'; if (m < 60) return m + ' min ago'; const h = Math.round(m / 60); if (h < 24) return h + ' h ago'; return Math.round(h / 24) + ' d ago'; }
function renderSync() {
  const el = $('#syncBtn'); if (!el) return; let cls = '', txt;
  if (!connected()) txt = 'Garmin not connected'; else if (syncing) txt = 'Syncing…'; else if (S.garmin.err) { cls = 'err'; txt = 'Sync problem'; } else { cls = 'on'; txt = S.garmin.last ? 'Synced ' + ago(S.garmin.last) : 'Tap to sync'; }
  el.innerHTML = `<span class="dot ${cls}"></span>${esc(txt)}`;
}
function render() {
  document.querySelectorAll('nav.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  let title = { sessions: 'Sessions', stations: 'Stations', settings: 'Settings' }[tab];
  let body = tab === 'sessions' ? vSessions() : tab === 'settings' ? vSettings() : stationView ? vStation(stationView) : vStations();
  if (tab === 'stations' && stationView) title = ST[stationView].n;
  $('#app').innerHTML = `<header class="top">${tab === 'stations' && stationView ? '<button class="btn sm" data-act="back" aria-label="Back">‹</button>' : ''}<h1 style="flex:1;${stationView && tab === 'stations' ? 'margin-left:10px' : ''}">${esc(title)}</h1><button class="sync" id="syncBtn"></button></header>` + body;
  $('#syncBtn').onclick = () => connected() ? syncGarmin(true) : (tab = 'settings', render());
  renderSync(); bind();
}

/* ---------- views ---------- */
function vSessions() {
  const done = reviewedIds();
  const cutoff = addDays(ymd(), -14);
  const inbox = acts().filter(a => !done.has(String(a.id)) && !S.hidden[a.id]);
  const recent = inbox.filter(a => actDate(a) >= cutoff), older = inbox.filter(a => actDate(a) < cutoff);
  let h = '';
  h += `<div class="card"><h2>New from Garmin${connected() ? '<button class="lnk" data-act="sync">Sync</button>' : ''}</h2>`;
  if (!connected()) h += `<div class="empty">Connect Garmin in <b>Settings</b>. Every session your watch records shows up here, ready to name and save.</div><button class="btn sm watch" style="margin-top:10px" data-go="settings">Connect Garmin</button>`;
  else if (S.garmin.err && !inbox.length) h += `<div class="empty down">${esc(S.garmin.err)}</div>`;
  else if (!recent.length && !older.length) h += `<div class="empty">All caught up. Record a session on your watch and it will appear here after it syncs.</div>`;
  (showOlder ? recent.concat(older) : recent).forEach(a => h += `<div class="item"><div class="tag watch">${esc(typeAb(a.type))}</div><div class="main"><div class="t">${esc(a.name || prettyType(a.type))}</div><div class="s">${esc(nice(actDate(a)))} · ${esc(actLine(a))}</div></div><button class="btn sm pri" data-act="review" data-id="${esc(a.id)}">Review</button><button class="x-btn" data-act="hide" data-id="${esc(a.id)}" aria-label="Not a HYROX session">×</button></div>`);
  if (older.length && !showOlder) h += `<button class="lnk" data-act="older">Show ${older.length} older activit${older.length === 1 ? 'y' : 'ies'} (to add past sessions)</button>`;
  h += `</div>`;
  const list = S.sessions.slice().sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
  h += `<div class="card"><h2>Your sessions</h2>`;
  if (!list.length) h += `<div class="empty">Nothing saved yet.</div>`;
  list.forEach(s => {
    const T = sessionTotals(s); const sts = s.items.filter(i => ST[i.st] && i.st !== 'run').map(i => ST[i.st].ab);
    const runs = s.items.filter(i => i.st === 'run').length;
    h += `<button class="tap item" data-act="open" data-id="${s.id}"><div class="tag ${s.garminId ? 'watch' : ''}">${s.garminId ? '⌚' : '✎'}</div><div class="main"><div class="t">${esc(s.name || 'Session')}</div><div class="s">${esc(nice(s.date))}${runs ? ' · ' + runs + ' run' + (runs > 1 ? 's' : '') : ''}${sts.length ? ' · ' + esc(sts.join(' ')) : ''}</div></div><div class="r mono" style="color:var(--text);font-weight:600">${fmt(T.tot, T.tot >= 3600)}</div></button>`;
  });
  h += `<button class="btn full" style="margin-top:12px" data-act="manual">+ Add a session without the watch</button></div>`;
  return h;
}
function typeAb(t) { t = (t || '').toLowerCase(); if (t.includes('multi')) return 'MLT'; if (t.includes('run')) return 'RUN'; if (t.includes('row')) return 'ROW'; if (t.includes('strength')) return 'STR'; if (t.includes('hiit')) return 'HIT'; if (t.includes('cardio')) return 'CRD'; return 'ACT'; }

function vStations() {
  let h = `<div class="small muted" style="margin:-6px 2px 12px">${esc(DIV[S.settings.div].label)} standards. Best times count only full-distance efforts at race weight or heavier.</div><div class="stgrid">`;
  ORDER.forEach(st => {
    const x = stationStats(st); const isRun = st === 'run';
    const best = x.best ? (isRun ? fmt(metric(x.best)) + '<small>/km</small>' : fmt(x.best.t)) : '–';
    h += `<button class="stcard" data-act="station" data-st="${st}"><div class="row between"><span class="stname">${esc(ST[st].n)}</span><span class="tag sm">${ST[st].ab}</span></div><div class="small faint">${esc(isRun ? '1 km × 8' : spec(st))}</div><div class="stbest mono">${best}</div><div class="small muted">${x.all.length ? `${x.all.length} effort${x.all.length > 1 ? 's' : ''}${x.delta != null ? ` · <span class="${x.delta <= 0 ? 'up' : 'down'}">${fmtD(x.delta)}</span> last` : ''}` : 'No efforts yet'}</div></button>`;
  });
  return h + `</div>`;
}
function vStation(st) {
  const x = stationStats(st); const isRun = st === 'run'; const def = ST[st];
  let h = `<div class="card hero"><div class="small muted">Race standard</div><div style="font-size:20px;font-weight:700;margin-top:2px">${esc(isRun ? '1 km, 8 times' : spec(st))}</div>
  <div class="grid2" style="margin-top:12px"><div class="stat"><div class="k">${isRun ? 'Best pace' : 'Best time'}</div><div class="v mono">${x.best ? fmt(metric(x.best)) + (isRun ? '<small>/km</small>' : '') : '–'}</div></div><div class="stat"><div class="k">Last</div><div class="v mono">${x.last ? fmt(isRun ? metric(x.last) : x.last.t) + (isRun ? '<small>/km</small>' : '') : '–'}</div></div></div></div>`;
  let series = x.full;
  if (isRun) { const by = {}; x.full.forEach(e => { (by[e.sid] = by[e.sid] || { date: e.date, ts: 0, ds: 0, hs: 0, hn: 0 }); const g = by[e.sid]; g.ts += e.t; g.ds += e.amt; if (e.hr) { g.hs += e.hr; g.hn++; } });
    series = Object.values(by).map(g => ({ st: 'run', date: g.date, t: g.ts, amt: g.ds, hr: g.hn ? g.hs / g.hn : null })).sort((a, b) => a.date.localeCompare(b.date)); }
  h += `<div class="card"><h2>${isRun ? 'Average run pace per session' : 'Time over time'}</h2>${chart(series, isRun)}</div>`;
  if (isRun) h += runAfterCard(x.all);
  h += `<div class="card"><h2>All efforts</h2>`;
  if (!x.all.length) h += `<div class="empty">None yet. Efforts appear here when you save a session with ${esc(def.n)} in it.</div>`;
  else {
    h += `<table class="t"><thead><tr><th>Date</th><th>${isRun ? 'Pace' : 'Time'}</th>${def.w ? '<th>Weight</th>' : '<th>' + (isRun ? 'Dist' : 'Amount') + '</th>'}<th>HR</th><th>RPE</th></tr></thead><tbody>`;
    x.all.slice().reverse().forEach(e => {
      const full = isRun || isFull(e); const isBest = x.best && e.sid === x.best.sid && e.idx === x.best.idx;
      h += `<tr data-act="open" data-id="${e.sid}"><td>${esc(niceShort(e.date))}${isRun && e.after ? `<div class="small faint">after ${esc(ST[e.after] ? ST[e.after].n : e.after)}</div>` : ''}${!full ? `<div class="small faint">${esc(amtLabel(st, e.amt))}${def.w && Number(e.wt) < wStd(st) ? ' · light' : ''}</div>` : ''}</td><td class="mono" style="font-weight:600;color:var(--text)">${fmt(isRun ? metric(e) : e.t)}${isBest ? ' <span class="chip acc">PB</span>' : ''}</td><td class="mono">${def.w ? esc(wLabel(st, e.wt)) : esc(amtLabel(st, e.amt))}</td><td class="mono">${e.hr ? Math.round(e.hr) : '–'}</td><td class="mono">${e.rpe || '–'}</td></tr>`;
    });
    h += `</tbody></table>`;
  }
  h += `</div><div class="card"><h2>Rules</h2><ul class="lines">${def.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul><div class="small faint" style="margin-top:8px">From the official HYROX Doubles rulebook, including the 2026/27 updates.</div></div>`;
  return h;
}
function runAfterCard(all) {
  const groups = {}; all.forEach(e => { if (e.amt < 400) return; const k = e.after || 'fresh'; (groups[k] = groups[k] || []).push(metric(e)); });
  const keys = Object.keys(groups); if (keys.length < 2) return '';
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  const base = groups.fresh ? avg(groups.fresh) : null;
  const rows = ['fresh', ...STATIONS].filter(k => groups[k]).map(k => `<tr><td>${k === 'fresh' ? 'First run of a session' : 'After ' + esc(ST[k].n)}</td><td class="mono">${fmt(avg(groups[k]))}/km</td><td class="mono small ${base != null && k !== 'fresh' ? (avg(groups[k]) - base <= 0 ? 'up' : 'down') : ''}">${base != null && k !== 'fresh' ? fmtD(avg(groups[k]) - base) : ''}</td><td class="mono small faint">${groups[k].length}×</td></tr>`).join('');
  return `<div class="card"><h2>Pace after each station</h2><div class="small muted" style="margin-bottom:6px">How much each station slows your next run (average pace).</div><table class="t"><tbody>${rows}</tbody></table></div>`;
}
function chart(list, isRun) {
  if (list.length < 2) return `<div class="empty">${list.length ? 'One more full effort and your trend shows here.' : 'Your trend shows here after two full efforts.'}</div>`;
  const W = 320, H = 130, pt = 10, pb = 20;
  const vals = list.map(metric); const mn = Math.min(...vals), mx = Math.max(...vals); const span = Math.max(mx - mn, 10);
  const X = i => 6 + (W - 12) * (i / (list.length - 1)); const Y = v => pt + (H - pt - pb) * ((v - (mn - span * .15)) / (span * 1.3));
  let d = ''; vals.forEach((v, i) => d += (i ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(v).toFixed(1));
  const pts = vals.map((v, i) => `<g data-tip="${esc(niceShort(list[i].date))}: ${fmt(v)}${isRun ? '/km' : ''}${list[i].hr ? ' · ' + Math.round(list[i].hr) + ' bpm' : ''}"><circle cx="${X(i)}" cy="${Y(v)}" r="14" fill="transparent"/><circle cx="${X(i)}" cy="${Y(v)}" r="4.5" fill="var(--acc)" stroke="var(--card)" stroke-width="2"/></g>`).join('');
  const first = vals[0], last = vals[vals.length - 1];
  return `<div class="small muted" style="margin-bottom:6px">${fmt(first)} → <b style="color:var(--text)">${fmt(last)}</b>${isRun ? '/km' : ''} <span class="${last <= first ? 'up' : 'down'}">${fmtD(last - first)}</span> · higher on the chart is faster</div><div class="chart"><svg viewBox="0 0 ${W} ${H}"><line x1="0" x2="${W}" y1="${H - pb}" y2="${H - pb}" stroke="var(--line2)"/><path d="${d}" fill="none" stroke="var(--acc)" stroke-width="2" stroke-linejoin="round"/>${pts}<text x="${X(0)}" y="${H - 5}" font-size="10" fill="var(--faint)">${esc(niceShort(list[0].date))}</text><text x="${X(list.length - 1)}" y="${H - 5}" font-size="10" fill="var(--faint)" text-anchor="end">${esc(niceShort(list[list.length - 1].date))}</text></svg><div class="tip"></div></div>`;
}

function vSettings() {
  const st = S.settings;
  return `<div class="card"><h2>Division</h2><div class="small muted" style="margin-bottom:8px">Sets the race weights every station is measured against.</div><div class="seg" id="divSeg">${Object.entries(DIV).map(([k, v]) => `<button data-div="${k}" class="${st.div === k ? 'on' : ''}">${esc(v.label)}</button>`).join('')}</div>
    <div class="small faint" style="margin-top:8px">${STATIONS.filter(k => ST[k].w).map(k => esc(ST[k].n) + ' ' + esc(wLabel(k, wStd(k)))).join(' · ')}</div></div>
  <div class="card"><h2>Garmin & backup</h2>
    <div class="small muted" style="margin-bottom:6px">${connected() ? `<span class="dot ${S.garmin.err ? 'err' : 'on'}"></span> Connected.${S.garmin.last ? ' Last sync ' + ago(S.garmin.last) + '.' : ''}${S.meta.lastBackup ? ' Last backup ' + ago(S.meta.lastBackup) + '.' : ''}${S.garmin.err ? '<br><span class="down">' + esc(S.garmin.err) + '</span>' : ''}` : 'A small script in your own Google account reads your Garmin activities and keeps a backup in a Google Sheet. Nothing goes through Claude.'}</div>
    <label class="f">Script web app URL</label><input class="i" id="cfUrl" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(st.url)}" autocomplete="off">
    <label class="f">App key (the APP_KEY you set in the script)</label><input class="i" id="cfKey" type="password" value="${esc(st.key)}" autocomplete="off">
    <div class="row" style="gap:8px;margin-top:12px"><button class="btn pri" style="flex:1" data-act="cf-save">Save & test</button>${connected() ? '<button class="btn watch" style="flex:1" data-act="sync">Sync now</button>' : ''}</div>
    ${connected() ? '<div class="row" style="gap:8px;margin-top:8px"><button class="btn" style="flex:1" data-act="bk-now">Back up now</button><button class="btn" style="flex:1" data-act="rs-sheet">Restore from Sheet</button></div>' : ''}
    <details style="margin-top:10px"><summary>How to set this up (about 15 minutes)</summary><div class="help"><ol>
      <li>On a laptop, open <b>Garmin Connect</b> on the web → Settings → <b>Personal API Key</b> → create a key (1 year). Copy it; it's shown once.</li>
      <li>Create a Google Sheet. Open <b>Extensions → Apps Script</b>, delete what's there, paste in <code>garmin-sync.gs</code> from the zip and save.</li>
      <li><b>Project Settings → Script properties</b>: add <code>GARMIN_API_KEY</code> (the Garmin key) and <code>APP_KEY</code> (a long password you make up).</li>
      <li>In the editor pick <code>setup</code> and press <b>Run</b>. Allow the permissions.</li>
      <li><b>Deploy → New deployment → Web app</b>. Execute as <b>Me</b>, access <b>Anyone</b>. Copy the URL ending in <code>/exec</code>.</li>
      <li>Paste the URL and your APP_KEY above and tap Save & test.</li></ol>
      Your Garmin key stays in your Google account, never on your phone or GitHub. Garmin keys expire after a year at most; make a new one when Garmin emails you.</div></details>
  </div>
  <div class="card"><h2>On the watch</h2><div class="help">Build each day's session in the Garmin Connect app as a <b>Cardio</b> workout. For every step, set the end to <b>Lap button press</b>. Pick from Garmin's exercise library so Splits can name your laps automatically:<ul class="lines" style="margin-top:6px">
    <li>Runs → <b>Run</b> step</li><li>SkiErg → <b>Cardio</b> (Garmin has no SkiErg exercise)</li><li>Sled Push → Sled · <b>Push</b></li><li>Sled Pull → Sled · <b>Backward Drag</b></li><li>Burpee Broad Jumps → Total Body · <b>Burpee</b></li><li>Row → Indoor Row · <b>Rowing Machine</b></li><li>Farmers Carry → Carry · <b>Farmer's Carry</b></li><li>Sandbag Lunges → Sandbag · <b>Lunge</b></li><li>Wall Balls → Squat · <b>Wall Ball</b></li><li>Rest between rounds → a <b>Rest</b> step</li></ul>
    If a lap comes through unnamed, you just pick the station when you review it. If Garmin won't send a Cardio workout to your watch, use a Run workout and type the station name into each step's name or notes instead.</div></div>
  <div class="card"><h2>Backup files</h2><div class="grid2"><button class="btn" data-act="bk-file">Share backup</button><button class="btn" data-act="rs-file">Restore file</button><button class="btn" data-act="csv" style="grid-column:span 2">Export CSV</button></div><input type="file" id="rsFile" accept=".json,application/json" class="hidden"></div>
  <div class="small faint" style="text-align:center;margin:8px 0 20px">Splits ${VERSION} · your data stays on this phone${connected() ? ' and your own Sheet' : ''}</div>`;
}

/* ---------- interactions ---------- */
function bind() {
  document.querySelectorAll('#app [data-act]').forEach(el => el.onclick = e => { e.stopPropagation(); act(el.dataset.act, el.dataset); });
  document.querySelectorAll('#app [data-go]').forEach(el => el.onclick = () => { tab = el.dataset.go; render(); });
  document.querySelectorAll('#divSeg [data-div]').forEach(b => b.onclick = () => { S.settings.div = b.dataset.div; save(); render(); });
  const rf = $('#rsFile'); if (rf) rf.onchange = () => restoreFile(rf.files[0]);
  document.querySelectorAll('.chart').forEach(c => { const tip = c.querySelector('.tip'); c.querySelectorAll('[data-tip]').forEach(g => { const show = ev => { const r = c.getBoundingClientRect(); tip.textContent = g.dataset.tip; tip.style.left = Math.min(Math.max(ev.clientX - r.left, 70), r.width - 70) + 'px'; tip.style.top = (ev.clientY - r.top) + 'px'; tip.style.display = 'block'; }; g.addEventListener('pointerenter', show); g.addEventListener('pointerdown', show); g.addEventListener('pointerleave', () => tip.style.display = 'none'); }); });
}
function act(a, d) {
  switch (a) {
    case 'sync': return syncGarmin(true);
    case 'review': return reviewActivity(d.id);
    case 'hide': S.hidden[d.id] = 1; save(); toast('Hidden'); return render();
    case 'older': showOlder = true; return render();
    case 'open': return editSession(S.sessions.find(s => s.id === d.id));
    case 'manual': return editSession({ id: uid(), date: ymd(), name: 'Session', items: [], notes: '', created: Date.now(), isNew: true });
    case 'station': stationView = d.st; render(); return window.scrollTo(0, 0);
    case 'back': stationView = null; return render();
    case 'cf-save': return cfSave();
    case 'bk-now': return backupNow(true);
    case 'rs-sheet': return restoreSheet();
    case 'bk-file': return shareBackup();
    case 'rs-file': return $('#rsFile').click();
    case 'csv': return exportCsv();
  }
}

/* ---------- reviewing a Garmin activity ---------- */
async function reviewActivity(id) {
  const a = S.garmin.acts[id]; if (!a) return;
  const base = { id: uid(), date: actDate(a) || ymd(), name: a.name || prettyType(a.type), garminId: String(id), items: [], notes: '', created: Date.now(), isNew: true };
  openSheet(`<div class="empty" style="padding:30px 0;text-align:center">Reading laps from Garmin…</div>`);
  try {
    const j = await callScript('activity', { id: String(id) });
    if (!j.fit) throw new Error('Garmin sent no activity file');
    const parsed = itemsFromFit(readFit(b64ToBytes(j.fit)));
    base.items = parsed.items;
    if (parsed.workoutName) base.name = parsed.workoutName;
    base.note = !parsed.hasSteps ? 'This wasn\'t done as a workout, so lap names couldn\'t be read. Pick the station for each lap.' : '';
    if (!base.items.length) base.note = 'No laps found on this activity. Add each station by hand.';
  } catch (e) {
    base.note = 'Couldn\'t read laps: ' + (e.message || e) + '. You can add each station by hand.';
  }
  editSession(base);
}

/* ---------- session editor ---------- */
let ED = null;
function editSession(s) {
  if (!s) return;
  ED = JSON.parse(JSON.stringify(s));
  ED.items.forEach(it => { if (it.amt === undefined) applyDefaults(it, true); });
  const a = ED.garminId ? S.garmin.acts[ED.garminId] : null;
  openSheet(`<div data-modal>${ED.garminId ? '<span class="chip watch">From your watch</span>' : '<span class="chip">Added by hand</span>'}
    <input class="i title-in" id="eName" value="${esc(ED.name)}" aria-label="Session name">
    <div class="row" style="gap:8px"><input class="i" type="date" id="eDate" value="${esc(ED.date)}" style="flex:1"><div class="mono small muted" id="eTot" style="flex:1;text-align:right"></div></div>
    ${a ? `<div class="small muted" style="margin-top:6px">${esc(actLine(a))}${a.load ? ' · load ' + Math.round(a.load) : ''}${a.aTE ? ' · TE ' + a.aTE.toFixed(1) + '/' + (a.anTE || 0).toFixed(1) : ''}</div>` : ''}
    ${ED.note ? `<div class="notice">${esc(ED.note)}</div>` : ''}
    <div id="eItems"></div>
    <div class="row" style="gap:8px;margin-top:4px"><select class="i" id="eAdd" style="flex:1"><option value="">+ Add a station or run…</option>${ORDER.map(k => `<option value="${k}">${esc(ST[k].n)}</option>`).join('')}<option value="rest">Rest</option></select></div>
    <label class="f">Notes</label><textarea class="i" id="eNotes" style="min-height:64px" placeholder="How it went, partner splits, niggles…">${esc(ED.notes || '')}</textarea>
    <div class="actions">${ED.isNew ? '<button class="btn" id="eCancel">Cancel</button>' : '<button class="btn danger" id="eDel">Delete</button>'}<button class="btn pri" id="eSave">Save session</button></div></div>`, b => {
    drawItems();
    b.querySelector('#eAdd').onchange = e => { const v = e.target.value; if (!v) return; syncItems(); const it = { st: v, t: 0, rpe: 0, hr: null, hrMax: null, dist: null }; applyDefaults(it, true); ED.items.push(it); e.target.value = ''; drawItems(); };
    const c = b.querySelector('#eCancel'); if (c) c.onclick = closeSheet;
    const del = b.querySelector('#eDel'); if (del) del.onclick = () => { if (!confirm('Delete this session? Its efforts come off every station page.')) return; S.sessions = S.sessions.filter(x => x.id !== ED.id); save(); closeSheet(); render(); };
    b.querySelector('#eSave').onclick = saveSession;
  });
}
function itemCard(it, i) {
  const isRest = it.st === 'rest'; const def = ST[it.st]; const manual = !ED.garminId;
  const opts = `<option value="" ${!it.st ? 'selected' : ''}>Which station?</option>` + ORDER.map(k => `<option value="${k}" ${it.st === k ? 'selected' : ''}>${esc(ST[k].n)}</option>`).join('') + `<option value="rest" ${isRest ? 'selected' : ''}>Rest / transition</option>`;
  let h = `<div class="ecard ${isRest ? 'rest' : ''} ${!it.st ? 'unset' : ''}" data-i="${i}"><div class="row" style="gap:8px"><span class="lapno">${ED.garminId ? 'Lap ' : ''}${i + 1}</span><select class="i sel" data-f="st">${opts}</select><input class="i mono tin" data-f="t" value="${it.t ? fmt(it.t) : ''}" placeholder="m:ss" inputmode="numeric" aria-label="Time"><button class="x-btn" data-rm="${i}" aria-label="Remove">×</button></div>`;
  if (!isRest && def) {
    h += `<div class="row ef" style="gap:8px;margin-top:8px">
      <label class="mini"><span>${def.unit === 'reps' ? 'Reps' : 'Metres'}</span><input class="i mono" data-f="amt" inputmode="numeric" value="${it.amt ?? ''}"></label>
      ${def.w ? `<label class="mini"><span>${def.pair ? 'kg each' : 'kg' + (it.st === 'push' || it.st === 'pull' ? ' incl. sled' : '')}</span><input class="i mono" data-f="wt" inputmode="decimal" value="${it.wt ?? ''}"></label>` : ''}
      <label class="mini"><span>Avg HR</span><input class="i mono" data-f="hr" inputmode="numeric" value="${it.hr ? Math.round(it.hr) : ''}" ${manual ? '' : 'readonly'}></label>
      <label class="mini"><span>Max HR</span><input class="i mono" data-f="hrMax" inputmode="numeric" value="${it.hrMax ? Math.round(it.hrMax) : ''}" ${manual ? '' : 'readonly'}></label></div>
      ${it.st === 'run' && it.amt ? `<div class="small faint" style="margin-top:4px">Pace ${fmt(pace(it.t, it.amt))}/km</div>` : ''}
      ${def.w && Number(it.wt) && Number(it.wt) < wStd(it.st) ? `<div class="small faint" style="margin-top:4px">Below race weight (${esc(wLabel(it.st, wStd(it.st)))})</div>` : ''}
      <div class="small faint" style="margin:8px 0 4px">How hard it felt (RPE)</div><div class="rpe sm">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<button data-rpe="${n}" class="${it.rpe === n ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  } else if (!it.st) h += `<div class="small faint" style="margin-top:6px">${it.stepName ? 'Watch step: ' + esc(it.stepName) + ' · ' : ''}${it.dist ? Math.round(it.dist) + ' m · ' : ''}${it.hr ? Math.round(it.hr) + ' bpm' : ''}</div>`;
  return h + `</div>`;
}
function drawItems() {
  const box = $('#eItems'); if (!box) return;
  box.innerHTML = ED.items.length ? ED.items.map(itemCard).join('') : `<div class="empty" style="padding:10px 0">No laps yet. Add each station or run below.</div>`;
  box.querySelectorAll('[data-f="st"]').forEach(sel => sel.onchange = () => { syncItems(); const it = ED.items[Number(sel.closest('[data-i]').dataset.i)]; it.st = sel.value; it.wt = null; applyDefaults(it, true); drawItems(); });
  box.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { syncItems(); ED.items.splice(Number(b.dataset.rm), 1); drawItems(); });
  box.querySelectorAll('[data-rpe]').forEach(b => b.onclick = () => { const card = b.closest('[data-i]'); const it = ED.items[Number(card.dataset.i)]; const n = Number(b.dataset.rpe); it.rpe = it.rpe === n ? 0 : n; card.querySelectorAll('[data-rpe]').forEach(z => z.classList.toggle('on', Number(z.dataset.rpe) === it.rpe)); });
  box.querySelectorAll('input[data-f]').forEach(inp => inp.onchange = () => { syncItems(); updTot(); });
  updTot();
}
function syncItems() {
  document.querySelectorAll('#eItems [data-i]').forEach(card => {
    const it = ED.items[Number(card.dataset.i)]; if (!it) return;
    card.querySelectorAll('input[data-f]').forEach(inp => {
      const f = inp.dataset.f, v = inp.value.trim();
      if (f === 't') { const t = parseTime(v); if (t != null) it.t = t; else if (!v) it.t = 0; }
      else if (f === 'amt' || f === 'wt' || f === 'hr' || f === 'hrMax') { if (!inp.readOnly) it[f] = v === '' ? null : Number(v); }
    });
  });
}
function updTot() { const T = sessionTotals(ED); const el = $('#eTot'); if (el) el.textContent = `Total ${fmt(T.tot, T.tot >= 3600)}`; }
function saveSession() {
  syncItems();
  const bad = [...document.querySelectorAll('#eItems input[data-f="t"]')].find(i => i.value.trim() && parseTime(i.value) == null);
  if (bad) { toast('Write times as m:ss, e.g. 4:25'); bad.focus(); return; }
  const unset = ED.items.filter(i => !i.st).length;
  if (unset && !confirm(`${unset} lap${unset > 1 ? 's have' : ' has'} no station picked. Save anyway? Unpicked laps don't count toward any station.`)) return;
  ED.name = $('#eName').value.trim() || 'Session'; ED.date = $('#eDate').value || ymd(); ED.notes = $('#eNotes').value.trim();
  const clean = Object.assign({}, ED); delete clean.isNew; delete clean.note;
  const i = S.sessions.findIndex(x => x.id === clean.id);
  if (i >= 0) S.sessions[i] = clean; else S.sessions.push(clean);
  save(); closeSheet(); render(); toast('Session saved');
}

/* ---------- connection & backup ---------- */
async function cfSave() {
  const url = $('#cfUrl').value.trim(), key = $('#cfKey').value.trim();
  if (url && !/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) { toast('That should be a script.google.com link ending in /exec', 3500); return; }
  S.settings.url = url; S.settings.key = key; save(true);
  if (!url || !key) { toast('Disconnected'); return render(); }
  toast('Testing…');
  try {
    const j = await callScript('ping'); render();
    const empty = !S.sessions.length;
    if (empty && j.hasBackup) toast('Connected. Your Sheet has a backup: tap Restore from Sheet to bring it back.', 5000);
    else { toast(j.garmin ? 'Connected · Garmin key found' : 'Connected · add GARMIN_API_KEY to the script', 3500); if (!empty) backupNow(); }
    if (j.garmin) syncGarmin();
  } catch (e) { toast('Could not connect: ' + (e.message || e), 4500); }
}
async function restoreSheet() {
  if (!confirm('Replace everything on this phone with the copy in your Sheet?')) return;
  try { const j = await callScript('restore'); if (!j.state) throw new Error('No backup in the Sheet yet'); loadState(j.state); toast('Restored from Sheet'); }
  catch (e) { toast('Restore failed: ' + (e.message || e), 4000); }
}
function loadState(st) { const keep = { url: S.settings.url, key: S.settings.key }; S = Object.assign(blank(), st); S.settings = Object.assign(blank().settings, S.settings, keep); S.garmin = Object.assign(blank().garmin, S.garmin); S.meta = Object.assign(blank().meta, S.meta); S.hidden = S.hidden || {}; save(true); render(); }
async function shareFile(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function shareBackup() { const st = Object.assign({}, S, { settings: Object.assign({}, S.settings, { key: '' }) }); shareFile(new Blob([JSON.stringify({ app: 'splits', v: 2, saved: new Date().toISOString(), state: st })], { type: 'application/json' }), `splits-backup-${ymd()}.json`); }
async function restoreFile(f) { if (!f) return; try { const j = JSON.parse(await f.text()); const st = j.state || j; if (!Array.isArray(st.sessions)) throw new Error('Not a Splits backup'); if (!confirm('Replace everything on this phone with this backup?')) return; loadState(st); save(); toast('Backup restored'); } catch (e) { toast('Restore failed: ' + (e.message || e), 4000); } }
function csvCell(v) { v = String(v ?? ''); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
function exportCsv() {
  const rows = [['date', 'session', 'order', 'station', 'time_s', 'time', 'amount', 'unit', 'weight_kg', 'avg_hr', 'max_hr', 'rpe', 'garmin_id']];
  sessionsAsc().forEach(s => s.items.forEach((it, i) => rows.push([s.date, s.name, i + 1, ST[it.st] ? ST[it.st].n : it.st || '', it.t, fmt(it.t), it.amt ?? '', ST[it.st] ? ST[it.st].unit : '', it.wt ?? '', it.hr ? Math.round(it.hr) : '', it.hrMax ? Math.round(it.hrMax) : '', it.rpe || '', s.garminId || ''])));
  shareFile(new Blob([rows.map(r => r.map(csvCell).join(',')).join('\n')], { type: 'text/csv' }), `splits-${ymd()}.csv`);
}

/* ---------- boot ---------- */
render();
if (connected() && Date.now() - (S.garmin.last || 0) > 20 * 60 * 1000) syncGarmin();
if (connected() && S.meta.dirty) backupNow();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && connected() && Date.now() - (S.garmin.last || 0) > 20 * 60 * 1000) syncGarmin(); });
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
