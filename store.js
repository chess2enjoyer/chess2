/* Chess2 storage: a tiny key-value store with lists.
   - Default: a JSON file (data/store.json) next to the server. Good for running Chess2 on your own computer.
   - Hosted: set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN to keep data in an Upstash Redis
     database (free tier), so accounts survive restarts on hosts with temporary disks (like Render's free plan).
   Values are JSON. Everything is cached in memory; writes go to the backend in the background. */
'use strict';
const fs = require('fs');
const path = require('path');

const URL_ = process.env.UPSTASH_REDIS_REST_URL, TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;

// ------------------------------------------------------------------ file backend
function fileBackend() {
  const dir = process.env.CHESS2_DATA || path.join(__dirname, 'data');
  const file = path.join(dir, 'store.json');
  let db = {};
  try { db = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { db = {}; }
  let t = null;
  const save = () => {
    clearTimeout(t);
    t = setTimeout(() => {
      try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(db)); fs.renameSync(file + '.tmp', file); }
      catch (e) { console.error('  Could not save data:', e.message); }
    }, 300);
  };
  return {
    name: 'file (' + file + ')',
    async get(k) { return k in db ? db[k] : null; },
    async set(k, v) { db[k] = v; save(); },
    async del(k) { delete db[k]; save(); },
    async lpush(k, v, max) { const l = Array.isArray(db[k]) ? db[k] : (db[k] = []); l.unshift(v); if (l.length > max) l.length = max; save(); },
    async lrange(k, n) { const l = Array.isArray(db[k]) ? db[k] : []; return l.slice(0, n); }
  };
}

// ------------------------------------------------------------------ Upstash Redis (REST, no dependencies)
function upstashBackend() {
  const cmd = async (...args) => {
    const r = await fetch(URL_, { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    const j = await r.json();
    if (j.error) throw new Error(j.error);
    return j.result;
  };
  const pipe = async cmds => {
    const r = await fetch(URL_.replace(/\/$/, '') + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(cmds) });
    return r.json();
  };
  const P = 'c2:';
  return {
    name: 'Upstash Redis',
    async get(k) { const v = await cmd('GET', P + k); return v == null ? null : JSON.parse(v); },
    async set(k, v) { await cmd('SET', P + k, JSON.stringify(v)); },
    async del(k) { await cmd('DEL', P + k); },
    async lpush(k, v, max) { await pipe([['LPUSH', P + k, JSON.stringify(v)], ['LTRIM', P + k, '0', String(max - 1)]]); },
    async lrange(k, n) { const l = await cmd('LRANGE', P + k, '0', String(n - 1)); return (l || []).map(x => JSON.parse(x)); }
  };
}

// ------------------------------------------------------------------ cached front
const backend = URL_ && TOKEN ? upstashBackend() : fileBackend();
const cache = new Map();
const persistent = !!(URL_ && TOKEN) || !process.env.RENDER; // Render's free disk is wiped on restart

async function get(k) {
  if (cache.has(k)) return cache.get(k);
  let v = null;
  try { v = await backend.get(k); } catch (e) { console.error('  store get failed:', e.message); }
  cache.set(k, v);
  return v;
}
function set(k, v) { cache.set(k, v); backend.set(k, v).catch(e => console.error('  store set failed:', e.message)); }
function del(k) { cache.set(k, null); backend.del(k).catch(e => console.error('  store del failed:', e.message)); }
const lists = new Map();
async function lrange(k, n) {
  if (!lists.has(k)) { let l = []; try { l = await backend.lrange(k, 200); } catch (e) { console.error('  store lrange failed:', e.message); } lists.set(k, l); }
  return lists.get(k).slice(0, n);
}
async function lpush(k, v, max) {
  await lrange(k, 1);
  const l = lists.get(k); l.unshift(v); if (l.length > max) l.length = max;
  backend.lpush(k, v, max).catch(e => console.error('  store lpush failed:', e.message));
}

module.exports = { get, set, del, lpush, lrange, backend: backend.name, persistent };
