'use strict';
/* Podcast — app pessoal de podcast (Tauri 2). Tudo local; sincroniza por um gist secreto no GitHub. */

// ---------------------------------------------------------------- utilidades
const T = window.__TAURI__ || null;
const inv = (c, a) => (T && T.core ? T.core.invoke(c, a) : Promise.reject(new Error('tauri indisponível')));
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TD = new TextDecoder();
const b64d = s => { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const b64e = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
async function http(method, url, headers, body) {
  if (!T || !T.core) {
    const r = await fetch(url, { method, headers: headers || {}, body: body == null ? undefined : body });
    const hs = {}; r.headers.forEach((v, k) => { hs[k] = v; });
    return { status: r.status, text: await r.text(), headers: hs };
  }
  const bytes = body == null ? null : (typeof body === 'string' ? new TextEncoder().encode(body) : body);
  const r = await inv('http_req', { method, url, headers: headers || {}, body: bytes ? b64e(bytes) : null });
  return { status: r.status, text: TD.decode(b64d(r.body)), headers: r.headers || {} };
}
async function getText(url) { const r = await http('GET', url, { Accept: '*/*' }); if (r.status >= 400) throw new Error('erro ' + r.status); return r.text; }
async function getJSON(url) { return JSON.parse(await getText(url)); }
const now = () => Date.now();
const hash = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const rid = () => Math.random().toString(36).slice(2, 10);
const fmtT = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const fmtD = s => { s = Math.round((s || 0) / 60); if (!s) return ''; const h = Math.floor(s / 60), m = s % 60; return h ? h + ' h' + (m ? ' ' + String(m).padStart(2, '0') : '') : m + ' min'; };
const fmtH = sec => { const m = Math.round((sec || 0) / 60); const h = Math.floor(m / 60); return h ? h + ' h ' + String(m % 60).padStart(2, '0') : m + ' min'; };
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const fmtDate = ms => { if (!ms) return ''; const d = new Date(ms), t = new Date(); const diff = Math.floor((new Date(t.toDateString()) - new Date(d.toDateString())) / 864e5); if (diff === 0) return 'Hoje'; if (diff === 1) return 'Ontem'; return d.getDate() + ' ' + MES[d.getMonth()] + (d.getFullYear() !== t.getFullYear() ? ' ' + d.getFullYear() : ''); };
const dayKey = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const COLORS = ['#4FB3BF', '#F2C14E', '#E07A5F', '#7BC47F', '#B48EE0', '#3D8BD9', '#E26D9A', '#D98E4A', '#A7B86A'];
const colorOf = s => COLORS[parseInt(hash(s || 'x'), 36) % COLORS.length];
const initials = s => (s || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
// decodifica todas as entidades de uma vez (textarea é texto puro: não cria elementos)
const entDec = s => { if (s.indexOf('&') < 0) return s; const ta = entDec.ta || (entDec.ta = document.createElement('textarea')); ta.innerHTML = s; return ta.value; };
const stripHtml = h => entDec(String(h || '').replace(/<(br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, '\n').replace(/<[^>]*>/g, ' ')).replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n[\s]*/g, '\n').trim();
const hap = (ms = 8) => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { } };
let toastT;
function toast(m, ms) { const t = $('#toast'); if (!t) return; t.textContent = (typeof trText === 'function' ? trText(m) : m); t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms || 2600); }
function modal(html) { const b = $('#mbox'); b.innerHTML = html; if (typeof trNode === 'function') trNode(b); b.style.transform = ''; b.scrollTop = 0; $('#modal').classList.add('show'); }
function closeModal() { const b = $('#mbox'); b.style.transform = ''; b.style.transition = ''; $('#modal').classList.remove('show'); }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
async function copy(text) { try { await navigator.clipboard.writeText(text); return true; } catch (e) { return false; } }
const openUrl = url => inv('plugin:opener|open_url', { url }).catch(() => window.open(url, '_blank'));

// ---------------------------------------------------------------- ícones
const I = {
  play: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
  search: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  plus: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  back: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>',
  down: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  dl: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/></svg>',
  ok: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#7BC47F" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Baixado"><path d="m5 12 5 5L20 7"/></svg>',
  more: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
  arch: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M6 7v12h12V7M10 11h4"/></svg>',
  snip: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
  moon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
  up: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>',
  dn: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  x: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  r15: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  f30: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>',
  prevc: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg>',
  nextc: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg>',
  folder: c => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`,
  smart: c => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h10M4 12h7M4 18h10M17 9l2 2 3-4"/></svg>`,
  tab: {
    home: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 3q2 9 0 18M9 3q2 9 0 18M19 3q-2 9 0 18M15 3q-2 9 0 18"/><path d="M11 9.5 14.5 12 11 14.5z" fill="currentColor" stroke="none"/></svg>',
    lib: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></svg>',
    disc: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/></svg>',
    stats: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    ditos: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 5a5 5 0 1 0 2 8.5M17 5a5 5 0 1 0 2 8.5"/><circle cx="8" cy="10.5" r="1.4" fill="currentColor" stroke="none"/><circle cx="17" cy="10.5" r="1.4" fill="currentColor" stroke="none"/></svg>',
    set: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>'
  }
};
const LOGO = s => `<svg width="${s}" height="${s}" viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="22.5" fill="#0A0A0C"/><g transform="translate(14 14) scale(0.72)"><path d="M16 8 Q24 50 16 92 M32 8 Q40 50 32 92" stroke="#fff" stroke-width="6.5" fill="none" stroke-linecap="round"/><path d="M84 8 Q76 50 84 92 M68 8 Q60 50 68 92" stroke="#fff" stroke-width="6.5" fill="none" stroke-linecap="round"/><path d="M44 34 L63 50 L44 66 Z" fill="#F5B544"/></g></svg>`;

// ---------------------------------------------------------------- dados
const DEV = localStorage.getItem('pc:dev') || (() => { const d = 'd' + rid(); localStorage.setItem('pc:dev', d); return d; })();
const DEF = {
  subs: {}, eps: {}, prog: {}, inbox: [], queue: [], archived: {}, snips: [], snipGone: {}, gone: {}, stats: {}, cur: null,
  lists: { inboxT: 0, queueT: 0, smartT: 0, setT: 0 }, favEps: {}, mode: '',
  smart: [
    { id: 's1', name: 'Curtos para o trajeto', max: 25, unplayed: true, dl: false, folder: '' },
    { id: 's2', name: 'Começados e esquecidos', started: true, days: 14 },
    { id: 's3', name: 'Novos da semana', unplayed: true, recent: 7 }
  ],
  set: { speed: 1, back: 15, fwd: 30, cont: true, resume5: true, inbox: true, inboxLimit: 1, archDays: 14, delPlayed: true, keep: 3, refreshStart: true, stats: true, accent: '#F5B544', country: 'br', tab: 'home', glass: true, lang: '', bedtime: '', newsFeeds: [], healthOn: false, voiceBoost: false, trimSilence: false }
};
function load() {
  let j = null; try { j = JSON.parse(localStorage.getItem('pc:db') || 'null'); } catch (e) { }
  const d = JSON.parse(JSON.stringify(DEF));
  if (j) { Object.assign(d, j); d.set = Object.assign({}, DEF.set, j.set || {}); d.lists = Object.assign({}, DEF.lists, j.lists || {}); }
  return d;
}
let db = load();
let DL = (() => { try { return JSON.parse(localStorage.getItem('pc:dl') || '{}'); } catch (e) { return {}; } })(); // downloads deste aparelho
const saveDL = () => { try { localStorage.setItem('pc:dl', JSON.stringify(DL)); } catch (e) { } listVer++; };
let saveT, storeReady = false, epsDirty = false, dataVer = 0, listVer = 0, statsVer = 0;
const idle = fn => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 2500 }) : setTimeout(fn, 150));
let renderRaf = 0;
function scheduleRender() { if (!renderRaf) renderRaf = requestAnimationFrame(() => { renderRaf = 0; render(); }); }
// Os episódios (grandes) ficam num arquivo separado e só são gravados quando mudam.
let persistBusy = false, persistQueued = false;
async function persistNow() {
  if (!T || !T.core) {
    try { localStorage.setItem('pc:db', JSON.stringify(db)); } catch (e) { }
    return;
  }
  if (!storeReady) return;
  if (persistBusy) { persistQueued = true; return; }
  persistBusy = true;
  try {
    const jobs = [inv('store_write', { name: 'dados.json', text: JSON.stringify(Object.assign({}, db, { eps: undefined })) })];
    if (epsDirty) { epsDirty = false; jobs.push(inv('store_write', { name: 'episodios.json', text: JSON.stringify(db.eps) }).catch(() => { epsDirty = true; })); }
    await Promise.all(jobs).catch(() => { });
  } finally {
    persistBusy = false;
    if (persistQueued) { persistQueued = false; persistNow(); }
  }
}
function save(noSync, posOnly) {
  dataVer++;
  if (!posOnly) listVer++;
  clearTimeout(saveT);
  saveT = setTimeout(() => idle(persistNow), 700);
  if (!noSync) SY.schedule();
  if (NP) { clearTimeout(save.w); save.w = setTimeout(pushWidget, 2000); }
}
const touch = k => { db.lists[k] = now(); listVer++; if (k === 'queueT' && NP && db.cur) { clearTimeout(touch.q); touch.q = setTimeout(syncNativeQueue, 300); } };
const sub = url => db.subs[url];
const ep = id => db.eps[id];
const subOf = id => { const e = ep(id); return e && sub(e.feed); };
const isDone = id => !!(db.prog[id] && db.prog[id].done);
const posOf = id => (db.prog[id] && !db.prog[id].done && db.prog[id].pos) || 0;
const durOf = id => { const p = db.prog[id], e = db.eps[id]; return (p && p.dur > 0 ? p.dur : 0) || (e && e.dur) || 0; };
const fileName = e => e.id + ((e.url.split('?')[0].match(/\.(mp3|m4a|aac|ogg|opus|mp4|wav)$/i) || ['.mp3'])[0]).toLowerCase();

// ---------------------------------------------------------------- RSS
const kids = (el, name) => el ? Array.from(el.children).filter(c => c.nodeName === name) : [];
const kid = (el, name) => kids(el, name)[0];
const ktext = (el, name) => { const k = kid(el, name); return k ? k.textContent.trim() : ''; };
function parseDur(s) { if (!s) return 0; s = String(s).trim(); if (/^\d+$/.test(s)) return +s; const p = s.split(':').map(Number); return p.reduce((a, x) => a * 60 + (isFinite(x) ? x : 0), 0); }
function parseFeed(xml) {
  const d = new DOMParser().parseFromString(xml, 'text/xml');
  const ch = d.getElementsByTagName('channel')[0];
  if (!ch || d.getElementsByTagName('parsererror').length) throw new Error('Esse endereço não é um feed de podcast válido');
  const img = (kid(ch, 'itunes:image') && kid(ch, 'itunes:image').getAttribute('href')) || ktext(kid(ch, 'image'), 'url');
  const cat = kid(ch, 'itunes:category');
  const podroll = kids(kid(ch, 'podcast:podroll'), 'podcast:remoteItem').map(r => r.getAttribute('feedUrl')).filter(Boolean);
  const items = kids(ch, 'item').map(it => {
    const enc = kid(it, 'enclosure');
    const trs = kids(it, 'podcast:transcript').map(t => ({ url: t.getAttribute('url'), type: (t.getAttribute('type') || '').toLowerCase() })).filter(t => t.url);
    const chp = kid(it, 'podcast:chapters');
    const desc = ktext(it, 'content:encoded') || ktext(it, 'description') || ktext(it, 'itunes:summary');
    const iimg = kid(it, 'itunes:image');
    const mth = kid(it, 'media:thumbnail');
    return {
      title: ktext(it, 'title'), guid: ktext(it, 'guid'), url: enc ? enc.getAttribute('url') : '', type: enc ? enc.getAttribute('type') : '',
      date: Date.parse(ktext(it, 'pubDate')) || 0, dur: parseDur(ktext(it, 'itunes:duration')),
      desc: stripHtml(desc).slice(0, 1500), img: (iimg && iimg.getAttribute('href')) || (mth && mth.getAttribute('url')) || '', link: ktext(it, 'link'),
      chapters: chp ? chp.getAttribute('url') : '', transcripts: trs
    };
  }).filter(x => x.url);
  return {
    title: ktext(ch, 'title'), author: ktext(ch, 'itunes:author') || ktext(ch, 'managingEditor'), image: img,
    desc: stripHtml(ktext(ch, 'description') || ktext(ch, 'itunes:summary')).slice(0, 800), cat: cat ? cat.getAttribute('text') : '',
    link: ktext(ch, 'link'), podroll, items,
    self: ktext(ch, 'itunes:new-feed-url') || ((kids(ch, 'atom:link').find(l => l.getAttribute('rel') === 'self') || { getAttribute: () => '' }).getAttribute('href') || '')
  };
}
const epId = (feed, key) => hash(feed) + '-' + hash(key);
function maxEpDate(ids, base) { let m = base || 0; for (let i = 0; i < ids.length; i++) { const d = (db.eps[ids[i]] || {}).date || 0; if (d > m) m = d; } return m; }
function mergeItems(url, f, s) {
  const ids = [];
  for (const it of f.items.slice(0, 200)) {
    const id = epId(url, it.guid || it.url);
    db.eps[id] = Object.assign(db.eps[id] || {}, it, { id, feed: url }); epsDirty = true;
    ids.push(id);
  }
  ids.sort((a, b) => db.eps[b].date - db.eps[a].date);
  if (s) {
    const keep = new Set([...ids.slice(0, 200), ...db.queue, ...db.inbox, db.cur]);
    (s.eps || []).forEach(id => { if (!keep.has(id) && !db.prog[id]) delete db.eps[id]; });
    s.eps = ids;
  }
  listVer++;
  return ids;
}
const PREV = {}; // prévias de podcasts que você ainda não segue
const HAS_RUST_FEED = !!(T && T.core);
function normFeed(f) {
  f.items = (f.items || []).map(it => Object.assign(it, { date: Date.parse(it.date) || 0, dur: parseDur(it.dur) })).filter(x => x.url);
  return f;
}
// Baixa e lê o feed no Rust (fora da interface). cond = {etag, modified} → status 304 quando não mudou
async function fetchFeedRaw(url, cond) {
  if (HAS_RUST_FEED) {
    try {
      const r = await inv('fetch_feed', { url, etag: cond && cond.etag || null, modified: cond && cond.modified || null, max: 200 });
      if (r && typeof r.status === 'number') return { status: r.status, etag: r.etag, modified: r.modified, feed: r.feed ? normFeed(r.feed) : null };
    } catch (e) {
      // erro de rede/servidor: não adianta tentar de novo; erro de leitura: tenta o leitor do JS
      if (/^erro \d+|timed out|dns|connect|tempo|grande demais/i.test(String(e))) throw new Error(String(e));
    }
  }
  return { status: 200, feed: parseFeed(await getText(url)) };
}
async function fetchFeed(url) { return (await fetchFeedRaw(url)).feed; }
async function refreshFeed(url, initial) {
  const s = sub(url); if (!s || s.local) return 0;
  const hasEps = (s.eps || []).some(id => db.eps[id]);
  const r = await fetchFeedRaw(url, hasEps && !initial ? { etag: s.etag, modified: s.mod } : null);
  if (r.status === 304) { s.fetched = now(); return 0; }
  const f = r.feed; if (!f) return 0;
  s.etag = r.etag || ''; s.mod = r.modified || '';
  Object.assign(s, { title: f.title || s.title, author: f.author || s.author, image: f.image || s.image, desc: f.desc, cat: s.cat || f.cat, podroll: f.podroll, link: f.link });
  const ids = mergeItems(url, f, s);
  const last = s.lastDate || 0;
  let n = 0;
  if (!initial) for (const id of ids) { if (db.eps[id].date > last && !db.archived[id] && !db.prog[id]) { route(id, s); n++; } }
  s.lastDate = maxEpDate(ids, last);
  s.fetched = now();
  return n;
}
function route(id, s) {
  const ps = s.ps || {};
  const dest = ps.dest || (db.set.inbox ? 'inbox' : 'queue');
  // "Adicionar à fila automaticamente" e "Downloads inteligentes" são regras separadas:
  // uma decide onde o episódio entra, a outra só baixa o arquivo.
  if (ps.autoQueue) { if (!db.queue.includes(id)) { db.queue.push(id); touch('queueT'); } }
  else if (dest === 'inbox') { if (!db.inbox.includes(id)) { db.inbox.unshift(id); touch('inboxT'); } }
  else if (dest === 'queue') { if (!db.queue.includes(id)) { db.queue.push(id); touch('queueT'); } }
  if (ps.autodl && dest !== 'archive') download(id, true);
}
let refreshing = false;
async function refreshAll(manual) {
  if (refreshing) return; refreshing = true; if (manual) toast('Atualizando feeds…');
  let n = 0, err = 0, lastPaint = 0;
  const urls = Object.keys(db.subs);
  // 6 feeds ao mesmo tempo; atualiza a tela aos poucos conforme chegam episódios novos
  let next = 0;
  const worker = async () => {
    while (next < urls.length) {
      const u = urls[next++];
      try {
        const added = await refreshFeed(u);
        n += added;
        if (added && now() - lastPaint > 600) { lastPaint = now(); scheduleRender(); }
      } catch (e) { err++; }
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(6, urls.length) }, worker));
    // arquiva da caixa de entrada o que passou do prazo
    if (db.set.archDays) { const lim = now() - db.set.archDays * 864e5; const before = db.inbox.length; db.inbox = db.inbox.filter(id => ep(id) && ep(id).date > lim); if (db.inbox.length !== before) touch('inboxT'); }
  } finally {
    refreshing = false;
  }
  save(); scheduleRender();
  if (manual || n) toast(n ? n + (n > 1 ? ' episódios novos' : ' episódio novo') : 'Tudo em dia' + (err ? ' · ' + err + ' feed(s) com erro' : ''));
}
async function subscribe(url, meta) {
  url = (url || '').trim(); if (!url) return;
  if (sub(url)) { go('show', url); return; }
  toast('Seguindo…');
  try {
    const f = PREV[url] || await fetchFeed(url);
    db.subs[url] = Object.assign({ url, title: f.title, author: f.author, image: f.image, desc: f.desc, cat: f.cat, podroll: f.podroll, ps: {}, t: now(), seenAt: now(), folder: '' }, meta || {});
    mergeItems(url, f, db.subs[url]);
    db.subs[url].lastDate = maxEpDate(db.subs[url].eps, 0);
    const newest = db.subs[url].eps[0]; if (newest && !db.inbox.includes(newest)) { db.inbox.unshift(newest); touch('inboxT'); }
    delete db.gone[url]; delete PREV[url];
    save(); render(); toast('Seguindo ' + (f.title || 'podcast'));
  } catch (e) { toast('Não consegui seguir: ' + e.message, 4000); }
}
function unsubscribe(url) {
  const s = sub(url); if (!s) return;
  (s.eps || []).forEach(id => { if (DL[id]) delDownload(id, true); });
  db.inbox = db.inbox.filter(id => ep(id) && ep(id).feed !== url); db.queue = db.queue.filter(id => ep(id) && ep(id).feed !== url);
  touch('inboxT'); touch('queueT');
  db.gone[url] = now(); delete db.subs[url]; save(); go('lib'); toast('Você deixou de seguir');
}

// ---------------------------------------------------------------- downloads
const DLING = {};
async function download(id, quiet) {
  const e = ep(id); if (!e || DL[id] || DLING[id]) return;
  DLING[id] = true; if (!quiet) toast('Baixando…'); render();
  try { await inv('download_episode', { url: e.url, name: fileName(e) }); DL[id] = now(); saveDL(); if (!quiet) toast('Episódio baixado'); pruneDownloads(e.feed); }
  catch (err) { toast('Erro ao baixar: ' + err, 4000); }
  delete DLING[id]; render();
}
async function delDownload(id, quiet) { const e = ep(id); if (!e) { delete DL[id]; saveDL(); return; } try { await inv('delete_download', { name: fileName(e) }); } catch (x) { } delete DL[id]; saveDL(); if (!quiet) { toast('Download apagado'); render(); } }
function pruneDownloads(feed) {
  const keep = db.set.keep; if (!keep) return;
  const mine = Object.keys(DL).filter(id => ep(id) && ep(id).feed === feed && id !== db.cur && !db.queue.includes(id)).sort((a, b) => ep(b).date - ep(a).date);
  mine.slice(keep).forEach(id => delDownload(id, true));
}

// ---------------------------------------------------------------- player
// No Android, o áudio toca num player nativo (notificação, tela bloqueada, cápsula, fone e widgets).
const NP = (window.PodNative && typeof window.PodNative.available === 'function') ? window.PodNative : null;
class NativeAudio extends EventTarget {
  constructor() {
    super();
    this.st = { id: '', pos: 0, dur: 0, playing: false, speed: 1 };
    this._t = 0;
    this._sched();
    window.__podEvt = () => this.poll();
  }
  _sched() {
    clearTimeout(this._t);
    if (document.visibilityState === 'hidden') return;
    this._t = setTimeout(() => { this.poll(); this._sched(); }, this.st.playing ? 500 : 2000);
  }
  poll() {
    let s; try { s = JSON.parse(NP.state() || '{}'); } catch (e) { return; }
    const was = this.st; this.st = Object.assign({ id: '', pos: 0, dur: 0, playing: false, speed: 1 }, s);
    let done = []; try { done = JSON.parse(NP.takeDone() || '[]'); } catch (e) { }
    done.forEach(onNativeDone);
    if (s.id && s.id !== db.cur && db.eps[s.id]) onNativeSwitch(s.id);
    if (!!s.playing !== !!was.playing) { this.dispatchEvent(new Event(s.playing ? 'play' : 'pause')); this._sched(); }
    if (s.dur && !was.dur) this.dispatchEvent(new Event('loadedmetadata'));
    if (s.playing || s.pos !== was.pos) this.dispatchEvent(new Event('timeupdate'));
    if (s.error && s.error !== was.error) this.dispatchEvent(new Event('error'));
    if (!!s.buf !== !!was.buf) setBuf(!!s.buf);
    if (++this.n % 10 === 0 || !this.n) ingestListen();
  }
  get paused() { return !this.st.playing; }
  get currentTime() { return (this.st.pos || 0) / 1000; }
  set currentTime(v) { this.st.pos = v * 1000; NP.seekTo(v * 1000); }
  get duration() { return (this.st.dur || 0) / 1000; }
  get playbackRate() { return this.st.speed || 1; }
  set playbackRate(v) { this.st.speed = v; NP.setSpeed(v); }
  set defaultPlaybackRate(v) { }
  get src() { return this.st.id ? 'nativo' : ''; }
  set src(v) { }
  play() { NP.play(); this.st.playing = true; this.dispatchEvent(new Event('play')); this._sched(); return Promise.resolve(); }
  pause() { NP.pause(); this.st.playing = false; this.dispatchEvent(new Event('pause')); this._sched(); }
  removeAttribute() { NP.stop(); this.st = { id: '', pos: 0, dur: 0, playing: false, speed: 1 }; }
  load() { }
}
NativeAudio.prototype.n = 0;
const A = NP ? new NativeAudio() : $('#audio');
async function nativeItem(id) {
  const e = ep(id); let url = e.url;
  if (DL[id]) { try { const p = await inv('download_path', { name: fileName(e) }); if (p) url = 'file://' + p; } catch (x) { } }
  return { id, url, title: e.title, artist: feedTitle(e.feed), art: epImg(e) };
}
async function syncNativeQueue() { if (!NP) return; const ids = db.set.cont ? db.queue.filter(id => ep(id)).slice(0, 15) : []; NP.setQueue(JSON.stringify(await Promise.all(ids.map(nativeItem)))); }
function onNativeDone(id) {
  if (!ep(id)) return;
  db.prog[id] = { pos: 0, dur: (ep(id).dur || 0), t: now(), done: true };
  statDone(); if (db.set.delPlayed && DL[id]) delDownload(id, true);
  if (db.queue.includes(id)) { db.queue = db.queue.filter(x => x !== id); db.lists.queueT = now(); }
  if (sleep === 'end') { sleep = null; NP.pauseAtEnd(false); }
  save(); scheduleRender();
}
function onNativeSwitch(id) {
  db.cur = id;
  if (db.queue.includes(id)) { db.queue = db.queue.filter(x => x !== id); db.lists.queueT = now(); }
  if (db.inbox.includes(id)) { db.inbox = db.inbox.filter(x => x !== id); db.lists.inboxT = now(); }
  loadExtras(id); save(); scheduleRender();
}
function ingestListen() {
  if (!NP) return; let L = {}; try { L = JSON.parse(NP.takeListen() || '{}'); } catch (e) { return; }
  if (!db.set.stats) return;
  const entries = Object.entries(L);
  if (!entries.length) return;
  for (const [k, v] of entries) {
    const [id, day, hour] = k.split('|'); const e = ep(id); if (!e) continue;
    const st = db.stats[DEV] || (db.stats[DEV] = { t: 0, days: {} });
    const dd = st.days[day] || (st.days[day] = { s: 0, m: 0, e: 0, h: Array(24).fill(0), f: {} });
    dd.s += v[0]; dd.m += v[1]; dd.h[+hour] += v[0]; dd.f[e.feed] = (dd.f[e.feed] || 0) + v[0]; st.t = now();
  }
  statsVer++; save(true, true);
}
function pushWidget() {
  if (!NP) return;
  try {
    const a = aggStats('Semana');
    const nx = ep(db.inbox[0]) || ep(db.queue[0]);
    NP.setWidgetInfo(JSON.stringify({ week: fmtH(a.s), saved: a.m > a.s ? fmtH(a.m - a.s) + ' economizadas' : '', inbox: db.inbox.filter(id => ep(id)).length, next: nx ? nx.title : '' }));
  } catch (e) { }
}
function podAction() {
  if (!NP) return; const a = NP.takeAction(); if (!a) return;
  closeModal();
  if (a === 'continuar') { const id = db.cur || Object.keys(db.prog).filter(x => ep(x) && !db.prog[x].done && db.prog[x].pos > 5).sort((x, y) => (db.prog[y].t || 0) - (db.prog[x].t || 0))[0]; if (id) { play(id); go('player'); } else go('home'); }
  else if (a === 'player') go(db.cur ? 'player' : 'home');
  else if (a === 'inbox') go('home');
  else if (a === 'snip') { if (db.cur) { saveSnip(); go('player'); } else toast('Nada tocando para salvar'); }
  else if (a === 'search') { go('disc'); setTimeout(() => $('#q') && $('#q').focus(), 100); }
}
window.__podAction = podAction;
const X = {}; // capítulos e transcrições carregados {id:{ch:[],tr:[],loading}}
let pendingSeek = null, sleep = null, lastSave = 0, ptab = 'rs', playSeq = 0, pausedAt = 0, resumeFixT = 0;
const speedFor = e => { const s = e && sub(e.feed); return (s && s.ps && s.ps.speed) || db.set.speed || 1; };
function cancelResumeFix() { if (resumeFixT) { clearTimeout(resumeFixT); resumeFixT = 0; } }
async function play(id, at, noAuto) {
  const e = ep(id); if (!e) return;
  const seq = ++playSeq;
  cancelResumeFix();
  if (NP) {
    if (db.cur !== id || !A.src) {
      if (db.cur && db.cur !== id) savePos();
      db.cur = id;
      const pr = db.prog[id]; let start = at != null ? at : posOf(id);
      if (at == null && db.set.resume5 && pr && pr.pos && now() - (pr.t || 0) > 60000) start = Math.max(0, start - 5);
      const s = sub(e.feed); const intro = (s && s.ps && s.ps.intro) || 0; if (start < intro) start = intro;
      if (db.inbox.includes(id)) { db.inbox = db.inbox.filter(x => x !== id); db.lists.inboxT = now(); }
      if (db.queue.includes(id)) { db.queue = db.queue.filter(x => x !== id); db.lists.queueT = now(); }
      // Só o episódio atual vai no load; a fila segue logo depois, sem atrasar o início do áudio
      const item = await nativeItem(id);
      if (seq !== playSeq) return;
      NP.load(JSON.stringify({ items: [item], startMs: Math.round(start * 1000), speed: speedFor(e), play: !noAuto }));
      if (db.set.cont && db.queue.length) setTimeout(syncNativeQueue, 0);
      A.st = { id, pos: start * 1000, dur: durOf(id) * 1000, playing: !noAuto, speed: speedFor(e) };
      loadExtras(id); save();
    } else {
      if (at != null) A.currentTime = at;
      else if (db.set.resume5 && pausedAt && now() - pausedAt > 60000 && A.currentTime > 5) A.currentTime = Math.max(0, A.currentTime - 5);
      NP.setSpeed(speedFor(e));
      if (!noAuto) A.play();
    }
    render(); return;
  }
  if (db.cur !== id || !A.src) {
    if (db.cur && db.cur !== id) savePos();
    db.cur = id;
    let src = e.url;
    if (DL[id] && T && T.core) {
      try {
        const p = await inv('download_path', { name: fileName(e) });
        if (seq !== playSeq) return;
        if (p) src = T.core.convertFileSrc(p); else { delete DL[id]; saveDL(); }
      } catch (x) { }
    }
    if (seq !== playSeq) return;
    A.src = src;
    const pr = db.prog[id]; let start = at != null ? at : posOf(id);
    if (at == null && db.set.resume5 && pr && pr.pos && now() - (pr.t || 0) > 60000) start = Math.max(0, start - 5);
    const s = sub(e.feed); const intro = (s && s.ps && s.ps.intro) || 0; if (start < intro) start = intro;
    pendingSeek = start;
    if (db.inbox.includes(id)) { db.inbox = db.inbox.filter(x => x !== id); touch('inboxT'); }
    if (db.queue.includes(id)) { db.queue = db.queue.filter(x => x !== id); touch('queueT'); }
    loadExtras(id); setMedia(e); save();
  } else if (at != null) {
    A.currentTime = at;
  } else if (db.set.resume5 && pausedAt && now() - pausedAt > 60000 && A.currentTime > 5) {
    A.currentTime = Math.max(0, A.currentTime - 5);
  }
  A.playbackRate = speedFor(e); A.defaultPlaybackRate = A.playbackRate;
  if (noAuto) { render(); return; }
  // ao retomar uma pausa, alguns servidores/GStreamer reabrem o áudio do começo: volta para onde estava
  const resumeAt = at == null && db.cur === id ? Math.max(A.currentTime || 0, pendingSeek || 0) : 0;
  try { await A.play(); } catch (err) { if (err.name !== 'AbortError') toast('Não consegui tocar: ' + err.message, 4000); }
  if (seq !== playSeq) return;
  if (resumeAt > 3) {
    const fix = () => { cancelResumeFix(); if (seq === playSeq && db.cur === id && !A.paused && A.currentTime + 3 < resumeAt) A.currentTime = resumeAt; };
    A.addEventListener('playing', fix, { once: true });
    resumeFixT = setTimeout(fix, 1500);
  }
  render();
}
function toggle() { if (!db.cur) return; hap(6); if (A.paused) play(db.cur); else A.pause(); }
function skip(sec) { if (!db.cur) return; cancelResumeFix(); A.currentTime = Math.max(0, Math.min((A.duration || 1e9) - 1, A.currentTime + sec)); updBar(); }
function savePos() { if (!db.cur || !isFinite(A.currentTime)) return; const p = db.prog[db.cur] || {}; db.prog[db.cur] = { pos: A.currentTime, dur: A.duration || p.dur || 0, t: now(), done: false }; save(false, true); }
let finishing = null;
function finish() {
  const id = db.cur; if (!id) return;
  cancelResumeFix();
  if (NP) {
    if (finishing === id) return; finishing = id; setTimeout(() => { if (finishing === id) finishing = null; }, 4000);
    db.prog[id] = { pos: 0, dur: A.duration || 0, t: now(), done: true };
    statDone(); if (db.set.delPlayed && DL[id]) delDownload(id, true);
    if (sleep === 'end') { sleep = null; NP.pauseAtEnd(false); A.pause(); save(); render(); toast('Timer de sono: boa noite'); return; }
    NP.next(); save(); render(); return;
  }
  db.prog[id] = { pos: 0, dur: A.duration || 0, t: now(), done: true };
  statDone(); if (db.set.delPlayed && DL[id]) delDownload(id, true);
  if (sleep === 'end') { sleep = null; A.pause(); db.cur = null; A.removeAttribute('src'); save(); render(); toast('Timer de sono: boa noite'); return; }
  const next = db.set.cont && db.queue[0];
  if (next) play(next); else { A.pause(); db.cur = null; A.removeAttribute('src'); A.load(); save(); render(); }
}
A.addEventListener('loadedmetadata', () => { if (pendingSeek != null) { try { A.currentTime = pendingSeek; } catch (e) { } pendingSeek = null; } A.playbackRate = speedFor(ep(db.cur)); updBar(); });
A.addEventListener('timeupdate', () => {
  const e = ep(db.cur); if (!e) return;
  const s = sub(e.feed), outro = (s && s.ps && s.ps.outro) || 0;
  if (outro && A.duration && A.duration - A.currentTime <= outro && A.currentTime > 30) { finish(); return; }
  if (now() - lastSave > 5000) { lastSave = now(); savePos(); }
  updBar(); updLive();
});
A.addEventListener('ended', finish);
A.addEventListener('play', () => { pausedAt = 0; renderBar(); if (view === 'player') updPlayBtn(); });
A.addEventListener('pause', () => { pausedAt = now(); cancelResumeFix(); savePos(); renderBar(); if (view === 'player') updPlayBtn(); });
A.addEventListener('error', () => { if (db.cur) toast('Erro ao carregar o áudio. Verifique a internet ou baixe o episódio.', 4000); });
// ---- controle de mídia do sistema no Linux (MPRIS, pelo Rust): central de notificações, teclas de mídia, widget
let MPRIS = false; // vira true quando o Rust confirma que é Linux (o WebKitGTK finge ser Safari de Mac)
let mprisT = 0, mprisLast = '';
// Estado para o widget do Plasma (arquivo agora.json): o que toca, posição e a fila
let agoraT = 0, agoraSig = '';
function pushAgora(force) {
  if (!MPRIS) return;
  const t = now(); if (!force && t - agoraT < 900) return;
  const pack = id => { const e = ep(id); if (!e) return null; const s = sub(e.feed) || PREV[e.feed] || {}; return { id, title: e.title || '', show: s.title || '', art: e.img || s.image || '', dur: e.dur || 0 }; };
  const cur = db.cur ? pack(db.cur) : null;
  const playing = !!(db.cur && !A.paused);
  const pos = A.currentTime || (db.cur ? posOf(db.cur) : 0);
  const dur = A.duration || (cur && cur.dur) || 0;
  const speed = A.playbackRate || 1;
  const qIds = db.queue.slice(0, 12);
  const sig = `${db.cur || ''}|${playing ? 1 : 0}|${Math.floor(pos)}|${Math.floor(dur)}|${speed}|${db.set.back}|${db.set.fwd}|${qIds.join(',')}`;
  if (!force && sig === agoraSig) return;
  agoraT = t; agoraSig = sig;
  const o = { v: 1, t, playing, pos, dur, speed, back: db.set.back, fwd: db.set.fwd, cur, queue: qIds.map(pack).filter(Boolean) };
  inv('agora', { json: JSON.stringify(o) }).catch(() => { });
}

