/**
 * Splits: Garmin sync + backup (v2)
 * ----------------------------------------------------------------------------
 * Paste this whole file into Extensions → Apps Script of a Google Sheet you own.
 *
 * Project Settings → Script properties, add two:
 *   GARMIN_API_KEY  your Garmin Connect Personal API key
 *                   (connect.garmin.com → Settings → Personal API Key)
 *   APP_KEY         any long password you make up; type the same one into the app
 *
 * Then choose `setup` in the function menu above and press Run (allow access).
 * Deploy → New deployment → Web app → Execute as: Me · Who has access: Anyone.
 * Copy the /exec URL into the app (More → Garmin & backup).
 *
 * The Garmin key never leaves your Google account. The app only ever sends
 * APP_KEY, and the script refuses any request without it.
 */

const GARMIN_BASE = 'https://personal.connectapi.garmin.com';
const GARMIN_TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token';
const CHUNK = 45000;          // characters per cell (Sheets limit is 50,000)
const KEEP_DAILY_COPIES = 7;  // daily snapshots of the backup kept in the Sheet

/* ------------------------------------------------------------------ setup */

/** Run once from the editor. Turns on the hourly Garmin pull and tests it. */
function setup() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'hourlySync'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('hourlySync').timeBased().everyHours(1).create();
  if (!prop_('APP_KEY')) Logger.log('Reminder: add APP_KEY in Script properties.');
  if (!prop_('GARMIN_API_KEY')) { Logger.log('Add GARMIN_API_KEY in Script properties, then run setup again.'); return; }
  const n = syncGarmin_(daysAgo_(90)).length;
  Logger.log('Hourly sync is on. Pulled ' + n + ' Garmin activities from the last 90 days into the "Garmin" tab.');
}

/** Runs every hour by itself, even when your phone is off. */
function hourlySync() {
  if (!prop_('GARMIN_API_KEY')) return;
  try { syncGarmin_(daysAgo_(14)); }
  catch (e) { prop_set_('LAST_ERROR', new Date().toISOString() + ' ' + e.message); }
}

/* ---------------------------------------------------------------- web app */

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const appKey = prop_('APP_KEY');
    if (!appKey) return out_({ ok: false, error: 'APP_KEY is not set in Script properties' });
    if (!body.key || body.key !== appKey) return out_({ ok: false, error: 'The app key does not match' });

    switch (body.action) {
      case 'ping': {
        const st = readBackup_();
        return out_({ ok: true, garmin: !!prop_('GARMIN_API_KEY'), hasBackup: !!st, items: st ? countItems_(st) : 0, lastError: prop_('LAST_ERROR') || '' });
      }
      case 'garmin': {
        let since = String(body.since || daysAgo_(90));
        if (!/^\d{4}-\d{2}-\d{2}$/.test(since) || since < daysAgo_(365)) since = daysAgo_(365);
        return out_({ ok: true, activities: syncGarmin_(since) });
      }
      case 'activity':
        return out_(activity_(String(body.id || '')));
      case 'backup':
        return out_(writeBackup_(body.state, !!body.force));
      case 'restore':
        return out_({ ok: true, state: readBackup_() });
      default:
        return out_({ ok: false, error: 'Unknown action' });
    }
  } catch (err) {
    return out_({ ok: false, error: String(err.message || err) });
  }
}

function doGet() {
  return ContentService.createTextOutput('Splits sync is running. Use it from the app.');
}

/* ----------------------------------------------------------------- Garmin */

function token_(force) {
  const cache = CacheService.getScriptCache();
  if (!force) { const c = cache.get('garmin_token'); if (c) return c; }
  const key = prop_('GARMIN_API_KEY');
  if (!key) throw new Error('GARMIN_API_KEY is not set in Script properties');
  const r = UrlFetchApp.fetch(GARMIN_BASE + GARMIN_TOKEN_PATH, {
    method: 'post',
    headers: { Authorization: 'ApiKey ' + key.trim(), Accept: '*/*' },
    muteHttpExceptions: true
  });
  if (r.getResponseCode() !== 200) {
    throw new Error('Garmin refused the API key (' + r.getResponseCode() + '). It may have expired: make a new one in Garmin Connect and update GARMIN_API_KEY.');
  }
  const tok = r.getContentText().trim();
  let ttl = 6 * 3600;
  try {
    const part = tok.split('.')[1];
    const payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(part + '==='.slice((part.length + 3) % 4))).getDataAsString());
    ttl = Math.max(60, Math.min(21600, Math.floor(payload.exp - Date.now() / 1000 - 3600)));
  } catch (e) { /* keep default */ }
  cache.put('garmin_token', tok, ttl);
  return tok;
}

