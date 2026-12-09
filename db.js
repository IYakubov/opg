// ═══════════════════════════════════════════════════════
//  ОПГ — accounts, money, machines, buildings, base layouts, friends (Postgres)
// ═══════════════════════════════════════════════════════
const { Pool } = require('pg');
const crypto = require('crypto');
const E = require('./economy');

const url = process.env.DATABASE_URL;
const pool = url ? new Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1|\.railway\.internal/.test(url) ? false : { rejectUnauthorized: false }, max: 8 }) : null;
const q = (text, params) => pool.query(text, params);

async function init() {
  if (!pool) throw new Error('DATABASE_URL is not set');
  await q(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username TEXT NOT NULL,
      uname TEXT NOT NULL UNIQUE,               -- lower-case, for lookups
      salt TEXT NOT NULL, hash TEXT NOT NULL,
      balance BIGINT NOT NULL DEFAULT 0,
      loan BIGINT NOT NULL DEFAULT 0,
      wins INT NOT NULL DEFAULT 0, losses INT NOT NULL DEFAULT 0, kills INT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(), seen_at TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS machines (
      id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, shared BOOLEAN NOT NULL DEFAULT false, battle TEXT DEFAULT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE INDEX IF NOT EXISTS machines_user ON machines(user_id);
    CREATE TABLE IF NOT EXISTS buildings (
      id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE INDEX IF NOT EXISTS buildings_user ON buildings(user_id);
    CREATE TABLE IF NOT EXISTS layouts (
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, map TEXT NOT NULL,
      items JSONB NOT NULL, PRIMARY KEY (user_id, map));        -- items: [{id: building id, x, z, r}]
    CREATE TABLE IF NOT EXISTS friends (
      a INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, b INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (a, b));   -- a asked b; 'pending' | 'ok'
    CREATE TABLE IF NOT EXISTS ledger (
      id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount BIGINT NOT NULL, why TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now());
  `);
  // a server that stopped mid-battle: those battles are over (a draw), every surviving machine is free again
  await q(`UPDATE machines SET battle = NULL WHERE battle IS NOT NULL`);
  await q(`CREATE TABLE IF NOT EXISTS admin_done (key TEXT PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  // one-off admin task: ADMIN_REFUND="name1,name2@tag" takes away all machines of those players and gives back their
  // full price; done once per tag (the key is kept in admin_done)
  const task = process.env.ADMIN_REFUND;
  if (task) {
    const [names, tag] = task.split('@');
    for (const name of names.split(',').map(x => x.trim()).filter(Boolean)) {
      const key = 'refund:' + name.toLowerCase() + ':' + (tag || '1');
      if ((await q('SELECT 1 FROM admin_done WHERE key = $1', [key])).rows.length) continue;
      const u = await userId(name);
      if (!u) { console.log('admin refund: no player', name); continue; }
      await tx(async c => {
        const ms = (await c.query('SELECT id, kind FROM machines WHERE user_id = $1', [u.id])).rows;
        const sum = ms.reduce((s, m) => s + (E.CATALOG[m.kind] ? E.CATALOG[m.kind].price : 0), 0);
        await c.query('DELETE FROM machines WHERE user_id = $1', [u.id]);
        await c.query(`UPDATE layouts SET items = COALESCE((SELECT jsonb_agg(e) FROM jsonb_array_elements(items) e WHERE e->>'mid' IS NULL), '[]'::jsonb) WHERE user_id = $1`, [u.id]);
        if (sum) await credit(c, u.id, sum, 'Возврат: вся техника снята, деньги возвращены');
        await c.query('INSERT INTO admin_done (key) VALUES ($1)', [key]);
        console.log('admin refund:', u.username, ms.length, 'machines,', sum);
      });
    }
  }
  // one-off admin task: ADMIN_RESET="name1,name2@tag" makes those accounts as new: no machines, the starter base,
  // the start balance, no loan; done once per tag
  if (process.env.ADMIN_RESET) {
    const [names, tag] = process.env.ADMIN_RESET.split('@');
    const list = names.trim() === '*' ? (await q('SELECT username FROM users ORDER BY id')).rows.map(r => r.username) : names.split(',').map(x => x.trim()).filter(Boolean);
    for (const name of list) {
      const key = 'reset:' + (names.trim() === '*' ? '*:' : '') + name.toLowerCase() + ':' + (tag || '1');
      if ((await q('SELECT 1 FROM admin_done WHERE key = $1', [key])).rows.length) continue;
      const u = await userId(name);
      if (!u) { console.log('admin reset: no player', name); continue; }
      await tx(async c => {
        await c.query('DELETE FROM machines WHERE user_id = $1', [u.id]);
        await c.query('DELETE FROM buildings WHERE user_id = $1', [u.id]);
        await c.query('DELETE FROM layouts WHERE user_id = $1', [u.id]);
        await c.query('UPDATE users SET balance = $2, loan = 0, wins = 0, losses = 0, kills = 0 WHERE id = $1', [u.id, E.START_BALANCE]);
        await c.query('INSERT INTO ledger (user_id, amount, why) VALUES ($1, 0, $2)', [u.id, 'Аккаунт обновлён: всё удалено, начальный баланс']);
        await giveStarter(c, u.id);
        await c.query('INSERT INTO admin_done (key) VALUES ($1)', [key]);
        console.log('admin reset:', u.username, 'balance', E.START_BALANCE);
      });
    }
  }
}

// ── passwords: scrypt with a per-user salt ──
const hashPw = (pw, salt) => new Promise((res, rej) => crypto.scrypt(pw, salt, 64, (e, k) => e ? rej(e) : res(k.toString('hex'))));
const USER_RE = /^[A-Za-zА-Яа-яЁё0-9_.-]{3,16}$/;

async function register(username, password) {
  username = String(username || '').trim(); password = String(password || '');
  if (!USER_RE.test(username)) return { err: 'Имя: 3–16 букв, цифр или _ . -' };
  if (password.length < 4 || password.length > 100) return { err: 'Пароль: не короче 4 символов' };
  const salt = crypto.randomBytes(16).toString('hex'), hash = await hashPw(password, salt);
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await c.query(`INSERT INTO users (username, uname, salt, hash, balance) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (uname) DO NOTHING RETURNING id`,
      [username, username.toLowerCase(), salt, hash, E.START_BALANCE]);
    if (!r.rows.length) { await c.query('ROLLBACK'); return { err: 'Это имя уже занято' }; }
    const uid = r.rows[0].id;
    await giveStarter(c, uid);
    await c.query('COMMIT');
    return { token: await newSession(uid) };
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
}
// the standard army and base, owned and placed on every map
async function giveStarter(c, uid) {
  for (const kind of E.STARTER_MACHINES) await c.query('INSERT INTO machines (user_id, kind) VALUES ($1, $2)', [uid, kind]);
  const ids = {};
  for (const kind of E.STARTER_BUILDINGS) {
    const r = await c.query('INSERT INTO buildings (user_id, kind) VALUES ($1, $2) RETURNING id', [uid, kind]);
    (ids[kind] = ids[kind] || []).push(r.rows[0].id);
  }
  for (const map of E.MAPS) for (const side of [0, 1]) {
    const used = {}, plan = side ? E.mirror(E.defaultLayout(map)) : E.defaultLayout(map);
    const items = plan.map(b => ({ id: ids[b.k][used[b.k] = (used[b.k] || 0) + 1, used[b.k] - 1], x: b.x, z: b.z, r: b.r }));
    await c.query('INSERT INTO layouts (user_id, map, items) VALUES ($1, $2, $3)', [uid, map + (side ? '@1' : ''), JSON.stringify(items)]);
  }
}
async function login(username, password) {
  const r = await q('SELECT id, salt, hash FROM users WHERE uname = $1', [String(username || '').trim().toLowerCase()]);
  if (!r.rows.length) return { err: 'Неверное имя или пароль' };
  const u = r.rows[0], h = await hashPw(String(password || ''), u.salt);
  if (!crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(u.hash, 'hex'))) return { err: 'Неверное имя или пароль' };
  return { token: await newSession(u.id) };
}
async function newSession(uid) {
  const token = crypto.randomBytes(24).toString('hex');
  await q('INSERT INTO sessions (token, user_id) VALUES ($1, $2)', [token, uid]);
  return token;
}
async function userByToken(token) {
  if (!token || typeof token !== 'string') return null;
  const r = await q('SELECT u.id, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = $1', [token]);
  if (r.rows.length) q('UPDATE users SET seen_at = now() WHERE id = $1', [r.rows[0].id]).catch(() => {});
  return r.rows[0] || null;
}
const logout = token => q('DELETE FROM sessions WHERE token = $1', [token]);
async function userId(username) {
  const r = await q('SELECT id, username FROM users WHERE uname = $1', [String(username || '').trim().toLowerCase()]);
  return r.rows[0] || null;
}

// everything the account screen shows
async function profile(uid) {
  const [u, m, b, l] = await Promise.all([
    q('SELECT id, username, balance, loan, wins, losses, kills FROM users WHERE id = $1', [uid]),
    q('SELECT id, kind, shared, battle FROM machines WHERE user_id = $1 ORDER BY id', [uid]),
    q('SELECT id, kind FROM buildings WHERE user_id = $1 ORDER BY id', [uid]),
    q('SELECT map, items FROM layouts WHERE user_id = $1', [uid]),
  ]);
  if (!u.rows.length) return null;
  const user = u.rows[0];
  return {
    id: user.id, username: user.username, balance: Number(user.balance), loan: Number(user.loan), wins: user.wins, losses: user.losses, kills: user.kills,
    machines: m.rows, buildings: b.rows, layouts: Object.fromEntries(l.rows.map(r => [r.map, r.items])),
  };
}
async function machinesOf(uid) { return (await q('SELECT id, kind, shared, battle FROM machines WHERE user_id = $1 ORDER BY id', [uid])).rows; }
async function rawLayout(uid, map, side) {
  const r = await q(`SELECT map, items FROM layouts WHERE user_id = $1 AND map = ANY($2)`, [uid, [map, map + '@1']]);
  const row = k => (r.rows.find(x => x.map === k) || {}).items;
  if (side) { const own = row(map + '@1'); if (own) return own; return E.mirror(row(map) || []); }
  return row(map) || [];
}
async function layoutOf(uid, map, side = 0) {
  const r = { rows: [{ items: await rawLayout(uid, map, side) }] };
  const owned = new Map((await q('SELECT id, kind FROM buildings WHERE user_id = $1', [uid])).rows.map(b => [b.id, b.kind]));
  return (r.rows.length ? r.rows[0].items : []).filter(it => it.id && owned.has(it.id)).map(it => ({ id: it.id, k: owned.get(it.id), x: it.x, z: it.z, r: it.r }));
}
// where the player's machines start on a map: mid → {x, z, r} (red frame)
async function spotsOf(uid, map, side = 0) {
  const out = {}; for (const it of await rawLayout(uid, map, side)) if (it.mid) out[it.mid] = { x: it.x, z: it.z, r: it.r };
  return out;
}

// ── spots for aircraft: put a stand / pad / B-2 hangar on the first free checked place near the runway, on every map and side ──
const SPOTS = require('./spots.json');
const SPOT_KINDS = ['stand', 'helipad', 'b2hangar'];
async function placeSpots(c, uid, ids) {
  if (!ids.length) return 0;
  const bk = new Map((await c.query('SELECT id, kind FROM buildings WHERE user_id = $1', [uid])).rows.map(b => [b.id, b.kind]));
  const rows = (await c.query('SELECT map, items FROM layouts WHERE user_id = $1 FOR UPDATE', [uid])).rows;
  let placed = 0;
  for (const row of rows) {
    const side = E.sideOf(row.map), items = (row.items || []).filter(it => it.id && bk.has(it.id));
    for (const id of ids) {
      const k = bk.get(id); if (!k || items.some(it => it.id === id)) continue;
      const all = items.map(it => ({ ...it, k: bk.get(it.id) }));
      for (const [x, z] of (SPOTS[row.map] || {})[k] || []) {
        let r = k === 'helipad' ? 1 : z < -250 ? 0 : 2; if (side) r = (4 - r) & 3;
        const cand = { id, k, x, z, r };
        if (!E.inSide(side, x, z) || E.overlaps([...all, cand], 2)) continue;
        items.push({ id, x, z, r }); placed++; break;
      }
    }
    await c.query('UPDATE layouts SET items = $3 WHERE user_id = $1 AND map = $2', [uid, row.map, JSON.stringify(items)]);
  }
  return placed;
}
// the commander's fix in the lobby: put a spot of this kind on his base (one he has unplaced there, or a new one bought now)
async function spotFix(uid, kind, key) {
  if (!SPOT_KINDS.includes(kind)) return { err: 'Нет такого места' };
  return tx(async c => {
    const lay = (await c.query('SELECT items FROM layouts WHERE user_id = $1 AND map = $2', [uid, key])).rows[0];
    const on = new Set(((lay && lay.items) || []).map(it => it.id).filter(Boolean));
    let b = (await c.query('SELECT id FROM buildings WHERE user_id = $1 AND kind = $2 ORDER BY id', [uid, kind])).rows.find(x => !on.has(x.id));
    let bought = false;
    if (!b) {
      const price = E.CATALOG[kind].price, u = (await c.query('SELECT balance FROM users WHERE id = $1 FOR UPDATE', [uid])).rows[0];
      if (Number(u.balance) < price) fail('Не хватает денег на ' + E.CATALOG[kind].name.toLowerCase());
      b = (await c.query('INSERT INTO buildings (user_id, kind) VALUES ($1, $2) RETURNING id', [uid, kind])).rows[0];
      await c.query('UPDATE users SET balance = balance - $2 WHERE id = $1', [uid, price]);
      await c.query('INSERT INTO ledger (user_id, amount, why) VALUES ($1, $2, $3)', [uid, -price, 'Покупка: ' + E.CATALOG[kind].name]);
      bought = true;
    }
    if (!lay) await c.query(`INSERT INTO layouts (user_id, map, items) VALUES ($1, $2, '[]') ON CONFLICT DO NOTHING`, [uid, key]);
    await placeSpots(c, uid, [b.id]);
    const now = (await c.query('SELECT items FROM layouts WHERE user_id = $1 AND map = $2', [uid, key])).rows[0];
    if (!now.items.some(it => it.id === b.id)) fail('Рядом с полосой нет свободного места — поставьте вручную в «Моей базе»');
    return { ok: true, bought };
  });
}

async function buildingsOf(uid) { return (await q('SELECT id, kind FROM buildings WHERE user_id = $1', [uid])).rows; }

// ── money ──
// earnings repay a loan first
async function credit(c, uid, amount, why) {
  amount = Math.round(amount);
  if (!amount) return;
  if (amount > 0) {
    const r = await c.query('SELECT loan FROM users WHERE id = $1 FOR UPDATE', [uid]);
    const pay = Math.min(Number(r.rows[0] ? r.rows[0].loan : 0), amount);
    await c.query('UPDATE users SET balance = balance + $2, loan = loan - $3 WHERE id = $1', [uid, amount - pay, pay]);
    if (pay) await c.query('INSERT INTO ledger (user_id, amount, why) VALUES ($1, $2, $3)', [uid, -pay, 'Погашение кредита']);
  } else await c.query('UPDATE users SET balance = balance + $2 WHERE id = $1', [uid, amount]);
  await c.query('INSERT INTO ledger (user_id, amount, why) VALUES ($1, $2, $3)', [uid, amount, String(why).slice(0, 80)]);
}
async function tx(fn) {
  const c = await pool.connect();
  try { await c.query('BEGIN'); const out = await fn(c); await c.query('COMMIT'); return out; }
  catch (e) { await c.query('ROLLBACK').catch(() => {}); if (e.user) return { err: e.message }; throw e; }
  finally { c.release(); }
}
const fail = m => { const e = new Error(m); e.user = true; throw e; };

const SPOT_OF = { jet: 'stand', heli: 'helipad', b2: 'b2hangar' };
// how many spots buying n aircraft of this kind needs on top of the ones the player has
async function missingSpots(c, uid, kind, n) {
  const spot = SPOT_OF[kind]; if (!spot) return 0;
  const has = (await c.query('SELECT count(*)::int n FROM buildings WHERE user_id = $1 AND kind = $2', [uid, spot])).rows[0].n;
  const craft = (await c.query('SELECT count(*)::int n FROM machines WHERE user_id = $1 AND kind = $2', [uid, kind])).rows[0].n;
  return Math.max(0, craft + n - has);
}
async function buy(uid, kind, n = 1) {
  const item = E.CATALOG[kind]; if (!item) return { err: 'Нет такого товара' };
  n = Math.max(1, Math.min(50, n | 0));
  return tx(async c => {
    const u = (await c.query('SELECT balance FROM users WHERE id = $1 FOR UPDATE', [uid])).rows[0];
    const extra = await missingSpots(c, uid, kind, n), spot = extra ? SPOT_OF[kind] : null;
    const cost = item.price * n + (extra ? E.CATALOG[spot].price * extra : 0);
    if (Number(u.balance) < cost) fail(Number(u.balance) < 0 ? 'Баланс отрицательный — покупки недоступны' : 'Не хватает денег' + (extra ? ' (вместе с местом для стоянки)' : ''));
    const ids = [];
    for (let i = 0; i < n; i++) ids.push((await c.query(`INSERT INTO ${item.cat === 'building' ? 'buildings' : 'machines'} (user_id, kind) VALUES ($1, $2) RETURNING id`, [uid, kind])).rows[0].id);
    for (let i = 0; i < extra; i++) ids.push((await c.query('INSERT INTO buildings (user_id, kind) VALUES ($1, $2) RETURNING id', [uid, spot])).rows[0].id);
    await c.query('UPDATE users SET balance = balance - $2 WHERE id = $1', [uid, cost]);
    await c.query('INSERT INTO ledger (user_id, amount, why) VALUES ($1, $2, $3)', [uid, -cost, 'Покупка: ' + item.name + (n > 1 ? ' ×' + n : '') + (extra ? ' + ' + E.CATALOG[spot].name + (extra > 1 ? ' ×' + extra : '') : '')]);
    if (SPOT_KINDS.includes(kind)) await placeSpots(c, uid, ids);
    else if (extra) await placeSpots(c, uid, ids.slice(n));
    return { ok: true, extra, spot };
  });
}
// sell for 80%. A building that is placed on a map comes off every map's layout; one carrying a parked aircraft can't be sold
async function sell(uid, what, id) {
  return tx(async c => {
    if (what === 'machine') {
      const m = (await c.query('SELECT kind, battle FROM machines WHERE id = $1 AND user_id = $2 FOR UPDATE', [id, uid])).rows[0];
      if (!m) fail('Нет такой машины');
      if (m.battle) fail('Машина сейчас в бою');
      await c.query('DELETE FROM machines WHERE id = $1', [id]);
      await c.query(`UPDATE layouts SET items = COALESCE((SELECT jsonb_agg(e) FROM jsonb_array_elements(items) e WHERE COALESCE((e->>'mid')::int, 0) <> $2), '[]'::jsonb) WHERE user_id = $1`, [uid, id]);
      await credit(c, uid, E.CATALOG[m.kind].price * E.SELL_RATE, 'Продажа: ' + E.CATALOG[m.kind].name);
    } else {
      const b = (await c.query('SELECT kind FROM buildings WHERE id = $1 AND user_id = $2 FOR UPDATE', [id, uid])).rows[0];
      if (!b) fail('Нет такой постройки');
      const need = E.CATALOG[b.kind].spotFor;           // a spot for aircraft: one too few left → an aircraft would lose its place
      if (need) {
        const spots = (await c.query('SELECT count(*)::int n FROM buildings WHERE user_id = $1 AND kind = $2', [uid, b.kind])).rows[0].n;
        const craft = (await c.query('SELECT count(*)::int n FROM machines WHERE user_id = $1 AND kind = ANY($2)', [uid, need])).rows[0].n;
        if (craft > spots - 1) fail('Сначала продайте машину, которая стоит на этом месте');
      }
      await c.query('DELETE FROM buildings WHERE id = $1', [id]);
      await c.query(`UPDATE layouts SET items = COALESCE((SELECT jsonb_agg(e) FROM jsonb_array_elements(items) e WHERE COALESCE((e->>'id')::int, 0) <> $2), '[]'::jsonb) WHERE user_id = $1`, [uid, id]);
      await credit(c, uid, E.CATALOG[b.kind].price * E.SELL_RATE, 'Продажа: ' + E.CATALOG[b.kind].name);
    }
    return { ok: true };
  });
}
async function setShared(uid, id, shared) { await q('UPDATE machines SET shared = $3 WHERE id = $1 AND user_id = $2', [id, uid, !!shared]); return { ok: true }; }
// a loan for a broke player: up to the price of two tanks, no interest
async function takeLoan(uid) {
  return tx(async c => {
    const u = (await c.query('SELECT balance, loan FROM users WHERE id = $1 FOR UPDATE', [uid])).rows[0];
    if (Number(u.loan) > 0) fail('Сначала погасите текущий кредит');
    if (Number(u.balance) >= E.LOAN) fail('Кредит дают, только если денег меньше, чем на два танка');
    const amount = E.LOAN - Math.max(0, Number(u.balance));
    await c.query('UPDATE users SET balance = balance + $2, loan = $2 WHERE id = $1', [uid, amount]);
    await c.query('INSERT INTO ledger (user_id, amount, why) VALUES ($1, $2, $3)', [uid, amount, 'Кредит']);
    return { ok: true, amount };
  });
}
async function saveLayout(uid, map, items) {
  if (!E.MAPS.includes(E.mapOf(map)) || !Array.isArray(items) || items.length > 300) return { err: 'Неверные данные' };
  const side = E.sideOf(map);
  const owned = new Map((await q('SELECT id, kind FROM buildings WHERE user_id = $1', [uid])).rows.map(b => [b.id, b.kind]));
  const mOwned = new Map((await q('SELECT id, kind FROM machines WHERE user_id = $1', [uid])).rows.map(m => [m.id, m.kind]));
  const seen = new Set(), clean = [], kinds = [];
  for (const it of items) {
    if (!it) continue;
    const mid = it.mid | 0, id = it.id | 0;
    const kind = mid ? mOwned.get(mid) : owned.get(id), key = mid ? 'm' + mid : 'b' + id;
    if (!kind || seen.has(key) || (mid && !E.PLACEABLE.includes(kind))) continue;
    const x = +it.x, z = +it.z, r = (it.r | 0) & 3;
    if (!isFinite(x) || !isFinite(z) || !E.inSide(side, x, z)) continue;
    seen.add(key); clean.push({ ...(mid ? { mid } : { id }), x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, r }); kinds.push(kind);
  }
  if (E.overlaps(clean.map((it, i) => ({ ...it, k: kinds[i] })), 0.5)) return { err: 'Постройки или техника накладываются друг на друга' };
  await q('INSERT INTO layouts (user_id, map, items) VALUES ($1, $2, $3) ON CONFLICT (user_id, map) DO UPDATE SET items = EXCLUDED.items', [uid, map, JSON.stringify(clean)]);
  return { ok: true };
}
// standard mode: the default plan, filled with the buildings the player owns
async function resetLayout(uid, map) {
  if (!E.MAPS.includes(E.mapOf(map))) return { err: 'Нет такой карты' };
  const side = E.sideOf(map);
  const owned = (await q('SELECT id, kind FROM buildings WHERE user_id = $1 ORDER BY id', [uid])).rows;
  const pool_ = {}; for (const b of owned) (pool_[b.kind] = pool_[b.kind] || []).push(b.id);
  const items = [];
  for (const b of side ? E.mirror(E.defaultLayout()) : E.defaultLayout()) { const id = (pool_[b.k] || []).shift(); if (id) items.push({ id, x: b.x, z: b.z, r: b.r }); }
  // machine start spots that still fit stay
  const old = (await q('SELECT items FROM layouts WHERE user_id = $1 AND map = $2', [uid, map])).rows[0];
  const mk = new Map((await q('SELECT id, kind FROM machines WHERE user_id = $1', [uid])).rows.map(m => [m.id, m.kind]));
  const kinds = items.map(it => owned.find(b => b.id === it.id).kind);
  for (const it of (old ? old.items : []).filter(it => it.mid && mk.has(it.mid))) {
    if (!E.overlaps([...items.map((o, i) => ({ ...o, k: kinds[i] })), { ...it, k: mk.get(it.mid) }], 0.5)) { items.push(it); kinds.push(mk.get(it.mid)); }
  }
  await q('INSERT INTO layouts (user_id, map, items) VALUES ($1, $2, $3) ON CONFLICT (user_id, map) DO UPDATE SET items = EXCLUDED.items', [uid, map, JSON.stringify(items)]);
  return { ok: true };
}

async function leaderboard() {
  const r = await q(`SELECT u.username, u.balance - u.loan AS worth,
      (SELECT COALESCE(sum(0), 0) FROM machines m WHERE m.user_id = u.id) AS z
    FROM users u ORDER BY u.balance - u.loan DESC LIMIT 15`);
  return r.rows.map(x => ({ name: x.username, worth: Number(x.worth) }));
}

// ── battles ──
async function lockMachines(battle, ids) { if (ids.length) await q('UPDATE machines SET battle = $1 WHERE id = ANY($2) AND battle IS NULL', [battle, ids]); }
async function freeMachines(battle) { await q('UPDATE machines SET battle = NULL WHERE battle = $1', [battle]); }
async function destroyMachine(id) {
  await q('DELETE FROM machines WHERE id = $1', [id]);
  await q(`UPDATE layouts SET items = COALESCE((SELECT jsonb_agg(e) FROM jsonb_array_elements(items) e WHERE COALESCE((e->>'mid')::int, 0) <> $1), '[]'::jsonb) WHERE items @> $2::jsonb`, [id, JSON.stringify([{ mid: id }])]);
}
async function destroyBuilding(id) {
  await q('DELETE FROM buildings WHERE id = $1', [id]);
  await q(`UPDATE layouts SET items = COALESCE((SELECT jsonb_agg(e) FROM jsonb_array_elements(items) e WHERE COALESCE((e->>'id')::int, 0) <> $1), '[]'::jsonb) WHERE items @> $2::jsonb`, [id, JSON.stringify([{ id }])]);
}
// the end of a battle: payouts, friendly-fire transfers, win/loss counts
async function settle({ credits = [], wins = [], losses = [], kills = {} }) {
  return tx(async c => {
    for (const { uid, amount, why } of credits) await credit(c, uid, amount, why);
    for (const uid of wins) await c.query('UPDATE users SET wins = wins + 1 WHERE id = $1', [uid]);
    for (const uid of losses) await c.query('UPDATE users SET losses = losses + 1 WHERE id = $1', [uid]);
    for (const [uid, n] of Object.entries(kills)) if (n) await c.query('UPDATE users SET kills = kills + $2 WHERE id = $1', [+uid, n]);
    return { ok: true };
  });
}
async function balanceOf(uid) { const r = await q('SELECT balance, loan FROM users WHERE id = $1', [uid]); return r.rows[0] ? { balance: Number(r.rows[0].balance), loan: Number(r.rows[0].loan) } : null; }

// ── friends ──
async function friendAdd(uid, name) {
  const f = await userId(name);
  if (!f) return { err: 'Нет такого игрока' };
  if (f.id === uid) return { err: 'Это вы' };
  const back = (await q('SELECT status FROM friends WHERE a = $1 AND b = $2', [f.id, uid])).rows[0];
  if (back) { await q(`UPDATE friends SET status = 'ok' WHERE a = $1 AND b = $2`, [f.id, uid]); return { ok: true, accepted: true, id: f.id }; }   // he had asked me
  await q(`INSERT INTO friends (a, b, status) VALUES ($1, $2, 'pending') ON CONFLICT DO NOTHING`, [uid, f.id]);
  return { ok: true, id: f.id };
}
async function friendAnswer(uid, fromId, yes) {
  if (yes) await q(`UPDATE friends SET status = 'ok' WHERE a = $1 AND b = $2`, [fromId, uid]);
  else await q('DELETE FROM friends WHERE a = $1 AND b = $2', [fromId, uid]);
  return { ok: true };
}
async function friendRemove(uid, fid) { await q('DELETE FROM friends WHERE (a = $1 AND b = $2) OR (a = $2 AND b = $1)', [uid, fid]); return { ok: true }; }
async function friendsOf(uid) {
  const r = await q(`SELECT f.a, f.b, f.status, ua.username an, ub.username bn FROM friends f JOIN users ua ON ua.id = f.a JOIN users ub ON ub.id = f.b WHERE f.a = $1 OR f.b = $1`, [uid]);
  return r.rows.map(x => x.a === uid ? { id: x.b, name: x.bn, status: x.status === 'ok' ? 'ok' : 'sent' } : { id: x.a, name: x.an, status: x.status === 'ok' ? 'ok' : 'asks' });
}

module.exports = { buildingsOf, spotFix, SPOT_OF, init, register, login, logout, userByToken, userId, profile, machinesOf, layoutOf, spotsOf, buy, sell, setShared, takeLoan, saveLayout, resetLayout,
  leaderboard, lockMachines, freeMachines, destroyMachine, destroyBuilding, settle, balanceOf, friendAdd, friendAnswer, friendRemove, friendsOf };