function mprisState(force) {
  if (!MPRIS) return;
  pushAgora(force);
  const st = !db.cur ? 'stopped' : A.paused ? 'paused' : 'playing';
  const t = now();
  if (!force && st === mprisLast && t - mprisT < 1000) return;
  mprisT = t; mprisLast = st;
  inv('midia_estado', { estado: st, pos: A.currentTime || 0 }).catch(() => { });
}
function setupLinux() {
  MPRIS = true;
  // tira o controle do WebView (o do app, em Rust, assume): evita "Podcast" duplicado na central
  try { navigator.mediaSession.metadata = null; ['play', 'pause', 'seekbackward', 'seekforward', 'previoustrack', 'nexttrack'].forEach(k => navigator.mediaSession.setActionHandler(k, null)); } catch (x) { }
  ['play', 'pause', 'ended', 'seeked', 'emptied'].forEach(ev => A.addEventListener(ev, () => mprisState(true)));
  A.addEventListener('timeupdate', () => mprisState(false));
  T && T.event && T.event.listen('midia', ({ payload: p }) => {
    if (!db.cur) return;
    if (p.a === 'play') { if (A.paused) play(db.cur); }
    else if (p.a === 'pause') A.pause();
    else if (p.a === 'toggle') toggle();
    else if (p.a === 'stop') A.pause();
    else if (p.a === 'next') skip(db.set.fwd);
    else if (p.a === 'previous') skip(-db.set.back);
    else if (p.a === 'seek') skip(p.v || 0);
    else if (p.a === 'pos') { cancelResumeFix(); A.currentTime = Math.max(0, p.v || 0); updBar(); }
  });
  if (db.cur && ep(db.cur)) setMedia(ep(db.cur));
  pushAgora(true);
}
function setMedia(e) {
  if (MPRIS) {
    const s = sub(e.feed) || PREV[e.feed] || {};
    inv('midia_meta', { title: e.title || '', artist: s.title || '', album: s.author || '', art: e.img || s.image || '', dur: e.dur || 0 }).catch(() => { });
    mprisState(true);
    return; // no Linux o MPRIS do app substitui o do WebView (evita controle duplicado)
  }
  if (NP || !('mediaSession' in navigator)) return;
  const s = sub(e.feed) || PREV[e.feed] || {};
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: e.title, artist: s.title || '', album: s.author || '', artwork: [{ src: e.img || s.image || '', sizes: '512x512' }] });
    navigator.mediaSession.setActionHandler('play', () => play(db.cur));
    navigator.mediaSession.setActionHandler('pause', () => A.pause());
    navigator.mediaSession.setActionHandler('seekbackward', () => skip(-db.set.back));
    navigator.mediaSession.setActionHandler('seekforward', () => skip(db.set.fwd));
    navigator.mediaSession.setActionHandler('previoustrack', () => skip(-db.set.back));
    navigator.mediaSession.setActionHandler('nexttrack', () => skip(db.set.fwd));
  } catch (x) { }
}
// timer de sono + estatísticas (1 tique por segundo)
let tick = 0;
let bedtimeDoneDay = '';
setInterval(() => {
  if (typeof sleep === 'number') {
    if (now() >= sleep) { sleep = null; A.pause(); render(); toast('Timer de sono: boa noite'); }
    else if (view === 'player') { const st = $('#sleeptxt'); if (st) st.textContent = fmtT(Math.ceil((sleep - now()) / 1000)); }
  }
  // horário de dormir: ao chegar a hora, pausa uma vez por dia (só se estiver tocando)
  if (db.set.bedtime && db.cur && !A.paused) {
    const d0 = new Date(), hhmm = String(d0.getHours()).padStart(2, '0') + ':' + String(d0.getMinutes()).padStart(2, '0');
    if (hhmm === db.set.bedtime && bedtimeDoneDay !== dayKey(d0)) { bedtimeDoneDay = dayKey(d0); sleep = null; A.pause(); render(); toast('Horário de dormir: boa noite'); }
  }
  clipTick();
  if (NP || A.paused || !db.cur || !db.set.stats) return;
  const e = ep(db.cur); if (!e) return;
  const d = new Date(), k = dayKey(d);
  const st = db.stats[DEV] || (db.stats[DEV] = { t: 0, days: {} });
  const dd = st.days[k] || (st.days[k] = { s: 0, m: 0, e: 0, h: Array(24).fill(0), f: {} });
  dd.s += 1; dd.m += A.playbackRate || 1; dd.h[d.getHours()] += 1; dd.f[e.feed] = (dd.f[e.feed] || 0) + 1; st.t = now();
  statsVer++;
  if (++tick % 15 === 0) save(true, true);
}, 1000);
function statDone() { const k = dayKey(new Date()); const st = db.stats[DEV] || (db.stats[DEV] = { t: 0, days: {} }); const dd = st.days[k] || (st.days[k] = { s: 0, m: 0, e: 0, h: Array(24).fill(0), f: {} }); dd.e++; st.t = now(); statsVer++; }

// capítulos e transcrições
async function loadExtras(id) {
  const e = ep(id); if (!e || X[id]) return;
  const x = X[id] = { ch: [], tr: [], loading: true };
  const jobs = [];
  if (e.chapters) jobs.push(getJSON(e.chapters).then(j => { x.ch = (j.chapters || []).filter(c => c.toc !== false && c.title).map(c => ({ at: +c.startTime || 0, t: c.title })); }).catch(() => { }));
  const pick = (e.transcripts || []).slice().sort((a, b) => trRank(a.type) - trRank(b.type))[0];
  if (pick) jobs.push(getText(pick.url).then(t => { x.tr = parseTranscript(t, pick.type); }).catch(() => { }));
  await Promise.all(jobs); x.loading = false;
  if (!x.ch.length && x.tr.length) { x.ch = genChapters(x.tr, e); x.chGen = x.ch.length > 0; }
  x.summary = localSummary(e, x.tr);
  if ((view === 'player' && db.cur === id) || view === 'show') scheduleRender();
}
const trRank = t => t.includes('vtt') ? 0 : t.includes('srt') ? 1 : t.includes('json') ? 2 : 3;
const tsec = s => { const m = s.trim().split(/\s+/)[0].replace(',', '.').split(':').map(Number); const r = m.reduce((a, x) => a * 60 + (isFinite(x) ? x : 0), 0); return isFinite(r) ? r : 0; };
function parseTranscript(text, type) {
  let cues = [];
  if (type.includes('json') || /^\s*\{/.test(text)) {
    try { const j = JSON.parse(text); cues = (j.segments || []).map(s => ({ at: +s.startTime || 0, t: s.body || '', who: s.speaker || '' })); } catch (e) { }
  } else if (type.includes('html') && !text.includes('-->')) {
    cues = stripHtml(text).split(/\n+/).filter(Boolean).map(t => ({ at: -1, t, who: '' }));
    return cues;
  } else {
    for (const b of text.replace(/\r/g, '').split(/\n\n+/)) {
      const lines = b.split('\n'); const i = lines.findIndex(l => l.includes('-->')); if (i < 0) continue;
      let t = lines.slice(i + 1).join(' ').trim(); let who = '';
      const v = t.match(/<v\s+([^>]+)>/); if (v) who = v[1];
      t = t.replace(/<[^>]+>/g, '').trim(); if (!t) continue;
      cues.push({ at: tsec(lines[i].split('-->')[0]), t, who });
    }
  }
  // junta pedaços curtos em frases
  const out = [];
  for (const c of cues) {
    const last = out[out.length - 1];
    if (last && last.who === c.who && !/[.!?…]$/.test(last.t) && c.at - last.at < 25) last.t += ' ' + c.t;
    else out.push({ ...c });
  }
  return out;
}
function curIdx(list) {
  const n = list.length; if (!n || list[0].at < 0) return -1;
  const target = (A.currentTime || 0) + 0.3;
  let lo = 0, hi = n - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].at <= target) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}
function saveSnip() {
  const id = db.cur; if (!id || !ep(id)) return; hap(14);
  const at = A.currentTime, x = X[id];
  let q = '';
  if (x && x.tr.length) q = x.tr.filter(c => c.at >= at - 25 && c.at <= at + 3).map(c => c.t).join(' ').slice(0, 400);
  db.snips.unshift({ id: rid(), ep: id, feed: ep(id).feed, at, start: Math.max(0, at - 20), end: at + 40, q, title: '', note: '', col: '', created: now(), updated: now() });
  statsVer++; save(); toast('Dito salvo em ' + fmtT(at)); if (view === 'player' || view === 'home') render();
}
function snipsMarkdown() {
  let md = '# Ditos guardados\n\n';
  for (const s of db.snips) {
    const e = ep(s.ep), p = sub(s.feed);
    md += '## ' + (p ? p.title : 'Podcast') + ' — ' + (e ? e.title : '') + '\n\n';
    if (s.title) md += '### ' + s.title + '\n\n';
    if (s.q) md += '> ' + s.q + '\n\n';
    if (s.note) md += s.note + '\n\n';
    if (s.col) md += '- Coleção: ' + s.col + '\n';
    md += '- Dito: ' + fmtT(s.at) + (e ? ' · [ouvir](' + e.url + '#t=' + Math.floor(s.at) + ')' : '') + '\n- Salvo em: ' + new Date(s.created).toLocaleString('pt-BR') + '\n\n';
  }
  return md;
}