function garminGet_(path, params) {
  const qs = params ? '?' + Object.keys(params).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&') : '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = UrlFetchApp.fetch(GARMIN_BASE + path + qs, {
      headers: { Authorization: 'Bearer ' + token_(attempt > 0), Accept: 'application/json' },
      muteHttpExceptions: true
    });
    const code = r.getResponseCode();
    if (code === 401 && attempt === 0) continue;
    if (code === 429) throw new Error('Garmin is rate limiting; try again in a few minutes');
    if (code < 200 || code >= 300) throw new Error('Garmin returned ' + code + ' for ' + path);
    const txt = r.getContentText();
    return txt ? JSON.parse(txt) : null;
  }
}

function norm_(a) {
  return {
    id: String(a.activityId),
    name: a.activityName || '',
    type: (a.activityType && a.activityType.typeKey) || '',
    start: a.startTimeLocal || a.startTimeGMT || '',
    dur: a.duration || a.elapsedDuration || 0,
    dist: a.distance || 0,
    avgHR: a.averageHR || 0,
    maxHR: a.maxHR || 0,
    cal: a.calories || 0,
    aTE: a.aerobicTrainingEffect || 0,
    anTE: a.anaerobicTrainingEffect || 0,
    load: a.activityTrainingLoad || 0,
    elev: a.elevationGain || 0
  };
}

/** Pulls activities from `since` (YYYY-MM-DD) to today, saves them to the Garmin tab and returns them. */
function syncGarmin_(since) {
  const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const all = [];
  for (let page = 0; page < 10; page++) {
    const res = garminGet_('/activitylist-service/activities/search/activities',
      { start: page * 100, limit: 100, startDate: since, endDate: today });
    const list = Array.isArray(res) ? res : ((res && (res.activities || res.activityList)) || []);
    list.forEach(function (a) { if (a && a.activityId != null) all.push(norm_(a)); });
    if (list.length < 100) break;
  }
  saveActivities_(all);
  prop_set_('LAST_SYNC', new Date().toISOString());
  prop_set_('LAST_ERROR', '');
  return all;
}

/**
 * The original file your watch recorded for one activity (laps, workout steps,
 * heart rate), sent to the app as base64. The app reads the laps itself.
 */
function activity_(id) {
  if (!/^\d+$/.test(id)) throw new Error('No Garmin activity id');
  let r;
  for (let attempt = 0; attempt < 2; attempt++) {
    r = UrlFetchApp.fetch(GARMIN_BASE + '/download-service/files/activity/' + id, {
      headers: { Authorization: 'Bearer ' + token_(attempt > 0), Accept: 'application/zip, application/x-zip-compressed, application/octet-stream' },
      muteHttpExceptions: true
    });
    if (r.getResponseCode() !== 401) break;
  }
  if (r.getResponseCode() !== 200) throw new Error('Garmin returned ' + r.getResponseCode() + ' for the activity file');
  const bytes = r.getBlob().getBytes();
  let fit = null;
  if (bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) {            // a ZIP
    const files = Utilities.unzip(r.getBlob().setContentType('application/zip'));
    const f = files.filter(function (b) { return /\.fit$/i.test(b.getName()); })[0] || files[0];
    if (f) fit = f.getBytes();
  } else {
    fit = bytes;                                                                   // already a FIT file
  }
  if (!fit || !fit.length) throw new Error('The activity file was empty');
  if (fit.length > 8 * 1024 * 1024) throw new Error('The activity file is too large to send');
  return { ok: true, fit: Utilities.base64Encode(fit) };
}

/* ------------------------------------------------------------- the Sheet */

const GARMIN_COLS = ['id', 'start', 'name', 'type', 'dur', 'dist', 'avgHR', 'maxHR', 'cal', 'aTE', 'anTE', 'load', 'elev'];