// ---------------------------------------------------------------- Brink local-first
// Resumo extrativo, capítulos da transcrição publicada, notícias dos RSS do usuário,
// modos por contexto, clips/Brief, favoritos. Nada sai do aparelho além dos feeds
// que o próprio app já busca (podcasts e os RSS de notícias que ele escolher).
const STOP = new Set(('a o e de da do das dos em no na nos nas um uma uns umas para por com sem que se ao aos à às é são foi ser ter como mais mas ou quando muito já só também pelo pela pelos pelas esse essa isso este esta ele ela eles elas você vocês nós eu meu minha seu sua dele dela sobre entre depois antes até desde onde quem qual quais porque pois então assim apenas ainda mesmo outro outra outros outras cada todo toda todos todas pode podem vai vão faz feito dia ano anos vez vezes coisa coisas gente forma parte caso ponto lado tipo conta relação sistema trabalho vida mundo tempo forma').split(' '));
const wordsOf = t => (String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]{3,}/g) || []).filter(w => !STOP.has(w));
function sentencesOf(t) {
  return String(t || '').replace(/\s+/g, ' ').split(/(?<=[.!?…])\s+/).map(x => x.trim()).filter(x => x.length >= 40 && x.length <= 320);
}
// Resumo local: pontua frases da descrição (e da transcrição publicada) pelas
// palavras do título e pelas mais repetidas, e devolve as melhores em ordem.
function localSummary(e, tr) {
  if (!e) return '';
  const desc = sentencesOf(e.desc || '');
  const trText = (tr || []).map(c => c.t).join(' ');
  const trS = sentencesOf(trText);
  const pool = desc.length >= 2 ? desc : desc.concat(trS);
  if (!pool.length) return (e.desc || '').slice(0, 280);
  if (pool.length <= 3) return pool.join(' ');
  const freq = {}; wordsOf(pool.join(' ')).forEach(w => freq[w] = (freq[w] || 0) + 1);
  const titleW = new Set(wordsOf(e.title));
  const scored = pool.map((s, i) => {
    const ws = wordsOf(s); if (!ws.length) return { s, i, v: 0 };
    let v = ws.reduce((a, w) => a + Math.min(freq[w] || 0, 6) + (titleW.has(w) ? 4 : 0), 0) / Math.sqrt(ws.length);
    if (i < 2) v *= 1.25; // abertura costuma resumir o episódio
    return { s, i, v };
  });
  const pick = scored.slice().sort((a, b) => b.v - a.v).slice(0, 3).sort((a, b) => a.i - b.i);
  return pick.map(x => x.s).join(' ');
}
// Capítulos gerados da transcrição publicada: corta em blocos de ~6 min numa
// fronteira de frase e titula pelo tema mais repetido do bloco.
function genChapters(tr, e) {
  const cues = (tr || []).filter(c => c.at >= 0);
  if (cues.length < 12) return [];
  const dur = (e && e.dur) || cues[cues.length - 1].at;
  if (dur < 600) return [];
  const step = Math.max(300, Math.min(600, dur / 8));
  const out = []; let start = 0, buf = [];
  const titleOf = txt => {
    const extra = new Set(['falamos', 'episódio', 'episodio', 'hoje', 'semana', 'exemplos', 'concretos', 'dados', 'novos', 'nova', 'coisa', 'gente']);
    const f = {};
    (String(txt).toLowerCase().match(/[\p{L}]{4,}/gu) || []).forEach(w => {
      const k = w.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (!STOP.has(k) && !extra.has(w) && !extra.has(k)) f[w] = (f[w] || 0) + 1;
    });
    const top = Object.entries(f).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]);
    return top.length ? top.join(' · ').replace(/^./, c => c.toUpperCase()) : 'Trecho';
  };
  for (const c of cues) {
    if (c.at - start >= step && buf.length) { out.push({ at: start, t: titleOf(buf.join(' ')), gen: true }); start = c.at; buf = []; }
    buf.push(c.t);
  }
  if (buf.length) out.push({ at: start, t: titleOf(buf.join(' ')), gen: true });
  return out.length > 1 ? out : [];
}
// Notícias relacionadas: só dos RSS que o Rafa cadastrar em Ajustes, filtradas aqui.
const NEWS = { items: [], at: 0, loading: false };
function parseNews(xml, src) {
  const d = new DOMParser().parseFromString(xml, 'text/xml');
  const items = Array.from(d.getElementsByTagName('item')).map(it => ({
    title: ktext(it, 'title'), link: ktext(it, 'link'), date: Date.parse(ktext(it, 'pubDate')) || 0,
    desc: stripHtml(ktext(it, 'description')).slice(0, 220), src
  }));
  if (items.length) return items;
  return Array.from(d.getElementsByTagName('entry')).map(it => {
    const l = Array.from(it.getElementsByTagName('link')).find(x => x.getAttribute('href'));
    return { title: ktext(it, 'title'), link: l ? l.getAttribute('href') : '', date: Date.parse(ktext(it, 'updated') || ktext(it, 'published')) || 0, desc: stripHtml(ktext(it, 'summary')).slice(0, 220), src };
  });
}
async function loadNews(force) {
  const feeds = (db.set.newsFeeds || []).filter(Boolean);
  if (!feeds.length || NEWS.loading || (!force && now() - NEWS.at < 30 * 60000)) return;
  NEWS.loading = true;
  const all = [];
  await Promise.allSettled(feeds.map(async u => {
    const host = (() => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } })();
    all.push(...parseNews(await getText(u), host));
  }));
  NEWS.items = all.filter(x => x.title && x.link).sort((a, b) => b.date - a.date).slice(0, 200);
  NEWS.at = now(); NEWS.loading = false;
  if (view === 'player') scheduleRender();
}
function relatedNews(e) {
  if (!e || !NEWS.items.length) return [];
  const kw = new Set([...wordsOf(e.title), ...wordsOf((sub(e.feed) || {}).cat || '')]);
  return NEWS.items.map(n => ({ n, v: wordsOf(n.title + ' ' + n.desc).filter(w => kw.has(w)).length }))
    .filter(x => x.v > 0).sort((a, b) => b.v - a.v || b.n.date - a.n.date).slice(0, 5).map(x => x.n);
}
// Modos por contexto: filtram e ordenam episódios de verdade, sem recomendação externa.
const MODES = [
  ['trajeto', 'Trajeto', 'Curtos e baixados, para não gastar dados'],
  ['caminhada', 'Caminhada', 'De 20 a 45 min, novos primeiro'],
  ['foco', 'Foco', 'Longos e densos, para mergulhar'],
  ['noite', 'Noite', 'Calmos e começados, com timer de sono']
];
function modeEps(mode) {
  const all = Object.keys(db.eps).filter(id => sub(ep(id).feed) && !isDone(id));
  const byDate = (a, b) => (ep(b).date || 0) - (ep(a).date || 0);
  if (mode === 'trajeto') return all.filter(id => ep(id).dur && ep(id).dur <= 25 * 60).sort((a, b) => (DL[b] ? 1 : 0) - (DL[a] ? 1 : 0) || byDate(a, b)).slice(0, 8);
  if (mode === 'caminhada') return all.filter(id => ep(id).dur >= 20 * 60 && ep(id).dur <= 45 * 60).sort(byDate).slice(0, 8);
  if (mode === 'foco') return all.filter(id => ep(id).dur >= 45 * 60).sort(byDate).slice(0, 8);
  if (mode === 'noite') return all.filter(id => posOf(id) > 5 || (ep(id).dur && ep(id).dur <= 40 * 60)).sort((a, b) => (posOf(b) ? 1 : 0) - (posOf(a) ? 1 : 0) || byDate(a, b)).slice(0, 8);
  return [];
}
// Clips e Brief: tocar trechos (início/fim) em sequência como um episódio próprio.
let clipSeq = null; // {list:[snipId], i}
function clipOf(s) { return { start: s.start != null ? s.start : Math.max(0, s.at - 20), end: s.end != null ? s.end : s.at + 40 }; }
function playClip(snipId, seq) {
  const s = db.snips.find(y => y.id === snipId); if (!s || !ep(s.ep)) return;
  clipSeq = seq || { list: [snipId], i: 0 };
  play(s.ep, clipOf(s).start); go('player');
  toast('Clip ' + (clipSeq.i + 1) + ' de ' + clipSeq.list.length + ' · ' + fmtT(clipOf(s).start) + '–' + fmtT(clipOf(s).end));
}
function clipTick() {
  if (!clipSeq || !db.cur || A.paused) return;
  const s = db.snips.find(y => y.id === clipSeq.list[clipSeq.i]);
  if (!s || s.ep !== db.cur) { clipSeq = null; return; }
  if (A.currentTime >= clipOf(s).end) {
    if (clipSeq.i + 1 < clipSeq.list.length) { clipSeq.i++; playClip(clipSeq.list[clipSeq.i], clipSeq); }
    else { clipSeq = null; A.pause(); toast('Brief terminou'); render(); }
  }
}
const favOf = id => !!(db.favEps && db.favEps[id]);
let snipSort = 'date', snipCol = '';
function snipsSorted(list, ignoreCol) {
  const l = (list || db.snips).filter(s => ignoreCol || !snipCol || (s.col || '') === snipCol);
  if (snipSort === 'at') return l.slice().sort((a, b) => a.at - b.at);
  if (snipSort === 'ep') return l.slice().sort((a, b) => (feedTitle(a.feed) + ((ep(a.ep) || {}).title || '')).localeCompare(feedTitle(b.feed) + ((ep(b.ep) || {}).title || ''), 'pt-BR'));
  return l.slice().sort((a, b) => b.created - a.created);
}
const snipCols = () => [...new Set(db.snips.map(s => s.col).filter(Boolean))].sort();
// Partilhar a lista por link, sem servidor: os feeds vão codificados no próprio link.
const b64url = t => btoa(unescape(encodeURIComponent(t))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = t => decodeURIComponent(escape(atob(t.replace(/-/g, '+').replace(/_/g, '/'))));
function shareListLink() {
  const feeds = Object.values(db.subs).filter(s => !s.local).map(s => s.url);
  const base = location.href.split('#')[0];
  return base + '#/lista/' + b64url(JSON.stringify(feeds));
}


// ---------------------------------------------------------------- i18n
// Quatro idiomas: pt-BR (base), en-GB, fr, de. O padrão segue o sistema;
// nos Ajustes dá para fixar um idioma. tt(chave) cobre as superfícies principais
// e novas; trText() traduz o restante da interface por frases, sem tocar no
// conteúdo do usuário (títulos, descrições, transcrições e notas ficam como estão).
const LANGS = [['', 'Sistema'], ['pt-BR', 'Português (Brasil)'], ['en-GB', 'English (UK)'], ['fr', 'Français'], ['de', 'Deutsch']];
function langOf() {
  const fixed = db.set && db.set.lang;
  if (fixed) return fixed;
  const sys = (navigator.language || 'en').toLowerCase();
  if (sys.startsWith('pt')) return 'pt-BR';
  if (sys.startsWith('fr')) return 'fr';
  if (sys.startsWith('de')) return 'de';
  return 'en-GB';
}
const STR = {
  tab_home: ['Cortina', 'Curtain', 'Rideau', 'Vorhang'], tab_lib: ['Vozes', 'Voices', 'Voix', 'Stimmen'],
  tab_disc: ['Descobrir', 'Discover', 'Découvrir', 'Entdecken'], tab_ditos: ['Ditos', 'Sayings', 'Dits', 'Sprüche'], tab_stats: ['Estatísticas', 'Statistics', 'Statistiques', 'Statistiken'],
  tab_set: ['Ajustes', 'Settings', 'Réglages', 'Einstellungen'],
  mode_trajeto: ['Trajeto', 'Commute', 'Trajet', 'Pendeln'], mode_trajeto_d: ['Curtos e baixados, para não gastar dados', 'Short and downloaded, to save data', 'Courts et téléchargés, pour économiser les données', 'Kurz und heruntergeladen, um Daten zu sparen'],
  mode_caminhada: ['Caminhada', 'Walking', 'Marche', 'Spazieren'], mode_caminhada_d: ['De 20 a 45 min, novos primeiro', '20 to 45 min, newest first', 'De 20 à 45 min, les plus récents d’abord', '20 bis 45 Min., neueste zuerst'],
  mode_foco: ['Foco', 'Focus', 'Concentration', 'Fokus'], mode_foco_d: ['Longos e densos, para mergulhar', 'Long and dense, to dive in', 'Longs et denses, pour plonger dedans', 'Lang und dicht, zum Eintauchen'],
  mode_noite: ['Noite', 'Late Night', 'Nuit', 'Nacht'], mode_noite_d: ['Calmos e começados, com timer de sono', 'Calm and started, with a sleep timer', 'Calmes et commencés, avec minuteur de sommeil', 'Ruhig und begonnen, mit Sleep-Timer'],
  how_are_you: ['Como queres escutar?', 'How do you want to listen?', 'Comment voulez-vous écouter ?', 'Wie möchtest du hören?'],
  inbox: ['Chegaram vozes', 'Voices arrived', 'Des voix sont arrivées', 'Stimmen sind angekommen'],
  up_next: ['A seguir', 'Up Next', 'À suivre', 'Als Nächstes'],
  clips: ['Clips curtos', 'Short Clips', 'Clips courts', 'Kurze Clips'],
  moments: ['Ditos guardados', 'Saved sayings', 'Dits gardés', 'Gespeicherte Sprüche'],
  library: ['Vozes', 'Voices', 'Voix', 'Stimmen'],
  today: ['Hoje', 'Today', 'Aujourd’hui', 'Heute'],
  smart_folders: ['Pastas inteligentes', 'Smart Folders', 'Dossiers intelligents', 'Intelligente Ordner'],
  downloads: ['Baixados', 'Downloads', 'Téléchargements', 'Downloads'],
  smart_downloads: ['Downloads inteligentes', 'Smart Downloads', 'Téléchargements intelligents', 'Intelligente Downloads'],
  favourites: ['Favoritos', 'Favourites', 'Favoris', 'Favoriten'],
  summary: ['Resumo', 'Summary', 'Résumé', 'Zusammenfassung'],
  chapters: ['Capítulos', 'Chapters', 'Chapitres', 'Kapitel'],
  transcript: ['Transcrição', 'Transcript', 'Transcription', 'Transkript'],
  news: ['Notícias', 'News', 'Actualités', 'Nachrichten'],
  notes: ['Notas', 'Notes', 'Notes', 'Notizen'],
  language: ['Idioma', 'Language', 'Langue', 'Sprache'],
  system_lang: ['Sistema', 'System', 'Système', 'System'],
  tagline: ['o som sem rosto', 'the sound without a face', 'le son sans visage', 'der Klang ohne Gesicht'],
  behind: ['Atrás da cortina', 'Behind the curtain', 'Derrière le rideau', 'Hinter dem Vorhang'],
  ditos: ['Ditos guardados', 'Saved sayings', 'Dits gardés', 'Gespeicherte Sprüche'],
  week: ['A tua semana', 'Your week', 'Votre semaine', 'Deine Woche'],
  stats_full: ['Estatísticas completas', 'Full statistics', 'Statistiques complètes', 'Alle Statistiken'],
  listening: ['A escutar', 'Listening', 'À l’écoute', 'Am Hören']
};
const LANG_IDX = { 'pt-BR': 0, 'en-GB': 1, fr: 2, de: 3 };
const tt = k => { const v = STR[k]; return v ? v[LANG_IDX[langOf()]] || v[0] : k; };
// Frases da interface: [pt-BR, en-GB, fr, de]
const PHRASES = [
  ['Início', 'Home', 'Accueil', 'Start'], ['Biblioteca', 'Library', 'Bibliothèque', 'Bibliothek'],
  ['Estatísticas', 'Statistics', 'Statistiques', 'Statistiken'], ['Ajustes', 'Settings', 'Réglages', 'Einstellungen'],
  ['Chegaram vozes', 'Voices arrived', 'Des voix sont arrivées', 'Stimmen sind angekommen'], ['A seguir', 'Up Next', 'À suivre', 'Als Nächstes'],
  ['Clips curtos', 'Short Clips', 'Clips courts', 'Kurze Clips'], ['Ditos guardados', 'Saved sayings', 'Dits gardés', 'Gespeicherte Sprüche'],
  ['Pastas inteligentes', 'Smart Folders', 'Dossiers intelligents', 'Intelligente Ordner'],
  ['Baixados', 'Downloads', 'Téléchargés', 'Downloads'], ['Favoritos', 'Favourites', 'Favoris', 'Favoriten'],
  ['Resumo', 'Summary', 'Résumé', 'Zusammenfassung'], ['Capítulos', 'Chapters', 'Chapitres', 'Kapitel'],
  ['Transcrição', 'Transcript', 'Transcription', 'Transkript'], ['Notas', 'Notes', 'Notes', 'Notizen'],
  ['Idioma', 'Language', 'Langue', 'Sprache'], ['Sistema', 'System', 'Système', 'System'],
  ['Português (Brasil), English (UK), Français, Deutsch. Por padrão, segue o sistema', 'Português (Brasil), English (UK), Français, Deutsch. Follows your system by default', 'Português (Brasil), English (UK), Français, Deutsch. Suit le système par défaut', 'Português (Brasil), English (UK), Français, Deutsch. Folgt standardmäßig dem System'],
  ['Guarda inscrições, fila, progresso, ditos e estatísticas num gist secreto da sua conta. É assim que o celular e o PC ficam iguais.', 'Stores subscriptions, queue, progress, moments and statistics in a secret gist on your account. That is how phone and PC stay in step.', 'Garde abonnements, file, progression, moments et statistiques dans un gist secret de votre compte. C’est ainsi que téléphone et PC restent synchronisés.', 'Speichert Abos, Warteschlange, Fortschritt, Momente und Statistiken in einem geheimen Gist deines Kontos. So bleiben Handy und PC gleich.'],
  ['Você tem', 'You have', 'Vous avez', 'Du hast'], ['episódios novos', 'new episodes', 'nouveaux épisodes', 'neue Folgen'],
  ['episódio novo', 'new episode', 'nouvel épisode', 'neue Folge'], ['esperando', 'waiting', 'en attente', 'warten'],
  ['Boa noite', 'Good evening', 'Bonsoir', 'Guten Abend'], ['Bom dia', 'Good morning', 'Bonjour', 'Guten Morgen'],
  ['Boa tarde', 'Good afternoon', 'Bonjour', 'Guten Tag'],
  ['Continuar', 'Continue', 'Continuer', 'Weiter'], ['Tocando agora', 'Now playing', 'Lecture en cours', 'Läuft gerade'],
  ['faltam', 'left:', 'reste', 'noch'], ['Arquivar tudo', 'Archive all', 'Tout archiver', 'Alle archivieren'],
  ['mostrar', 'show', 'afficher', 'anzeigen'], ['Mostrar menos de', 'Show less from', 'Afficher moins de', 'Weniger anzeigen von'],
  ['Tudo em dia', 'All caught up', 'Tout est à jour', 'Alles erledigt'],
  ['Episódios novos dos podcasts que você segue aparecem aqui.', 'New episodes from podcasts you follow appear here.', 'Les nouveaux épisodes des podcasts que vous suivez apparaissent ici.', 'Neue Folgen der Podcasts, denen du folgst, erscheinen hier.'],
  ['A fila está vazia. Deslize um episódio da caixa de entrada para a direita para adicionar.', 'Your queue is empty. Swipe an episode from the inbox to the right to add it.', 'Votre file est vide. Balayez un épisode de la boîte de réception vers la droite pour l’ajouter.', 'Deine Warteschlange ist leer. Wische eine Folge im Posteingang nach rechts, um sie hinzuzufügen.'],
  ['Arraste pela pega para reordenar. Deslize para a esquerda para remover.', 'Drag by the handle to reorder. Swipe left to remove.', 'Faites glisser par la poignée pour réorganiser. Balayez vers la gauche pour retirer.', 'Ziehe am Griff, um zu sortieren. Wische nach links, um zu entfernen.'],
  ['Deslize para a direita para pôr na fila, para a esquerda para arquivar.', 'Swipe right to queue, left to archive.', 'Balayez vers la droite pour la file, vers la gauche pour archiver.', 'Nach rechts wischen für die Warteschlange, nach links zum Archivieren.'],
  ['Ouvir Brief', 'Play Brief', 'Écouter le Brief', 'Brief abspielen'], ['Exportar', 'Export', 'Exporter', 'Exportieren'],
  ['Os teus ditos como trechos com início e fim. O Brief toca', 'Your moments as clips with a start and end. The Brief plays', 'Vos moments comme des clips avec début et fin. Le Brief lit', 'Deine Momente als Clips mit Anfang und Ende. Der Brief spielt'],
  ['deles em sequência, como um episódio seu.', 'of them in sequence, like an episode of your own.', 'd’entre eux à la suite, comme votre propre épisode.', 'davon nacheinander, wie eine eigene Folge.'],
  ['Mais recentes', 'Most recent', 'Plus récents', 'Neueste'], ['Pelo minuto', 'By timestamp', 'Par minute', 'Nach Zeitstempel'],
  ['Pelo episódio', 'By episode', 'Par épisode', 'Nach Folge'], ['Todas', 'All', 'Toutes', 'Alle'],
  ['Comece seguindo seus podcasts', 'Start by following your podcasts', 'Commencez par suivre vos podcasts', 'Folge zuerst deinen Podcasts'],
  ['Buscar podcasts', 'Search podcasts', 'Rechercher des podcasts', 'Podcasts suchen'],
  ['Importar XML / OPML', 'Import XML / OPML', 'Importer XML / OPML', 'XML / OPML importieren'],
  ['Podcasts', 'Podcasts', 'Podcasts', 'Podcasts'], ['Recentes', 'Recent', 'Récents', 'Neu'],
  ['Fila', 'Queue', 'File', 'Warteschlange'], ['Em andamento', 'In Progress', 'En cours', 'Begonnen'],
  ['Curtos', 'Short', 'Courts', 'Kurz'], ['Novos', 'New', 'Nouveaux', 'Neu'], ['Ouvidos', 'Listened', 'Écoutés', 'Gehört'],
  ['episódios', 'episodes', 'épisodes', 'Folgen'], ['episódio', 'episode', 'épisode', 'Folge'],
  ['regra ativa', 'active rule', 'règle active', 'aktive Regel'], ['regras ativas', 'active rules', 'règles actives', 'aktive Regeln'],
  ['nenhuma regra', 'no rules', 'aucune règle', 'keine Regeln'], ['notas', 'notes', 'notes', 'Notizen'], ['nota', 'note', 'note', 'Notiz'],
  ['Automáticas pela categoria do feed. Suas pastas manuais continuam abaixo.', 'Automatic, by feed category. Your manual folders stay below.', 'Automatiques, par catégorie du flux. Vos dossiers manuels restent ci-dessous.', 'Automatisch nach Feed-Kategorie. Deine manuellen Ordner bleiben unten.'],
  ['Pastas', 'Folders', 'Dossiers', 'Ordner'], ['Playlists inteligentes', 'Smart Playlists', 'Playlists intelligentes', 'Intelligente Playlists'],
  ['Criar regra', 'Create rule', 'Créer une règle', 'Regel erstellen'], ['Inscrições', 'Subscriptions', 'Abonnements', 'Abos'],
  ['Ver todas', 'See all', 'Tout voir', 'Alle anzeigen'],
  ['Você ainda não segue nenhum podcast.', 'You do not follow any podcast yet.', 'Vous ne suivez encore aucun podcast.', 'Du folgst noch keinem Podcast.'],
  ['Descobrir', 'Discover', 'Découvrir', 'Entdecken'], ['Nada por aqui.', 'Nothing here.', 'Rien ici.', 'Nichts hier.'],
  ['Ordenar ditos', 'Sort sayings', 'Trier les dits', 'Sprüche sortieren'],
  ['Nenhum dito guardado ainda. No player, toque no marcador para guardar um trecho.', 'No saved sayings yet. In the player, tap the bookmark to save a clip.', 'Aucun dit enregistré. Dans le lecteur, touchez le marque-page pour garder un extrait.', 'Noch keine gespeicherten Sprüche. Tippe im Player auf das Lesezeichen, um einen Ausschnitt zu speichern.'],
  ['Regras por podcast, separadas:', 'Per-podcast rules, kept separate:', 'Règles par podcast, séparées :', 'Regeln pro Podcast, getrennt:'],
  ['baixar automaticamente', 'download automatically', 'télécharger automatiquement', 'automatisch herunterladen'],
  ['só guarda o arquivo,', 'only stores the file,', 'ne fait que stocker le fichier,', 'speichert nur die Datei,'],
  ['adicionar à fila', 'add to queue', 'ajouter à la file', 'zur Warteschlange hinzufügen'],
  ['só decide onde o episódio entra. Ajuste em cada podcast, na aba Ajustes dele.', 'only decides where the episode lands. Set it in each podcast’s Settings tab.', 'décide seulement où l’épisode arrive. Réglez-le dans l’onglet Réglages de chaque podcast.', 'entscheidet nur, wo die Folge landet. Stelle es im Einstellungen-Tab jedes Podcasts ein.'],
  ['baixa os novos', 'downloads new ones', 'télécharge les nouveaux', 'lädt neue herunter'],
  ['entra na fila sozinho', 'joins the queue by itself', 'entre seul dans la file', 'kommt von selbst in die Warteschlange'],
  ['Nenhuma regra ativa. Abra um podcast, aba Ajustes, e ligue baixar ou entrar na fila automaticamente.', 'No active rules. Open a podcast, Settings tab, and turn on automatic download or queue.', 'Aucune règle active. Ouvrez un podcast, onglet Réglages, et activez le téléchargement ou la file automatique.', 'Keine aktiven Regeln. Öffne einen Podcast, Tab Einstellungen, und aktiviere Download oder Warteschlange automatisch.'],
  ['Baixados neste aparelho', 'Downloaded on this device', 'Téléchargés sur cet appareil', 'Auf diesem Gerät heruntergeladen'],
  ['Nada baixado ainda.', 'Nothing downloaded yet.', 'Rien de téléchargé pour le moment.', 'Noch nichts heruntergeladen.'],
  ['Episódios', 'Episodes', 'Épisodes', 'Folgen'], ['Ajustes', 'Settings', 'Réglages', 'Einstellungen'],
  ['Parecidos', 'Similar', 'Similaires', 'Ähnliche'], ['Ditos', 'Sayings', 'Dits', 'Sprüche'],
  ['Buscar episódios', 'Search episodes', 'Rechercher des épisodes', 'Folgen suchen'],
  ['Mais novos', 'Newest', 'Plus récents', 'Neueste'], ['Mais antigos', 'Oldest', 'Plus anciens', 'Älteste'],
  ['Não ouvidos', 'Unplayed', 'Non écoutés', 'Nicht gehört'], ['Nenhum episódio encontrado.', 'No episodes found.', 'Aucun épisode trouvé.', 'Keine Folgen gefunden.'],
  ['Ver mais episódios', 'See more episodes', 'Voir plus d’épisodes', 'Mehr Folgen anzeigen'],
  ['Velocidade', 'Speed', 'Vitesse', 'Geschwindigkeit'], ['Pular início', 'Skip intro', 'Passer l’intro', 'Intro überspringen'],
  ['Pular final', 'Skip outro', 'Passer la fin', 'Outro überspringen'],
  ['Vinheta e propaganda do começo', 'Intro music and opening ads', 'Générique et pubs du début', 'Intro und Werbung am Anfang'],
  ['Créditos e chamadas do fim', 'Credits and closing calls', 'Crédits et appels de fin', 'Abspann und Hinweise am Ende'],
  ['Downloads inteligentes', 'Smart Downloads', 'Téléchargements intelligents', 'Intelligente Downloads'],
  ['Baixa os episódios novos sozinho, sem mexer na fila', 'Downloads new episodes by itself, without touching the queue', 'Télécharge les nouveaux épisodes tout seul, sans toucher à la file', 'Lädt neue Folgen von selbst herunter, ohne die Warteschlange anzufassen'],
  ['Adicionar à fila automaticamente', 'Add to queue automatically', 'Ajouter automatiquement à la file', 'Automatisch zur Warteschlange'],
  ['Episódios novos entram direto na fila', 'New episodes go straight to the queue', 'Les nouveaux épisodes vont directement dans la file', 'Neue Folgen kommen direkt in die Warteschlange'],
  ['Na caixa de entrada', 'In the inbox', 'Dans la boîte de réception', 'Im Posteingang'],
  ['Quantos episódios deste podcast aparecem antes de agrupar', 'How many episodes from this podcast show before grouping', 'Combien d’épisodes de ce podcast s’affichent avant regroupement', 'Wie viele Folgen dieses Podcasts vor dem Gruppieren erscheinen'],
  ['Padrão', 'Default', 'Par défaut', 'Standard'], ['Sem limite', 'No limit', 'Sans limite', 'Ohne Limit'],
  ['Pasta', 'Folder', 'Dossier', 'Ordner'], ['Escolher', 'Choose', 'Choisir', 'Auswählen'],
  ['Episódios novos vão para', 'New episodes go to', 'Les nouveaux épisodes vont dans', 'Neue Folgen kommen in'],
  ['Arquivo', 'Archive', 'Archive', 'Archiv'], ['Atualizar feed', 'Refresh feed', 'Actualiser le flux', 'Feed aktualisieren'],
  ['Deixar de seguir', 'Unfollow', 'Ne plus suivre', 'Nicht mehr folgen'], ['Seguindo', 'Following', 'Suivi', 'Gefolgt'],
  ['Seguir', 'Follow', 'Suivre', 'Folgen'], ['Mais recente', 'Latest', 'Plus récent', 'Neueste'],
  ['Sua nota', 'Your rating', 'Votre note', 'Deine Bewertung'], ['Dê sua nota', 'Rate it', 'Notez-le', 'Bewerte ihn'],
  ['Ver mais', 'See more', 'Voir plus', 'Mehr anzeigen'], ['Ver menos', 'See less', 'Voir moins', 'Weniger anzeigen'],
  ['episódios · desde', 'episodes · since', 'épisodes · depuis', 'Folgen · seit'],
  ['Cerca de', 'About', 'Environ', 'Etwa'], ['por episódio', 'per episode', 'par épisode', 'pro Folge'],
  ['Você já ouviu', 'You have listened to', 'Vous avez écouté', 'Du hast gehört'],
  ['Nenhum dito guardado deste podcast ainda. No player, toque no marcador para guardar um trecho.', 'No saved sayings from this podcast yet. In the player, tap the bookmark to save a clip.', 'Aucun dit enregistré pour ce podcast. Dans le lecteur, touchez le marque-page.', 'Noch keine gespeicherten Momente von diesem Podcast. Tippe im Player auf das Lesezeichen.'],
  ['Buscar podcasts ou colar link RSS', 'Search podcasts or paste an RSS link', 'Rechercher des podcasts ou coller un lien RSS', 'Podcasts suchen oder RSS-Link einfügen'],
  ['Todas as categorias', 'All categories', 'Toutes les catégories', 'Alle Kategorien'], ['Limpar', 'Clear', 'Effacer', 'Löschen'],
  ['Resultados', 'Results', 'Résultats', 'Ergebnisse'], ['Nada encontrado.', 'Nothing found.', 'Rien trouvé.', 'Nichts gefunden.'],
  ['Buscando…', 'Searching…', 'Recherche…', 'Suche…'], ['Destaque', 'Featured', 'À la une', 'Empfohlen'],
  ['Em alta', 'Trending', 'Tendances', 'Im Trend'], ['Ver tudo', 'See all', 'Tout voir', 'Alle anzeigen'],
  ['Porque você gosta de', 'Because you like', 'Parce que vous aimez', 'Weil du magst'],
  ['Categorias', 'Categories', 'Catégories', 'Kategorien'], ['Indicados pelos criadores', 'Recommended by creators', 'Recommandés par les créateurs', 'Von Creatoren empfohlen'],
  ['indicado por', 'recommended by', 'recommandé par', 'empfohlen von'],
  ['O mundo está ouvindo', 'The world is listening', 'Le monde écoute', 'Die Welt hört zu'],
  ['Em alta em', 'Trending in', 'Tendances en', 'Im Trend in'], ['carregando ranking…', 'loading chart…', 'chargement du classement…', 'Rangliste lädt…'],
  ['Sobre os rankings por país que o app já busca. Toque num país para ver o que está em alta lá; nenhum dado novo sai do aparelho.', 'Built on the country charts the app already fetches. Tap a country to see what is trending there; no new data leaves your device.', 'Basé sur les classements par pays que l’app récupère déjà. Touchez un pays pour voir ses tendances ; aucune donnée nouvelle ne quitte l’appareil.', 'Auf den Länder-Ranglisten, die die App schon lädt. Tippe auf ein Land, um seine Trends zu sehen; keine neuen Daten verlassen das Gerät.'],
  ['Mapa de tendências por país', 'Trending map by country', 'Carte des tendances par pays', 'Trendkarte nach Land'],
  ['Não consegui carregar os destaques agora. Verifique a internet.', 'Could not load featured podcasts now. Check your connection.', 'Impossible de charger les recommandations. Vérifiez votre connexion.', 'Empfehlungen konnten nicht geladen werden. Prüfe deine Verbindung.'],
  ['Não consegui carregar o ranking agora. Verifique a internet.', 'Could not load the chart now. Check your connection.', 'Impossible de charger le classement. Vérifiez votre connexion.', 'Rangliste konnte nicht geladen werden. Prüfe deine Verbindung.'],
  ['Semana', 'Week', 'Semaine', 'Woche'], ['Mês', 'Month', 'Mois', 'Monat'], ['Ano', 'Year', 'Année', 'Jahr'], ['Tudo', 'All', 'Tout', 'Alles'],
  ['Ainda sem dados', 'No data yet', 'Pas encore de données', 'Noch keine Daten'],
  ['Ouça alguns episódios e suas estatísticas aparecem aqui.', 'Listen to a few episodes and your statistics will appear here.', 'Écoutez quelques épisodes et vos statistiques apparaîtront ici.', 'Höre ein paar Folgen, dann erscheinen deine Statistiken hier.'],
  ['Tempo ouvindo', 'Listening time', 'Temps d’écoute', 'Hörzeit'],
  ['que o período anterior', 'than the previous period', 'que la période précédente', 'als im vorigen Zeitraum'],
  ['Tempo economizado com a velocidade', 'Time saved with speed', 'Temps gagné avec la vitesse', 'Durch Geschwindigkeit gesparte Zeit'],
  ['Você ouviu', 'You listened to', 'Vous avez écouté', 'Du hast gehört'], ['de áudio em', 'of audio in', 'd’audio en', 'Audio in'],
  ['episódios concluídos', 'episodes finished', 'épisodes terminés', 'Folgen abgeschlossen'],
  ['episódios favoritos', 'favourite episodes', 'épisodes favoris', 'Lieblingsfolgen'],
  ['ditos guardados', 'saved sayings', 'dits enregistrés', 'gespeicherte Sprüche'],
  ['podcasts diferentes', 'different podcasts', 'podcasts différents', 'verschiedene Podcasts'],
  ['Sua semana', 'Your week', 'Votre semaine', 'Deine Woche'],
  ['revisão semanal, sem cobrança', 'weekly review, no pressure', 'bilan hebdomadaire, sans pression', 'Wochenrückblick, ohne Druck'],
  ['mais de', 'mostly', 'surtout', 'am meisten'], ['sobretudo', 'mainly', 'surtout', 'vor allem'],
  ['Para retomar, quando quiser', 'To resume, whenever you like', 'À reprendre, quand vous voulez', 'Zum Weitermachen, wann du willst'],
  ['Quando você ouve', 'When you listen', 'Quand vous écoutez', 'Wann du hörst'],
  ['dia × horário', 'day × time', 'jour × heure', 'Tag × Uhrzeit'],
  ['Seu horário forte:', 'Your peak time:', 'Votre moment fort :', 'Deine stärkste Zeit:'],
  ['O que você ouviu', 'What you listened to', 'Ce que vous avez écouté', 'Was du gehört hast'],
  ['De quem você ouviu', 'Who you listened to', 'Qui vous avez écouté', 'Wen du gehört hast'],
  ['Por categoria', 'By category', 'Par catégorie', 'Nach Kategorie'],
  ['Retrospectiva', 'Year in review', 'Rétrospective', 'Jahresrückblick'],
  ['Seu ano em podcasts', 'Your year in podcasts', 'Votre année en podcasts', 'Dein Jahr in Podcasts'],
  ['Conta e sincronização', 'Account and sync', 'Compte et synchronisation', 'Konto und Sync'],
  ['Sincronizar pelo GitHub', 'Sync with GitHub', 'Synchroniser avec GitHub', 'Mit GitHub synchronisieren'],
  ['Conectar', 'Connect', 'Connecter', 'Verbinden'], ['Desconectar', 'Disconnect', 'Déconnecter', 'Trennen'],
  ['Sincronizar', 'Sync', 'Synchroniser', 'Synchronisieren'], ['Sincronizando…', 'Syncing…', 'Synchronisation…', 'Synchronisiert…'],
  ['Reprodução', 'Playback', 'Lecture', 'Wiedergabe'], ['Velocidade padrão', 'Default speed', 'Vitesse par défaut', 'Standardgeschwindigkeit'],
  ['Cada podcast pode ter a sua', 'Each podcast can have its own', 'Chaque podcast peut avoir la sienne', 'Jeder Podcast kann seine eigene haben'],
  ['Voltar', 'Back', 'Retour', 'Zurück'], ['Avançar', 'Forward', 'Avancer', 'Vorwärts'],
  ['Reprodução contínua', 'Continuous playback', 'Lecture continue', 'Durchgehende Wiedergabe'],
  ['Toca o próximo da fila ao terminar', 'Plays the next in queue when one ends', 'Lit le suivant de la file à la fin', 'Spielt am Ende die nächste Folge der Warteschlange'],
  ['Voltar 5 s ao retomar', 'Rewind 5 s on resume', 'Reculer de 5 s à la reprise', 'Beim Fortsetzen 5 s zurück'],
  ['Depois de pausas maiores que 1 minuto', 'After pauses longer than 1 minute', 'Après des pauses de plus d’1 minute', 'Nach Pausen über 1 Minute'],
  ['Caixa de entrada e fila', 'Inbox and queue', 'Boîte de réception et file', 'Posteingang und Warteschlange'],
  ['Usar caixa de entrada', 'Use inbox', 'Utiliser la boîte de réception', 'Posteingang verwenden'],
  ['Desligado, os episódios novos vão direto para a fila', 'Off, new episodes go straight to the queue', 'Désactivé, les nouveaux épisodes vont directement dans la file', 'Aus, neue Folgen kommen direkt in die Warteschlange'],
  ['Arquivar da caixa de entrada', 'Archive from inbox', 'Archiver depuis la boîte de réception', 'Aus dem Posteingang archivieren'],
  ['Episódios esquecidos saem sozinhos', 'Forgotten episodes leave by themselves', 'Les épisodes oubliés partent tout seuls', 'Vergessene Folgen verschwinden von selbst'],
  ['Nunca', 'Never', 'Jamais', 'Nie'], ['Após 7 dias', 'After 7 days', 'Après 7 jours', 'Nach 7 Tagen'],
  ['Após 14 dias', 'After 14 days', 'Après 14 jours', 'Nach 14 Tagen'], ['Após 30 dias', 'After 30 days', 'Après 30 jours', 'Nach 30 Tagen'],
  ['Por podcast na caixa', 'Per podcast in inbox', 'Par podcast dans la boîte', 'Pro Podcast im Posteingang'],
  ['Quantos episódios de cada podcast aparecem antes de agrupar numa pilha', 'How many episodes from each podcast show before grouping into a stack', 'Combien d’épisodes de chaque podcast s’affichent avant regroupement', 'Wie viele Folgen jedes Podcasts vor dem Stapeln erscheinen'],
  ['Horário de dormir', 'Bedtime', 'Heure du coucher', 'Schlafenszeit'],
  ['Se estiver tocando, pausa ao chegar essa hora', 'If playing, pauses when this time arrives', 'Si ça joue, met en pause à cette heure', 'Pausiert zu dieser Zeit, wenn etwas läuft'],
  ['Apagar depois de ouvido', 'Delete after listening', 'Supprimer après écoute', 'Nach dem Hören löschen'],
  ['Manter por podcast', 'Keep per podcast', 'Garder par podcast', 'Pro Podcast behalten'],
  ['Downloads mais antigos são apagados', 'Older downloads are deleted', 'Les anciens téléchargements sont supprimés', 'Ältere Downloads werden gelöscht'],
  ['Todos', 'All', 'Tous', 'Alle'], ['Último', 'Latest', 'Dernier', 'Neueste'], ['Últimos 3', 'Latest 3', '3 derniers', 'Neueste 3'],
  ['Últimos 5', 'Latest 5', '5 derniers', 'Neueste 5'], ['Últimos 10', 'Latest 10', '10 derniers', 'Neueste 10'],
  ['Espaço usado', 'Space used', 'Espace utilisé', 'Genutzter Speicher'], ['Apagar todos', 'Delete all', 'Tout supprimer', 'Alle löschen'],
  ['Biblioteca e feeds', 'Library and feeds', 'Bibliothèque et flux', 'Bibliothek und Feeds'],
  ['Atualizar ao abrir', 'Refresh on open', 'Actualiser à l’ouverture', 'Beim Öffnen aktualisieren'],
  ['Atualizar agora', 'Refresh now', 'Actualiser maintenant', 'Jetzt aktualisieren'], ['Atualizar', 'Refresh', 'Actualiser', 'Aktualisieren'],
  ['Inscrições de outro app ou o XML (RSS) de um podcast', 'Subscriptions from another app or a podcast XML (RSS)', 'Abonnements d’une autre app ou le XML (RSS) d’un podcast', 'Abos aus einer anderen App oder das XML (RSS) eines Podcasts'],
  ['Importar', 'Import', 'Importer', 'Importieren'], ['Exportar OPML', 'Export OPML', 'Exporter OPML', 'OPML exportieren'],
  ['Backup das inscrições', 'Backup of subscriptions', 'Sauvegarde des abonnements', 'Sicherung der Abos'],
  ['Compartilhar minha lista', 'Share my list', 'Partager ma liste', 'Meine Liste teilen'],
  ['Um link com os feeds codificados nele, sem servidor no meio', 'A link with the feeds encoded in it, no server in between', 'Un lien avec les flux codés dedans, sans serveur', 'Ein Link mit den darin codierten Feeds, ohne Server dazwischen'],
  ['Copiar link', 'Copy link', 'Copier le lien', 'Link kopieren'],
  ['Países', 'Countries', 'Pays', 'Länder'],
  ['Os rankings e destaques que você quer ver no Descobrir', 'The charts and highlights you want in Discover', 'Les classements et recommandations dans Découvrir', 'Die Ranglisten und Empfehlungen in Entdecken'],
  ['País principal', 'Main country', 'Pays principal', 'Hauptland'],
  ['Usado nas buscas e aberto primeiro no Descobrir', 'Used in search and opened first in Discover', 'Utilisé dans la recherche et ouvert en premier dans Découvrir', 'Für die Suche und zuerst in Entdecken geöffnet'],
  ['Exportar ditos', 'Export sayings', 'Exporter les dits', 'Sprüche exportieren'],
  ['salvos · Markdown, pronto para o Obsidian', 'saved · Markdown, ready for Obsidian', 'enregistrés · Markdown, prêt pour Obsidian', 'gespeichert · Markdown, bereit für Obsidian'],
  ['Ouvir Brief', 'Play Brief', 'Écouter le Brief', 'Brief abspielen'],
  ['Seus ditos em sequência, como um episódio seu', 'Your moments in sequence, like an episode of your own', 'Vos moments à la suite, comme votre propre épisode', 'Deine Momente nacheinander, wie eine eigene Folge'],
  ['Ouvir', 'Play', 'Écouter', 'Abspielen'],
  ['Notícias relacionadas', 'Related news', 'Actualités liées', 'Verwandte Nachrichten'],
  ['Suas fontes RSS', 'Your RSS sources', 'Vos sources RSS', 'Deine RSS-Quellen'],
  ['Nenhuma fonte ainda. As notícias do player vêm só dos RSS que você escolher e são filtradas no aparelho.', 'No sources yet. Player news comes only from RSS feeds you choose and is filtered on your device.', 'Aucune source pour le moment. Les actualités du lecteur viennent seulement des RSS que vous choisissez, filtrées sur l’appareil.', 'Noch keine Quellen. Nachrichten im Player kommen nur aus RSS-Feeds, die du wählst, gefiltert auf dem Gerät.'],
  ['Adicionar RSS', 'Add RSS', 'Ajouter un RSS', 'RSS hinzufügen'], ['Remover', 'Remove', 'Retirer', 'Entfernen'],
  ['Aparência', 'Appearance', 'Apparence', 'Aussehen'], ['Cor de destaque', 'Accent colour', 'Couleur d’accent', 'Akzentfarbe'],
  ['Efeito de vidro', 'Glass effect', 'Effet de verre', 'Glas-Effekt'],
  ['Barra de abas e mini player translúcidos, flutuando sobre o conteúdo', 'Translucent tab bar and mini player, floating over content', 'Barre d’onglets et mini-lecteur translucides, flottant sur le contenu', 'Durchscheinende Tab-Leiste und Mini-Player über dem Inhalt'],
  ['Aba inicial', 'Start tab', 'Onglet de départ', 'Start-Tab'],
  ['Privacidade', 'Privacy', 'Confidentialité', 'Datenschutz'],
  ['Registrar estatísticas', 'Record statistics', 'Enregistrer les statistiques', 'Statistiken aufzeichnen'],
  ['Usadas pela aba Estatísticas e pelas sugestões', 'Used by the Statistics tab and suggestions', 'Utilisées par l’onglet Statistiques et les suggestions', 'Für den Statistik-Tab und Vorschläge'],
  ['Apagar estatísticas', 'Delete statistics', 'Supprimer les statistiques', 'Statistiken löschen'],
  ['Apagar todos os dados', 'Delete all data', 'Supprimer toutes les données', 'Alle Daten löschen'],
  ['Inscrições, fila, histórico e ajustes deste aparelho', 'Subscriptions, queue, history and settings on this device', 'Abonnements, file, historique et réglages de cet appareil', 'Abos, Warteschlange, Verlauf und Einstellungen dieses Geräts'],
  ['Apagar tudo', 'Delete everything', 'Tout supprimer', 'Alles löschen'], ['Apagar', 'Delete', 'Supprimer', 'Löschen'],
  ['Em breve', 'Coming soon', 'Bientôt', 'Demnächst'],
  ['Cortar silêncio e realçar voz', 'Trim silence and voice boost', 'Couper les silences et renforcer la voix', 'Stille kürzen und Stimme verstärken'],
  ['Estrutura preparada e desligada: precisa de processamento de áudio nativo no Android, ainda não funciona', 'Prepared and switched off: needs native Android audio processing, does not work yet', 'Préparé et désactivé : nécessite le traitement audio natif Android, ne fonctionne pas encore', 'Vorbereitet und ausgeschaltet: braucht native Android-Audioverarbeitung, funktioniert noch nicht'],
  ['Realçar voz (Voice Boost)', 'Voice Boost', 'Renforcer la voix (Voice Boost)', 'Stimme verstärken (Voice Boost)'],
  ['Preparado e desligado, pelo mesmo motivo', 'Prepared and switched off, for the same reason', 'Préparé et désactivé, pour la même raison', 'Vorbereitet und ausgeschaltet, aus demselben Grund'],
  ['Passos e calorias enquanto ouve', 'Steps and calories while listening', 'Pas et calories pendant l’écoute', 'Schritte und Kalorien beim Hören'],
  ['Estrutura preparada e desligada: precisa da permissão do Health Connect no Android, ainda não lê dados de saúde', 'Prepared and switched off: needs Health Connect permission on Android, does not read health data yet', 'Préparé et désactivé : nécessite l’autorisation Health Connect sur Android, ne lit pas encore les données de santé', 'Vorbereitet und ausgeschaltet: braucht Health-Connect-Berechtigung auf Android, liest noch keine Gesundheitsdaten'],
  ['Transcrição gerada no aparelho', 'On-device generated transcript', 'Transcription générée sur l’appareil', 'Auf dem Gerät erzeugtes Transkript'],
  ['Por enquanto, só quando o podcast publica a transcrição; resumo e capítulos já são gerados aqui a partir dela', 'For now, only when the podcast publishes a transcript; summary and chapters are already generated here from it', 'Pour le moment, seulement quand le podcast publie la transcription ; résumé et chapitres sont déjà générés ici à partir d’elle', 'Vorerst nur, wenn der Podcast ein Transkript veröffentlicht; Zusammenfassung und Kapitel werden hier schon daraus erzeugt'],
  ['novidades e downloads', 'news and downloads', 'nouveautés et téléchargements', 'Neuigkeiten und Downloads'],
  ['Tocando de', 'Playing from', 'Lecture depuis', 'Wiedergabe von'], ['sua fila', 'your queue', 'votre file', 'deine Warteschlange'],
  ['a seguir', 'up next', 'à suivre', 'als Nächstes'], ['Capítulo', 'Chapter', 'Chapitre', 'Kapitel'],
  ['Salvar este dito', 'Save this saying', 'Enregistrer ce dit', 'Diesen Spruch speichern'],
  ['Velocidade', 'Speed', 'Vitesse', 'Geschwindigkeit'], ['Timer de sono', 'Sleep timer', 'Minuteur de sommeil', 'Sleep-Timer'],
  ['Capítulo anterior', 'Previous chapter', 'Chapitre précédent', 'Vorheriges Kapitel'],
  ['Próximo capítulo', 'Next chapter', 'Chapitre suivant', 'Nächstes Kapitel'],
  ['Baixado', 'Downloaded', 'Téléchargé', 'Heruntergeladen'], ['Baixar', 'Download', 'Télécharger', 'Herunterladen'],
  ['Resumo local, gerado no aparelho a partir da descrição', 'Local summary, generated on your device from the description', 'Résumé local, généré sur l’appareil à partir de la description', 'Lokale Zusammenfassung, auf dem Gerät aus der Beschreibung erzeugt'],
  ['e da transcrição publicada', 'and the published transcript', 'et de la transcription publiée', 'und dem veröffentlichten Transkript'],
  ['Nenhum áudio ou texto sai daqui.', 'No audio or text leaves here.', 'Aucun audio ni texte ne sort d’ici.', 'Kein Audio oder Text verlässt das Gerät.'],
  ['Favoritar', 'Favourite', 'Ajouter aux favoris', 'Favorisieren'], ['Favorito', 'Favourite', 'Favori', 'Favorit'],
  ['Arquivar episódio', 'Archive episode', 'Archiver l’épisode', 'Folge archivieren'], ['Desarquivar', 'Unarchive', 'Désarchiver', 'Archivierung aufheben'],
  ['Capítulos gerados no aparelho a partir da transcrição publicada.', 'Chapters generated on your device from the published transcript.', 'Chapitres générés sur l’appareil à partir de la transcription publiée.', 'Kapitel auf dem Gerät aus dem veröffentlichten Transkript erzeugt.'],
  ['Este episódio não tem capítulos.', 'This episode has no chapters.', 'Cet épisode n’a pas de chapitres.', 'Diese Folge hat keine Kapitel.'],
  ['Sem transcrição publicada, não dá para gerar capítulos no aparelho.', 'Without a published transcript, chapters cannot be generated on device.', 'Sans transcription publiée, impossible de générer des chapitres sur l’appareil.', 'Ohne veröffentlichtes Transkript können keine Kapitel auf dem Gerät erzeugt werden.'],
  ['Carregando…', 'Loading…', 'Chargement…', 'Lädt…'],
  ['Este podcast não publica transcrição.', 'This podcast does not publish a transcript.', 'Ce podcast ne publie pas de transcription.', 'Dieser Podcast veröffentlicht kein Transkript.'],
  ['Mostrar o que vem depois', 'Show what comes next', 'Afficher la suite', 'Zeigen, was kommt'],
  ['Toque no marcador ao lado do título para salvar o trecho que está tocando. Depois, edite título, nota, coleção e o início e fim do clip.', 'Tap the bookmark beside the title to save the part playing now. Then edit its title, note, collection and clip start and end.', 'Touchez le marque-page à côté du titre pour garder le passage en cours. Modifiez ensuite titre, note, collection et début/fin du clip.', 'Tippe auf das Lesezeichen neben dem Titel, um die laufende Stelle zu speichern. Bearbeite danach Titel, Notiz, Sammlung und Clip-Anfang/-Ende.'],
  ['Nenhuma fonte de notícias cadastrada. Em Ajustes, adicione os RSS dos jornais que você escolher; as notícias relacionadas são filtradas aqui no aparelho, sem mandar o tema do episódio para buscador nenhum.', 'No news sources yet. In Settings, add RSS feeds from newspapers you choose; related news is filtered here on your device, without sending the episode topic to any search engine.', 'Aucune source d’actualités. Dans Réglages, ajoutez les RSS des journaux de votre choix ; les actualités liées sont filtrées sur l’appareil, sans envoyer le sujet à un moteur de recherche.', 'Noch keine Nachrichtenquellen. Füge in den Einstellungen RSS-Feeds deiner Zeitungen hinzu; verwandte Nachrichten werden auf dem Gerät gefiltert, ohne das Folgenthema an eine Suchmaschine zu senden.'],
  ['Abrir Ajustes', 'Open Settings', 'Ouvrir les réglages', 'Einstellungen öffnen'],
  ['Carregando suas fontes…', 'Loading your sources…', 'Chargement de vos sources…', 'Quellen laden…'],
  ['Nada relacionado nas suas fontes agora.', 'Nothing related in your sources right now.', 'Rien de lié dans vos sources pour le moment.', 'Gerade nichts Verwandtes in deinen Quellen.'],
  ['Sem descrição.', 'No description.', 'Sans description.', 'Keine Beschreibung.'],
  ['Abrir página do episódio', 'Open episode page', 'Ouvrir la page de l’épisode', 'Folgenseite öffnen'],
  ['Nada tocando agora.', 'Nothing playing now.', 'Rien en lecture.', 'Gerade läuft nichts.'],
  ['Tocar', 'Play', 'Lire', 'Abspielen'], ['Continuar de', 'Continue from', 'Continuer à', 'Weiter ab'],
  ['Tirar da fila', 'Remove from queue', 'Retirer de la file', 'Aus Warteschlange entfernen'],
  ['Tocar a seguir', 'Play next', 'Lire ensuite', 'Als Nächstes spielen'],
  ['Adicionar ao fim da fila', 'Add to end of queue', 'Ajouter en fin de file', 'Ans Ende der Warteschlange'],
  ['Apagar download', 'Delete download', 'Supprimer le téléchargement', 'Download löschen'],
  ['Tirar dos favoritos', 'Remove from favourites', 'Retirer des favoris', 'Aus Favoriten entfernen'],
  ['Favoritar episódio', 'Favourite episode', 'Épisode favori', 'Folge favorisieren'],
  ['Mover para o fim da fila', 'Move to end of queue', 'Déplacer en fin de file', 'Ans Ende der Warteschlange'],
  ['Arquivar', 'Archive', 'Archiver', 'Archivieren'],
  ['Marcar como não ouvido', 'Mark as unplayed', 'Marquer comme non écouté', 'Als nicht gehört markieren'],
  ['Marcar como ouvido', 'Mark as played', 'Marquer comme écouté', 'Als gehört markieren'],
  ['Ver o podcast', 'View podcast', 'Voir le podcast', 'Podcast ansehen'],
  ['Resumo local', 'Local summary', 'Résumé local', 'Lokale Zusammenfassung'],
  ['Gerado no aparelho, da descrição', 'Generated on your device, from the description', 'Généré sur l’appareil, à partir de la description', 'Auf dem Gerät erzeugt, aus der Beschreibung'],
  ['e da transcrição publicada. Nada sai daqui.', 'and the published transcript. Nothing leaves here.', 'et de la transcription publiée. Rien ne sort d’ici.', 'und dem veröffentlichten Transkript. Nichts verlässt das Gerät.'],
  ['Trecho da transcrição', 'Transcript excerpt', 'Extrait de la transcription', 'Transkript-Auszug'],
  ['Toque numa linha para ouvir dali. O que está adiante fica borrado até você chegar lá.', 'Tap a line to listen from there. What lies ahead stays blurred until you reach it.', 'Touchez une ligne pour écouter à partir de là. La suite reste floue jusqu’à ce que vous y arriviez.', 'Tippe auf eine Zeile, um ab dort zu hören. Was vor dir liegt, bleibt unscharf, bis du dort bist.'],
  ['Editar dito', 'Edit saying', 'Modifier le dit', 'Spruch bearbeiten'],
  ['Título do dito', 'Saying title', 'Titre du dit', 'Titel des Spruchs'],
  ['Sua nota sobre este trecho', 'Your note about this clip', 'Votre note sur cet extrait', 'Deine Notiz zu diesem Ausschnitt'],
  ['Coleção (ex.: Ideias, Trabalho)', 'Collection (e.g. Ideas, Work)', 'Collection (ex. : Idées, Travail)', 'Sammlung (z. B. Ideen, Arbeit)'],
  ['Início do clip (s)', 'Clip start (s)', 'Début du clip (s)', 'Clip-Anfang (s)'],
  ['Fim do clip (s)', 'Clip end (s)', 'Fin du clip (s)', 'Clip-Ende (s)'],
  ['Salvar', 'Save', 'Enregistrer', 'Speichern'], ['Ouvir clip', 'Play clip', 'Écouter le clip', 'Clip abspielen'],
  ['Cancelar', 'Cancel', 'Annuler', 'Abbrechen'], ['Fechar', 'Close', 'Fermer', 'Schließen'],
  ['Lista compartilhada', 'Shared list', 'Liste partagée', 'Geteilte Liste'],
  ['neste link', 'in this link', 'dans ce lien', 'in diesem Link'], ['novo para você', 'new to you', 'nouveau pour vous', 'neu für dich'],
  ['novos para você', 'new to you', 'nouveaux pour vous', 'neu für dich'],
  ['Seguir os', 'Follow the', 'Suivre les', 'Folge den'], ['novos', 'new ones', 'nouveaux', 'neuen'],
  ['você já segue', 'you already follow', 'vous suivez déjà', 'folgst du schon'],
  ['Este link de lista não tem podcasts válidos.', 'This list link has no valid podcasts.', 'Ce lien de liste n’a aucun podcast valide.', 'Dieser Listenlink hat keine gültigen Podcasts.'],
  ['Fonte de notícias', 'News source', 'Source d’actualités', 'Nachrichtenquelle'],
  ['Cole o endereço RSS do jornal ou site que você escolher. As notícias relacionadas são filtradas no aparelho; o tema do episódio não é enviado para buscador nenhum.', 'Paste the RSS address of a newspaper or site you choose. Related news is filtered on your device; the episode topic is not sent to any search engine.', 'Collez l’adresse RSS du journal ou site de votre choix. Les actualités liées sont filtrées sur l’appareil ; le sujet n’est envoyé à aucun moteur de recherche.', 'Füge die RSS-Adresse einer Zeitung oder Seite deiner Wahl ein. Verwandte Nachrichten werden auf dem Gerät gefiltert; das Folgenthema geht an keine Suchmaschine.'],
  ['Adicionar', 'Add', 'Ajouter', 'Hinzufügen'],
  ['Timer de sono', 'Sleep timer', 'Minuteur de sommeil', 'Sleep-Timer'], ['Fim do episódio', 'End of episode', 'Fin de l’épisode', 'Ende der Folge'],
  ['Desligar', 'Turn off', 'Désactiver', 'Ausschalten'],
  ['Adicionar por link', 'Add by link', 'Ajouter par lien', 'Per Link hinzufügen'],
  ['Cole o endereço RSS do podcast.', 'Paste the podcast RSS address.', 'Collez l’adresse RSS du podcast.', 'Füge die RSS-Adresse des Podcasts ein.'],
  ['Abrir', 'Open', 'Ouvrir', 'Öffnen'],
  ['Nova playlist inteligente', 'New smart playlist', 'Nouvelle playlist intelligente', 'Neue intelligente Playlist'],
  ['Editar playlist inteligente', 'Edit smart playlist', 'Modifier la playlist intelligente', 'Intelligente Playlist bearbeiten'],
  ['Nome', 'Name', 'Nom', 'Name'], ['Duração máxima', 'Maximum duration', 'Durée maximale', 'Maximale Dauer'],
  ['Qualquer', 'Any', 'Toutes', 'Beliebig'], ['Publicados nos últimos', 'Published in the last', 'Publiés ces derniers', 'Veröffentlicht in den letzten'],
  ['Qualquer data', 'Any date', 'Toute date', 'Beliebiges Datum'], ['Todas', 'All', 'Toutes', 'Alle'],
  ['Só não ouvidos', 'Unplayed only', 'Non écoutés seulement', 'Nur nicht gehörte'],
  ['Só começados', 'Started only', 'Commencés seulement', 'Nur begonnene'],
  ['Só baixados', 'Downloaded only', 'Téléchargés seulement', 'Nur heruntergeladene'],
  ['Tocar tudo', 'Play all', 'Tout lire', 'Alles abspielen'], ['Editar regra', 'Edit rule', 'Modifier la règle', 'Regel bearbeiten'],
  ['janeiro', 'January', 'janvier', 'Januar'], ['fevereiro', 'February', 'février', 'Februar'],
  ['março', 'March', 'mars', 'März'], ['abril', 'April', 'avril', 'April'], ['maio', 'May', 'mai', 'Mai'],
  ['junho', 'June', 'juin', 'Juni'], ['julho', 'July', 'juillet', 'Juli'], ['agosto', 'August', 'août', 'August'],
  ['setembro', 'September', 'septembre', 'September'], ['outubro', 'October', 'octobre', 'Oktober'],
  ['novembro', 'November', 'novembre', 'November'], ['dezembro', 'December', 'décembre', 'Dezember'],
  ['Domingo', 'Sunday', 'Dimanche', 'Sonntag'], ['Segunda', 'Monday', 'Lundi', 'Montag'],
  ['Terça', 'Tuesday', 'Mardi', 'Dienstag'], ['Quarta', 'Wednesday', 'Mercredi', 'Mittwoch'],
  ['Quinta', 'Thursday', 'Jeudi', 'Donnerstag'], ['Sexta', 'Friday', 'Vendredi', 'Freitag'],
  ['Sábado', 'Saturday', 'Samedi', 'Samstag'], ['Hoje', 'Today', 'Aujourd’hui', 'Heute'],
  ['Ontem', 'Yesterday', 'Hier', 'Gestern'], ['ouvido', 'played', 'écouté', 'gehört'],
  ['Tecnologia', 'Technology', 'Technologie', 'Technologie'], ['Ciência', 'Science', 'Science', 'Wissenschaft'],
  ['História', 'History', 'Histoire', 'Geschichte'], ['Negócios', 'Business', 'Affaires', 'Wirtschaft'],
  ['Educação', 'Education', 'Éducation', 'Bildung'], ['Comédia', 'Comedy', 'Comédie', 'Comedy'],
  ['Notícias', 'News', 'Actualités', 'Nachrichten'], ['Sociedade e cultura', 'Society & Culture', 'Société et culture', 'Gesellschaft und Kultur'],
  ['Esportes', 'Sports', 'Sports', 'Sport'], ['Saúde e bem-estar', 'Health & Fitness', 'Santé et bien-être', 'Gesundheit und Fitness'],
  ['Ficção', 'Fiction', 'Fiction', 'Fiktion'], ['Música', 'Music', 'Musique', 'Musik'],
  ['Dito salvo', 'Saying saved', 'Dit enregistré', 'Spruch gespeichert'],
  ['Dito atualizado', 'Saying updated', 'Dit mis à jour', 'Spruch aktualisiert'],
  ['Dito apagado', 'Saying deleted', 'Dit supprimé', 'Spruch gelöscht'],
  ['Adicionado à fila', 'Added to queue', 'Ajouté à la file', 'Zur Warteschlange hinzugefügt'],
  ['Toca a seguir', 'Plays next', 'Lira ensuite', 'Spielt als Nächstes'],
  ['Caixa de entrada arquivada', 'Inbox archived', 'Boîte de réception archivée', 'Posteingang archiviert'],
  ['Favoritado', 'Favourited', 'Ajouté aux favoris', 'Favorisiert'],
  ['Tirado dos favoritos', 'Removed from favourites', 'Retiré des favoris', 'Aus Favoriten entfernt'],
  ['Arquivado, sem perder download nem fila', 'Archived, keeping download and queue', 'Archivé, sans perdre téléchargement ni file', 'Archiviert, Download und Warteschlange bleiben'],
  ['Foi para o fim da fila', 'Moved to the end of the queue', 'Déplacé en fin de file', 'Ans Ende der Warteschlange verschoben'],
  ['Link da lista copiado', 'List link copied', 'Lien de la liste copié', 'Listenlink kopiert'],
  ['Fonte adicionada', 'Source added', 'Source ajoutée', 'Quelle hinzugefügt'],
  ['Timer de sono ligado', 'Sleep timer on', 'Minuteur de sommeil activé', 'Sleep-Timer an'],
  ['Timer desligado', 'Timer off', 'Minuteur désactivé', 'Timer aus'],
  ['Timer de sono: boa noite', 'Sleep timer: good night', 'Minuteur de sommeil : bonne nuit', 'Sleep-Timer: gute Nacht'],
  ['Horário de dormir: boa noite', 'Bedtime: good night', 'Heure du coucher : bonne nuit', 'Schlafenszeit: gute Nacht'],
  ['Brief terminou', 'Brief finished', 'Brief terminé', 'Brief beendet'],
  ['Atualizando feeds…', 'Refreshing feeds…', 'Actualisation des flux…', 'Feeds werden aktualisiert…'],
  ['Tudo em dia', 'All caught up', 'Tout est à jour', 'Alles erledigt'],
  ['Baixando…', 'Downloading…', 'Téléchargement…', 'Wird heruntergeladen…'],
  ['Episódio baixado', 'Episode downloaded', 'Épisode téléchargé', 'Folge heruntergeladen'],
  ['Download apagado', 'Download deleted', 'Téléchargement supprimé', 'Download gelöscht'],
  ['Downloads apagados', 'Downloads deleted', 'Téléchargements supprimés', 'Downloads gelöscht'],
  ['Estatísticas apagadas', 'Statistics deleted', 'Statistiques supprimées', 'Statistiken gelöscht'],
  ['Sincronizado', 'Synced', 'Synchronisé', 'Synchronisiert'],
  ['Sem sincronização', 'No sync', 'Sans synchronisation', 'Keine Synchronisierung']
];
const PHRASE_MAP = {};
for (const row of PHRASES) PHRASE_MAP[row[0]] = row;
const PHRASE_KEYS = Object.keys(PHRASE_MAP).sort((a, b) => b.length - a.length);
function trText(s) {
  const lang = langOf();
  if (lang === 'pt-BR' || !s || !/[A-Za-zÀ-ÿ]/.test(s)) return s;
  const idx = LANG_IDX[lang];
  const trimmed = s.trim();
  if (PHRASE_MAP[trimmed]) return s.replace(trimmed, PHRASE_MAP[trimmed][idx]);
  let out = s;
  for (const k of PHRASE_KEYS) {
    if (k.length < 4) continue;
    if (out.includes(k)) out = out.split(k).join(PHRASE_MAP[k][idx]);
  }
  return out;
}
const TR_SKIP = '.user-text,.pv-title,.sh-title,.sh-desc,.sheet-desc,.cue,.chap,.news-row .t,.feat-s,.feat-t,.bt,.hero-open .clamp2,.pv-show,script,style,textarea';
function trNode(root) {
  if (!root || langOf() === 'pt-BR') return;
  document.documentElement.lang = langOf();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const el = n.parentElement;
    if (!el || el.closest(TR_SKIP) || el.closest('[data-notr]')) continue;
    if (el.closest('.ep') && (el.classList.contains('t'))) continue;
    const v = trText(n.nodeValue);
    if (v !== n.nodeValue) n.nodeValue = v;
  }
  root.querySelectorAll && root.querySelectorAll('[placeholder],[aria-label],[title]').forEach(el => {
    if (el.closest('[data-notr]')) return;
    ['placeholder', 'aria-label', 'title'].forEach(a => {
      const v = el.getAttribute(a);
      if (v) { const nv = trText(v); if (nv !== v) el.setAttribute(a, nv); }
    });
  });
}

// ---------------------------------------------------------------- navegação
let view = 'home', arg = null;
const TABS = [['home', 'Cortina'], ['lib', 'Vozes'], ['disc', 'Descobrir'], ['ditos', 'Ditos'], ['stats', 'Estatísticas'], ['set', 'Ajustes']];
function go(v, a, replace) {
  const h = '#/' + v + (a != null ? '/' + encodeURIComponent(a) : '');
  if (replace) history.replaceState(null, '', h); else if (location.hash !== h) history.pushState(null, '', h);
  setRoute();
}
function goAnim(v, a, fromEl) {
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduce) { go(v, a); return; }
  // O player cresce a partir do lugar tocado (mini player, cartão, botão) e volta para o mini player ao fechar
  const opening = v === 'player';
  if (opening) setOrigin(originEl(fromEl));
  document.documentElement.classList.add(opening ? 'vt-up' : 'vt-down');
  try {
    const t = document.startViewTransition(() => { go(v, a); if (!opening) setOrigin($('#bar')); return coverReady(); });
    t.ready.catch(() => { });
    t.finished.catch(() => { }).finally(() => { document.documentElement.classList.remove('vt-up', 'vt-down'); });
  } catch (e) {
    document.documentElement.classList.remove('vt-up', 'vt-down');
    go(v, a);
  }
}
function originEl(el) { return el && (el.closest('#bar') || el.closest('.hero') || el.closest('.ep') || el) || $('#bar'); }
function setOrigin(el) {
  const r = el && el.getBoundingClientRect(), W = innerWidth, H = innerHeight, st = document.documentElement.style;
  const ok = r && r.width > 0 && r.height > 0;
  const box = ok ? r : { top: H - 150, left: 12, right: W - 12, bottom: H - 86 };
  st.setProperty('--ft', Math.max(0, box.top) + 'px'); st.setProperty('--fl', Math.max(0, box.left) + 'px');
  st.setProperty('--fr', Math.max(0, W - box.right) + 'px'); st.setProperty('--fb', Math.max(0, H - box.bottom) + 'px');
  st.setProperty('--fy', Math.round((box.top + box.bottom) / 2 - H / 2) + 'px');
}
function coverReady() {
  const im = document.querySelector('#pvart img'); if (!im) return Promise.resolve();
  const done = () => im.classList.add('in');
  if (im.complete && im.naturalWidth) { done(); return Promise.resolve(); }
  return Promise.race([(im.decode ? im.decode() : new Promise(r => im.addEventListener('load', r, { once: true }))).then(done, () => { }), new Promise(r => setTimeout(r, 180))]);
}
function vt(kind, fn) {
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduce) { fn(); return; }
  document.documentElement.classList.add(kind);
  try {
    const t = document.startViewTransition(fn);
    t.ready.catch(() => { });
    t.finished.catch(() => { }).finally(() => document.documentElement.classList.remove(kind));
  } catch (e) {
    document.documentElement.classList.remove(kind);
    fn();
  }
}
function popTo(kind) { // volta no histórico com animação (com timeout de segurança para nunca travar)
  vt(kind, () => new Promise(res => {
    let done = false;
    const finishPop = () => { if (done) return; done = true; clearTimeout(timer); if (kind === 'vt-down') setOrigin($('#bar')); res(); };
    const onPop = () => setTimeout(finishPop, 0);
    window.addEventListener('popstate', onPop, { once: true });
    const timer = setTimeout(() => { window.removeEventListener('popstate', onPop); go('home', null, true); finishPop(); }, 400);
    history.back();
  }));
}
function setRoute() {
  const m = location.hash.match(/^#\/([a-z]+)(?:\/(.*))?$/);
  const ROUTES = ['home','lib','disc','ditos','stats','set','show','smart','chart','lista','player'];
  const nv = m && ROUTES.includes(m[1]) ? m[1] : (!m && TABS.some(([k]) => k === db.set.tab) ? db.set.tab : 'home');
  let na = null;
  if (m && m[2] != null) { try { na = decodeURIComponent(m[2]); } catch (e) { na = m[2]; } }
  const changed = nv !== view || na !== arg; if (changed) { showMore = 40; if (view === 'show' || nv === 'show') { showTab = 'eps'; showQ = ''; showDesc = false; showSort = 'new'; } } view = nv; arg = na; render(); if (changed) { $('#main').scrollTop = 0; mainY = 0; }
  if (view === 'disc') discLoad();
}
window.addEventListener('popstate', setRoute);
const activeTab = () => view === 'chart' ? 'disc' : view === 'show' || view === 'smart' || view === 'folder' || view === 'lista' ? 'lib' : view === 'player' ? null : view;

// Liquid Glass aprovado, valores exatos do exemplo; só destinos e select adaptados
const liquidBar = $('#tabbar');
const liquidChromium = navigator.userAgent.includes('Chrome');
let liquidCurrent = 0, liquidDown = false, liquidX = 0, liquidV = 0, liquidGoal = 0, liquidLift = 0, liquidLast = 0, liquidRaf = 0, liquidInit = false, liquidMapW = 0, liquidSuppressClick = 0;
const liquidSize = () => liquidBar.clientWidth / TABS.length;
const liquidEnabled = () => document.body.classList.contains('glass-on') && !WIDE.matches && liquidBar.clientWidth > 0 && !!liquidBar.querySelector('.pill');
function liquidMakeMap() {
  const pill = liquidBar.querySelector('.pill'); if (!pill) return;
  const w = Math.round(liquidSize() - 8), h = 56, r = h / 2;
  pill.style.width = w + 'px';
  if (w === liquidMapW) return; liquidMapW = w;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d'), img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let px = 0; px < w; px++) {
    const dx = px + .5 - Math.min(Math.max(px + .5, r), w - r);
    const dy = y + .5 - r, d = Math.hypot(dx, dy) || 1;
    const k = Math.max(0, 1 - Math.max(0, r - d) / 18) ** 2;
    img.data.set([128 - dx / d * k * 127, 128 - dy / d * k * 127, 128, 255], (y * w + px) * 4);
  }
  ctx.putImageData(img, 0, 0);
  const map = document.getElementById('mapa');
  map.setAttribute('href', c.toDataURL());
  map.setAttribute('width', w);
  map.setAttribute('height', h);
}
function liquidDraw(s) {
  const pill = liquidBar.querySelector('.pill'), accent = liquidBar.querySelector('.accent');
  if (!pill || !accent) return;
  const w = liquidSize() - 8;
  const sx = 1 + liquidLift * .18 + s, sy = 1 + liquidLift * .3 - s / 2;
  pill.style.transform = `translateX(${liquidX + 4}px) scale(${sx}, ${sy})`;
  const left = liquidX + 4 - w * (sx - 1) / 2, right = liquidBar.clientWidth - left - w * sx;
  const top = 4 - 56 * (sy - 1) / 2;
  accent.style.clipPath = `inset(${top}px ${right}px ${top}px ${left}px round 99px)`;
}
function liquidFrame(t) {
  const pill = liquidBar.querySelector('.pill'); if (!pill) { liquidRaf = 0; return; }
  const dt = Math.min((t - liquidLast) / 1000 || .016, .032); liquidLast = t;
  liquidV += (320 * (liquidGoal - liquidX) - 27 * liquidV) * dt;
  liquidX += liquidV * dt;
  const travelling = Math.abs(liquidGoal - liquidX) > 3 || Math.abs(liquidV) > 30;
  const target = liquidDown || travelling ? 1 : 0;
  liquidLift += (target - liquidLift) * .2;
  pill.classList.toggle('lens', target === 1);
  const filter = target && liquidChromium ? 'url(#lente)' : 'none';
  if (pill.style.backdropFilter !== filter) pill.style.backdropFilter = filter;
  liquidDraw(Math.min(Math.abs(liquidV) / 4000, .22));
  const moving = travelling || Math.abs(target - liquidLift) > .01 || Math.abs(liquidGoal - liquidX) > .2;
  if (!moving) { liquidX = liquidGoal; liquidV = 0; liquidLift = target; liquidDraw(0); }
  liquidRaf = moving ? requestAnimationFrame(liquidFrame) : 0;
}
function liquidKick() { if (!liquidRaf) { liquidLast = performance.now(); liquidRaf = requestAnimationFrame(liquidFrame); } }
const liquidAt = e => Math.max(0, Math.min(liquidBar.clientWidth - liquidSize(), e.clientX - liquidBar.getBoundingClientRect().left - liquidSize() / 2));
function liquidSelect(n, navigate) {
  liquidCurrent = n; liquidGoal = n * liquidSize();
  [...liquidBar.querySelectorAll(':scope > button.tb')].forEach((b, i) => b.setAttribute('aria-current', i === n ? 'page' : 'false'));
  liquidKick();
  if (navigate) go(TABS[n][0]);
}
function liquidSync(at) {
  const idx0 = TABS.findIndex(([k]) => k === at); if (idx0 >= 0 && !liquidDown) liquidCurrent = idx0;
  if (!liquidEnabled()) { liquidInit = false; return; }
  liquidMakeMap();
  const idx = TABS.findIndex(([k]) => k === at);
  if (idx >= 0 && !liquidDown) {
    liquidCurrent = idx;
    if (!liquidInit) { liquidX = liquidGoal = idx * liquidSize(); liquidInit = true; liquidDraw(0); }
    else liquidGoal = idx * liquidSize();
  }
  liquidKick();
}
liquidBar.addEventListener('pointerdown', e => { if (!liquidEnabled() || (e.pointerType === 'mouse' && e.button !== 0) || liquidDown) return; liquidDown = true; liquidBar.setPointerCapture(e.pointerId); liquidGoal = liquidAt(e); liquidKick(); });
liquidBar.addEventListener('pointermove', e => { if (liquidDown) { liquidGoal = liquidAt(e); liquidKick(); } });
liquidBar.addEventListener('pointerup', e => { if (!liquidDown) return; liquidDown = false; liquidSuppressClick = Date.now() + 500; liquidSelect(Math.round(liquidAt(e) / liquidSize()), true); });
liquidBar.addEventListener('pointercancel', () => { if (!liquidDown) return; liquidDown = false; liquidSuppressClick = Date.now() + 500; liquidSelect(liquidCurrent, false); });
liquidBar.addEventListener('click', e => {
  if (!liquidEnabled()) return;
  const b = e.target.closest(':scope > button.tb'); if (!b) return;
  if (!e.detail) { e.preventDefault(); e.stopPropagation(); liquidSelect([...liquidBar.querySelectorAll(':scope > button.tb')].indexOf(b), true); }
  else if (Date.now() < liquidSuppressClick) { e.preventDefault(); e.stopPropagation(); }
}, true);
addEventListener('resize', () => { if (!liquidEnabled()) return; liquidMapW = 0; liquidMakeMap(); liquidX = liquidGoal = liquidCurrent * liquidSize(); liquidDraw(0); });