function saveActivities_(acts) {
  if (!acts.length) return;
  const sh = tab_('Garmin');
  if (sh.getLastRow() === 0) sh.appendRow(GARMIN_COLS);
  const n = sh.getLastRow() - 1;
  const ids = n > 0 ? sh.getRange(2, 1, n, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  const index = {};
  ids.forEach(function (id, i) { index[id] = i + 2; });
  const fresh = [];
  acts.forEach(function (a) {
    const row = GARMIN_COLS.map(function (c) { return a[c]; });
    if (index[a.id]) sh.getRange(index[a.id], 1, 1, row.length).setValues([row]);
    else fresh.push(row);
  });
  if (fresh.length) sh.getRange(sh.getLastRow() + 1, 1, fresh.length, GARMIN_COLS.length).setValues(fresh);
  sh.getRange(2, 1, Math.max(1, sh.getLastRow() - 1), 1).setNumberFormat('@');
}

function countItems_(st) {
  return (st.sessions || []).length;
}

function writeBackup_(state, force) {
  if (!state || typeof state !== 'object') return { ok: false, error: 'Nothing to back up' };
  const prev = readBackup_();
  if (!force && prev && countItems_(prev) > 0 && countItems_(state) === 0) {
    return { ok: false, error: 'Refused to replace your backup with an empty app. Use Restore from Sheet instead.' };
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActive();
    const sh = tab_('Backup');
    const tz = Session.getScriptTimeZone();
    const today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
    const lastDay = prop_('BACKUP_DAY');
    if (prev && lastDay && lastDay !== today && !ss.getSheetByName('Backup ' + lastDay)) {
      sh.copyTo(ss).setName('Backup ' + lastDay).hideSheet();
      ss.getSheets().map(function (s) { return s.getName(); })
        .filter(function (n) { return /^Backup \d{4}-\d{2}-\d{2}$/.test(n); })
        .sort().reverse().slice(KEEP_DAILY_COPIES)
        .forEach(function (n) { ss.deleteSheet(ss.getSheetByName(n)); });
    }
    const json = JSON.stringify(state);
    const parts = [];
    for (let i = 0; i < json.length; i += CHUNK) parts.push([json.slice(i, i + CHUNK)]);
    sh.clear();
    sh.getRange(1, 1).setValue('Splits backup · ' + new Date().toISOString() + ' · ' + parts.length + ' part(s). Do not edit this tab.');
    sh.getRange(2, 1, parts.length, 1).setNumberFormat('@').setValues(parts);
    prop_set_('BACKUP_DAY', today);
    writeReadable_(state);
    return { ok: true, saved: new Date().toISOString() };
  } finally {
    lock.releaseLock();
  }
}

function readBackup_() {
  const sh = SpreadsheetApp.getActive().getSheetByName('Backup');
  if (!sh || sh.getLastRow() < 2) return null;
  const json = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(function (r) { return r[0]; }).join('');
  try { return JSON.parse(json); } catch (e) { return null; }
}

/** A readable copy of every effort, rewritten on each backup (one row per station or run). */
const NAMES_ = { run: 'Run', ski: 'SkiErg', push: 'Sled Push', pull: 'Sled Pull', bbj: 'Burpee Broad Jumps', row: 'Row', farm: 'Farmers Carry', lunge: 'Sandbag Lunges', wb: 'Wall Balls', rest: 'Rest' };
function writeReadable_(st) {
  const fmt = function (s) { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + ('0' + m).slice(-2) : m) + ':' + ('0' + x).slice(-2); };
  const rows = [['Date', 'Session', '#', 'Station', 'Time', 'Amount', 'Weight (kg)', 'Avg HR', 'Max HR', 'RPE', 'Notes']];
  (st.sessions || []).slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).forEach(function (s) {
    (s.items || []).forEach(function (it, i) {
      rows.push([s.date, s.name || '', i + 1, NAMES_[it.st] || it.st || '', fmt(it.t), it.amt == null ? '' : it.amt, it.wt == null ? '' : it.wt,
                 it.hr ? Math.round(it.hr) : '', it.hrMax ? Math.round(it.hrMax) : '', it.rpe || '', i === 0 ? (s.notes || '') : '']);
    });
  });
  fill_(tab_('Efforts'), rows);
}

function fill_(sh, rows) {
  sh.clear();
  sh.getRange(1, 1, rows.length, rows[0].length).setNumberFormat('@').setValues(rows.map(function (r) { return r.map(function (v) { return v == null ? '' : String(v); }); }));
  sh.getRange(1, 1, 1, rows[0].length).setFontWeight('bold');
  sh.setFrozenRows(1);
}

/* ---------------------------------------------------------------- helpers */

function tab_(name) {
  const ss = SpreadsheetApp.getActive();
  return ss.getSheetByName(name) || ss.insertSheet(name);
}
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function prop_set_(k, v) { PropertiesService.getScriptProperties().setProperty(k, v); }
function daysAgo_(n) {
  const d = new Date(); d.setDate(d.getDate() - n);
  return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}
function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