// ---------------------------------------------------------------- componentes
// Capas no tamanho em que aparecem: 3 faixas para maximizar reuso de cache;
// mzstatic já entrega JPEG pequeno direto da CDN (HTTP/3 nativo do WebView); feeds RSS passam pelo protocolo thumb:
const DPR = Math.min(window.devicePixelRatio || 2, 2.5);
const TB = [160, 320, 640];
const HAS_THUMB = !!(T && T.core && T.core.convertFileSrc);
const MZ_RE = /\/(\d+)x(\d+)(bb|cc|sr)?\.(jpg|jpeg|png|webp)(\?.*)?$/i;
function thumbPx(cssPx) { const want = (cssPx || 96) * DPR; return TB.find(b => b >= want) || 640; }
function mzResize(url, px) { return url.replace(MZ_RE, (m, w) => +w > px ? '/' + px + 'x' + px + 'bb.jpg' : m); }
function thumbUrl(url, px) {
  if (!url || !/^https?:/i.test(url)) return url || '';
  const u = mzResize(url, px);
  return HAS_THUMB ? T.core.convertFileSrc(u, 'thumb') + '?s=' + px : u;
}
function th(url, cssPx) {
  if (!url || !/^https?:/i.test(url)) return url || '';
  const px = thumbPx(cssPx);
  const u = mzResize(url, px);
  if (/^https?:\/\/[^/]*mzstatic\.com\//i.test(u) && MZ_RE.test(u)) return u;
  return HAS_THUMB ? T.core.convertFileSrc(u, 'thumb') + '?s=' + px : u;
}
const PH = '<svg class="ph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M12 3.5a5 5 0 0 0-5 5v3a5 5 0 0 0 10 0v-3a5 5 0 0 0-5-5z"/><path d="M4.5 11.5a7.5 7.5 0 0 0 15 0M12 19v2"/></svg>';
const BAD_IMG = new Map();
window.__badImg = el => { if (!el) return; const s = el.getAttribute('src'); if (s) BAD_IMG.set(s, Date.now()); el.remove(); };
const isBadImg = src => { const t = BAD_IMG.get(src); if (!t) return false; if (Date.now() - t > 15000) { BAD_IMG.delete(src); return false; } return true; };
function cov(img, title, size, rad, fs) {
  const px = /px$/.test(size) ? parseFloat(size) : (fs || 16) * 9;
  const src = img ? th(img, px) : '';
  return `<span class="cov" style="width:${size};height:${size};${rad ? 'border-radius:' + rad + ';' : ''}">${PH}${src && !isBadImg(src) ? `<img src="${esc(src)}" decoding="async" alt="" onload="this.classList.add('in')" onerror="window.__badImg(this)">` : ''}</span>`;
}
const epImg = e => e.img || (sub(e.feed) || PREV[e.feed] || {}).image || '';
const feedTitle = url => (sub(url) || PREV[url] || {}).title || '';
function epRow(id, opts = {}) {
  const e = ep(id); if (!e) return '';
  const pr = db.prog[id]; const pct = pr && pr.dur && !pr.done ? Math.min(100, Math.max(0, pr.pos / pr.dur * 100)) : 0;
  const metaHead = opts.showFeed !== false ? feedTitle(e.feed) : fmtDate(e.date);
  const metaTail = [fmtD(e.dur), isDone(id) ? 'ouvido' : ''].filter(Boolean).join(' · ');
  return `<div class="ep" data-key="${opts.key || id}">
    ${opts.handle || ''}
    <button class="tile" style="flex-direction:row;gap:12px;flex:1;min-width:0;align-items:center" data-a="epinfo" data-x="${id}">
      ${cov(epImg(e), feedTitle(e.feed), '48px', '9px', 11)}
      <span class="meta"><span class="t ell">${esc(e.title)}</span><span class="m ell"><span class="user-text">${esc(metaHead)}</span>${metaTail ? ' · ' + esc(metaTail) : ''}</span>${pct ? `<span class="prog"><i style="width:${pct}%"></i></span>` : ''}</span>
    </button>
    ${DL[id] ? I.ok.replace('#7BC47F', 'var(--tx3)') : DLING[id] ? '<span class="spin"></span>' : ''}
    ${opts.tail || `<button class="ib ghost" aria-label="Tocar" data-a="play" data-x="${id}">${db.cur === id && !A.paused ? I.pause : I.play}</button>`}
  </div>`;
}
// Linha com ações ao deslizar: direita = ação principal, esquerda = remover
function swRow(id, inner, right, left) {
  return `<div class="sw-row" data-key="sw-${id}" data-sw="${id}" data-r="${right[0]}" data-l="${left[0]}"><div class="sw-bg"><span class="r">${right[1]}</span><span class="l">${left[1]}</span></div>${inner}</div>`;
}
function bar() {
  const e = ep(db.cur); if (!e || view === 'player') return '';
  const playing = !A.paused;
  return `<div class="bar">
    <button class="open" data-a="go" data-x="player">${cov(epImg(e), feedTitle(e.feed), '46px', '12px', 11)}
      <span style="display:flex;flex-direction:column;gap:2px;min-width:0"><span class="ell" style="font-size:13px;font-weight:600">${esc(e.title)}</span><span class="mut ell" style="font-size:12px" id="barsub">${esc(feedTitle(e.feed))}</span></span></button>
    <div class="wo bar-mid">
      <div class="row" style="gap:8px"><button class="ib ghost" data-a="skip" data-x="-1" aria-label="Voltar" style="font-size:11px;font-weight:700">−${db.set.back}</button>
      <button class="pp${buffering ? ' buf' : ''}" data-a="toggle" aria-label="${playing ? 'Pausar' : 'Tocar'}">${playing ? I.pause : I.play}</button>
      <button class="ib ghost" data-a="skip" data-x="1" aria-label="Avançar" style="font-size:11px;font-weight:700">+${db.set.fwd}</button></div>
      <div class="row mut" style="width:100%;gap:10px;font-size:11px"><span id="bt1" class="num">0:00</span><div class="scrub" id="barscrub" style="flex:1;height:14px"><span class="trk" style="background:#2C313B"></span><span class="fill" id="bfill"></span></div><span id="bt2" class="num">0:00</span></div>
    </div>
    <div class="wo bar-end">
      <button class="ib ghost" data-a="speed" aria-label="Velocidade" style="width:auto;padding:0 10px;font-weight:700;font-size:13px">${String(A.playbackRate || 1).replace('.', ',')}×</button>
      <button class="ib ghost" data-a="snip" aria-label="Salvar dito">${I.snip}</button>
      <button class="ib ghost" data-a="sleep" aria-label="Timer de sono">${I.moon}</button>
    </div>
    <button class="pp mo${buffering ? ' buf' : ''}" data-a="toggle" aria-label="${playing ? 'Pausar' : 'Tocar'}">${playing ? I.pause : I.play}</button>
    <span class="barprog mo" id="bprog"></span>
  </div>`;
}
function updBar() {
  const d = A.duration || (db.prog[db.cur] || {}).dur || 0, t = A.currentTime || 0;
  const f0 = d > 0 ? Math.min(1, Math.max(0, t / d)) : 0, p = f0 * 100;
  if (!barScrubbing) {
    const f = $('#bfill'); if (f) f.style.width = p + '%';
    const t1 = $('#bt1'); if (t1) t1.textContent = fmtT(t);
    const t2 = $('#bt2'); if (t2) t2.textContent = fmtT(d);
  }
  const b = $('#bprog'); if (b) b.style.transform = `scaleX(${f0})`;
  const pf = $('#pfill');
  if (pf && !scrubbing) {
    pf.style.width = p + '%';
    const pk = $('#pknob'); if (pk) pk.style.left = p + '%';
    const pt1 = $('#pt1'); if (pt1) pt1.textContent = fmtT(t);
    const pt2 = $('#pt2'); if (pt2) pt2.textContent = d > 0 ? '−' + fmtT(Math.max(0, d - t) / (A.playbackRate || 1)) : '';
    const ring = document.querySelector('.pv-ring'); if (ring) ring.style.setProperty('--ring', p + '%');
  }
}
let lastCue = -2, lastCh = -2;
function updLive() {
  if (view !== 'player') return;
  const x = X[db.cur]; if (!x) return;
  if (ptab === 'tr' && x.tr.length) { const i = curIdx(x.tr); if (i !== lastCue) { lastCue = i; document.querySelectorAll('.cue.cur').forEach(c => c.classList.remove('cur')); const el = document.querySelector('.cue[data-i="' + i + '"]'); if (el) { el.classList.add('cur'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } } }
  if (x.ch.length) { const i = curIdx(x.ch); if (i !== lastCh) { lastCh = i; document.querySelectorAll('.chap.cur').forEach(c => c.classList.remove('cur')); const el = document.querySelector('.chap[data-i="' + i + '"]'); if (el) el.classList.add('cur'); const l = $('#chlabel'); if (l && x.ch[i]) l.textContent = 'Capítulo ' + (i + 1) + ' · ' + x.ch[i].t; } }
}
let buffering = false;
function setBuf(on) { buffering = on; const b = $('#bigplay'); if (b) b.classList.toggle('buf', on); document.querySelectorAll('#bar .pp').forEach(m => m.classList.toggle('buf', on)); }
if (!NP) { A.addEventListener('waiting', () => setBuf(true)); ['playing', 'pause', 'error', 'emptied'].forEach(ev => A.addEventListener(ev, () => setBuf(false))); }
function updPlayBtn() { const b = $('#bigplay'); if (b) { b.innerHTML = A.paused ? PLAYL : PAUSEL; b.setAttribute('aria-label', A.paused ? 'Tocar' : 'Pausar'); } const art = $('#pvart'); if (art) art.classList.toggle('paused', A.paused); }
let lastBar = null;
function renderBar() { const h = bar(); if (h !== lastBar) { lastBar = h; morph($('#bar'), h); } updBar(); }

// ---------------------------------------------------------------- telas
const V = {};
const greet = () => { const h = new Date().getHours(); return h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; };
const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
let inboxOpen = new Set();
function masthead() {
  const d = new Date();
  const f = new Intl.DateTimeFormat(langOf(), { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  return `<header class="masthead"><div class="mast-brand">${LOGO(42)}<div><h1 class="mast-name">Akusma<i>.</i></h1><small>${tt('tagline')}</small></div></div><div class="mast-date">${esc(f.charAt(0).toUpperCase() + f.slice(1))}</div></header>`;
}
function inboxStacks(ids) {
  const byFeed = new Map();
  ids.forEach(id => { const f = ep(id).feed; if (!byFeed.has(f)) byFeed.set(f, []); byFeed.get(f).push(id); });
  let out = '', shown = 0;
  for (const [feed, list] of byFeed) {
    if (shown >= 30) break;
    const ps = (sub(feed) || {}).ps || {};
    const lim = ps.inboxLimit != null ? ps.inboxLimit : (db.set.inboxLimit != null ? db.set.inboxLimit : 1);
    const open = inboxOpen.has(feed) || !lim;
    const vis = open ? list : list.slice(0, lim);
    out += vis.map(id => swRow(id, epRow(id, { key: 'in-' + id, tail: `<button class="dplus" data-a="toQueue" data-x="${id}" aria-label="Adicionar à fila">${I.plus}</button>` }), ['toQueue', I.plus + ' Fila'], ['archive', I.arch + ' Arquivar'])).join('');
    shown += vis.length;
    if (!open && list.length > lim) out += `<button class="stack-more" data-a="inboxStack" data-x="${esc(feed)}">+ ${list.length - lim} de ${esc(feedTitle(feed))} · mostrar</button>`;
    else if (open && lim && list.length > lim) out += `<button class="stack-more" data-a="inboxStack" data-x="${esc(feed)}">Mostrar menos de ${esc(feedTitle(feed))}</button>`;
  }
  return out;
}
V.home = () => {
  const d = new Date();
  const hasSubs = Object.keys(db.subs).length > 0;
  const cont = db.cur ? db.cur : Object.keys(db.prog).filter(id => ep(id) && !db.prog[id].done && db.prog[id].pos > 5).sort((a, b) => (db.prog[b].t || 0) - (db.prog[a].t || 0))[0];
  const ce = ep(cont);
  const inboxIds = db.inbox.filter(id => ep(id));
  const queueIds = db.queue.filter(id => ep(id));
  const qTotal = queueIds.reduce((a, id) => a + Math.max(0, ((ep(id) || {}).dur || 0) - posOf(id)), 0);
  return `<div class="page">${masthead()}
    <header class="lt"><div style="flex:1;min-width:0"><span class="sub">${langOf() === 'pt-BR' ? DIAS[d.getDay()] + ', ' + d.getDate() + ' de ' + ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][d.getMonth()] : (() => { const f = new Intl.DateTimeFormat(langOf(), { weekday: 'long', day: 'numeric', month: 'long' }).format(d); return f.charAt(0).toUpperCase() + f.slice(1); })()}</span><h1>${greet()}</h1>${inboxIds.length ? `<span class="sub">Você tem <b style="color:var(--tx)">${inboxIds.length} episódio${inboxIds.length > 1 ? 's' : ''} novo${inboxIds.length > 1 ? 's' : ''}</b> esperando</span>` : ''}</div>
      <button class="ib" data-a="go" data-x="disc" aria-label="Buscar">${I.search}</button></header>
    ${!hasSubs ? `<div class="card" style="display:flex;flex-direction:column;gap:12px;padding:22px"><h2 style="font-size:22px">Comece seguindo seus podcasts</h2><p class="mut" style="line-height:1.5">Busque pelo nome, cole o link RSS ou traga suas inscrições de outro app com um arquivo OPML.</p><div class="wrapchips"><button class="btn pri" data-a="go" data-x="disc">Buscar podcasts</button><button class="btn" data-a="opmlImport">Importar XML / OPML</button></div></div>` : ''}
    ${ce ? (() => { const dd = durOf(cont), ps = cont === db.cur && A.src ? A.currentTime || posOf(cont) : posOf(cont), tc = tintOf(epImg(ce)), playing = cont === db.cur && !A.paused, rem = dd ? fmtD(Math.max(0, dd - ps)) : '';
      return `<div class="hero glass veil" style="${tc ? `background:linear-gradient(135deg,rgba(${tc},.42),rgba(${tc},.10) 75%,#0B0C0F)` : ''}">
      <button class="hero-open" data-a="openPlayer" data-x="${cont}" aria-label="Abrir o player">${cov(epImg(ce), feedTitle(ce.feed), '96px', '18px', 18).replace('<span class="cov"', '<span class="cov" data-vt="' + cont + '"')}
      <span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:6px"><span style="font-size:13px;font-weight:600;color:rgba(255,255,255,.7)">${tt('behind')} · ${playing ? 'Tocando agora' : 'Continuar'}</span><span class="clamp2" style="font-size:17px;font-weight:600;letter-spacing:-.02em;line-height:1.25">${esc(ce.title)}</span>
      <span class="ell" style="font-size:12px;color:rgba(255,255,255,.7)">${esc(feedTitle(ce.feed))}${rem ? ' · faltam ' + rem : ''}</span>
      <span class="prog" style="background:rgba(255,255,255,.18)"><i style="width:${dd ? Math.min(100, Math.max(0, ps / dd * 100)) : 0}%;background:#fff"></i></span></span></button>
      <button class="pp hero-play" data-a="${playing ? 'toggle' : 'playgo'}" data-x="${cont}" aria-label="${playing ? 'Pausar' : 'Tocar'}">${playing ? I.pause : I.play}</button></div>`; })() : ''}
    ${hasSubs ? `<section><div class="sect"><h2>${tt('how_are_you')}</h2></div>
      <div class="modes">${MODES.map(([k, t, d2], i) => `<button class="mode m${i} ${db.mode === k ? 'sel' : ''}" data-a="mode" data-x="${k}" aria-pressed="${db.mode === k}"><b>${tt('mode_' + k)}</b><span>${tt('mode_' + k + '_d')}</span></button>`).join('')}</div>
      ${db.mode ? (() => { const ids = modeEps(db.mode); const m = MODES.find(x => x[0] === db.mode); return `<div class="list" style="margin-top:12px">${ids.length ? ids.map(id => epRow(id, { key: 'mode-' + id })).join('') : '<div class="empty"><span>Nada combina com o modo ' + m[1] + ' agora.</span></div>'}</div>
      ${db.mode === 'noite' && !sleep ? '<button class="btn" style="margin-top:10px" data-a="sleepSet" data-x="30">Ligar timer de sono de 30 min</button>' : ''}`; })() : ''}
    </section>` : ''}
    <div class="two">
      <section><div class="sect"><h2>Chegaram vozes${inboxIds.length ? ` <span class="mut">${inboxIds.length}</span>` : ''}</h2>${inboxIds.length ? '<button class="link" data-a="inboxClear">Arquivar tudo</button>' : ''}</div>
        ${inboxIds.length ? `<div class="list">${inboxStacks(inboxIds)}</div>
        <p class="mut mo" style="font-size:13px;margin:8px 4px 0">Deslize para a direita para pôr na fila, para a esquerda para arquivar.</p>` : `<div class="card empty"><b>Tudo em dia</b><span>Episódios novos dos podcasts que você segue aparecem aqui.</span></div>`}
      </section>
      <section><div class="sect"><h2>A seguir${queueIds.length ? ` <span class="mut">${qTotal ? fmtH(qTotal) : queueIds.length}</span>` : ''}</h2></div>
        ${queueIds.length ? `<div class="list" id="qlist">${queueIds.map((id, i) => swRow(id, epRow(id, { key: 'q-' + id, handle: `<span class="qhandle" data-qi="${i}" role="button" aria-label="Arrastar para reordenar" title="Arrastar para reordenar">⠿</span>` }), ['toNext', 'Tocar a seguir'], ['qRemove', I.x + ' Remover'])).join('')}</div>
        <p class="mut" style="font-size:13px;margin:8px 4px 0">Arraste pela pega para reordenar. Deslize para a esquerda para remover.</p>` : `<div class="card empty"><span>A fila está vazia. Deslize um episódio da caixa de entrada para a direita para adicionar.</span></div>`}
      </section>
    </div>
    ${db.snips.length ? `<section><div class="sect"><h2>Clips curtos</h2><button class="link" data-a="briefPlay">Ouvir Brief</button></div>
      <p class="mut" style="font-size:13px;margin:-4px 0 10px">Os teus ditos como trechos com início e fim. O Brief toca ${Math.min(db.snips.length, 8)} deles em sequência, como um episódio seu.</p>
      <div class="hscroll">${snipsSorted().slice(0, 12).map(s => snipCard(s)).join('')}</div></section>
    <section><div class="sect"><h2>Ditos guardados</h2><button class="link" data-a="snipExport">Exportar</button></div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <select class="sel" data-c="snipSort" aria-label="Ordenar ditos">${[['date', 'Mais recentes'], ['at', 'Pelo minuto'], ['ep', 'Pelo episódio']].map(([k, t]) => `<option value="${k}" ${snipSort === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
        ${snipCols().map(c => `<button class="chip ${snipCol === c ? 'on' : ''}" data-a="snipCol" data-x="${esc(c)}">${esc(c)}</button>`).join('')}
        ${snipCol ? '<button class="chip" data-a="snipCol" data-x="">Todas</button>' : ''}
      </div>
      <div class="hscroll">${snipsSorted().slice(0, 12).map(s => snipCard(s)).join('')}</div></section>` : ''}
  </div>`;
};
function snipCard(s, tint) {
  const e = ep(s.ep), c = clipOf(s);
  return `<div class="card snip-card" style="${tint ? 'background:#12292A;border-color:#1F3A3B;' : ''}">
    <button class="snip-main" data-a="snipPlay" data-x="${s.id}" aria-label="Ouvir este dito">
    <span class="row" style="gap:8px;width:100%">${cov(e ? epImg(e) : '', feedTitle(s.feed), '28px', '8px', 9)}<span class="mut ell" style="font-size:12px;flex:1">${esc(feedTitle(s.feed))}</span><span style="font-size:12px;color:var(--acc);font-weight:600">${fmtT(s.at)}</span></span>
    ${s.title ? `<span style="font-size:15px;font-weight:650;line-height:1.35">${esc(s.title)}</span>` : ''}
    <span style="font-size:14px;line-height:1.45">${s.q ? '“' + esc(s.q) + '”' : esc(e ? e.title : 'Dito guardado')}</span>
    ${s.note ? `<span class="mut" style="font-size:13px;line-height:1.45">${esc(s.note)}</span>` : ''}
    <span class="mut" style="font-size:12px">Clip ${fmtT(c.start)}–${fmtT(c.end)}${s.col ? ' · ' + esc(s.col) : ''}</span></button>
    <button class="ib ghost snip-edit" data-a="snipEdit" data-x="${s.id}" aria-label="Editar dito">${I.more}</button></div>`;
}

let libFilter = 'pod', libFolder = '', libCat = '';
V.lib = () => {
  const subs = Object.values(db.subs).sort((a, b) => (b.lastDate || 0) - (a.lastDate || 0));
  const folders = [...new Set(subs.map(s => s.folder).filter(Boolean))].sort();
  const F = [['pod', 'Podcasts'], ['recent', 'Recentes'], ['queue', 'Fila'], ['prog', 'Em andamento'], ['short', 'Curtos'], ['new', 'Novos'], ['dl', 'Baixados'], ['fav', 'Favoritos'], ['done', 'Ouvidos']];
  let list = '';
  if (libFilter === 'pod') {
    const shown = subs.filter(s => (!libFolder || s.folder === libFolder) && (!libCat || (s.cat || 'Outros') === libCat));
    list = `<section id="lib-subs"><div class="sect"><h2>${libFolder ? esc(libFolder) : libCat ? esc(libCat) : 'Inscrições'} <span class="mut" style="font-weight:500">· ${shown.length}</span></h2>${libFolder || libCat ? '<button class="link" data-a="folderAll">Ver todas</button>' : ''}</div>
      <div class="subs">${shown.map(s => { const n = (s.eps || []).filter(id => ep(id) && ep(id).date > (s.seenAt || 0) && !db.prog[id]).length; return `<button class="tile" data-a="go" data-x="show" data-y="${esc(s.url)}"><span style="position:relative">${cov(s.image, s.title, '100%', '14px', 16).replace('width:100%;height:100%', 'width:100%;aspect-ratio:1')}${n ? `<span class="nb">${n}</span>` : ''}</span><span class="ell" style="font-size:12px;font-weight:500">${esc(s.title)}</span></button>`; }).join('')}</div>
      ${!subs.length ? '<div class="card empty"><span class="mut">Você ainda não segue nenhum podcast.</span><button class="btn pri" data-a="go" data-x="disc">Descobrir</button></div>' : ''}</section>`;
  } else {
    const all = Object.keys(db.eps).filter(id => sub(ep(id).feed));
    if (libFilter === 'snips') {
      list = `<section><div class="sect"><h2>Ditos guardados</h2><button class="link" data-a="snipExport">Exportar</button></div>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px">
          <select class="sel" data-c="snipSort" aria-label="Ordenar ditos">${[['date', 'Mais recentes'], ['at', 'Pelo minuto'], ['ep', 'Pelo episódio']].map(([k, t]) => `<option value="${k}" ${snipSort === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
          ${snipCols().map(c => `<button class="chip ${snipCol === c ? 'on' : ''}" data-a="snipCol" data-x="${esc(c)}">${esc(c)}</button>`).join('')}
          ${snipCol ? '<button class="chip" data-a="snipCol" data-x="">Todas</button>' : ''}
          ${db.snips.length ? '<button class="btn sm" data-a="briefPlay">Ouvir Brief</button>' : ''}
        </div>
        ${snipsSorted().length ? `<div class="snip-grid">${snipsSorted().map(x => snipCard(x)).join('')}</div>` : '<div class="card empty"><span>Nenhum dito guardado ainda. No player, toque no marcador para guardar um trecho.</span></div>'}</section>`;
    } else if (libFilter === 'smartdl') {
      const rules = subs.filter(x => x.ps && (x.ps.autodl || x.ps.autoQueue));
      list = `<section><div class="sect"><h2>Downloads inteligentes</h2></div>
        <p class="mut" style="font-size:13px;margin-bottom:12px;line-height:1.5">Regras por podcast, separadas: <b style="color:var(--tx)">baixar automaticamente</b> só guarda o arquivo, <b style="color:var(--tx)">adicionar à fila</b> só decide onde o episódio entra. Ajuste em cada podcast, na aba Ajustes dele.</p>
        ${rules.length ? `<div class="setg">${rules.map(x => `<button class="setr" style="width:100%;background:none;border:0;color:var(--tx);text-align:left" data-a="go" data-x="show" data-y="${esc(x.url)}">${cov(x.image, x.title, '40px', '10px', 10)}<span class="tx"><b>${esc(x.title)}</b><small>${[x.ps.autodl ? 'baixa os novos' : '', x.ps.autoQueue ? 'entra na fila sozinho' : ''].filter(Boolean).join(' · ')}</small></span>${CHEV}</button>`).join('')}</div>` : '<div class="card empty"><span>Nenhuma regra ativa. Abra um podcast, aba Ajustes, e ligue baixar ou entrar na fila automaticamente.</span></div>'}
        <div class="sect" style="margin-top:22px"><h2>Baixados neste aparelho</h2></div>
        ${Object.keys(DL).filter(id => ep(id)).length ? `<div class="list">${Object.keys(DL).filter(id => ep(id)).sort((a, b) => ep(b).date - ep(a).date).slice(0, 40).map(id => epRow(id)).join('')}</div>` : '<div class="card empty"><span>Nada baixado ainda.</span></div>'}</section>`;
    } else {
      const pick = {
        recent: id => ep(id).date > now() - 7 * 864e5 && !isDone(id),
        queue: id => db.queue.includes(id),
        short: id => ep(id).dur && ep(id).dur <= 25 * 60 && !isDone(id),
        fav: id => favOf(id),
        new: id => !db.prog[id] && ep(id).date > now() - 14 * 864e5, prog: id => posOf(id) > 5, dl: id => DL[id], done: id => isDone(id)
      }[libFilter];
      let ids = all.filter(pick);
      if (libFilter === 'queue') ids = db.queue.filter(id => ep(id));
      else ids = ids.sort((a, b) => libFilter === 'prog' ? ((db.prog[b] && db.prog[b].t) || 0) - ((db.prog[a] && db.prog[a].t) || 0) : (ep(b).date || 0) - (ep(a).date || 0)).slice(0, 80);
      list = `<section>${ids.length ? `<div class="list">${ids.map(id => epRow(id)).join('')}</div>` : '<div class="card empty"><span>Nada por aqui.</span></div>'}</section>`;
    }
  }
  return `<div class="page">${masthead()}
    <header class="lt"><h1>Vozes</h1><button class="ib" data-a="addRss" aria-label="Adicionar podcast">${I.plus}</button></header>
    <div class="lib-cards">${(() => {
      const dlIds = Object.keys(DL).filter(id => ep(id));
      const rules = subs.filter(x => x.ps && (x.ps.autodl || x.ps.autoQueue)).length;
      const favN = Object.keys(db.favEps || {}).filter(id => ep(id)).length;
      const stack = ids => `<span class="stack">${ids.slice(0, 3).map(id => cov(epImg(ep(id)), feedTitle(ep(id).feed), '34px', '9px', 9)).join('') || cov('', '', '34px', '9px', 9)}</span>`;
      const card = (k, ids, t, m) => `<button class="lib-card ${libFilter === k ? 'sel' : ''}" data-a="libF" data-x="${k}">${stack(ids)}<b>${t}</b><span class="mut">${m}</span></button>`;
      return card('dl', dlIds, 'Baixados', dlIds.length + (dlIds.length === 1 ? ' episódio' : ' episódios'))
        + card('smartdl', dlIds, 'Downloads inteligentes', rules ? rules + (rules === 1 ? ' regra ativa' : ' regras ativas') : 'nenhuma regra')
        + card('snips', db.snips.map(x => x.ep).filter(id => ep(id)), 'Ditos', db.snips.length + (db.snips.length === 1 ? ' nota' : ' notas'))
        + card('fav', Object.keys(db.favEps || {}).filter(id => ep(id)), 'Favoritos', favN + (favN === 1 ? ' episódio' : ' episódios'));
    })()}</div>
    <div class="chips">${F.map(([k, t]) => `<button class="chip ${libFilter === k ? 'on' : ''}" data-a="libF" data-x="${k}">${t}</button>`).join('')}</div>
    ${libFilter === 'pod' ? (() => {
      const today = Object.keys(db.eps).filter(id => sub(ep(id).feed) && fmtDate(ep(id).date) === 'Hoje' && !isDone(id)).sort((a, b) => ep(b).date - ep(a).date).slice(0, 6);
      const cats = {}; subs.forEach(x => { const c = x.cat || 'Outros'; (cats[c] = cats[c] || []).push(x); });
      const catList = Object.entries(cats).filter(([, v]) => v.length >= 1).sort((a, b) => b[1].length - a[1].length);
      return `${today.length ? `<section><div class="sect"><h2>Hoje</h2></div><div class="list">${today.map(id => epRow(id)).join('')}</div></section>` : ''}
      ${catList.length > 1 ? `<section><div class="sect"><h2>Pastas inteligentes</h2></div>
        <p class="mut" style="font-size:13px;margin-bottom:10px">Automáticas pela categoria do feed. Suas pastas manuais continuam abaixo.</p>
        <div class="cat-grid">${catList.map(([c, v]) => `<button class="cat-card ${libCat === c ? 'sel' : ''}" data-a="libCat" data-x="${esc(c)}" style="background:linear-gradient(160deg,${colorOf(c)}55,#101114)"><span class="stack">${v.slice(0, 3).map(x => cov(x.image, x.title, '34px', '9px', 9)).join('')}</span><b>${esc(c)}</b><span class="mut">${v.length} podcast${v.length > 1 ? 's' : ''}</span></button>`).join('')}</div></section>` : ''}`;
    })() : ''}
    ${libFilter === 'pod' && folders.length ? `<section><div class="sect"><h2>Pastas</h2></div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px">${folders.map(f => { const ss = subs.filter(s => s.folder === f); return `<button class="card tile" style="padding:10px;gap:10px${libFolder === f ? ';box-shadow:inset 0 0 0 2px var(--acc)' : ''}" data-a="folder" data-x="${esc(f)}"><span style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;width:100%">${[0, 1, 2, 3].map(i => ss[i] ? cov(ss[i].image, ss[i].title, '100%', '8px', 10).replace('width:100%;height:100%', 'width:100%;aspect-ratio:1') : '<span style="aspect-ratio:1;border-radius:6px;background:var(--grp2);display:block"></span>').join('')}</span><span class="row" style="justify-content:space-between;width:100%;font-size:15px;font-weight:600">${esc(f)}<span class="mut num" style="font-weight:500">${ss.length}</span></span></button>`; }).join('')}</div></section>` : ''}
    ${libFilter === 'pod' ? `<section><div class="sect"><h2>Playlists inteligentes</h2><button class="link" data-a="smartNew">Criar regra</button></div><div class="setg">${db.smart.map((p, i) => `<button class="setr" style="width:100%;background:none;border:0;color:var(--tx);text-align:left" data-a="go" data-x="smart" data-y="${p.id}"><span style="width:34px;height:34px;border-radius:9px;background:var(--grp2);display:flex;align-items:center;justify-content:center;flex-shrink:0">${I.smart(COLORS[i % COLORS.length])}</span><span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:3px"><span style="font-size:14px;font-weight:600">${esc(p.name)}</span><span class="mut ell" style="font-size:12px">${esc(ruleText(p))}</span></span><span class="mut num" style="font-size:15px">${smartIds(p).length}</span>${CHEV}</button>`).join('')}</div></section>` : ''}
    ${list}
  </div>`;
};
const CHEV = '<svg width="8" height="14" viewBox="0 0 8 14" fill="none" stroke="rgba(235,235,245,.3)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m1 1 6 6-6 6"/></svg>';
function ruleText(p) { return [p.folder ? 'pasta ' + p.folder : '', p.max ? 'até ' + p.max + ' min' : '', p.unplayed ? 'não ouvidos' : '', p.started ? 'começados' : '', p.days ? 'parados há ' + p.days + '+ dias' : '', p.recent ? 'últimos ' + p.recent + ' dias' : '', p.dl ? 'baixados' : ''].filter(Boolean).join(' · ') || 'todos os episódios'; }
const smartMemo = {};
function smartIds(p) {
  const k = p.id + JSON.stringify(p) + ':' + listVer; if (smartMemo[p.id] && smartMemo[p.id].k === k) return smartMemo[p.id].v;
  const tNow = now();
  const v = Object.keys(db.eps).filter(id => { const e = ep(id), s = sub(e.feed); if (!s) return false;
    if (p.folder && s.folder !== p.folder) return false; if (p.max && e.dur && e.dur > p.max * 60) return false; if (p.max && !e.dur) return false;
    if (p.unplayed && db.prog[id]) return false; if (p.started && !(posOf(id) > 5)) return false;
    if (p.days && !(db.prog[id] && tNow - (db.prog[id].t || 0) > p.days * 864e5)) return false;
    if (p.recent && e.date < tNow - p.recent * 864e5) return false; if (p.dl && !DL[id]) return false; return true;
  }).sort((a, b) => (ep(b).date || 0) - (ep(a).date || 0)).slice(0, 100);
  smartMemo[p.id] = { k, v }; return v;
}
V.smart = () => {
  const p = db.smart.find(x => x.id === arg); if (!p) return V.lib();
  const ids = smartIds(p);
  return `<div class="page" style="gap:20px"><button class="ib" data-a="back" aria-label="Voltar">${I.back}</button>
    <header class="lt"><div><h1>${esc(p.name)}</h1><p class="mut" style="margin-top:6px;font-size:15px">${esc(ruleText(p))} · ${ids.length} episódios</p></div></header>
    <div class="wrapchips"><button class="btn pri" data-a="smartPlay" data-x="${p.id}" ${ids.length ? '' : 'disabled'}>Tocar tudo</button><button class="btn" data-a="smartEdit" data-x="${p.id}">Editar regra</button><button class="btn" data-a="smartDel" data-x="${p.id}">Apagar</button></div>
    <section>${ids.length ? `<div class="list">${ids.map(id => epRow(id)).join('')}</div>` : '<div class="card empty"><span>Nenhum episódio combina com essa regra agora.</span></div>'}</section></div>`;
};
let showMore = 40;
let showTab = 'eps', showQ = '', showDesc = false, showSort = 'new';
const META = {}; // capa/título conhecidos antes de baixar o feed (busca e rankings)
const IT2FEED = (() => { try { return JSON.parse(localStorage.getItem('pc:itfeed') || '{}'); } catch (e) { return {}; } })();
const WD = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const wdMasc = d => +d === 0 || +d === 6;
function cadence(ids) {
  const ds = ids.map(id => (ep(id) || {}).date).filter(Boolean).sort((a, b) => b - a).slice(0, 12);
  if (ds.length < 3) return null;
  const gaps = ds.slice(0, -1).map((d, i) => (d - ds[i + 1]) / 864e5).sort((a, b) => a - b);
  const med = gaps[Math.floor(gaps.length / 2)];
  const wd = {}; ds.forEach(d => { const k = new Date(d).getDay(); wd[k] = (wd[k] || 0) + 1; });
  const [day, cnt] = Object.entries(wd).sort((a, b) => b[1] - a[1])[0];
  const next = ds[0] + med * 864e5;
  if (med <= 1.5) return 'Episódios quase todo dia';
  if (now() - ds[0] > Math.max(med * 3, 45) * 864e5) return 'Sem episódios novos desde ' + fmtDate(ds[0]).toLowerCase();
  if (med >= 5 && med <= 9 && cnt >= ds.length * 0.6) {
    const nd = new Date(next).getDay();
    return 'Novo episódio ' + (wdMasc(day) ? 'todo ' : 'toda ') + WD[day] + (next > now() ? ' · próximo ' + (next - now() < 7 * 864e5 ? WD[nd] : fmtDate(next)) : '');
  }
  if (next > now() && next - now() < 10 * 864e5) {
    const nd = new Date(next).getDay();
    return 'Próximo episódio previsto ' + (next - now() < 864e5 ? 'amanhã' : (wdMasc(nd) ? 'no ' : 'na ') + WD[nd]);
  }
  return 'Um episódio a cada ' + Math.round(med) + ' dias, em média';
}
const STAR = f => `<svg width="22" height="22" viewBox="0 0 24 24" fill="${f ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>`;
const ICO = {
  mic: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  cal: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  list: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  clock: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  globe: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  ear: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 14v-2a9 9 0 0 1 18 0v2M3 14a2 2 0 0 1 2-2h1v7H5a2 2 0 0 1-2-2zM21 14a2 2 0 0 0-2-2h-1v7h1a2 2 0 0 0 2-2z"/></svg>',
  share: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>'
};
function showSkeleton(m) {
  m = m || {};
  return `<div class="sh">${m.image ? `<div class="sh-bg"><img src="${esc(th(m.image, 40))}" alt="" decoding="async"></div>` : ''}<div class="sh-top"><button class="ib gl" data-a="back" aria-label="Voltar">${I.back}</button></div>
    <div class="sh-head">${cov(m.image, m.title || '', '100%', '18px', 40).replace('width:100%;height:100%', 'width:100%;aspect-ratio:1').replace('<span class="cov"', '<span class="cov sh-art"')}
    ${m.author ? `<span class="sh-kick">${esc(m.author)}</span>` : ''}<h1 class="sh-title">${esc(m.title || 'Carregando…')}</h1></div>
    <div class="empty"><span class="spin"></span><span class="mut">Carregando episódios…</span></div></div>`;
}
V.show = () => {
  let url = arg || '';
  if (url.startsWith('it:')) {
    const id = url.slice(3);
    if (IT2FEED[id]) { history.replaceState(null, '', '#/show/' + encodeURIComponent(IT2FEED[id])); arg = IT2FEED[id]; url = arg; }
    else {
      if (!META[url] || !META[url].resolving) {
        META[url] = Object.assign(META[url] || {}, { resolving: true });
        feedFromItunes(id).then(f => { IT2FEED[id] = f; try { localStorage.setItem('pc:itfeed', JSON.stringify(IT2FEED)); } catch (e) { } META[f] = META[f] || META[url]; if (view === 'show' && arg === url) { history.replaceState(null, '', '#/show/' + encodeURIComponent(f)); arg = f; scheduleRender(); } })
          .catch(e => { toast('Não consegui abrir: ' + e.message, 4000); META[url].resolving = false; });
      }
      return showSkeleton(META[url]);
    }
  }
  const s = sub(url); const p = s || PREV[url];
  if (!p || p.loading) { if (!p) loadPreview(url); return showSkeleton(META[url]); }
  if (p.image) coverTint(p.image);
  if (s && s.seenAt < now() - 1000) { s.seenAt = now(); save(true, true); }
  const ids = (s ? (s.eps || []) : p.ids) || [];
  const ps = (s && s.ps) || {};
  const durs = ids.map(id => (ep(id) || {}).dur).filter(Boolean);
  const avg = durs.length ? durs.reduce((a, b) => a + b, 0) / durs.length : 0;
  const first = ids.length ? (ep(ids[ids.length - 1]) || {}).date : 0;
  const cad = cadence(ids);
  const heard = Object.values(db.stats).reduce((a, d) => a + Object.values(d.days || {}).reduce((b, x) => b + ((x.f || {})[url] || 0), 0), 0);
  const host = (() => { try { return p.link ? new URL(p.link).hostname.replace(/^www\./, '') : ''; } catch (e) { return ''; } })();
  const rating = (s && s.rating) || 0;
  const tabs = [['eps', 'Episódios'], ...(s ? [['set', 'Ajustes']] : []), ['like', 'Parecidos'], ['sn', 'Ditos']];
  if (!tabs.some(t => t[0] === showTab)) showTab = 'eps';
  let body = '';
  if (showTab === 'eps') {
    let list = ids;
    if (showQ) { const q = showQ.toLowerCase(); list = list.filter(id => ((ep(id) || {}).title || '').toLowerCase().includes(q) || ((ep(id) || {}).desc || '').toLowerCase().includes(q)); }
    if (showSort === 'old') list = list.slice().reverse();
    if (showSort === 'unplayed') list = list.filter(id => !isDone(id));
    body = `<div class="row" style="gap:8px"><label class="search sm" style="flex:1">${I.search}<span style="position:absolute;width:1px;height:1px;overflow:hidden">Buscar episódios</span><input type="search" placeholder="Buscar episódios" value="${esc(showQ)}" data-k="epsearch" enterkeyhint="search"></label>
      <select class="sel" data-c="showSort" aria-label="Ordem">${[['new', 'Mais novos'], ['old', 'Mais antigos'], ['unplayed', 'Não ouvidos']].map(([k, t]) => `<option value="${k}" ${showSort === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="sh-eps">${list.slice(0, showMore).map(id => epRow(id, { showFeed: false })).join('') || '<p class="mut" style="padding:16px 0">Nenhum episódio encontrado.</p>'}</div>
      ${list.length > showMore ? '<button class="btn" style="width:100%;margin-top:10px" data-a="more">Ver mais episódios</button>' : ''}`;
  } else if (showTab === 'set') {
    const speedOpts = [['', 'Padrão (' + String(db.set.speed).replace('.', ',') + '×)'], ...[0.8, 1, 1.1, 1.2, 1.3, 1.5, 1.7, 2, 2.5, 3].map(v => [v, String(v).replace('.', ',') + '×'])];
    const secs = [0, 10, 15, 20, 30, 45, 60, 90, 120].map(v => [v, v ? v + ' s' : 'Não']);
    const opt = (list, val) => list.map(([v, t]) => `<option value="${v}" ${String(val ?? '') === String(v) ? 'selected' : ''}>${t}</option>`).join('');
    body = `<div class="setg">
        <div class="setr"><span class="tx"><b>Velocidade</b></span><select class="sel" data-c="ps" data-k="speed" data-x="${esc(url)}">${opt(speedOpts, ps.speed || '')}</select></div>
        <div class="setr"><span class="tx"><b>Pular início</b><small>Vinheta e propaganda do começo</small></span><select class="sel" data-c="ps" data-k="intro" data-x="${esc(url)}">${opt(secs, ps.intro || 0)}</select></div>
        <div class="setr"><span class="tx"><b>Pular final</b><small>Créditos e chamadas do fim</small></span><select class="sel" data-c="ps" data-k="outro" data-x="${esc(url)}">${opt(secs, ps.outro || 0)}</select></div>
        <div class="setr"><span class="tx"><b>Downloads inteligentes</b><small>Baixa os episódios novos sozinho, sem mexer na fila</small></span><button class="sw ${ps.autodl ? 'on' : ''}" role="switch" aria-checked="${!!ps.autodl}" aria-label="Downloads inteligentes" data-a="psToggle" data-x="${esc(url)}" data-y="autodl"><span></span></button></div>
        <div class="setr"><span class="tx"><b>Adicionar à fila automaticamente</b><small>Episódios novos entram direto na fila</small></span><button class="sw ${ps.autoQueue ? 'on' : ''}" role="switch" aria-checked="${!!ps.autoQueue}" aria-label="Adicionar à fila automaticamente" data-a="psToggle" data-x="${esc(url)}" data-y="autoQueue"><span></span></button></div>
        <div class="setr"><span class="tx"><b>Na caixa de entrada</b><small>Quantos episódios deste podcast aparecem antes de agrupar</small></span><select class="sel" data-c="ps" data-k="inboxLimit" data-x="${esc(url)}">${opt([['', 'Padrão'], [1, '1'], [2, '2'], [3, '3'], [5, '5'], [0, 'Sem limite']], ps.inboxLimit != null ? ps.inboxLimit : '')}</select></div>
        <div class="setr"><span class="tx"><b>Pasta</b></span><button class="btn sm" data-a="setFolder" data-x="${esc(url)}">${s.folder ? esc(s.folder) : 'Escolher'}</button></div>
      </div>
      <div style="margin-top:16px;display:flex;flex-direction:column;gap:8px"><span class="lbl">Episódios novos vão para</span><div class="seg">${[['', 'Padrão'], ['inbox', 'Caixa de entrada'], ['queue', 'Fila'], ['archive', 'Arquivo']].map(([k, t]) => `<button class="${(ps.dest || '') === k ? 'on' : ''}" data-a="psDest" data-x="${esc(url)}" data-y="${k}">${t}</button>`).join('')}</div></div>
      <div class="wrapchips" style="margin-top:18px"><button class="btn" data-a="refreshOne" data-x="${esc(url)}">Atualizar feed</button><button class="btn" data-a="unsub" data-x="${esc(url)}">Deixar de seguir</button></div>`;
  } else if (showTab === 'like') {
    const gid = (s && subGenre(s)) || CATMAP[(p.cat || '').toLowerCase()];
    if (!gid) body = '<p class="mut" style="padding:12px 0">Não sei a categoria deste podcast para sugerir parecidos.</p>';
    else { loadTop(gid); const l = D.top[tk(gid)]; body = l ? (l.filter(r => !isFollowing(r) && (r.title || '').toLowerCase() !== (p.title || '').toLowerCase()).slice(0, 12).map(resultCard).join('') || '<p class="mut">Nada novo por aqui.</p>') : loadingRow; }
  } else {
    const sn = snipsSorted(db.snips.filter(x => x.feed === url), true);
    body = sn.length ? `<div class="hscroll" style="flex-direction:column">${sn.map(x => snipCard(x).replace('flex:0 0 260px', 'width:100%')).join('')}</div>` : '<p class="mut" style="padding:12px 0">Nenhum dito guardado deste podcast ainda. No player, toque no marcador para guardar um trecho.</p>';
  }
  const desc = p.desc || '';
  const long = desc.length > 220;
  return `<div class="sh">
    ${p.image ? `<div class="sh-bg"><img src="${esc(th(p.image, 40))}" alt="" decoding="async"></div>` : ''}
    <div class="sh-top"><button class="ib gl" data-a="back" aria-label="Voltar">${I.back}</button><span style="flex:1"></span><button class="ib gl" data-a="shareFeed" data-x="${esc(url)}" aria-label="Compartilhar">${ICO.share}</button></div>
    <div class="sh-head">
      ${cov(p.image, p.title, '100%', '18px', 40).replace('width:100%;height:100%', 'width:100%;aspect-ratio:1').replace('<span class="cov"', '<span class="cov sh-art"')}
      <span class="sh-kick">${esc([p.cat, p.author].filter(Boolean).join(' · '))}</span>
      <h1 class="sh-title">${esc(p.title)}</h1>
      <div class="sh-stars" role="group" aria-label="Sua nota">${s ? [1, 2, 3, 4, 5].map(n => `<button data-a="rate" data-x="${esc(url)}" data-y="${n}" aria-label="${n} estrela${n > 1 ? 's' : ''}" class="${n <= rating ? 'on' : ''}">${STAR(n <= rating)}</button>`).join('') + `<span class="mut" style="font-size:13px;margin-left:6px">${rating ? 'Sua nota' : 'Dê sua nota'}</span>` : ''}</div>
      <div class="sh-acts">${s ? `<button class="btn sh-follow on" data-a="unsub" data-x="${esc(url)}">${I.ok.replace('#7BC47F', 'currentColor')} Seguindo</button>` : `<button class="btn sh-follow" data-a="sub" data-x="${esc(url)}">${I.plus} Seguir</button>`}${ids[0] ? `<button class="btn sh-play" data-a="playgo" data-x="${ids.find(id => !isDone(id)) || ids[0]}">${I.play} ${posOf(ids.find(id => !isDone(id)) || ids[0]) ? 'Continuar' : 'Mais recente'}</button>` : ''}</div>
    </div>
    ${desc ? `<p class="sh-desc ${long && !showDesc ? 'clip' : ''}">${esc(desc)}</p>${long ? `<button class="link" style="align-self:flex-start;color:#fff;font-weight:600;font-size:14px" data-a="showDesc">${showDesc ? 'Ver menos' : 'Ver mais'}</button>` : ''}` : ''}
    <div class="sh-info">
      ${p.author ? `<div class="sh-ir">${ICO.mic}<span>${esc(p.author)}</span></div>` : ''}
      ${cad ? `<div class="sh-ir">${ICO.cal}<span>${esc(cad)}</span></div>` : ''}
      <div class="sh-ir">${ICO.list}<span>${ids.length} episódios${first ? ' · desde ' + new Date(first).getFullYear() : ''}</span></div>
      ${avg ? `<div class="sh-ir">${ICO.clock}<span>Cerca de ${fmtD(avg)} por episódio</span></div>` : ''}
      ${heard >= 60 ? `<div class="sh-ir">${ICO.ear}<span>Você já ouviu ${fmtH(heard)}</span></div>` : ''}
      ${host ? `<button class="sh-ir" data-a="url" data-x="${esc(p.link)}">${ICO.globe}<span>${esc(host)}</span></button>` : ''}
    </div>
    <div class="sh-tabs">${tabs.map(([k, t]) => `<button class="${showTab === k ? 'on' : ''}" data-a="showTab" data-x="${k}">${t}</button>`).join('')}</div>
    <div class="sh-body">${body}</div>
  </div>`;
};
async function loadPreview(url) {
  if (PREV[url] && PREV[url].loading) return;
  PREV[url] = { loading: true };
  try { const f = await fetchFeed(url); const ids = mergeItems(url, f, null); PREV[url] = Object.assign(f, { ids, url }); }
  catch (e) { delete PREV[url]; toast('Não consegui abrir: ' + e.message, 4000); }
  if (view === 'show' && arg === url) scheduleRender();
}

// ---- descobrir
const GENRES = [[1318, 'Tecnologia', '#4FB3BF'], [1488, 'True crime', '#C9A26B'], [1533, 'Ciência', '#7BC47F'], [1487, 'História', '#E07A5F'], [1321, 'Negócios', '#B48EE0'], [1304, 'Educação', '#F2C14E'], [1303, 'Comédia', '#E26D9A'], [1489, 'Notícias', '#A1A7B3'], [1324, 'Sociedade e cultura', '#D98E4A'], [1545, 'Esportes', '#3D8BD9'], [1512, 'Saúde e bem-estar', '#9CCB86'], [1483, 'Ficção', '#C3A6E6'], [1502, 'Lazer', '#8FB8DE'], [1310, 'Música', '#F28C6B'], [1309, 'TV e cinema', '#7FA7E8'], [1305, 'Família', '#E8B86B'], [1314, 'Religião', '#B9A88A'], [1301, 'Artes', '#D07FB0']];
const gName = id => (GENRES.find(g => g[0] == id) || [0, 'Todas'])[1];
const CATMAP = { 'technology': 1318, 'tecnologia': 1318, 'science': 1533, 'ciência': 1533, 'ciencia': 1533, 'history': 1487, 'história': 1487, 'historia': 1487, 'business': 1321, 'negócios': 1321, 'education': 1304, 'educação': 1304, 'comedy': 1303, 'comédia': 1303, 'news': 1489, 'notícias': 1489, 'society & culture': 1324, 'sociedade e cultura': 1324, 'true crime': 1488, 'sports': 1545, 'esportes': 1545, 'health & fitness': 1512, 'saúde e fitness': 1512, 'fiction': 1483, 'ficção': 1483, 'leisure': 1502, 'lazer': 1502, 'games': 1502, 'music': 1310, 'música': 1310, 'tv & film': 1309, 'kids & family': 1305, 'religion & spirituality': 1314, 'arts': 1301, 'artes': 1301 };
const D = { q: '', res: null, loading: false, genre: null, top: {}, loadingTop: {}, failedTop: {} };
async function itunesSearch(q) {
  const j = await getJSON('https://itunes.apple.com/search?media=podcast&limit=30&country=' + db.set.country + '&term=' + encodeURIComponent(q));
  const out = (j.results || []).filter(r => r.feedUrl).map(r => ({ feed: r.feedUrl, title: r.collectionName, author: r.artistName, image: r.artworkUrl600 || r.artworkUrl100, cat: r.primaryGenreName, gid: (r.genreIds || [])[0] }));
  out.forEach(r => { META[r.feed] = { title: r.title, image: r.image, author: r.author }; }); return out;
}
// Países onde o Apple Podcasts tem catálogo e rankings
const CCS = 'ae ag ai al am ao ar at au az bb be bf bg bh bj bm bn bo br bs bt bw by bz ca cg ch ci cl cm cn co cr cv cy cz de dk dm do dz ec ee eg es fi fj fm fr ga gb gd ge gh gm gr gt gw gy hk hn hr hu id ie il in iq is it jm jo jp ke kg kh kn kr kw ky kz la lb lc lk lr lt lu lv ly ma md me mg mk ml mn mo mr ms mt mu mv mw mx my mz na ne ng ni nl no np nr nz om pa pe pg ph pk pl pt pw py qa ro rs ru rw sa sb sc se sg si sk sl sn sr st sv sz tc td th tj tm tn to tr tt tw tz ua ug us uy uz vc ve vg vn vu xk ye za zm zw'.split(' ');
const ccNamer = (() => { try { return new Intl.DisplayNames(['pt-BR'], { type: 'region' }); } catch (e) { return null; } })();
const ccName = c => { try { return (ccNamer && ccNamer.of(c.toUpperCase())) || c.toUpperCase(); } catch (e) { return c.toUpperCase(); } };
const CC_SORTED = CCS.map(c => [c, ccName(c)]).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
const myCountries = () => { const l = (db.set.countries || []).filter(c => CCS.includes(c)); return l.length ? l : [db.set.country || 'br']; };
const curCC = () => { const l = myCountries(); return D.cc && CCS.includes(D.cc) ? D.cc : (l.includes(db.set.country) ? db.set.country : l[0]); };
const tk = gid => curCC() + ':' + gid;
async function topChart(gid) {
  const cc = curCC(), key = cc + ':' + gid;
  if (D.top[key]) return D.top[key];
  let list = [];
  try {
    const j = await getJSON('https://itunes.apple.com/' + cc + '/rss/toppodcasts/limit=40' + (gid ? '/genre=' + gid : '') + '/json');
    list = ((j.feed && j.feed.entry) || []).map(e => ({ itunesId: e.id && e.id.attributes && e.id.attributes['im:id'], title: e['im:name'] && e['im:name'].label, author: e['im:artist'] && e['im:artist'].label, image: e['im:image'] && e['im:image'][e['im:image'].length - 1].label.replace(/\d+x\d+bb/, '600x600bb'), summary: e.summary && e.summary.label || '', cat: e.category && e.category.attributes && e.category.attributes.label || '' }));
  } catch (e) { }
  if (!list.length && !gid) { try { const j = await getJSON('https://rss.applemarketingtools.com/api/v2/' + cc + '/podcasts/top/40/podcasts.json'); list = ((j.feed && j.feed.results) || []).map(r => ({ itunesId: r.id, title: r.name, author: r.artistName, image: (r.artworkUrl100 || '').replace('100x100', '600x600') })); } catch (e) { } }
  list.forEach(r => { if (r.itunesId) META['it:' + r.itunesId] = { title: r.title, image: r.image, author: r.author }; });
  if (list.length) { D.top[key] = list; delete D.failedTop[key]; } else { D.failedTop[key] = now(); }
  return list;
}
function loadTop(gid) {
  const key = tk(gid);
  if (D.top[key] || D.loadingTop[key]) return;
  if (D.failedTop[key] && now() - D.failedTop[key] < 30000) return;
  D.loadingTop[key] = true;
  topChart(gid).catch(() => { D.failedTop[key] = now(); }).finally(() => {
    D.loadingTop[key] = false;
    if (view === 'disc' || view === 'chart' || view === 'show') scheduleRender();
  });
}
async function feedFromItunes(id) { const j = await getJSON('https://itunes.apple.com/lookup?id=' + id); const r = (j.results || [])[0]; if (!r || !r.feedUrl) throw new Error('feed não encontrado'); return r.feedUrl; }
function listenBy() { const L = {}; for (const dev of Object.values(db.stats)) for (const d of Object.values(dev.days || {})) for (const [f, s] of Object.entries(d.f || {})) L[f] = (L[f] || 0) + s; return L; }
const subGenre = s => s.gid || CATMAP[(s.cat || '').toLowerCase()];
function genreWeights() {
  const w = {}; const L = listenBy();
  for (const s of Object.values(db.subs)) { const g = subGenre(s); if (!g) continue; w[g] = (w[g] || 0) + 1 + (L[s.url] || 0) / 1800; }
  return Object.entries(w).sort((a, b) => b[1] - a[1]).map(x => +x[0]);
}
function becauseList() { // até 2 podcasts que você mais ouve, cada um puxando a sua categoria
  const L = listenBy(); const seen = new Set();
  return Object.values(db.subs).filter(s => subGenre(s)).sort((a, b) => (L[b.url] || 0) - (L[a.url] || 0) || (b.lastDate || 0) - (a.lastDate || 0))
    .filter(s => { const g = subGenre(s); if (seen.has(g)) return false; seen.add(g); return true; }).slice(0, 2);
}
const isFollowing = r => r.feed ? !!sub(r.feed) : Object.values(db.subs).some(s => (s.title || '').toLowerCase() === (r.title || '').toLowerCase());
const followBtn = (r, cls) => isFollowing(r) ? `<span class="${cls || 'dplus'} on" aria-label="Seguindo">${I.ok.replace('#7BC47F', 'currentColor')}</span>` : `<button class="${cls || 'dplus'}" aria-label="Seguir ${esc(r.title)}" data-a="${r.feed ? 'sub' : 'subIt'}" data-x="${esc(r.feed || r.itunesId)}" data-y="${r.gid || ''}">${I.plus}</button>`;
const openAttr = r => `data-a="${r.feed ? 'preview' : 'previewIt'}" data-x="${esc(r.feed || r.itunesId)}"`;
const resultCard = r => `<div class="ep"><button class="tile" style="flex-direction:row;gap:12px;flex:1;min-width:0;align-items:center" ${openAttr(r)}>${cov(r.image, r.title, '54px', '12px', 12)}<span class="meta"><span class="t ell" style="font-weight:600">${esc(r.title)}</span><span class="m ell">${esc([r.author, r.cat].filter(Boolean).join(' · '))}</span></span></button>${followBtn(r)}</div>`;
const dots = (id, n) => n > 1 ? `<div class="dots" data-for="${id}">${Array.from({ length: n }, (_, i) => `<span class="${i ? '' : 'on'}"></span>`).join('')}</div>` : '';
const sectHead = (t, more, sub2) => `<div class="dhead"><div style="min-width:0">${sub2 ? `<span class="mut" style="font-size:13px">${sub2}</span>` : ''}<h2>${t}</h2></div>${more ? `<button class="dmore" data-a="go" data-x="chart" data-y="${more}">Ver tudo</button>` : ''}</div>`;
function featured(list, id) {
  const it = list.slice(0, 7);
  return `<div class="hcar snap" id="${id}">${it.map(r => `<div class="feat"><button class="feat-art" ${openAttr(r)}>${cov(r.image, r.title, '100%', '14px', 30).replace('width:100%;height:100%', 'width:100%;aspect-ratio:1')}</button>
    <div class="feat-tx"><span class="feat-tag">Destaque</span><button class="feat-t" ${openAttr(r)}>${esc(r.title)}</button><span class="mut ell" style="font-size:14px">${esc(r.author || '')}</span>${r.summary ? `<span class="feat-s">${esc(r.summary)}</span>` : ''}</div>${followBtn(r, 'dplus feat-plus')}</div>`).join('')}</div>${dots(id, it.length)}`;
}
function pagedList(list, id) {
  const pages = []; for (let i = 0; i < list.length && pages.length < 5; i += 4) pages.push(list.slice(i, i + 4));
  return `<div class="hcar snap" id="${id}">${pages.map((p, pi) => `<div class="tpage">${p.map((r, i) => `<div class="trow"><span class="trank">${pi * 4 + i + 1}</span><button class="tile" style="flex-direction:row;gap:12px;flex:1;min-width:0;align-items:center" ${openAttr(r)}>${cov(r.image, r.title, '64px', '10px', 13)}<span class="meta"><span class="t ell" style="font-size:16px">${esc(r.title)}</span><span class="m ell" style="font-size:13px">${esc(r.author || '')}</span></span></button>${followBtn(r)}</div>`).join('')}</div>`).join('')}</div>${dots(id, pages.length)}`;
}
function bigCards(list) {
  return `<div class="hcar">${list.slice(0, 12).map(r => `<div class="bcard"><button class="bart" ${openAttr(r)}>${cov(r.image, r.title, '100%', '12px', 24).replace('width:100%;height:100%', 'width:100%;aspect-ratio:1')}</button>${followBtn(r, 'dplus bplus')}<button class="bt ell" ${openAttr(r)}>${esc(r.title)}</button><span class="mut ell" style="font-size:13px">${esc(r.author || '')}</span></div>`).join('')}</div>`;
}
const loadingRow = '<div aria-busy="true" aria-label="Carregando">' + [0, 1, 2].map(() => '<div class="skrow"><span class="sk a"></span><span class="b"><i class="sk" style="width:70%"></i><i class="sk" style="width:40%"></i></span></div>').join('') + '</div>';
V.chart = () => {
  const gid = +arg || 0; loadTop(gid); const key = tk(gid), l = D.top[key];
  return `<div class="page" style="gap:18px"><button class="ib" data-a="back" aria-label="Voltar">${I.back}</button><header class="lt"><h1>Em alta${gid ? ' em ' + esc(gName(gid)) : ''}</h1></header>
    <section>${l ? l.map((r, i) => `<div class="row"><span class="trank">${i + 1}</span><div style="flex:1;min-width:0">${resultCard(r)}</div></div>`).join('') : D.failedTop[key] ? '<p class="mut">Não consegui carregar o ranking agora. Verifique a internet.</p>' : loadingRow}</section></div>`;
};
V.disc = () => {
  const g = D.genre || 0;
  loadTop(g);
  const quick = GENRES.slice(0, 8);
  const head = `<div class="page dpage">
    <header class="lt"><h1>Descobrir</h1></header>
    <label class="search" style="margin-top:-18px">${I.search}<span style="position:absolute;width:1px;height:1px;overflow:hidden">Buscar</span><input type="search" id="q" placeholder="Buscar podcasts ou colar link RSS" value="${esc(D.q)}" data-k="search" enterkeyhint="search"></label>
    ${myCountries().length > 1 ? `<div class="seg" role="group" aria-label="País dos rankings" style="overflow-x:auto">${myCountries().map(c => `<button class="${c === curCC() ? 'on' : ''}" data-a="ccPick" data-x="${c}">${esc(ccName(c))}</button>`).join('')}</div>` : ''}
    <div class="chips"><button class="chip ${g ? 'on' : ''}" data-a="cats">${g ? esc(gName(g)) : 'Todas as categorias'} <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>${g ? `<button class="chip" data-a="genre" data-x="0">Limpar</button>` : ''}${quick.filter(q => q[0] !== g).map(([id, t]) => `<button class="chip" data-a="genre" data-x="${id}">${t}</button>`).join('')}</div>`;
  if (D.loading || D.res) return head + (D.loading ? '<div class="row mut"><span class="spin"></span> Buscando…</div>' : `<section><div class="sect"><h2>Resultados</h2><button class="link" data-a="clearSearch">Limpar</button></div>${D.res.map(resultCard).join('') || '<p class="mut">Nada encontrado.</p>'}</section>`) + '</div>';
  const key = tk(g), top = D.top[key];
  let out = head;
  if (!g) out += `<section><div class="sect"><h2>O mundo está ouvindo</h2></div>${worldMap()}</section>`;
  out += `<section class="dband">${top ? featured(top, 'car-feat') : D.failedTop[key] ? '<p class="mut">Não consegui carregar os destaques agora. Verifique a internet.</p>' : loadingRow}</section>`;
  out += `<section>${sectHead(g ? 'Em alta em ' + esc(gName(g)) : 'Em alta', g || '0')}${top ? pagedList(top.slice(7), 'car-trend') : D.failedTop[key] ? '' : loadingRow}</section>`;
  if (!g) {
    for (const s of becauseList()) {
      const gid = subGenre(s); loadTop(gid); const l = D.top[tk(gid)];
      const items = l ? l.filter(r => !isFollowing(r)) : null;
      out += `<section><div class="dhead"><div class="row" style="gap:10px;min-width:0">${cov(s.image, s.title, '44px', '8px', 10)}<div style="min-width:0"><span class="mut" style="font-size:13px">Porque você gosta de</span><h2 class="ell">${esc(s.title)}</h2></div></div><button class="dmore" data-a="go" data-x="chart" data-y="${gid}">Ver tudo</button></div>${items ? (items.length ? bigCards(items) : '<p class="mut">Você já segue os mais ouvidos dessa categoria.</p>') : loadingRow}</section>`;
    }
    out += `<section>${sectHead('Categorias')}<div class="hcar">${GENRES.map(([id, t, c]) => `<button class="gcirc" data-a="genre" data-x="${id}"><span style="background:${c}">${esc(initials(t))}</span><b>${t}</b></button>`).join('')}</div></section>`;
    const extra = [...new Set([...genreWeights(), 1318, 1488, 1533])].filter(x => GENRES.some(gg => gg[0] === x)).slice(0, 3);
    for (const gid of extra) { loadTop(gid); const l = D.top[tk(gid)]; out += `<section>${sectHead('Em alta em ' + esc(gName(gid)), String(gid))}${l ? bigCards(l) : loadingRow}</section>`; }
    const seenPr = new Set(), podroll = [];
    for (const s of Object.values(db.subs)) for (const u of (s.podroll || [])) if (!sub(u) && !seenPr.has(u)) { seenPr.add(u); podroll.push({ u, by: s.title }); if (podroll.length >= 6) break; }
    if (podroll.length) out += `<section>${sectHead('Indicados pelos criadores')}<div style="display:flex;flex-direction:column;gap:8px">${podroll.map(({ u, by }) => `<button class="card row" style="padding:12px;border-radius:18px;color:var(--tx);text-align:left" data-a="preview" data-x="${esc(u)}"><span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><span class="ell" style="font-size:13px;font-weight:600">${esc(u.replace(/^https?:\/\//, ''))}</span><span class="mut" style="font-size:12px">indicado por ${esc(by)}</span></span></button>`).join('')}</div></section>`;
  } else {
    out += `<section>${sectHead('Mais em ' + esc(gName(g)))}${top ? bigCards(top.slice(27)) : loadingRow}</section>`;
  }
  return out + '</div>';
};
const MAP_CC = [['ca', 15, 22], ['us', 17, 34], ['mx', 14, 47], ['br', 29, 64], ['ar', 26, 80], ['gb', 43, 22], ['pt', 41, 36], ['es', 45, 41], ['fr', 47, 31], ['de', 51, 26], ['pl', 56, 25], ['se', 53, 15], ['it', 52, 39], ['tr', 59, 37], ['ae', 63, 45], ['za', 53, 68], ['in', 69, 47], ['kr', 81, 36], ['jp', 87, 33], ['au', 84, 68]];
function worldMap() {
  const cc = curCC(), top = D.top[tk(0)];
  return `<div class="worldmap" role="group" aria-label="Mapa de tendências por país">
    ${MAP_CC.map(([c, x, y]) => `<button class="pin ${c === cc ? 'sel' : ''}" style="left:${x}%;top:${y}%" data-a="ccPick" data-x="${c}" aria-label="Em alta em ${esc(ccName(c))}" title="${esc(ccName(c))}">${c.toUpperCase()}</button>`).join('')}
    <div class="map-foot"><b>Em alta em ${esc(ccName(cc))}</b><span class="mut">${top && top[0] ? '1. ' + esc(top[0].title) : 'carregando ranking…'}</span></div>
  </div>
  <p class="mut" style="font-size:12px;margin-top:8px">Sobre os rankings por país que o app já busca. Toque num país para ver o que está em alta lá; nenhum dado novo sai do aparelho.</p>`;
}
function discLoad() { }
// pontinhos dos carrosséis (agrupado por frame para evitar travamento na rolagem)
const snapRafs = new WeakMap();
document.addEventListener('scroll', ev => {
  const c = ev.target; if (!c || !c.classList || !c.classList.contains('snap')) return;
  if (snapRafs.get(c)) return;
  snapRafs.set(c, requestAnimationFrame(() => {
    snapRafs.delete(c);
    const d = document.querySelector('.dots[data-for="' + c.id + '"]'); if (!d) return;
    const w = c.firstElementChild ? c.firstElementChild.offsetWidth : c.clientWidth;
    const i = Math.round(c.scrollLeft / Math.max(1, w));
    d.querySelectorAll('span').forEach((s, k) => s.classList.toggle('on', k === i));
  }));
}, { capture: true, passive: true });
async function doSearch(q) {
  q = q.trim(); D.q = q; if (!q) { D.res = null; render(); return; }
  if (/^https?:\/\//i.test(q)) { go('show', q); return; }
  D.loading = true; render();
  try { D.res = await itunesSearch(q); } catch (e) { toast('Erro na busca: ' + e.message); D.res = []; }
  D.loading = false; render();
}

// ---- estatísticas
let period = 'Semana';
const statsMemo = {};
function aggStats(pName) {
  const p = pName || period;
  const mk = p + ':' + statsVer + ':' + dayKey(new Date());
  if (statsMemo[p] && statsMemo[p].k === mk) return statsMemo[p].v;
  const lim = { Semana: 7, 'Mês': 30, Ano: 365, Tudo: 1e5 }[p] || 7;
  const from = dayKey(new Date(now() - (lim - 1) * 864e5));
  const prevFrom = dayKey(new Date(now() - (2 * lim - 1) * 864e5));
  const A2 = { s: 0, m: 0, e: 0, prev: 0, f: {}, heat: Array.from({ length: 7 }, () => Array(12).fill(0)), days: {} };
  for (const dev of Object.values(db.stats)) for (const [k, d] of Object.entries(dev.days || {})) {
    A2.days[k] = (A2.days[k] || 0) + d.s;
    if (k >= from) { A2.s += d.s; A2.m += d.m; A2.e += d.e; for (const [f, s] of Object.entries(d.f || {})) A2.f[f] = (A2.f[f] || 0) + s; const dow = (new Date(k + 'T12:00').getDay() + 6) % 7; (d.h || []).forEach((v, h) => A2.heat[dow][h >> 1] += v); }
    else if (k >= prevFrom && lim < 1e5) A2.prev += d.s;
  }
  A2.snips = db.snips.filter(s => dayKey(new Date(s.created)) >= from).length;
  statsMemo[p] = { k: mk, v: A2 };
  return A2;
}
function weeklyReview() {
  const w = aggStats('Semana');
  if (!w.s && !w.snips) return '';
  const top = Object.entries(w.f).sort((x, y) => y[1] - x[1]);
  const cats = {}; top.forEach(([f, s]) => { const c = (sub(f) || {}).cat || 'Outros'; cats[c] = (cats[c] || 0) + s; });
  const topCat = Object.entries(cats).sort((x, y) => y[1] - x[1])[0];
  const resume = Object.keys(db.prog).filter(id => ep(id) && posOf(id) > 5 && now() - (db.prog[id].t || 0) > 2 * 864e5)
    .sort((x, y) => (db.prog[x].t || 0) - (db.prog[y].t || 0)).slice(0, 3);
  const weekSnips = db.snips.filter(s => now() - s.created < 7 * 864e5);
  return `<section class="card" style="padding:18px;display:flex;flex-direction:column;gap:10px">
    <div class="sect" style="margin:0"><h2 style="font-size:16px">Sua semana</h2><span class="mut" style="font-size:12px">revisão semanal, sem cobrança</span></div>
    <p style="font-size:14px;line-height:1.6;color:rgba(255,255,255,.85)">Você ouviu <b>${fmtH(w.s)}</b>${top[0] ? ', mais de <b>' + esc((sub(top[0][0]) || {}).title || 'um podcast') + '</b>' : ''}${topCat ? ', sobretudo <b>' + esc(topCat[0].toLowerCase()) + '</b>' : ''}. ${w.e} episódio${w.e === 1 ? '' : 's'} concluído${w.e === 1 ? '' : 's'}${weekSnips.length ? ' e ' + weekSnips.length + ' dito' + (weekSnips.length > 1 ? 's' : '') + ' guardado' + (weekSnips.length > 1 ? 's' : '') : ''}.</p>
    ${db.set.healthOn ? '<p class="mut" style="font-size:13px">Passos e calorias enquanto ouve: estrutura preparada, aguardando o Health Connect no Android. Ainda não lê dados de saúde.</p>' : ''}
    ${resume.length ? `<div><span class="lbl">Para retomar, quando quiser</span><div class="list" style="margin-top:8px">${resume.map(id => epRow(id)).join('')}</div></div>` : ''}
  </section>`;
}

V.ditos = () => {
  const a = aggStats('Semana');
  return `<div class="page">${masthead()}
    <header class="lt"><div><h1>Ditos guardados</h1><p class="mut" style="margin-top:6px;font-size:15px">Ditos ouvidos atrás da cortina e retidos, com nota, coleções e clip.</p></div>
    <button class="btn sm" data-a="snipExport">Exportar Markdown</button></header>
    <div class="row" style="gap:8px;flex-wrap:wrap">
      <select class="sel" data-c="snipSort" aria-label="Ordenar ditos">${[['date', 'Mais recentes'], ['at', 'Pelo minuto'], ['ep', 'Pelo episódio']].map(([k, t]) => `<option value="${k}" ${snipSort === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
      ${snipCols().map(c => `<button class="chip ${snipCol === c ? 'on' : ''}" data-a="snipCol" data-x="${esc(c)}">${esc(c)}</button>`).join('')}
      ${snipCol ? '<button class="chip" data-a="snipCol" data-x="">Todas</button>' : ''}
      ${db.snips.length ? '<button class="btn sm pri" data-a="briefPlay">Ouvir o Brief</button>' : ''}
    </div>
    ${snipsSorted().length ? `<div class="snip-grid ditos-grid">${snipsSorted().map(x => snipCard(x)).join('')}</div>` : '<div class="card empty"><b>Nenhum dito guardado ainda</b><span>No player, toque no marcador para guardar o trecho que está tocando.</span></div>'}
    ${weeklyReview()}
    <section><div class="sect"><h2>A tua semana, em números</h2><button class="link" data-a="go" data-x="stats">Estatísticas completas</button></div>
      <div class="bento">
        <div class="card"><b style="font-size:24px">${fmtH(a.s)}</b><div class="mut" style="font-size:12px">tempo de escuta</div></div>
        <div class="card"><b style="font-size:24px">${a.e}</b><div class="mut" style="font-size:12px">episódios concluídos</div></div>
        <div class="card"><b style="font-size:24px">${db.snips.length}</b><div class="mut" style="font-size:12px">ditos guardados</div></div>
        <div class="card"><b style="font-size:24px">${Object.keys(db.favEps || {}).length}</b><div class="mut" style="font-size:12px">favoritos</div></div>
      </div></section>
  </div>`;
};
V.stats = () => {
  const a = aggStats();
  const saved = Math.max(0, a.m - a.s);
  const top = Object.entries(a.f).sort((x, y) => y[1] - x[1]);
  const maxF = top[0] ? top[0][1] : 1;
  const people = {}; top.forEach(([f, s]) => { const au = (sub(f) || {}).author || 'Desconhecido'; people[au] = (people[au] || 0) + s; });
  const cats = {}; top.forEach(([f, s]) => { const c = (sub(f) || {}).cat || 'Outros'; cats[c] = (cats[c] || 0) + s; });
  const catList = Object.entries(cats).sort((x, y) => y[1] - x[1]).slice(0, 5); const catTot = catList.reduce((x, c) => x + c[1], 0) || 1;
  const hmax = Math.max(1, ...a.heat.flat());
  const lv = v => v === 0 ? '#1A1D23' : v / hmax > 0.75 ? 'var(--acc)' : v / hmax > 0.4 ? '#B08236' : v / hmax > 0.15 ? '#6E5428' : '#3A3020';
  let best = [0, 0, 0]; a.heat.forEach((r, d) => r.forEach((v, b) => { if (v > best[0]) best = [v, d, b]; }));
  const delta = period !== 'Tudo' && a.prev ? Math.round((a.s - a.prev) / a.prev * 100) : null;
  const dec = new Date().getMonth() === 11;
  return `<div class="page">${masthead()}
    <header class="lt"><h1>Estatísticas</h1></header>
    <div class="seg" style="max-width:460px">${['Semana', 'Mês', 'Ano', 'Tudo'].map(p => `<button class="${p === period ? 'on' : ''}" data-a="period" data-x="${p}">${p}</button>`).join('')}</div>
    ${!a.s ? '<div class="card empty"><b>Ainda sem dados</b><span class="mut" style="font-size:13px">Ouça alguns episódios e suas estatísticas aparecem aqui.</span></div>' : `
    <div class="bento">
      <div class="card span2" style="display:flex;flex-direction:column;gap:4px;padding:20px"><span class="mut" style="font-size:13px">Tempo ouvindo</span><span style="font-size:44px;font-weight:700;letter-spacing:-.04em">${fmtH(a.s)}</span>${delta != null ? `<span style="font-size:13px;color:${delta >= 0 ? 'var(--ok)' : 'var(--mut)'}">${delta >= 0 ? '+' : ''}${delta}% que o período anterior</span>` : ''}</div>
      <div class="card span2" style="display:flex;flex-direction:column;gap:6px;padding:20px"><span class="mut" style="font-size:13px">Tempo economizado com a velocidade</span><span style="font-size:34px;font-weight:700;letter-spacing:-.03em;color:var(--acc)">${fmtH(saved)}</span><span class="mut" style="font-size:12px">Você ouviu ${fmtH(a.m)} de áudio em ${fmtH(a.s)}</span></div>
      <div class="card"><b style="font-size:24px">${a.e}</b><div class="mut" style="font-size:12px">episódios concluídos</div></div>
      <div class="card"><b style="font-size:24px">${Object.keys(db.favEps || {}).length}</b><div class="mut" style="font-size:12px">episódios favoritos</div></div>
      <div class="card"><b style="font-size:24px">${a.snips}</b><div class="mut" style="font-size:12px">ditos guardados</div></div>
      <div class="card"><b style="font-size:24px">${top.length}</b><div class="mut" style="font-size:12px">podcasts diferentes</div></div>
    </div>
    ${weeklyReview()}
    <div class="two">
      <section class="card" style="padding:18px"><div class="sect"><h2 style="font-size:16px">Quando você ouve</h2><span class="mut" style="font-size:12px">dia × horário</span></div>
        <div style="display:flex;flex-direction:column;gap:3px">${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d, i) => `<div class="heat"><span class="mut" style="font-size:10px">${d}</span>${a.heat[i].map(v => `<span class="c" style="background:${lv(v)}"></span>`).join('')}</div>`).join('')}
        <div class="heat" style="margin-top:4px"><span></span><span class="mut" style="font-size:9px;grid-column:span 3">0h</span><span class="mut" style="font-size:9px;grid-column:span 3">6h</span><span class="mut" style="font-size:9px;grid-column:span 3">12h</span><span class="mut" style="font-size:9px;grid-column:span 3">18h</span></div></div>
        ${best[0] > 0 ? `<p class="mut" style="font-size:12px;margin-top:12px">Seu horário forte: ${['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'][best[1]]}, entre ${best[2] * 2}h e ${best[2] * 2 + 2}h.</p>` : ''}</section>
      <section><div class="sect"><h2 style="font-size:16px">O que você ouviu</h2></div><div style="display:flex;flex-direction:column;gap:14px">${top.slice(0, 6).map(([f, s]) => { const p = sub(f) || { title: 'Podcast removido' }; return `<div class="row">${cov(p.image, p.title, '42px', '12px', 10)}<div style="flex:1;display:flex;flex-direction:column;gap:6px;min-width:0"><div class="row" style="justify-content:space-between;font-size:13px"><b class="ell" style="font-weight:600">${esc(p.title)}</b><span class="mut">${fmtH(s)}</span></div><div style="height:6px;border-radius:3px;background:#1D2027"><div style="height:6px;border-radius:3px;width:${s / maxF * 100}%;background:${colorOf(p.title)}"></div></div></div></div>`; }).join('')}</div>
        <div class="sect" style="margin-top:26px"><h2 style="font-size:16px">De quem você ouviu</h2></div><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">${Object.entries(people).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([n, s]) => `<div class="card row" style="padding:10px;border-radius:16px;gap:10px"><span style="width:34px;height:34px;border-radius:17px;background:${colorOf(n)};color:#0C0D10;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;flex-shrink:0">${esc(initials(n))}</span><span style="display:flex;flex-direction:column;gap:2px;min-width:0"><span class="ell" style="font-size:13px;font-weight:600">${esc(n)}</span><span class="mut" style="font-size:11px">${fmtH(s)}</span></span></div>`).join('')}</div></section>
    </div>
    <section class="card" style="display:flex;flex-direction:column;gap:12px"><h2 style="font-size:16px">Por categoria</h2><div class="bars">${catList.map(([c, s]) => `<div style="width:${s / catTot * 100}%;background:${colorOf(c)}"></div>`).join('')}</div><div class="wrapchips" style="font-size:12px;color:#C7CCD6;gap:14px">${catList.map(([c, s]) => `<span class="row" style="gap:6px"><span style="width:8px;height:8px;border-radius:2px;background:${colorOf(c)}"></span>${esc(c)} · ${Math.round(s / catTot * 100)}%</span>`).join('')}</div></section>`}
    <section style="border-radius:26px;background:#17131F;border:1px solid #2A2238;padding:22px;display:flex;flex-direction:column;gap:8px"><span class="lbl" style="color:#C3A6E6">Retrospectiva ${new Date().getFullYear()}</span><h2 style="font-size:22px">Seu ano em podcasts</h2>${dec ? `<button class="btn pri" style="align-self:flex-start" data-a="wrapped">Ver minha retrospectiva</button>` : `<p style="font-size:13px;color:#B9AFC9;line-height:1.5">Disponível em dezembro: seus programas do ano, quem você mais ouviu e quanto tempo economizou. Tudo calculado no aparelho.</p>`}</section>
    <p class="mut" style="font-size:12px">As estatísticas ficam nos seus aparelhos e, se você sincroniza, no seu gist do GitHub. Você pode desligar em Ajustes.</p>
  </div>`;
};

// ---- ajustes
const row = (t, sub2, ctl) => `<div class="setr"><span class="tx"><b>${t}</b>${sub2 ? `<small>${sub2}</small>` : ''}</span>${ctl}</div>`;
const sw = (k, label) => `<button class="sw ${db.set[k] ? 'on' : ''}" role="switch" aria-checked="${!!db.set[k]}" aria-label="${esc(label)}" data-a="setToggle" data-x="${k}"><span></span></button>`;
const sel = (k, opts) => `<select class="sel" data-c="set" data-k="${k}">${opts.map(([v, t]) => `<option value="${v}" ${String(db.set[k]) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
const act = (label, a, x) => `<button class="btn sm" data-a="${a}" ${x != null ? `data-x="${x}"` : ''}>${label}</button>`;
let dlSize = null, dlSizeLoading = false;
V.set = () => {
  if (dlSize == null && !dlSizeLoading) { dlSizeLoading = true; inv('downloads_size').then(n => { dlSize = n; if (view === 'set') scheduleRender(); }).catch(() => { dlSize = 0; }).finally(() => { dlSizeLoading = false; }); }
  const g = SY.on();
  const when = SY.last ? ' · sincronizado ' + fmtDate(SY.last).toLowerCase() + ' às ' + new Date(SY.last).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  const groups = [
    ['Conta e sincronização', [
      g ? row('GitHub', esc('@' + (SY.user || '')) + when + (SY.err ? '<br><span style="color:#E07A5F">' + esc(SY.err) + '</span>' : ''), act(SY.busy ? 'Sincronizando…' : 'Sincronizar', 'syNow')) : row('Sincronizar pelo GitHub', 'Guarda inscrições, fila, progresso, ditos e estatísticas num gist secreto da sua conta. É assim que o celular e o PC ficam iguais.', act('Conectar', 'syConnect')),
      g ? row('Desconectar', 'Os dados continuam neste aparelho e no gist', act('Desconectar', 'syLogout')) : ''
    ]],
    ['Reprodução', [
      row('Velocidade padrão', 'Cada podcast pode ter a sua', sel('speed', [0.8, 1, 1.1, 1.2, 1.3, 1.5, 1.7, 2, 2.5, 3].map(v => [v, String(v).replace('.', ',') + '×']))),
      row('Voltar', '', sel('back', [5, 10, 15, 30].map(v => [v, v + ' s']))),
      row('Avançar', '', sel('fwd', [10, 15, 30, 45, 60].map(v => [v, v + ' s']))),
      row('Reprodução contínua', 'Toca o próximo da fila ao terminar', sw('cont', 'Reprodução contínua')),
      row('Voltar 5 s ao retomar', 'Depois de pausas maiores que 1 minuto', sw('resume5', 'Voltar 5 s ao retomar'))
    ]],
    ['Caixa de entrada e fila', [
      row('Usar caixa de entrada', 'Desligado, os episódios novos vão direto para a fila', sw('inbox', 'Usar caixa de entrada')),
      row('Arquivar da caixa de entrada', 'Episódios esquecidos saem sozinhos', sel('archDays', [[0, 'Nunca'], [7, 'Após 7 dias'], [14, 'Após 14 dias'], [30, 'Após 30 dias']])),
      row('Por podcast na caixa', 'Quantos episódios de cada podcast aparecem antes de agrupar numa pilha', sel('inboxLimit', [[1, '1'], [2, '2'], [3, '3'], [5, '5'], [0, 'Sem limite']])),
      row('Horário de dormir', 'Se estiver tocando, pausa ao chegar essa hora', `<input type="time" class="sel" data-c="bedtime" value="${esc(db.set.bedtime || '')}" aria-label="Horário de dormir">`)
    ]],
    ['Downloads', [
      row('Apagar depois de ouvido', '', sw('delPlayed', 'Apagar depois de ouvido')),
      row('Manter por podcast', 'Downloads mais antigos são apagados', sel('keep', [[0, 'Todos'], [1, 'Último'], [3, 'Últimos 3'], [5, 'Últimos 5'], [10, 'Últimos 10']])),
      row('Espaço usado', dlSize == null ? '…' : (dlSize / 1048576).toFixed(0) + ' MB', act('Apagar todos', 'dlClear'))
    ]],
    ['Biblioteca e feeds', [
      row('Atualizar ao abrir', '', sw('refreshStart', 'Atualizar ao abrir')),
      row('Atualizar agora', Object.keys(db.subs).length + ' podcasts', act('Atualizar', 'refresh')),
      row('Importar XML / OPML', 'Inscrições de outro app ou o XML (RSS) de um podcast', act('Importar', 'opmlImport')),
      row('Exportar OPML', 'Backup das inscrições', act('Exportar', 'opmlExport')),
      row('Compartilhar minha lista', 'Um link com os feeds codificados nele, sem servidor no meio', act('Copiar link', 'shareList')),
      row('Países', 'Os rankings e destaques que você quer ver no Descobrir', `<button class="btn sm" data-a="ccSheet">${esc(myCountries().slice(0, 2).map(ccName).join(', ') + (myCountries().length > 2 ? ' +' + (myCountries().length - 2) : ''))}</button>`),
      row('País principal', 'Usado nas buscas e aberto primeiro no Descobrir', sel('country', myCountries().map(c => [c, ccName(c)])))
    ]],
    ['Ditos', [
      row('Exportar ditos', db.snips.length + ' salvos · Markdown, pronto para o Obsidian', act('Exportar', 'snipExport')),
      row('Ouvir Brief', 'Seus ditos em sequência, como um episódio seu', act('Ouvir', 'briefPlay'))
    ]],
    ['Notícias relacionadas', [
      row('Suas fontes RSS', (db.set.newsFeeds || []).length ? (db.set.newsFeeds || []).map(u => esc(u)).join('<br>') : 'Nenhuma fonte ainda. As notícias do player vêm só dos RSS que você escolher e são filtradas no aparelho.', act('Adicionar RSS', 'newsAdd')),
      ...(db.set.newsFeeds || []).map(u => row(esc(u), '', `<button class="btn sm" data-a="newsDel" data-x="${esc(u)}">Remover</button>`))
    ]],
    ['Aparência', [
      row('Idioma', 'Português (Brasil), English (UK), Français, Deutsch. Por padrão, segue o sistema', sel('lang', LANGS.map(([v, l]) => [v, v === '' ? tt('system_lang') : l]))),
      row('Cor de destaque', '', `<span class="row" style="gap:8px">${['#F5B544', '#C8F169', '#4FB3BF', '#B48EE0', '#E26D9A'].map(c => `<button aria-label="Cor ${c}" data-a="accent" data-x="${c}" style="width:30px;height:30px;border-radius:15px;background:${c};border:${db.set.accent === c ? '3px solid #F3F4F6' : '0'}"></button>`).join('')}</span>`),
      row('Efeito de vidro', 'Barra de abas e mini player translúcidos, flutuando sobre o conteúdo', sw('glass', 'Efeito de vidro')),
      row('Aba inicial', '', sel('tab', TABS.map(([k, t]) => [k, t])))
    ]],
    ['Privacidade', [
      row('Registrar estatísticas', 'Usadas pela aba Estatísticas e pelas sugestões', sw('stats', 'Registrar estatísticas')),
      row('Apagar estatísticas', '', act('Apagar', 'statsClear')),
      row('Apagar todos os dados', 'Inscrições, fila, histórico e ajustes deste aparelho', act('Apagar tudo', 'wipe'))
    ]],
    ['Em breve', [
      row('Cortar silêncio e realçar voz', 'Estrutura preparada e desligada: precisa de processamento de áudio nativo no Android, ainda não funciona', sw('trimSilence', 'Cortar silêncio (preparado)')),
      row('Realçar voz (Voice Boost)', 'Preparado e desligado, pelo mesmo motivo', sw('voiceBoost', 'Realçar voz (preparado)')),
      row('Passos e calorias enquanto ouve', 'Estrutura preparada e desligada: precisa da permissão do Health Connect no Android, ainda não lê dados de saúde', sw('healthOn', 'Saúde enquanto ouve (preparado)')),
      row('Transcrição gerada no aparelho', 'Por enquanto, só quando o podcast publica a transcrição; resumo e capítulos já são gerados aqui a partir dela', '')
    ]]
  ];
  return `<div class="page">${masthead()}<header class="lt"><h1>Ajustes</h1></header><div class="sets">${groups.map(([t, rows]) => `<section style="display:flex;flex-direction:column;gap:8px"><h2 class="lbl">${t}</h2><div class="setg">${rows.join('')}</div></section>`).join('')}</div>
    <p class="mut" style="font-size:12px;text-align:center">Akusma ${esc(window.BUILD.v)} · <button class="link" data-a="url" data-x="https://github.com/rafaelpalvador/podcast-app/releases">novidades e downloads</button></p></div>`;
};

V.lista = () => {
  let feeds = [];
  try { feeds = JSON.parse(unb64url(arg || '')); } catch (e) { }
  feeds = (Array.isArray(feeds) ? feeds : []).filter(u => /^https?:\/\//.test(u));
  const novos = feeds.filter(u => !sub(u));
  return `<div class="page" style="gap:18px"><button class="ib" data-a="back" aria-label="Voltar">${I.back}</button>
    <header class="lt"><div><h1>Lista compartilhada</h1><p class="mut" style="margin-top:6px;font-size:15px">${feeds.length} podcast${feeds.length === 1 ? '' : 's'} neste link · ${novos.length} novo${novos.length === 1 ? '' : 's'} para você</p></div></header>
    ${feeds.length ? `<div class="wrapchips"><button class="btn pri" data-a="listaImport" data-x="${esc(arg || '')}" ${novos.length ? '' : 'disabled'}>Seguir ${novos.length ? 'os ' + novos.length + ' novos' : 'todos'}</button></div>
    <div class="setg">${feeds.map(u => `<div class="setr"><span class="tx"><b>${esc(feedTitle(u) || u.replace(/^https?:\/\//, ''))}</b><small>${sub(u) ? 'você já segue' : esc(u)}</small></span>${sub(u) ? I.ok : `<button class="btn sm" data-a="sub" data-x="${esc(u)}">Seguir</button>`}</div>`).join('')}</div>`
    : '<div class="card empty"><span>Este link de lista não tem podcasts válidos.</span></div>'}
  </div>`;
};

// ---- player
V.player = () => {
  const e = ep(db.cur);
  if (!e) return `<div class="page"><button class="ib" data-a="back" aria-label="Voltar">${I.down}</button><div class="card empty"><span class="mut">Nada tocando agora.</span></div></div>`;
  const x = X[db.cur] || { ch: [], tr: [], loading: true };
  const d = A.duration || e.dur || 0;
  const ci = curIdx(x.ch);
  const tabs = [['rs', 'Resumo'], ['ch', 'Capítulos'], ['tr', 'Transcrição'], ['sn', 'Ditos'], ['nw', 'Notícias'], ['nt', 'Notas']];
  if (ptab === 'nw') loadNews(false);
  const mySnips = db.snips.filter(s => s.ep === db.cur);
  const sp = String(A.playbackRate || 1).replace('.', ',');
  const img = epImg(e);
  coverTint(img);
  let body = '';
  if (ptab === 'rs') body = `<p style="font-size:15px;line-height:1.65;color:rgba(255,255,255,.88)">${esc(x.summary || localSummary(e, x.tr))}</p>
    <p class="pv-mut" style="font-size:12px;margin-top:10px">Resumo local, gerado no aparelho a partir da descrição${x.tr.length ? ' e da transcrição publicada' : ''}. Nenhum áudio ou texto sai daqui.</p>
    ${db.set.healthOn ? '<p class="pv-mut" style="font-size:13px;margin-top:12px">Saúde nesta escuta: aguardando o Health Connect no Android (preparado, ainda não lê passos).</p>' : ''}
    <div class="wrapchips" style="margin-top:14px"><button class="pv-chip" data-a="favToggle" data-x="${db.cur}">${favOf(db.cur) ? '★ Favorito' : '☆ Favoritar'}</button><button class="pv-chip" data-a="archiveEp" data-x="${db.cur}">${db.archived[db.cur] ? 'Desarquivar' : 'Arquivar episódio'}</button></div>`;
  if (ptab === 'ch') body = x.ch.length ? (x.chGen ? '<p class="pv-mut" style="font-size:12px;margin-bottom:8px">Capítulos gerados no aparelho a partir da transcrição publicada.</p>' : '') + x.ch.map((c, i) => `<button class="chap ${i === ci ? 'cur' : ''}" data-i="${i}" data-a="seekTo" data-x="${c.at}"><span class="chn">${i + 1}</span><span style="flex:1">${esc(c.t)}</span><span class="cht">${fmtT(c.at)}</span></button>`).join('') : `<p class="pv-mut">${x.loading ? 'Carregando…' : 'Este episódio não tem capítulos.' + ((e.transcripts || []).length ? '' : ' Sem transcrição publicada, não dá para gerar capítulos no aparelho.')}</p>`;
  if (ptab === 'nw') {
    const rel = relatedNews(e);
    body = !(db.set.newsFeeds || []).length
      ? `<p class="pv-mut" style="line-height:1.55">Nenhuma fonte de notícias cadastrada. Em Ajustes, adicione os RSS dos jornais que você escolher; as notícias relacionadas são filtradas aqui no aparelho, sem mandar o tema do episódio para buscador nenhum.</p><button class="pv-chip" data-a="go" data-x="set">Abrir Ajustes</button>`
      : NEWS.loading && !NEWS.items.length ? '<p class="pv-mut">Carregando suas fontes…</p>'
      : rel.length ? rel.map(n => `<button class="news-row" data-a="url" data-x="${esc(n.link)}"><span class="t">${esc(n.title)}</span><span class="mut">${esc(n.src)}${n.date ? ' · ' + fmtDate(n.date) : ''}</span>${n.desc ? `<span class="mut" style="font-size:13px;line-height:1.45">${esc(n.desc)}</span>` : ''}</button>`).join('')
      : '<p class="pv-mut">Nada relacionado nas suas fontes agora.</p>';
  }
  if (ptab === 'tr') { const pos = A.currentTime || posOf(db.cur); body = x.tr.length ? x.tr.map((c, i) => `<p class="cue ${c.at > pos + 120 && !trReveal.has(db.cur) ? 'spoiler' : ''}" data-i="${i}" ${c.at >= 0 ? `data-a="seekTo" data-x="${c.at}"` : ''}>${c.who ? `<small>${esc(c.who)}</small>` : ''}${esc(c.t)}</p>`).join('') + (trReveal.has(db.cur) ? '' : '<button class="pv-chip" data-a="trReveal" data-x="' + db.cur + '">Mostrar o que vem depois</button>') : `<p class="pv-mut">${x.loading ? 'Carregando…' : 'Este podcast não publica transcrição.'}</p>`; }
  if (ptab === 'sn') body = snipsSorted(mySnips, true).map(s => `<div class="pv-snip-row"><button class="pv-snip" data-a="seekTo" data-x="${s.at}"><span class="cht">${fmtT(s.at)}</span><span>${s.title ? '<b>' + esc(s.title) + '</b> · ' : ''}${s.q ? '“' + esc(s.q) + '”' : 'Dito guardado'}${s.note ? '<br><span class="pv-mut">' + esc(s.note) + '</span>' : ''}</span></button><button class="pv-ic sm" data-a="snipEdit" data-x="${s.id}" aria-label="Editar dito">${I.more}</button></div>`).join('') + `<p class="pv-mut" style="font-size:13px">Toque no marcador ao lado do título para salvar o trecho que está tocando. Depois, edite título, nota, coleção e o início e fim do clip.</p>`;
  if (ptab === 'nt') body = `<p style="font-size:15px;line-height:1.6;color:rgba(255,255,255,.82);white-space:pre-line">${esc(e.desc || 'Sem descrição.')}</p>${e.link ? `<button class="pv-chip" data-a="url" data-x="${esc(e.link)}">Abrir página do episódio</button>` : ''}`;
  const sleepTxt = sleep === 'end' ? 'Fim do ep.' : typeof sleep === 'number' ? fmtT(Math.ceil((sleep - now()) / 1000)) : '';
  return `<div class="pv">
    <div class="pv-top" id="pvgrab"><span class="grab"></span>
      <div class="row" style="justify-content:space-between;width:100%">
        <button class="pv-ic" data-a="back" aria-label="Fechar player">${I.down}</button>
        <span class="pv-from"><small>A escutar · Tocando de</small><span class="ell">${db.queue.length ? 'sua fila · ' + db.queue.length + ' a seguir' : esc(feedTitle(e.feed))}</span></span>
        <button class="pv-ic" data-a="epinfo" data-x="${db.cur}" aria-label="Mais opções">${I.more}</button>
      </div></div>
    <div class="pv-grid">
      <div class="pv-ring" style="--ring:${d ? Math.min(100, Math.max(0, (A.currentTime || posOf(db.cur)) / d * 100)) : 0}%"><div class="pv-art ${A.paused ? 'paused' : ''}" id="pvart">${cov(img, feedTitle(e.feed), '100%', '18px', 56).replace('width:100%;height:100%', 'width:100%;aspect-ratio:1')}</div></div>
      <div class="pv-main">
        <div class="pv-meta"><div style="flex:1;min-width:0">
          <span class="pv-ch" id="chlabel">${ci >= 0 ? esc(x.ch[ci].t) : ''}</span>
          <h1 class="pv-title">${esc(e.title)}</h1>
          <button class="pv-show" data-a="go" data-x="show" data-y="${esc(e.feed)}">${esc(feedTitle(e.feed))}</button></div>
          <button class="pv-ic sm ${mySnips.length ? 'on' : ''}" data-a="snip" aria-label="Guardar este dito">${I.snip}</button></div>
        <div class="pv-scrub" id="pvscrub"><div class="trk"><span class="fill" id="pfill"></span>${d ? x.ch.map(c => c.at > 0 && c.at < d ? `<span class="mk" style="left:${c.at / d * 100}%"></span>` : '').join('') : ''}</div><span class="knob" id="pknob"></span></div>
        <div class="pv-times"><span id="pt1">0:00</span><span id="pt2"></span></div>
        <div class="pv-ctrl">
          <button class="pv-ic lg" data-a="skip" data-x="-1" aria-label="Voltar ${db.set.back} segundos">${skipIcon(-1, db.set.back)}</button>
          <button class="pv-play${buffering ? ' buf' : ''}" id="bigplay" data-a="toggle" aria-label="${A.paused ? 'Tocar' : 'Pausar'}">${A.paused ? PLAYL : PAUSEL}</button>
          <button class="pv-ic lg" data-a="skip" data-x="1" aria-label="Avançar ${db.set.fwd} segundos">${skipIcon(1, db.set.fwd)}</button>
        </div>
        <div class="pv-tools">
          <button class="pv-tool" data-a="speed" aria-label="Velocidade"><b>${sp}×</b></button>
          <button class="pv-tool ${sleep ? 'on' : ''}" data-a="sleep" aria-label="Timer de sono">${I.moon}${sleepTxt ? `<small id="sleeptxt">${sleepTxt}</small>` : ''}</button>
          <button class="pv-tool" data-a="chap" data-x="-1" aria-label="Capítulo anterior" ${x.ch.length ? '' : 'disabled'}>${I.prevc}</button>
          <button class="pv-tool" data-a="chap" data-x="1" aria-label="Próximo capítulo" ${x.ch.length ? '' : 'disabled'}>${I.nextc}</button>
          <button class="pv-tool ${DL[db.cur] ? 'on' : ''}" data-a="download" data-x="${db.cur}" aria-label="${DL[db.cur] ? 'Baixado' : 'Baixar'}">${DLING[db.cur] ? '<span class="spin"></span>' : DL[db.cur] ? I.ok.replace('#7BC47F', 'currentColor') : I.dl}</button>
        </div>
      </div>
      <div class="pv-panel">
        <div class="pv-tabs">${tabs.map(([k, t]) => `<button class="${ptab === k ? 'on' : ''}" data-a="ptab" data-x="${k}">${t}</button>`).join('')}</div>
        <div class="pv-body">${body}</div>
      </div>
    </div>
  </div>`;
};
const PLAYL = '<svg width="44" height="44" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.2-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>';
const PAUSEL = '<svg width="44" height="44" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5.5" y="4" width="4.5" height="16" rx="1.4"/><rect x="14" y="4" width="4.5" height="16" rx="1.4"/></svg>';
function skipIcon(dir, sec) {
  const arc = dir < 0 ? '<path d="M12 4.5A7.5 7.5 0 1 1 4.5 12"/><path d="M12 1.5 8.5 4.5 12 7.5"/>' : '<path d="M12 4.5A7.5 7.5 0 1 0 19.5 12"/><path d="M12 1.5 15.5 4.5 12 7.5"/>';
  return `<svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${arc}<text x="12" y="15.2" text-anchor="middle" font-size="6.6" font-weight="700" fill="currentColor" stroke="none" font-family="system-ui,sans-serif">${sec}</text></svg>`;
}
// Cor da capa: baixa a imagem pelo lado nativo (sem bloqueio de CORS) e tira a cor marcante
const TINT = (() => { try { return JSON.parse(localStorage.getItem('pc:tint') || '{}'); } catch (e) { return {}; } })();
const TINTING = {};
let tintFor = '', tintSaveT = 0;
function saveTint() {
  clearTimeout(tintSaveT);
  tintSaveT = setTimeout(() => {
    const ks = Object.keys(TINT);
    if (ks.length > 200) ks.slice(0, ks.length - 200).forEach(k => delete TINT[k]);
    try { localStorage.setItem('pc:tint', JSON.stringify(TINT)); } catch (e) { }
  }, 1000);
}
function applyTint(c) {
  const m = $('#main'); if (!m) return;
  const [r, g, b] = c || [40, 44, 52];
  const mix = (k, base) => `rgb(${Math.round(r * k + base)},${Math.round(g * k + base)},${Math.round(b * k + base)})`;
  m.style.setProperty('--pv1', mix(0.62, 4)); m.style.setProperty('--pv2', mix(0.26, 2)); m.style.setProperty('--pv3', '#000');
  m.style.setProperty('--tint', `${r},${g},${b}`);
}
async function decodeBlob24(blob) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob, { resizeWidth: 24, resizeHeight: 24, resizeQuality: 'low' });
      return { src: bmp, close: () => bmp.close && bmp.close() };
    } catch (e) {
      try {
        const bmp = await createImageBitmap(blob);
        return { src: bmp, close: () => bmp.close && bmp.close() };
      } catch (e2) { }
    }
  }
  const u = URL.createObjectURL(blob);
  try {
    const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = u; });
    return { src: img, close: () => URL.revokeObjectURL(u) };
  } catch (e) { URL.revokeObjectURL(u); throw e; }
}
async function fetchTint(url) {
  if (!url || TINT[url] || TINTING[url]) return TINT[url];
  TINTING[url] = true;
  let dec = null;
  try {
    let blob;
    try { if (!HAS_THUMB) throw 0; const r = await fetch(thumbUrl(url, 160)); if (!r.ok) throw 0; blob = await r.blob(); }
    catch (x) { const r = await inv('http_req', { method: 'GET', url, headers: {}, body: null }); blob = new Blob([b64d(r.body)]); }
    dec = await decodeBlob24(blob);
    const cv = document.createElement('canvas'); cv.width = cv.height = 24; const cx = cv.getContext('2d'); cx.drawImage(dec.src, 0, 0, 24, 24);
    const px = cx.getImageData(0, 0, 24, 24).data; let best = null, R = 0, G = 0, B = 0, n = 0;
    for (let i = 0; i < px.length; i += 4) {
      const [a, b2, c] = [px[i], px[i + 1], px[i + 2]]; const mx = Math.max(a, b2, c), mn = Math.min(a, b2, c); const sat = mx ? (mx - mn) / mx : 0;
      R += a; G += b2; B += c; n++;
      const score = sat * (mx / 255) * (mx > 40 && mx < 245 ? 1 : 0.3); if (!best || score > best[0]) best = [score, a, b2, c];
    }
    const col = best && best[0] > 0.18 ? [best[1], best[2], best[3]] : [R / n, G / n, B / n];
    TINT[url] = col.map(Math.round); saveTint();
  } catch (err) { TINT[url] = null; }
  finally { if (dec) try { dec.close(); } catch (e) { } }
  delete TINTING[url];
  return TINT[url];
}
function tintOf(url) { // "r,g,b" ou null (e busca em segundo plano)
  const c = TINT[url]; if (c) return c.join(',');
  if (url && c === undefined) fetchTint(url).then(x => { if (x && (view === 'home' || view === 'show')) scheduleRender(); });
  return null;
}
async function coverTint(url) {
  tintFor = url; applyTint(TINT[url]);
  if (!url || TINT[url]) return;
  const c = await fetchTint(url);
  if (c && tintFor === url) applyTint(c);
}

// ---------------------------------------------------------------- render
const keyOf = n => n.nodeType === 1 ? n.getAttribute('data-key') : null;
function morphAttrs(a, b) {
  for (const at of Array.from(a.attributes)) if (!b.hasAttribute(at.name)) a.removeAttribute(at.name);
  for (const at of Array.from(b.attributes)) if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
}
function morphKids(a, b) {
  const old = Array.from(a.childNodes), nw = Array.from(b.childNodes);
  const keyed = new Map(); old.forEach(n => { const k = keyOf(n); if (k) keyed.set(k, n); });
  let oi = 0;
  for (let i = 0; i < nw.length; i++) {
    const y = nw[i], k = keyOf(y); let x = null;
    if (k) { x = keyed.get(k) || null; if (x) keyed.delete(k); }
    else { while (oi < old.length && (keyOf(old[oi]) || old[oi].__used)) oi++; x = old[oi] || null; if (x) oi++; }
    if (x && x.nodeType === y.nodeType && x.nodeName === y.nodeName) { x.__used = true; morphNode(x, y); }
    else x = y;
    const ref = a.childNodes[i]; if (ref !== x) a.insertBefore(x, ref || null);
  }
  while (a.childNodes.length > nw.length) a.removeChild(a.lastChild);
  Array.from(a.childNodes).forEach(n => { delete n.__used; });
}
function morphNode(x, y) {
  if (x.nodeType === 3 || x.nodeType === 8) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; return; }
  const keepIn = x.tagName === 'IMG' && x.classList.contains('in') && x.getAttribute('src') === y.getAttribute('src');
  morphAttrs(x, y);
  if (keepIn) x.classList.add('in');
  if (x.tagName === 'INPUT') {
    if (x.type === 'checkbox' || x.type === 'radio') { const c = y.hasAttribute('checked'); if (x.checked !== c) x.checked = c; }
    else if (document.activeElement !== x) { const v = y.getAttribute('value') || ''; if (x.value !== v) x.value = v; }
    return;
  }
  if (x.tagName === 'TEXTAREA') { if (document.activeElement !== x) { const v = y.textContent || ''; if (x.value !== v) x.value = v; } return; }
  if (x.tagName === 'SVG' || x.tagName === 'svg') { if (x.innerHTML !== y.innerHTML) x.innerHTML = y.innerHTML; return; }
  morphKids(x, y);
  if (x.tagName === 'SELECT') { const o = y.querySelector('option[selected]'); if (o && x.value !== o.value) x.value = o.value; }
}
function morph(el, html) {
  if (!el.firstChild) { el.innerHTML = html; return; }
  const t = document.createElement('template'); t.innerHTML = html; morphKids(el, t.content);
}
let lastView = null;
const NAVT = { home: 'Cortina', lib: 'Vozes', disc: 'Descobrir', ditos: 'Ditos', stats: 'Estatísticas', set: 'Ajustes' };
const PUSHED = ['show', 'smart', 'chart', 'lista'];
function navTitle() {
  if (view === 'show') return (sub(arg) || PREV[arg] || META[arg] || {}).title || '';
  if (view === 'smart') return (db.smart.find(x => x.id === arg) || {}).name || '';
  if (view === 'chart') return 'Em alta';
  if (view === 'lista') return 'Lista compartilhada';
  return tt('tab_' + view) !== 'tab_' + view ? tt('tab_' + view) : (NAVT[view] || '');
}
let mainY = 0, navRaf = 0;
function updNav() {
  const n = $('#nav'); if (!n) return;
  const lim = view === 'show' ? 380 : 44;
  const on = mainY > lim && view !== 'player';
  if (n.classList.contains('show') !== on) n.classList.toggle('show', on);
}
$('#main').addEventListener('scroll', e => { mainY = e.currentTarget.scrollTop; if (!navRaf) navRaf = requestAnimationFrame(() => { navRaf = 0; updNav(); }); }, { passive: true });
const WIDE = matchMedia('(min-width: 900px)');
WIDE.addEventListener('change', () => { lastSide = lastTabs = ''; render(); });
let lastAcc = '', lastSide = '', lastTabs = '', lastNav = '';
function revealReady(el) { if (!el) return; el.querySelectorAll('.cov img:not(.in)').forEach(im => { if (im.complete && im.naturalWidth > 0) im.classList.add('in'); }); }
function render() {
  if (renderRaf) { cancelAnimationFrame(renderRaf); renderRaf = 0; }
  // só mexe no que mudou: trocar uma variável CSS invalida o estilo da página inteira
  if (lastAcc !== db.set.accent) { lastAcc = db.set.accent; document.documentElement.style.setProperty('--acc', db.set.accent); }
  document.body.classList.toggle('glass-on', db.set.glass !== false);
  const v = V[view] ? view : 'home';
  const html = V[v]();
  const mainEl = $('#main');
  if (lastView !== v) { mainEl.innerHTML = html; lastView = v; mainY = 0; } else morph(mainEl, html);
  revealReady(mainEl);
  mainEl.classList.toggle('tint', v === 'player'); document.body.classList.toggle('pvmode', v === 'player');
  const at = activeTab();
  const inboxN = db.inbox.filter(id => ep(id)).length;
  const sideHtml = !WIDE.matches ? '' : `<div class="row" style="padding:0 10px 24px;gap:10px">${LOGO(34)}<b class="brand-name">Akusma<i>.</i></b></div>
    ${TABS.map(([k, t]) => `<button class="sb ${at === k ? 'on' : ''}" data-a="go" data-x="${k}">${tt('tab_' + k)}${k === 'home' && inboxN ? `<span class="badge">${inboxN}</span>` : ''}</button>`).join('')}
    ${(() => { const fs = [...new Set(Object.values(db.subs).map(s => s.folder).filter(Boolean))].sort(); return fs.length ? '<span class="lbl" style="padding:24px 12px 8px">Pastas</span>' + fs.map(f => `<button class="sb" data-a="folder" data-x="${esc(f)}">${I.folder(colorOf(f))}<span class="ell">${esc(f)}</span></button>`).join('') : ''; })()}
    <span class="lbl" style="padding:20px 12px 8px">Playlists inteligentes</span>
    ${db.smart.map((p, i) => `<button class="sb" data-a="go" data-x="smart" data-y="${p.id}">${I.smart(COLORS[i % COLORS.length])}<span class="ell">${esc(p.name)}</span></button>`).join('')}
    <button class="card row" style="margin-top:auto;padding:12px;border-radius:16px;color:var(--tx);text-align:left;gap:10px" data-a="go" data-x="set"><span style="width:10px;height:10px;border-radius:5px;background:${SY.on() ? (SY.err ? '#E07A5F' : 'var(--ok)') : '#555'}"></span><span style="display:flex;flex-direction:column;gap:2px;min-width:0"><span style="font-size:12px;font-weight:600">${SY.on() ? 'GitHub' : 'Sem sincronização'}</span><span class="mut ell" style="font-size:11px">${SY.on() ? (SY.busy ? 'Sincronizando…' : SY.last ? 'Sincronizado ' + fmtDate(SY.last).toLowerCase() : 'Conectado') : 'Sincronizar pelo GitHub'}</span></span></button>`;
  if (sideHtml !== lastSide) { lastSide = sideHtml; if (sideHtml) morph($('#side'), sideHtml); }
  const tabBtns = TABS.map(([k, t]) => `<button class="tb ${at === k ? 'on' : ''}" aria-current="${at === k ? 'page' : 'false'}" data-a="go" data-x="${k}"><span class="tbi">${I.tab[k]}${k === 'home' && inboxN ? '<span class="dot"></span>' : ''}</span>${tt('tab_' + k)}</button>`).join('');
  const tabsHtml = WIDE.matches ? '' : db.set.glass !== false ? tabBtns + `<div class="accent" aria-hidden="true">${TABS.map(([k, t]) => `<span class="tb"><span class="tbi">${I.tab[k]}${k === 'home' && inboxN ? '<span class="dot"></span>' : ''}</span>${tt('tab_' + k)}</span>`).join('')}</div><div class="pill"></div>` : tabBtns;
  if (tabsHtml !== lastTabs) { lastTabs = tabsHtml; if (tabsHtml) morph($('#tabbar'), tabsHtml); }
  liquidSync(at);
  renderBar();
  const navHtml = `${PUSHED.includes(v) ? `<button class="nb-back" data-a="back" aria-label="Voltar"><svg width="12" height="20" viewBox="0 0 12 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2 2 10l8 8"/></svg></button>` : ''}<b>${esc(navTitle())}</b>`;
  if (navHtml !== lastNav) { lastNav = navHtml; morph($('#nav'), navHtml); }
  updNav();
  document.documentElement.lang = langOf(); trNode(document.body);
  if (v === 'player') { updBar(); lastCue = -2; lastCh = -2; updLive(); }
}

// ---------------------------------------------------------------- ações
// anima a linha saindo antes de mudar a lista (só quando veio de um toque na linha)
function rowOut(id, b, then) {
  const row = b && b.closest && b.closest('.sw-row'); if (!row || row.classList.contains('leaving')) return false;
  hap(10); row.style.maxHeight = row.offsetHeight + 'px'; row.offsetHeight; row.classList.add('leaving');
  setTimeout(then, 240); return true;
}
function moveQ(i, d) { const j = i + d; if (j < 0 || j >= db.queue.length) return; [db.queue[i], db.queue[j]] = [db.queue[j], db.queue[i]]; touch('queueT'); save(); render(); }
let trReveal = new Set();
function epTranscriptHtml(id) {
  const e = ep(id), x = X[id];
  if (!e || !(e.transcripts || []).length) return '';
  if (!x || x.loading) return '<div class="sheet-sum"><span class="lbl">Transcrição</span><p class="mut">Carregando…</p></div>';
  if (!x.tr.length) return '';
  const pos = db.cur === id ? (A.currentTime || posOf(id)) : posOf(id);
  const cues = x.tr.filter(c => c.at >= 0).slice(0, 14);
  const reveal = trReveal.has(id);
  return `<div class="sheet-sum"><span class="lbl">Trecho da transcrição</span>
    ${cues.map(c => `<button class="cue-row ${!reveal && c.at > pos + 60 ? 'spoiler' : ''}" data-a="cuePlay" data-x="${id}" data-y="${c.at}"><span class="cht">${fmtT(c.at)}</span><span>${esc(c.t)}</span></button>`).join('')}
    ${reveal ? '' : '<button class="link" data-a="trReveal" data-x="' + id + '">Mostrar o que vem depois</button>'}
    <span class="mut" style="font-size:12px">Toque numa linha para ouvir dali. O que está adiante fica borrado até você chegar lá.</span></div>`;
}
function epInfo(id) {
  const e = ep(id); if (!e) return;
  const inQ = db.queue.includes(id);
  const act = (a, icon, label, extra) => `<button class="setr sheet-act" data-a="${a}" data-x="${id}">${icon}<span class="tx"><b>${label}</b></span>${extra || ''}</button>`;
  const ic = d => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  modal(`<div class="row" style="gap:14px;padding:4px 0 4px">${cov(epImg(e), feedTitle(e.feed), '64px', '10px', 12)}<div style="flex:1;min-width:0"><b class="clamp2" style="font-size:17px;line-height:1.25;font-weight:600">${esc(e.title)}</b><span class="mut" style="font-size:13px;display:block;margin-top:3px">${esc([feedTitle(e.feed), fmtDate(e.date), fmtD(e.dur)].filter(Boolean).join(' · '))}</span></div></div>
    <div class="setg">
      ${act('playgo', ic('<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none"/>'), posOf(id) ? 'Continuar de ' + fmtT(posOf(id)) : 'Tocar')}
      ${inQ ? act('qRemove', ic('<path d="M4 6h16M4 12h10M4 18h10M16 15l5 5M21 15l-5 5"/>'), 'Tirar da fila') : act('toNext', ic('<path d="M4 6h10M4 12h10M4 18h16M17 5v8M13 9l4-4 4 4"/>'), 'Tocar a seguir') + act('toQueue', ic('<path d="M4 6h16M4 12h16M4 18h10M18 15v6M15 18h6"/>'), 'Adicionar ao fim da fila')}
      ${DL[id] ? act('dlDel', ic('<path d="M5 7h14M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3"/>'), 'Apagar download') : act('download', ic('<path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/>'), 'Baixar')}
      ${act('favToggle', ic('<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>'), favOf(id) ? 'Tirar dos favoritos' : 'Favoritar episódio')}
      ${inQ ? act('toLater', ic('<path d="M4 6h16M4 12h16M4 18h10M17 15l3 3-3 3"/>'), 'Mover para o fim da fila') : ''}
      ${db.archived[id] ? act('unarchiveEp', ic('<path d="M4 7h16M6 7v12h12V7M10 11h4"/>'), 'Desarquivar') : act('archiveEp', ic('<path d="M4 7h16M6 7v12h12V7M10 11h4"/>'), 'Arquivar')}
      ${act('markDone', ic('<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'), isDone(id) ? 'Marcar como não ouvido' : 'Marcar como ouvido')}
      ${act('go', ic('<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>'), 'Ver o podcast', CHEV).replace('data-x="' + id + '"', 'data-x="show" data-y="' + esc(e.feed) + '"')}
    </div>
    <div class="sheet-sum"><span class="lbl">Resumo local</span><p>${esc((X[id] && X[id].summary) || localSummary(e, (X[id] || {}).tr))}</p>
    <span class="mut" style="font-size:12px">Gerado no aparelho, da descrição${(e.transcripts || []).length ? ' e da transcrição publicada' : ''}. Nada sai daqui.</span></div>
    ${epTranscriptHtml(id)}
    ${e.desc ? `<p class="sheet-desc">${esc(e.desc)}</p>` : ''}`);
  if (!X[id] && ((e.transcripts || []).length || e.chapters)) loadExtras(id).then(() => { if ($('#modal').classList.contains('show')) epInfo(id); });
}
function scrollLibSubs() { requestAnimationFrame(() => { const el = document.getElementById('lib-subs'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); }
const ACT = {
  go: (x, b) => { closeModal(); if (x === 'player') goAnim('player', null, b); else if (PUSHED.includes(x)) vt('vt-push', () => go(x, b.dataset.y != null ? b.dataset.y : null)); else go(x, b.dataset.y != null ? b.dataset.y : null); },
  back: () => {
    if (history.length > 1 && (view === 'player' || PUSHED.includes(view))) { popTo(view === 'player' ? 'vt-down' : 'vt-pop'); return; }
    if (history.length > 1) history.back(); else go('home');
  },
  close: closeModal,
  url: x => openUrl(x),
  play: x => play(x),
  playgo: (x, b) => { closeModal(); play(x); goAnim('player', null, b && b.closest('.hero')); },
  openPlayer: (x, b) => { closeModal(); if (db.cur !== x || !A.src) play(x, null, true); goAnim('player', null, b); },
  toggle,
  skip: x => skip(+x > 0 ? db.set.fwd : -db.set.back),
  seek: (x, b, ev) => { const r = b.getBoundingClientRect(); const d = A.duration || 0; if (d && r.width > 0) { cancelResumeFix(); A.currentTime = Math.max(0, Math.min(d - 1, (ev.clientX - r.left) / r.width * d)); updBar(); } },
  seekTo: x => { if (!db.cur) return; if (+x >= 0) { cancelResumeFix(); A.currentTime = +x; if (A.paused) play(db.cur); updBar(); } },
  chap: x => { const c = (X[db.cur] || {}).ch || []; if (!c.length) return; cancelResumeFix(); const i = curIdx(c); const j = Math.max(0, Math.min(c.length - 1, i + (+x))); if (+x < 0 && A.currentTime - c[Math.max(i, 0)].at > 3) A.currentTime = c[Math.max(i, 0)].at; else A.currentTime = c[j].at; updBar(); },
  speed: () => { const L = [0.8, 1, 1.1, 1.2, 1.3, 1.5, 1.7, 2, 2.5, 3]; const cur = A.playbackRate || 1; const n = L.find(v => v > cur + 0.001) || L[0]; A.playbackRate = n; const s = subOf(db.cur); if (s) { s.ps = s.ps || {}; s.ps.speed = n; s.t = now(); save(); } render(); toast('Velocidade ' + String(n).replace('.', ',') + '×' + (s ? ' para ' + s.title : '')); },
  sleep: () => modal(`<h2>Timer de sono</h2><div class="wrapchips">${[5, 10, 15, 30, 45, 60].map(m => `<button class="btn" data-a="sleepSet" data-x="${m}">${m} min</button>`).join('')}<button class="btn" data-a="sleepSet" data-x="end">Fim do episódio</button>${sleep ? '<button class="btn" data-a="sleepSet" data-x="off">Desligar</button>' : ''}</div><button class="btn" data-a="close">Fechar</button>`),
  sleepSet: x => { sleep = x === 'off' ? null : x === 'end' ? 'end' : now() + x * 60000; if (NP) { NP.pauseAtEnd(sleep === 'end'); NP.sleepIn(typeof sleep === 'number' ? x * 60000 : 0); } closeModal(); render(); toast(sleep ? 'Timer de sono ligado' : 'Timer desligado'); },
  snip: saveSnip,
  snipPlay: x => playClip(x),
  briefPlay: () => { const ids = snipsSorted().slice(0, 8).map(s => s.id); if (!ids.length) { toast('Nenhum dito guardado ainda'); return; } closeModal(); playClip(ids[0], { list: ids, i: 0 }); },
  snipEdit: x => snipEditor(x),
  snipSave: x => {
    const s = db.snips.find(y => y.id === x); if (!s) { closeModal(); return; }
    s.title = ($('#sn_title') || {}).value.trim(); s.note = ($('#sn_note') || {}).value.trim(); s.col = ($('#sn_col') || {}).value.trim();
    const st = parseFloat(($('#sn_start') || {}).value), en = parseFloat(($('#sn_end') || {}).value);
    if (isFinite(st) && st >= 0) s.start = st;
    if (isFinite(en) && en > (s.start || 0)) s.end = en;
    s.updated = now(); closeModal(); save(); render(); toast('Dito atualizado');
  },
  snipDel: x => { db.snips = db.snips.filter(y => y.id !== x); db.snipGone[x] = now(); closeModal(); save(); render(); toast('Dito apagado'); },
  snipCol: x => { snipCol = x || ''; render(); },
  mode: x => { db.mode = db.mode === x ? '' : x; hap(6); save(true); render(); },
  inboxStack: x => { if (inboxOpen.has(x)) inboxOpen.delete(x); else inboxOpen.add(x); render(); },
  libCat: x => { libCat = libCat === x ? '' : x; libFolder = ''; libFilter = 'pod'; render(); scrollLibSubs(); },
  favToggle: x => { closeModal(); db.favEps = db.favEps || {}; if (db.favEps[x]) delete db.favEps[x]; else db.favEps[x] = now(); save(); render(); toast(db.favEps[x] ? 'Favoritado' : 'Tirado dos favoritos'); },
  archiveEp: x => { closeModal(); if (db.archived[x]) delete db.archived[x]; else { db.archived[x] = now(); db.inbox = db.inbox.filter(y => y !== x); touch('inboxT'); } save(); render(); toast(db.archived[x] ? 'Arquivado, sem perder download nem fila' : 'Desarquivado'); },
  unarchiveEp: x => ACT.archiveEp(x),
  toLater: x => { closeModal(); db.queue = [...db.queue.filter(y => y !== x), x]; touch('queueT'); save(); render(); toast('Foi para o fim da fila'); },
  cuePlay: (x, b) => { closeModal(); play(x, +b.dataset.y || 0); go('player'); },
  trReveal: x => { trReveal.add(x); render(); if ($('#modal').classList.contains('show')) epInfo(x); },
  shareList: async () => { const link = shareListLink(); try { if (navigator.share) { await navigator.share({ title: 'Meus podcasts', url: link }); return; } } catch (e) { } toast((await copy(link)) ? 'Link da lista copiado' : link, 5000); },
  listaImport: async x => { let feeds = []; try { feeds = JSON.parse(unb64url(x || '')); } catch (e) { } const novos = (feeds || []).filter(u => /^https?:\/\//.test(u) && !sub(u)); for (const u of novos) await subscribe(u); render(); },
  newsAdd: () => modal(`<h2>Fonte de notícias</h2><p class="mut" style="font-size:13px;line-height:1.5">Cole o endereço RSS do jornal ou site que você escolher. As notícias relacionadas são filtradas no aparelho; o tema do episódio não é enviado para buscador nenhum.</p><input class="txt" id="newsurl" placeholder="https://…/rss" inputmode="url"><div class="wrapchips"><button class="btn pri" data-a="newsSave">Adicionar</button><button class="btn" data-a="close">Cancelar</button></div>`),
  newsSave: () => { const u = (($('#newsurl') || {}).value || '').trim(); if (!/^https?:\/\//.test(u)) { toast('Cole um link RSS que comece com http'); return; } db.set.newsFeeds = [...new Set([...(db.set.newsFeeds || []), u])]; touch('setT'); closeModal(); save(); loadNews(true); render(); toast('Fonte adicionada'); },
  newsDel: x => { db.set.newsFeeds = (db.set.newsFeeds || []).filter(u => u !== x); touch('setT'); save(); loadNews(true); render(); },
  snipExport: async () => { if (!db.snips.length) { toast('Nenhum dito guardado ainda'); return; } const md = snipsMarkdown(); const okc = await copy(md); try { const p = await inv('save_text', { name: 'ditos-akusma.md', text: md }); toast('Salvo em ' + p + (okc ? ' e copiado' : ''), 5000); } catch (e) { toast(okc ? 'Ditos copiados em Markdown' : 'Não consegui exportar: ' + e, 4000); } },
  ptab: x => { ptab = x; render(); },
  download: x => download(x),
  dlDel: x => { closeModal(); delDownload(x); },
  markDone: x => { closeModal(); if (isDone(x)) delete db.prog[x]; else { db.prog[x] = { pos: 0, dur: (ep(x) || {}).dur || 0, t: now(), done: true }; db.inbox = db.inbox.filter(y => y !== x); db.queue = db.queue.filter(y => y !== x); touch('inboxT'); touch('queueT'); } save(); render(); },
  toQueue: (x, b) => { if (rowOut(x, b, () => ACT.toQueue(x))) return; closeModal(); db.inbox = db.inbox.filter(y => y !== x); if (!db.queue.includes(x)) db.queue.push(x); touch('inboxT'); touch('queueT'); save(); render(); toast('Adicionado à fila'); },
  toNext: (x, b) => { hap(); closeModal(); db.inbox = db.inbox.filter(y => y !== x); db.queue = [x, ...db.queue.filter(y => y !== x)]; touch('inboxT'); touch('queueT'); save(); render(); toast('Toca a seguir'); },
  archive: (x, b) => { if (rowOut(x, b, () => ACT.archive(x))) return; db.inbox = db.inbox.filter(y => y !== x); db.archived[x] = now(); touch('inboxT'); save(); render(); },
  inboxClear: () => { db.inbox.forEach(x => db.archived[x] = now()); db.inbox = []; touch('inboxT'); save(); render(); toast('Caixa de entrada arquivada'); },
  qUp: x => moveQ(+x, -1), qDown: x => moveQ(+x, 1),
  qDel: x => { db.queue.splice(+x, 1); touch('queueT'); save(); render(); },
  qRemove: (x, b) => { if (rowOut(x, b, () => ACT.qRemove(x))) return; closeModal(); db.queue = db.queue.filter(y => y !== x); touch('queueT'); save(); render(); },
  epinfo: x => epInfo(x),
  refresh: () => refreshAll(true),
  refreshOne: async x => { toast('Atualizando…'); try { const n = await refreshFeed(x); save(); render(); toast(n ? n + ' novo(s)' : 'Tudo em dia'); } catch (e) { toast('Erro: ' + e.message); } },
  sub: (x, b) => subscribe(x, b.dataset.y ? { gid: +b.dataset.y } : null),
  subIt: async x => { try { await subscribe(await feedFromItunes(x)); } catch (e) { toast('Não consegui seguir: ' + e.message); } },
  preview: x => vt('vt-push', () => go('show', x)),
  previewIt: x => { vt('vt-push', () => go('show', IT2FEED[x] || 'it:' + x)); },
  unsub: x => modal(`<h2>Deixar de seguir?</h2><p class="mut">${esc((sub(x) || {}).title)} sai da biblioteca, da fila e da caixa de entrada. Os downloads são apagados.</p><div class="wrapchips"><button class="btn pri" data-a="unsubYes" data-x="${esc(x)}">Deixar de seguir</button><button class="btn" data-a="close">Cancelar</button></div>`),
  unsubYes: x => { closeModal(); unsubscribe(x); },
  setFolder: x => { const s = sub(x); if (!s) return; const fs = [...new Set(Object.values(db.subs).map(y => y.folder).filter(Boolean))]; modal(`<h2>Pasta</h2><input class="txt" id="fname" list="flist" placeholder="Ex.: Tecnologia" value="${esc(s.folder || '')}"><datalist id="flist">${fs.map(f => `<option value="${esc(f)}">`).join('')}</datalist><div class="wrapchips">${fs.map(f => `<button class="chip" data-a="fpick" data-x="${esc(f)}">${esc(f)}</button>`).join('')}</div><div class="wrapchips"><button class="btn pri" data-a="folderSave" data-x="${esc(x)}">Salvar</button>${s.folder ? `<button class="btn" data-a="folderSave" data-x="${esc(x)}" data-y="none">Tirar da pasta</button>` : ''}<button class="btn" data-a="close">Cancelar</button></div>`); },
  fpick: x => { const el = $('#fname'); if (el) el.value = x; },
  folderSave: (x, b) => { const s = sub(x); if (!s) { closeModal(); return; } s.folder = b.dataset.y === 'none' ? '' : (($('#fname') || {}).value || '').trim(); s.t = now(); closeModal(); save(); render(); },
  folder: x => { libFilter = 'pod'; libCat = ''; libFolder = libFolder === x && view === 'lib' ? '' : x; go('lib'); render(); scrollLibSubs(); },
  folderAll: () => { libFolder = ''; libCat = ''; render(); },
  libF: x => { libFilter = x; render(); },
  psToggle: (x, b) => { const s = sub(x); if (!s) return; s.ps = s.ps || {}; s.ps[b.dataset.y] = !s.ps[b.dataset.y]; s.t = now(); save(); render(); },
  psDest: (x, b) => { const s = sub(x); if (!s) return; s.ps = s.ps || {}; s.ps.dest = b.dataset.y || null; s.t = now(); save(); render(); },
  more: () => { showMore += 40; render(); },
  showTab: x => { showTab = x; render(); },
  showDesc: () => { showDesc = !showDesc; render(); },
  rate: (x, b) => { hap(6); const s = sub(x); if (!s) return; const n = +b.dataset.y; s.rating = s.rating === n ? 0 : n; s.t = now(); save(); render(); },
  shareFeed: async x => { const t = (sub(x) || PREV[x] || {}).title || 'Podcast'; try { if (navigator.share) { await navigator.share({ title: t, url: x }); return; } } catch (e) { } toast((await copy(x)) ? 'Link do feed copiado' : x, 4000); },
  addRss: () => modal(`<h2>Adicionar por link</h2><p class="mut" style="font-size:13px">Cole o endereço RSS do podcast.</p><input class="txt" id="rssurl" placeholder="https://…" inputmode="url"><div class="wrapchips"><button class="btn pri" data-a="rssGo">Abrir</button><button class="btn" data-a="opmlImport">Importar arquivo XML</button><button class="btn" data-a="close">Cancelar</button></div>`),
  rssGo: () => { const u = (($('#rssurl') || {}).value || '').trim(); if (!/^https?:\/\//.test(u)) { toast('Cole um link que comece com http'); return; } closeModal(); go('show', u); },
  ccPick: x => { D.cc = x; hap(6); render(); },
  ccSheet: () => ccSheet(),
  ccToggle: (x, b) => {
    let l = myCountries().slice(); const i = l.indexOf(x);
    if (i >= 0) { if (l.length === 1) { toast('Escolha pelo menos um país'); return; } l.splice(i, 1); } else l.push(x);
    db.set.countries = l; if (!l.includes(db.set.country)) db.set.country = l[0];
    touch('setT'); save(); hap(6);
    b.classList.toggle('on', i < 0); const n = $('#ccCount'); if (n) n.textContent = l.length + (l.length > 1 ? ' países' : ' país');
  },
  ccDone: () => { closeModal(); D.forYou = null; render(); },
  genre: x => { closeModal(); D.genre = +x || null; D.res = null; D.q = ''; if (view !== 'disc') go('disc'); else render(); $('#main').scrollTop = 0; },
  cats: () => modal(`<h2>Categorias</h2><div class="wrapchips"><button class="chip ${D.genre ? '' : 'on'}" data-a="genre" data-x="0">Todas</button>${GENRES.map(([id, t, c]) => `<button class="chip ${D.genre == id ? 'on' : ''}" data-a="genre" data-x="${id}"><span style="width:8px;height:8px;border-radius:4px;background:${c}"></span>${t}</button>`).join('')}</div><button class="btn" data-a="close">Fechar</button>`),
  clearSearch: () => { D.q = ''; D.res = null; render(); },
  period: x => { period = x; render(); },
  wrapped: () => { const a = aggStats('Ano'); const top = Object.entries(a.f).sort((x, y) => y[1] - x[1]).slice(0, 5); modal(`<span class="lbl" style="color:#C3A6E6">Retrospectiva ${new Date().getFullYear()}</span><h2 style="font-size:26px">${fmtH(a.s)} ouvindo podcasts</h2><p class="mut">${a.e} episódios concluídos · ${fmtH(Math.max(0, a.m - a.s))} economizadas · ${db.snips.length} ditos guardados</p><div style="display:flex;flex-direction:column;gap:10px">${top.map(([f, s], i) => `<div class="row"><b style="width:20px">${i + 1}</b>${cov((sub(f) || {}).image, (sub(f) || {}).title, '40px', '10px', 10)}<span style="flex:1" class="ell">${esc((sub(f) || {}).title || '')}</span><span class="mut">${fmtH(s)}</span></div>`).join('')}</div><button class="btn" data-a="close">Fechar</button>`); },
  setToggle: x => { db.set[x] = !db.set[x]; touch('setT'); if (NP && x === 'cont') syncNativeQueue(); save(); render(); },
  accent: x => { db.set.accent = x; touch('setT'); save(); render(); },
  dlClear: async () => { for (const id of Object.keys(DL)) await delDownload(id, true); dlSize = null; render(); toast('Downloads apagados'); },
  statsClear: () => { db.stats = {}; statsVer++; save(); render(); toast('Estatísticas apagadas'); },
  wipe: () => modal(`<h2>Apagar todos os dados?</h2><p class="mut">Isso apaga tudo deste aparelho. Se você sincroniza pelo GitHub, os dados do gist continuam e voltam ao conectar de novo.</p><div class="wrapchips"><button class="btn pri" data-a="wipeYes">Apagar tudo</button><button class="btn" data-a="close">Cancelar</button></div>`),
  wipeYes: async () => {
    await ACT.dlClear();
    storeReady = false;
    await Promise.all([
      inv('store_write', { name: 'dados.json', text: '{}' }).catch(() => { }),
      inv('store_write', { name: 'episodios.json', text: '{}' }).catch(() => { })
    ]);
    ['pc:db', 'pc:gh', 'pc:dl', 'pc:itfeed', 'pc:tint'].forEach(k => localStorage.removeItem(k));
    location.hash = '';
    location.reload();
  },
  opmlImport: () => modal(`<h2>Importar XML de podcasts</h2><p class="mut" style="font-size:13px;line-height:1.5">Aceita a <b>lista de inscrições</b> exportada de outro app (OPML / XML do AntennaPod, Pocket Casts, Podcast Addict, Apple Podcasts…) e também o <b>XML (RSS) de um podcast</b>. Pode escolher vários arquivos de uma vez ou colar o conteúdo.</p><input type="file" multiple accept=".opml,.xml,.rss,text/xml,application/xml,application/rss+xml,text/x-opml" id="opmlfile" class="txt" style="padding:8px;height:auto"><textarea class="txt" id="opmltext" placeholder="…ou cole o XML aqui"></textarea><div class="wrapchips"><button class="btn pri" data-a="opmlGo">Importar</button><button class="btn" data-a="close">Cancelar</button></div>`),
  opmlGo: async () => { const fEl = $('#opmlfile'), tEl = $('#opmltext'); const fs = Array.from((fEl && fEl.files) || []); const texts = fs.length ? await Promise.all(fs.map(f => f.text())) : [(tEl && tEl.value) || '']; closeModal(); for (const t of texts) await importXml(t); },
  opmlExport: async () => { const x = exportOpml(); const okc = await copy(x); try { const p = await inv('save_text', { name: 'podcasts.opml', text: x }); toast('Salvo em ' + p, 5000); } catch (e) { toast(okc ? 'OPML copiado' : 'Não consegui exportar: ' + e); } },
  smartPlay: x => { const p = db.smart.find(y => y.id === x); if (!p) return; const ids = smartIds(p); if (!ids.length) return; db.queue = ids.slice(1); touch('queueT'); play(ids[0]); go('player'); },
  smartNew: () => smartEditor(null),
  smartEdit: x => smartEditor(db.smart.find(y => y.id === x)),
  smartDel: x => { db.smart = db.smart.filter(y => y.id !== x); touch('smartT'); save(); go('lib'); },
  smartSave: x => { const p = x ? db.smart.find(y => y.id === x) : { id: rid() }; if (!p) { closeModal(); return; } Object.assign(p, { name: $('#sm_name').value.trim() || 'Minha playlist', max: +$('#sm_max').value || 0, folder: $('#sm_folder').value, unplayed: $('#sm_un').checked, started: $('#sm_st').checked, dl: $('#sm_dl').checked, recent: +$('#sm_rec').value || 0, days: 0 }); if (!x) db.smart.push(p); touch('smartT'); closeModal(); save(); render(); },
  syConnect: () => modal(`<h2>Sincronizar pelo GitHub</h2><p class="mut" style="font-size:14px;line-height:1.55">1. Crie um token no GitHub só com a permissão <b>gist</b> (o link já abre com ela marcada). Em <i>Expiration</i>, escolha <b>No expiration</b> para não precisar refazer.<br>2. Copie o token e cole aqui. Faça o mesmo no outro aparelho, com o mesmo token ou um novo.</p><p class="mut" style="font-size:13px;line-height:1.5">Os dados ficam num gist <b>secreto</b> da sua conta. O token fica só neste aparelho e não dá acesso aos seus repositórios.</p><button class="btn" data-a="url" data-x="https://github.com/settings/tokens/new?scopes=gist&amp;description=Akusma">Criar token no GitHub</button><input class="txt" id="ghtok" type="password" autocomplete="off" placeholder="ghp_…"><div class="wrapchips"><button class="btn pri" data-a="syGo">Conectar</button><button class="btn" data-a="close">Cancelar</button></div>`),
  syGo: () => SY.connect(($('#ghtok') || {}).value), syLogout: () => SY.logout(), syNow: () => SY.sync(true)
};
function snipEditor(x) {
  const s = db.snips.find(y => y.id === x); if (!s) return;
  const e = ep(s.ep), c = clipOf(s);
  modal(`<h2>Editar dito</h2>
    <p class="mut" style="font-size:13px">${esc(feedTitle(s.feed))} · ${esc(e ? e.title : '')} · ${fmtT(s.at)}</p>
    ${s.q ? `<p class="sheet-desc" style="margin:0">“${esc(s.q)}”</p>` : ''}
    <input class="txt" id="sn_title" placeholder="Título do dito" value="${esc(s.title || '')}">
    <textarea class="txt" id="sn_note" placeholder="Sua nota sobre este trecho">${esc(s.note || '')}</textarea>
    <input class="txt" id="sn_col" list="sncols" placeholder="Coleção (ex.: Ideias, Trabalho)" value="${esc(s.col || '')}">
    <datalist id="sncols">${snipCols().map(c2 => `<option value="${esc(c2)}">`).join('')}</datalist>
    <div class="row" style="gap:10px"><label style="flex:1;font-size:13px" class="mut">Início do clip (s)<input class="txt" id="sn_start" type="number" min="0" step="1" value="${Math.round(c.start)}"></label>
    <label style="flex:1;font-size:13px" class="mut">Fim do clip (s)<input class="txt" id="sn_end" type="number" min="1" step="1" value="${Math.round(c.end)}"></label></div>
    <div class="wrapchips"><button class="btn pri" data-a="snipSave" data-x="${s.id}">Salvar</button><button class="btn" data-a="snipPlay" data-x="${s.id}">Ouvir clip</button><button class="btn" data-a="snipDel" data-x="${s.id}">Apagar</button><button class="btn" data-a="close">Cancelar</button></div>`);
}
function ccSheet() {
  const mine = myCountries();
  const row2 = ([c, n]) => `<button class="setr cc-row ${mine.includes(c) ? 'on' : ''}" data-a="ccToggle" data-x="${c}" data-name="${esc((n + ' ' + c).toLowerCase())}"><span class="tx"><b>${esc(n)}</b></span><svg class="cc-ok" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg></button>`;
  modal(`<div class="row" style="justify-content:space-between"><h2>Países</h2><button class="link" style="font-weight:600" data-a="ccDone">Concluído</button></div>
    <p class="mut" style="font-size:14px;margin-top:-6px">Escolha os países cujos rankings e destaques você quer ver. <span id="ccCount">${mine.length + (mine.length > 1 ? ' países' : ' país')}</span> selecionado${mine.length > 1 ? 's' : ''}.</p>
    <label class="search">${I.search}<input type="search" placeholder="Buscar país" data-k="ccsearch" autocomplete="off"></label>
    <div class="setg cc-list">${CC_SORTED.filter(([c]) => mine.includes(c)).map(row2).join('')}${CC_SORTED.filter(([c]) => !mine.includes(c)).map(row2).join('')}</div>`);
}
function smartEditor(p) {
  p = p || { name: '', max: 0, folder: '', unplayed: true };
  const fs = [...new Set(Object.values(db.subs).map(s => s.folder).filter(Boolean))];
  const ck = (id, l, v) => `<label class="row" style="gap:10px;font-size:14px"><input type="checkbox" id="${id}" ${v ? 'checked' : ''} style="width:20px;height:20px">${l}</label>`;
  modal(`<h2>${p.id ? 'Editar' : 'Nova'} playlist inteligente</h2><input class="txt" id="sm_name" placeholder="Nome" value="${esc(p.name)}">
    <label class="row" style="justify-content:space-between;font-size:14px">Duração máxima <select class="sel" id="sm_max">${[[0, 'Qualquer'], [15, '15 min'], [25, '25 min'], [40, '40 min'], [60, '1 hora']].map(([v, t]) => `<option value="${v}" ${p.max == v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label class="row" style="justify-content:space-between;font-size:14px">Publicados nos últimos <select class="sel" id="sm_rec">${[[0, 'Qualquer data'], [3, '3 dias'], [7, '7 dias'], [30, '30 dias']].map(([v, t]) => `<option value="${v}" ${p.recent == v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label class="row" style="justify-content:space-between;font-size:14px">Pasta <select class="sel" id="sm_folder"><option value="">Todas</option>${fs.map(f => `<option ${p.folder === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></label>
    ${ck('sm_un', 'Só não ouvidos', p.unplayed)}${ck('sm_st', 'Só começados', p.started)}${ck('sm_dl', 'Só baixados', p.dl)}
    <div class="wrapchips"><button class="btn pri" data-a="smartSave" data-x="${p.id || ''}">Salvar</button><button class="btn" data-a="close">Cancelar</button></div>`);
}
let scrubbing = false, barScrubbing = false;
function scrubAt(ev) {
  const el = $('#pvscrub'); if (!el) return 0;
  const r = el.getBoundingClientRect(); if (!r.width) return 0;
  const f = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
  const d = A.duration || (db.prog[db.cur] || {}).dur || 0;
  const pf = $('#pfill'); if (pf) pf.style.width = f * 100 + '%';
  const pk = $('#pknob'); if (pk) pk.style.left = f * 100 + '%';
  const pt1 = $('#pt1'); if (pt1) pt1.textContent = fmtT(f * d);
  const pt2 = $('#pt2'); if (pt2) pt2.textContent = d > 0 ? '−' + fmtT(Math.max(0, d - f * d) / (A.playbackRate || 1)) : '';
  return f * d;
}
function barScrubAt(ev) {
  const el = $('#barscrub'); if (!el) return 0;
  const r = el.getBoundingClientRect(); if (!r.width) return 0;
  const f = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
  const d = A.duration || (db.prog[db.cur] || {}).dur || 0;
  const bf = $('#bfill'); if (bf) bf.style.width = f * 100 + '%';
  const bt1 = $('#bt1'); if (bt1) bt1.textContent = fmtT(f * d);
  return f * d;
}
document.addEventListener('pointerdown', ev => {
  const pv = ev.target.closest('#pvscrub');
  if (pv) { scrubbing = true; pv.classList.add('drag'); try { pv.setPointerCapture(ev.pointerId); } catch (e) { } scrubAt(ev); ev.preventDefault(); return; }
  const bs = ev.target.closest('#barscrub');
  if (bs) { barScrubbing = true; bs.classList.add('drag'); try { bs.setPointerCapture(ev.pointerId); } catch (e) { } barScrubAt(ev); ev.preventDefault(); }
});
document.addEventListener('pointermove', ev => { if (scrubbing) scrubAt(ev); else if (barScrubbing) barScrubAt(ev); });
function endScrub(ev, apply) {
  if (scrubbing) {
    scrubbing = false;
    const s = $('#pvscrub'); if (s) s.classList.remove('drag');
    if (apply) { const t = scrubAt(ev); if (A.duration) { cancelResumeFix(); A.currentTime = Math.max(0, Math.min(A.duration - 0.5, t)); } }
    updBar();
  }
  if (barScrubbing) {
    barScrubbing = false;
    const s = $('#barscrub'); if (s) s.classList.remove('drag');
    if (apply) { const t = barScrubAt(ev); if (A.duration) { cancelResumeFix(); A.currentTime = Math.max(0, Math.min(A.duration - 0.5, t)); } }
    updBar();
  }
}
document.addEventListener('pointerup', ev => endScrub(ev, true));
document.addEventListener('pointercancel', ev => endScrub(ev, false));

let swY = null;
document.addEventListener('touchstart', ev => { if (view === 'player' && ev.target.closest('.pv-top,.pv-art') && mainY <= 0) swY = ev.touches[0].clientY; else swY = null; }, { passive: true });
document.addEventListener('touchmove', ev => { if (swY == null) return; const dy = ev.touches[0].clientY - swY; const pv = $('.pv'); if (pv && dy > 0) { pv.style.transform = 'translateY(' + dy * 0.6 + 'px)'; pv.style.opacity = String(1 - Math.min(dy / 900, 0.4)); } }, { passive: true });
function resetSwY() { swY = null; const pv = $('.pv'); if (pv) { pv.style.transform = ''; pv.style.opacity = ''; } }
document.addEventListener('touchend', ev => { if (swY == null) return; const dy = (ev.changedTouches[0] || {}).clientY - swY; swY = null; const pv = $('.pv'); if (dy > 130) ACT.back(); else if (pv) { pv.style.transform = ''; pv.style.opacity = ''; } });
document.addEventListener('touchcancel', resetSwY);

let swp = null, swBlock = 0;
document.addEventListener('pointerdown', ev => {
  if (ev.button > 0 || ev.target.closest('.dplus,.ib,.qhandle')) return;
  const row = ev.target.closest('.sw-row'); if (!row) return;
  swp = { row, x: ev.clientX, y: ev.clientY, dx: 0, on: false, armed: false, ep: row.querySelector('.ep') };
}, { passive: true });
document.addEventListener('pointermove', ev => {
  if (!swp) return;
  const dx = ev.clientX - swp.x, dy = ev.clientY - swp.y;
  if (!swp.on) { if (Math.abs(dy) > 10) { swp = null; return; } if (Math.abs(dx) < 12) return; swp.on = true; swp.w = swp.row.offsetWidth; swp.ep.style.transition = 'none'; swp.ep.style.willChange = 'transform'; }
  const w = swp.w, lim = Math.min(120, w * .3);
  const d = Math.sign(dx) * Math.min(Math.abs(dx), w * .7) ** .92;
  swp.dx = dx; swp.ep.style.transform = `translateX(${d}px)`;
  swp.row.classList.toggle('go-r', dx > 0); swp.row.classList.toggle('go-l', dx < 0);
  const armed = Math.abs(dx) > lim; if (armed !== swp.armed) { swp.armed = armed; swp.row.classList.toggle('armed', armed); if (armed) hap(6); }
}, { passive: true });
function swEnd() {
  if (!swp) return; const p = swp; swp = null; if (!p.on) return;
  swBlock = Date.now();
  if (p.armed) {
    const act = p.dx > 0 ? p.row.dataset.r : p.row.dataset.l, id = p.row.dataset.sw;
    p.ep.style.transition = 'transform .22s var(--ease)'; p.ep.style.transform = `translateX(${p.dx > 0 ? '100%' : '-100%'})`;
    setTimeout(() => {
      p.ep.style.willChange = '';
      if (act === 'toNext') { p.ep.style.transition = ''; p.ep.style.transform = ''; p.row.classList.remove('go-r', 'go-l', 'armed'); }
      const f = ACT[act]; if (f) f(id, p.row.querySelector('.ep'));
    }, 140);
  } else { p.ep.style.transition = 'transform .35s var(--spring)'; p.ep.style.transform = ''; setTimeout(() => { p.row.classList.remove('go-r', 'go-l', 'armed'); p.ep.style.willChange = ''; }, 300); }
}
document.addEventListener('pointerup', swEnd); document.addEventListener('pointercancel', swEnd);

// arrastar para reordenar a fila pela pega
let qdrag = null;
document.addEventListener('pointerdown', ev => {
  const h = ev.target.closest('.qhandle'); if (!h) return;
  const row = h.closest('.sw-row'); if (!row) return;
  ev.preventDefault(); hap(8);
  qdrag = { i: +h.dataset.qi, y: ev.clientY, row, h: row.offsetHeight || 64, dy: 0 };
  row.classList.add('qdrag'); row.style.zIndex = '5'; row.style.position = 'relative';
  try { h.setPointerCapture(ev.pointerId); } catch (e) { }
});
document.addEventListener('pointermove', ev => {
  if (!qdrag) return;
  qdrag.dy = ev.clientY - qdrag.y;
  qdrag.row.style.transform = `translateY(${qdrag.dy}px)`;
});
function qdragEnd() {
  if (!qdrag) return;
  const { i, dy, h } = qdrag; qdrag = null;
  const j = Math.max(0, Math.min(db.queue.length - 1, i + Math.round(dy / h)));
  if (j !== i) { const [id] = db.queue.splice(i, 1); db.queue.splice(j, 0, id); touch('queueT'); save(); hap(10); }
  render();
}
document.addEventListener('pointerup', qdragEnd);
document.addEventListener('pointercancel', qdragEnd);

// puxar para atualizar (Início e Biblioteca)
let ptr = null;
$('#main').addEventListener('touchstart', ev => { if ((view === 'home' || view === 'lib') && mainY <= 0 && !refreshing) ptr = { y: ev.touches[0].clientY, d: 0 }; }, { passive: true });
$('#main').addEventListener('touchmove', ev => {
  if (!ptr) return; const d = ev.touches[0].clientY - ptr.y; if (d < 0) { ptr = null; return; }
  ptr.d = d; const el = $('#ptr'); const k = Math.min(1, d / 90);
  el.style.opacity = k; el.style.transform = `translate(-50%,${-60 + Math.min(d, 110) * .9}px) rotate(${d * 2}deg)`;
  if (d > 90 && !ptr.armed) { ptr.armed = true; hap(8); }
}, { passive: true });
function ptrEnd(allow) {
  if (!ptr) return; const el = $('#ptr'); const go2 = allow && ptr.armed; ptr = null;
  el.style.transition = 'transform .35s var(--ease),opacity .35s';
  if (go2) { el.style.transform = 'translate(-50%,40px)'; refreshAll(true).finally(() => { el.style.opacity = 0; el.style.transform = 'translate(-50%,-60px)'; }); }
  else { el.style.opacity = 0; el.style.transform = 'translate(-50%,-60px)'; }
  setTimeout(() => { el.style.transition = ''; }, 400);
}
$('#main').addEventListener('touchend', () => ptrEnd(true));
$('#main').addEventListener('touchcancel', () => ptrEnd(false));

// folhas: arrastar para baixo fecha
let shd = null;
$('#mbox').addEventListener('touchstart', ev => { if ($('#mbox').scrollTop <= 0) shd = { y: ev.touches[0].clientY, d: 0 }; }, { passive: true });
$('#mbox').addEventListener('touchmove', ev => { if (!shd) return; const d = ev.touches[0].clientY - shd.y; if (d <= 0) { shd.d = 0; return; } shd.d = d; const b = $('#mbox'); b.style.transition = 'none'; b.style.transform = `translateY(${d}px)`; }, { passive: true });
function shdEnd(allow) { if (!shd) return; const b = $('#mbox'); b.style.transition = ''; if (allow && shd.d > 110) closeModal(); else b.style.transform = ''; shd = null; }
$('#mbox').addEventListener('touchend', () => shdEnd(true));
$('#mbox').addEventListener('touchcancel', () => shdEnd(false));

document.addEventListener('click', ev => { if (Date.now() - swBlock < 350 && ev.target.closest('.sw-row')) { ev.preventDefault(); return; } const b = ev.target.closest('[data-a]'); if (!b || b.disabled) return; const f = ACT[b.dataset.a]; if (f) { ev.preventDefault(); f(b.dataset.x, b, ev); } });
document.addEventListener('change', ev => {
  const el = ev.target; const c = el.dataset.c; if (!c) return;
  if (c === 'set') { const k = el.dataset.k; const v = el.value; db.set[k] = isNaN(+v) || v === '' ? v : +v; touch('setT'); if (NP && (k === 'back' || k === 'fwd')) NP.setSkip(db.set.back * 1000, db.set.fwd * 1000); if (NP && k === 'cont') syncNativeQueue(); if (k === 'speed' && db.cur && !((subOf(db.cur) || {}).ps || {}).speed) A.playbackRate = +v; if (k === 'country') { D.cc = v; D.forYou = null; } save(); render(); }
  if (c === 'showSort') { showSort = el.value; render(); return; }
  if (c === 'snipSort') { snipSort = el.value; render(); return; }
  if (c === 'bedtime') { db.set.bedtime = el.value || ''; touch('setT'); save(); toast(db.set.bedtime ? 'Horário de dormir às ' + db.set.bedtime : 'Horário de dormir desligado'); return; }
  if (c === 'ps') { const s = sub(el.dataset.x); if (!s) return; s.ps = s.ps || {}; s.ps[el.dataset.k] = el.value === '' ? null : +el.value; s.t = now(); if (el.dataset.k === 'speed' && db.cur && ep(db.cur) && ep(db.cur).feed === s.url) A.playbackRate = speedFor(ep(db.cur)); save(); }
});
let epSearchT = 0;
document.addEventListener('input', ev => {
  const k = ev.target.dataset && ev.target.dataset.k;
  if (k === 'ccsearch') { const q = ev.target.value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); document.querySelectorAll('.cc-row').forEach(r => { r.style.display = !q || r.dataset.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q) ? '' : 'none'; }); }
  else if (k === 'epsearch') { const val = ev.target.value.trim(); clearTimeout(epSearchT); const s = sub(arg) || PREV[arg]; const n = s && s.ids ? s.ids.length : 0; if (n <= 250) { if (showQ !== val) { showQ = val; scheduleRender(); } } else epSearchT = setTimeout(() => { if (showQ !== val) { showQ = val; render(); } }, 80); }
});
document.addEventListener('search', ev => {
  const k = ev.target.dataset && ev.target.dataset.k;
  if (k === 'epsearch') { clearTimeout(epSearchT); showQ = ev.target.value.trim(); render(); }
  else if (k === 'search' && !ev.target.value.trim()) { D.q = ''; D.res = null; render(); }
});
document.addEventListener('keydown', ev => {
  if (ev.target.dataset && ev.target.dataset.k === 'epsearch' && ev.key === 'Enter') { ev.preventDefault(); clearTimeout(epSearchT); showQ = ev.target.value.trim(); render(); return; }
  if (ev.target.dataset && ev.target.dataset.k === 'search' && ev.key === 'Enter') { ev.preventDefault(); doSearch(ev.target.value); ev.target.blur(); return; }
  if (ev.key === 'Escape') { closeModal(); return; }
  if (/INPUT|TEXTAREA|SELECT|BUTTON|A/.test(ev.target.tagName) || ev.target.isContentEditable) return;
  if (ev.key === ' ') { ev.preventDefault(); toggle(); } else if (ev.key === 'ArrowLeft') skip(-db.set.back); else if (ev.key === 'ArrowRight') skip(db.set.fwd);
  else if (ev.key === 'k' && ev.ctrlKey) { ev.preventDefault(); go('disc'); setTimeout(() => $('#q') && $('#q').focus(), 50); }
});

// ---------------------------------------------------------------- OPML
async function importXml(text) {
  text = (text || '').trim(); if (!text) { toast('Nenhum conteúdo para importar'); return; }
  if (/<outline[\s>]/i.test(text) && !/<channel[\s>]/i.test(text)) return importOpml(text);
  if (!/<channel[\s>]/i.test(text)) { toast('Esse arquivo não parece um XML de podcast nem uma lista OPML', 4000); return; }
  let f; try { f = parseFeed(text); } catch (e) { toast(e.message, 4000); return; }
  if (f.self && /^https?:\/\//.test(f.self)) { await subscribe(f.self); return; }
  // sem endereço online no arquivo: entra como podcast local (os episódios continuam tocando pela internet)
  const url = 'arquivo:' + hash(f.title + (f.items[0] ? f.items[0].url : ''));
  if (sub(url)) { toast('Esse podcast já está na biblioteca'); go('show', url); return; }
  db.subs[url] = { url, local: true, title: f.title || 'Podcast importado', author: f.author, image: f.image, desc: f.desc, cat: f.cat, podroll: f.podroll, ps: {}, t: now(), seenAt: now(), folder: '' };
  mergeItems(url, f, db.subs[url]);
  db.subs[url].lastDate = maxEpDate(db.subs[url].eps, 0);
  delete db.gone[url]; save(); go('show', url);
  toast(f.items.length + ' episódios importados de ' + (f.title || 'arquivo XML') + ' (sem endereço online: não atualiza sozinho)', 5000);
}
async function importOpml(text) {
  let urls = [];
  try { const d = new DOMParser().parseFromString(text, 'text/xml'); urls = Array.from(d.getElementsByTagName('outline')).map(o => o.getAttribute('xmlUrl') || o.getAttribute('xmlurl')).filter(Boolean); } catch (e) { }
  urls = [...new Set(urls)].filter(u => !sub(u));
  if (!urls.length) { toast('Nenhum podcast novo encontrado nesse OPML'); return; }
  toast('Importando ' + urls.length + ' podcasts…', 4000);
  let ok = 0;
  for (let i = 0; i < urls.length; i += 4) {
    await Promise.allSettled(urls.slice(i, i + 4).map(async u => { const f = await fetchFeed(u); db.subs[u] = { url: u, title: f.title, author: f.author, image: f.image, desc: f.desc, cat: f.cat, podroll: f.podroll, ps: {}, t: now(), seenAt: now(), folder: '' }; mergeItems(u, f, db.subs[u]); db.subs[u].lastDate = maxEpDate(db.subs[u].eps, 0); ok++; }));
    save(); scheduleRender();
  }
  toast(ok + ' de ' + urls.length + ' podcasts importados', 4000);
}
function exportOpml() {
  const x = s => esc(s);
  return '<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0"><head><title>Akusma — inscrições</title></head><body>\n' + Object.values(db.subs).filter(s => !s.local).map(s => `  <outline type="rss" text="${x(s.title)}" title="${x(s.title)}" xmlUrl="${x(s.url)}"/>`).join('\n') + '\n</body></opml>\n';
}

// ---------------------------------------------------------------- GitHub (gist secreto)
// Sincroniza por um gist secreto na conta do GitHub, com um token que só tem acesso a gists.
const SY = (() => {
  const K = 'pc:gh', FILE = 'podcast-dados.json', DESC = 'Podcast — sincronização do app (não apagar)';
  let st = {}; try { st = JSON.parse(localStorage.getItem(K) || '{}'); } catch (e) { }
  const persist = () => { try { localStorage.setItem(K, JSON.stringify({ tok: st.tok, user: st.user, last: st.last, gid: st.gid })); } catch (e) { } };
  const api = {
    get user() { return st.user; }, get last() { return st.last; }, get err() { return st.err; }, get busy() { return st.busy; },
    on: () => !!st.tok
  };
  async function call(method, path, body) {
    const r = await http(method, path.startsWith('http') ? path : 'https://api.github.com' + path, Object.assign({ Authorization: 'Bearer ' + st.tok, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, body != null ? { 'Content-Type': 'application/json' } : {}), body != null ? JSON.stringify(body) : null);
    if (r.status === 401) { st.tok = null; persist(); scheduleRender(); throw new Error('o token não vale mais, conecte de novo'); }
    return r;
  }
  // Explica os erros do GitHub em português
  function why(r, what) {
    let m = ''; try { m = JSON.parse(r.text).message || ''; } catch (e) { }
    if (r.status === 403 && /rate limit/i.test(m)) return 'o GitHub limitou as requisições, tente daqui a pouco';
    if (r.status === 403 || r.status === 404) return 'o token não tem permissão para gists. Crie um token "classic" com a caixa gist marcada (botão Criar token) e conecte de novo';
    return what + ' falhou (' + r.status + (m ? ': ' + m : '') + ')';
  }
  async function connect(tok) {
    tok = (tok || '').trim(); if (!tok) { toast('Cole o token do GitHub'); return; }
    st.tok = tok;
    try {
      const r = await call('GET', '/user'); if (r.status !== 200) throw new Error('GitHub respondeu ' + r.status);
      const sc = (r.headers['x-oauth-scopes'] || r.headers['X-OAuth-Scopes'] || '');
      if (sc && !/\bgist\b/.test(sc)) throw new Error('o token precisa da permissão "gist"');
      st.user = JSON.parse(r.text).login; st.gid = null; persist(); closeModal(); render(); toast('Conectado como ' + st.user); sync(true);
    } catch (e) { st.tok = null; persist(); toast('Não conectei: ' + e.message, 5000); }
  }
  function logout() { st = {}; persist(); render(); toast('GitHub desconectado'); }
  async function gistId() {
    if (st.gid) return st.gid;
    for (let pg = 1; pg <= 5; pg++) {
      const r = await call('GET', '/gists?per_page=100&page=' + pg); if (r.status !== 200) throw new Error('GitHub respondeu ' + r.status);
      const L = JSON.parse(r.text || '[]'); const g = L.find(x => x.files && x.files[FILE]);
      if (g) { st.gid = g.id; persist(); return g.id; }
      if (L.length < 100) break;
    }
    return null;
  }
  // Só o que não se recupera dos feeds: episódios em uso (fila, caixa, progresso, momentos)
  function payload() {
    const keep = new Set([...db.queue, ...db.inbox, db.cur, ...Object.keys(db.prog), ...db.snips.map(x => x.ep)].filter(Boolean));
    const eps = {}; keep.forEach(id => { const e = db.eps[id]; if (e) { const c = Object.assign({}, e); delete c.desc; eps[id] = c; } });
    const subs = {}; for (const [u, x] of Object.entries(db.subs)) { const c = Object.assign({}, x); c.eps = []; subs[u] = c; }
    return JSON.stringify(Object.assign({}, db, { eps, subs, cur: null, v: 3 }));
  }
  function merge(R) {
    if (!R || !R.subs) return false;
    for (const [u, s] of Object.entries(R.gone || {})) db.gone[u] = Math.max(db.gone[u] || 0, s);
    for (const [u, s] of Object.entries(R.subs)) { const m = db.subs[u]; if (!m || (s.t || 0) > (m.t || 0)) db.subs[u] = Object.assign({}, m || {}, s, { eps: (m && m.eps) || s.eps || [] }); }
    for (const [u, t] of Object.entries(db.gone)) if (db.subs[u] && (db.subs[u].t || 0) < t) delete db.subs[u];
    for (const [id, e] of Object.entries(R.eps || {})) if (!db.eps[id]) { db.eps[id] = e; epsDirty = true; }
    for (const s of Object.values(db.subs)) if (!s.eps || !s.eps.length) s.eps = Object.values(db.eps).filter(e => e.feed === s.url).sort((a, b) => b.date - a.date).map(e => e.id);
    for (const [id, p] of Object.entries(R.prog || {})) if (!db.prog[id] || (p.t || 0) > (db.prog[id].t || 0)) db.prog[id] = p;
    Object.assign(db.archived, R.archived || {});
    const L = R.lists || {};
    if ((L.inboxT || 0) > db.lists.inboxT) { db.inbox = (R.inbox || []).filter(id => !ep(id) || db.subs[ep(id).feed]); db.lists.inboxT = L.inboxT; }
    if ((L.queueT || 0) > db.lists.queueT) { db.queue = (R.queue || []).filter(id => id !== db.cur && (!ep(id) || db.subs[ep(id).feed])); db.lists.queueT = L.queueT; }
    if ((L.smartT || 0) > db.lists.smartT) { db.smart = R.smart || db.smart; db.lists.smartT = L.smartT; }
    if ((L.setT || 0) > db.lists.setT) { db.set = Object.assign({}, db.set, R.set || {}); db.lists.setT = L.setT; }
    Object.assign(db.snipGone, R.snipGone || {});
    db.favEps = db.favEps || {}; for (const [id, t] of Object.entries(R.favEps || {})) if (!db.favEps[id] || t > db.favEps[id]) db.favEps[id] = t;
    const byId = new Map(db.snips.map(s => [s.id, s]));
    (R.snips || []).forEach(s => { const m = byId.get(s.id); if (!m) db.snips.push(s); else if ((s.updated || 0) > (m.updated || 0)) Object.assign(m, s); });
    db.snips = db.snips.filter(s => !db.snipGone[s.id]).sort((a, b) => b.created - a.created);
    for (const [dev, s] of Object.entries(R.stats || {})) if (dev !== DEV && (!db.stats[dev] || (s.t || 0) > (db.stats[dev].t || 0))) db.stats[dev] = s;
    listVer++; statsVer++;
    return true;
  }
  async function sync(manual) {
    if (!st.tok || st.busy) return; st.busy = true; st.err = ''; if (view === 'set' || WIDE.matches) scheduleRender();
    let merged = false;
    try {
      let id = await gistId();
      if (id) {
        const r = await call('GET', '/gists/' + id);
        if (r.status === 404) { st.gid = id = null; }
        else if (r.status === 200) {
          const f = (JSON.parse(r.text).files || {})[FILE];
          if (f) { const txt = f.truncated ? (await call('GET', f.raw_url)).text : f.content; merged = merge(JSON.parse(txt || '{}')); }
        } else throw new Error(why(r, 'leitura'));
      }
      const files = { [FILE]: { content: payload() } };
      const r = id ? await call('PATCH', '/gists/' + id, { files }) : await call('POST', '/gists', { description: DESC, public: false, files });
      if (r.status >= 300) throw new Error(why(r, 'envio'));
      if (!id) { st.gid = JSON.parse(r.text).id; }
      st.last = now(); persist(); persistNow(); if (manual) toast('Sincronizado');
    } catch (e) { st.err = 'Erro: ' + e.message; if (manual) toast('Sincronização: ' + e.message, 4000); }
    st.busy = false;
    if (merged || manual || view === 'set' || WIDE.matches) scheduleRender();
  }
  let sT;
  const schedule = () => { if (!st.tok) return; clearTimeout(sT); sT = setTimeout(() => sync(false), 45000); };
  return Object.assign(api, { connect, logout, sync, schedule });
})();

// ---------------------------------------------------------------- início
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (NP) { A.poll(); A._sched(); ingestListen(); podAction(); scheduleRender(); }
  } else if (document.visibilityState === 'hidden') {
    if (NP && A._t) { clearTimeout(A._t); A._t = 0; }
    savePos(); persistNow(); if (SY.on()) SY.sync(false);
  }
});
window.addEventListener('beforeunload', () => { savePos(); persistNow(); });
async function loadStore() {
  if (!T || !T.core) { storeReady = true; return; }
  try {
    const [t, te] = await Promise.all([inv('store_read', { name: 'dados.json' }), inv('store_read', { name: 'episodios.json' })]);
    if (t) { const j = JSON.parse(t); const d = JSON.parse(JSON.stringify(DEF)); Object.assign(d, j); d.set = Object.assign({}, DEF.set, j.set || {}); d.lists = Object.assign({}, DEF.lists, j.lists || {}); db = d; }
    if (te) db.eps = JSON.parse(te); else if (db.eps && Object.keys(db.eps).length) epsDirty = true; // formato antigo: tudo num arquivo só
    if (!db.eps) db.eps = {};
    storeReady = true;
    const keep = new Set([...db.queue, ...db.inbox, db.cur, ...Object.keys(db.prog), ...db.snips.map(x => x.ep)]);
    for (const [id, e] of Object.entries(db.eps)) if (!db.subs[e.feed] && !keep.has(id)) { delete db.eps[id]; epsDirty = true; }
    if (!t || epsDirty) await persistNow(); // migra formatos antigos
    localStorage.removeItem('pc:db');
  } catch (e) { storeReady = false; }
}
(async function start() {
  await loadStore();
  if (!location.hash) history.replaceState(null, '', '#/' + (db.set.tab || 'home'));
  setRoute();
  if (NP) {
    NP.setSkip(db.set.back * 1000, db.set.fwd * 1000);
    A.poll(); ingestListen();
    if (NP.alive()) { if (A.st.id && ep(A.st.id)) db.cur = A.st.id; }
    else if (db.cur && ep(db.cur)) { const e = ep(db.cur); NP.load(JSON.stringify({ items: [await nativeItem(db.cur)], startMs: Math.round(posOf(db.cur) * 1000), speed: speedFor(e), play: false })); A.st = { id: db.cur, pos: posOf(db.cur) * 1000, dur: (e.dur || 0) * 1000, playing: false, speed: speedFor(e) }; }
    if (db.cur) loadExtras(db.cur);
    render(); podAction(); pushWidget();
  } else if (db.cur && ep(db.cur)) { // prepara o último episódio sem tocar
    const e = ep(db.cur); A.src = e.url; pendingSeek = posOf(db.cur); setMedia(e); loadExtras(db.cur);
    if (DL[db.cur] && T && T.core) inv('download_path', { name: fileName(e) }).then(p => { if (p && A.paused) { A.src = T.core.convertFileSrc(p); pendingSeek = posOf(db.cur); } }).catch(() => { });
    renderBar();
  }
  if (T && T.core && !NP) {
    inv('plataforma').then(os => { if (os === 'linux') setupLinux(); }).catch(() => { });
    const runCli = async args => {
      args = args || []; const i = args.indexOf('--tocar');
      if (i >= 0 && args[i + 1]) {
        const id = args[i + 1];
        if (!ep(id) && SY.on()) await SY.sync(false); // episódio que só existe no gist (ouvido no celular)
        if (ep(id)) play(id); else toast('Esse episódio ainda não está neste aparelho');
      } else if (args.includes('--alternar')) toggle();
      else if (args.includes('--pular')) skip(parseFloat(args[args.indexOf('--pular') + 1]) || 0);
      else if (args.includes('--posicao')) { if (db.cur) { cancelResumeFix(); A.currentTime = Math.max(0, parseFloat(args[args.indexOf('--posicao') + 1]) || 0); updBar(); } }
      else if (args.includes('--pausar')) A.pause();
      pushAgora(true);
    };
    T.event && T.event.listen('cli', ({ payload }) => runCli(payload));
    inv('cli_args').then(runCli).catch(() => { });
  }
  if (SY.on()) await SY.sync(false);
  if (db.set.refreshStart && Object.keys(db.subs).length) refreshAll(false);
  setInterval(() => { if (Object.keys(db.subs).length) refreshAll(false); }, 2 * 3600 * 1000);
})();
