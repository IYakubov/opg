// ═══════════════════════════════════════════════════════
//  ОПГ — account screens: sign in, home (money, leaderboard, friends, invites), shop & hangar, base builder panel,
//  and in the lobby the commander vote and the team's army. Everything money-related is decided on the server.
// ═══════════════════════════════════════════════════════
const E = window.ECON;
const KIND_ICON = { ship: '⛴', b2: '◭', jet: '✈', heli: '✚', tank: '▣', jeep: '◆', l9: '◆', harley: '⚙', moto: '⚙', drone: '✣',
  runway: '═', stand: '▭', b2hangar: '⌂', helipad: 'H', repair: '⚒', sam: '⇡', mg: '☗' };
const MACHINE_ORDER = ['tank', 'jeep', 'l9', 'moto', 'harley', 'drone', 'heli', 'jet', 'b2', 'ship'];
const BUILD_ORDER = ['runway', 'stand', 'b2hangar', 'helipad', 'repair', 'sam', 'mg'];
const fmt = E.fmt;

export function initAccount(G) {
  const { socket, $, esc } = G;
  let prof = null, token = null, pool = null, toastT = 0;
  try { token = localStorage.getItem('opg_tok'); } catch (e) {}
  const call = (ev, d) => new Promise(res => socket.emit(ev, d || {}, r => res(r || {})));
  const el = (html) => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; };

  // ── styles ──
  document.head.appendChild(el(`<style>
    #authCard .tabs{display:flex;gap:8px;margin:18px 0 14px}#authCard .tabs button{flex:1}
    #authCard .tabs button.on{background:var(--acc);color:#1a1a16}
    #acctBar{display:flex;align-items:center;gap:10px;justify-content:space-between;margin:6px 0 14px;padding:10px 12px;border-radius:12px;background:rgba(0,0,0,.28);border:1px solid var(--line);text-align:left}
    #acctBar .who{font:800 13px Unbounded}#acctBar .bal{font:800 16px Unbounded;color:var(--acc)}#acctBar .bal.neg{color:var(--red)}
    #acctBar small{display:block;font-size:10px;color:var(--dim);letter-spacing:.08em}
    .acctBtns{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:12px}.acctBtns .btn{margin:0;padding:12px 6px;font-size:10px}
    .xbtn{background:none;border:1px solid var(--line);color:var(--dim);border-radius:8px;padding:6px 9px;font:700 10px Unbounded;cursor:pointer}
    #resumeBox{display:none;margin-bottom:12px}#resumeBox .btn{background:var(--green)}
    .topList{margin-top:16px;text-align:left}.topList .r{display:flex;justify-content:space-between;font-size:12px;padding:5px 8px;border-radius:6px}
    .topList .r:nth-child(odd){background:rgba(255,255,255,.04)}.topList .r b{color:var(--acc)}.topList .r.me{outline:1px solid var(--acc)}
    .pscreen{position:fixed;inset:0;z-index:30;display:none;background:rgba(10,12,13,.72);overflow-y:auto;padding:18px 0}.pscreen.on{display:flex}
    .pscreen>.card{margin:auto;width:min(860px,95vw);text-align:left;backdrop-filter:none;background:rgba(22,25,27,.97)}
    .pscreen h2{font:800 18px Unbounded;margin:0 0 4px}.pscreen .sub2{color:var(--dim);font-size:12px;margin-bottom:14px}
    .stabs{display:flex;gap:6px;margin:10px 0 14px;flex-wrap:wrap}.stabs button{flex:1;margin:0;padding:11px 8px;font-size:10px}.stabs button.on{background:var(--acc);color:#1a1a16}
    .items{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px}
    .item{background:rgba(255,255,255,.04);border:1px solid var(--line);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:6px}
    .item .ic{width:100%;aspect-ratio:3/2;object-fit:contain;border-radius:8px;background:radial-gradient(ellipse at 50% 60%,rgba(255,255,255,.07),rgba(0,0,0,0) 70%)}.item .nm{font:800 12px Unbounded}.item .pr{color:var(--acc);font:800 13px Unbounded}.item .ds{color:var(--dim);font-size:11px;min-height:28px}
    .item .own{font-size:11px;color:var(--txt)}.item .row2{display:flex;gap:6px}.item .row2 .btn{margin:0;padding:9px 6px;font-size:10px}
    .hgList{display:flex;flex-direction:column;gap:6px}.hg{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.04);font-size:12px}
    .hg .nm{flex:1}.hg img{width:54px;height:36px;object-fit:contain;flex:none}.hg .xbtn{white-space:nowrap}.hg .busy{color:var(--dim);font-size:11px}
    .sw{display:inline-flex;align-items:center;gap:6px;font-size:11px;color:var(--dim);cursor:pointer;white-space:nowrap;text-transform:none;letter-spacing:0}.sw input{accent-color:var(--acc)}
    .msg{min-height:18px;margin-top:10px;font-size:12px;color:var(--red)}.msg.ok{color:var(--green)}
    #builderUI{position:fixed;top:12px;left:12px;bottom:12px;width:300px;z-index:25;display:none;flex-direction:column;gap:10px;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:16px;overflow-y:auto;text-align:left}
    #builderUI.on{display:flex}#builderUI h3{font:800 14px Unbounded;margin:0}
    #builderUI .maps2{display:flex;gap:6px}#builderUI .maps2 button{flex:1;margin:0;padding:9px 4px;font-size:9px}#builderUI .maps2 button.on{background:var(--acc);color:#1a1a16}
    #builderUI .pal{display:flex;flex-direction:column;gap:6px}#builderUI .pal button{margin:0;justify-content:space-between;padding:10px 12px;font-size:10px;text-transform:none;letter-spacing:.02em}
    #builderUI .tip{font-size:11px;color:var(--dim);line-height:1.5}#builderUI .bad{color:var(--red);font-size:12px;min-height:16px}
    #builderUI .row3{display:flex;gap:6px}#builderUI .row3 .btn{margin:0;padding:10px 4px;font-size:9px}
    #toast{position:fixed;left:50%;top:14px;transform:translate(-50%,-140%);z-index:60;background:rgba(22,25,27,.97);border:1px solid var(--acc);border-radius:14px;padding:14px 18px;width:max-content;max-width:min(560px,92vw);text-align:center;font-size:13px;line-height:1.5;box-shadow:0 18px 50px rgba(0,0,0,.55);transition:transform .28s cubic-bezier(.2,.9,.3,1.2),opacity .2s;opacity:0;pointer-events:none}
    #toast.on{transform:translate(-50%,0);opacity:1;pointer-events:auto}#toast.err{border-color:var(--red)}#toast.ok{border-color:var(--green)}
    #toast .ti{font:800 11px Unbounded;letter-spacing:.12em;text-transform:uppercase;margin-bottom:4px;color:var(--acc)}#toast.err .ti{color:var(--red)}#toast.ok .ti{color:var(--green)}#toast .row2{display:flex;gap:8px;margin-top:10px;justify-content:center}#toast .btn{margin:0;width:auto;padding:10px 16px;font-size:10px}
    #armyBox{margin-top:16px;text-align:left}#armyBox .cmdRow{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
    #armyBox .vbtn{border:1px solid var(--line);background:rgba(255,255,255,.05);color:var(--txt);border-radius:8px;padding:7px 10px;font:700 11px Unbounded;cursor:pointer}
    #armyBox .vbtn.mine{border-color:var(--acc)}#armyBox .vbtn.cmd{background:var(--acc);color:#1a1a16}
    #armyBox .pool{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;max-height:260px;overflow-y:auto}
    #armyBox .pm{display:flex;align-items:center;gap:6px;font-size:11px;padding:6px 8px;border-radius:8px;background:rgba(255,255,255,.04);cursor:pointer}
    #armyBox .pm.off{opacity:.45}#armyBox .pm.nofit{outline:1px dashed var(--red)}#armyBox .pm small{color:var(--dim)}
    #armyBox .inv{display:flex;gap:6px;margin-top:10px}#armyBox .inv .txt{padding:10px 12px;font-size:13px}#armyBox .inv .btn{margin:0;width:auto;padding:10px 12px;font-size:9px}
    .resMoney{margin-top:10px;font:800 16px Unbounded}.resMoney.pos{color:var(--green)}.resMoney.neg{color:var(--red)}
  </style>`));

  const tst = el(`<div id="toast"></div>`); document.body.appendChild(tst);
  // ── menu: sign in, then home ──
  const menuCard = document.querySelector('#menu .card');
  const authCard = el(`<div class="card" id="authCard">
    <div class="logo">ОПГ<span class="logo2">огонь по готовности</span></div>
    <div class="sub">своя армия · своя база · реальные цены</div>
    <div class="tabs"><button class="btn ghost on" data-t="login">Вход</button><button class="btn ghost" data-t="reg">Регистрация</button></div>
    <label>Имя</label><input id="aName" class="txt" maxlength="16" autocomplete="username" placeholder="Ваш позывной">
    <div style="height:12px"></div>
    <label>Пароль</label><input id="aPass" class="txt" type="password" maxlength="100" autocomplete="current-password" placeholder="••••">
    <button class="btn" id="aGo" style="width:100%;margin-top:16px">Войти</button>
    <div class="err" id="aErr"></div>
    <div class="help" id="aHelp" style="margin-top:10px;font-size:11px;color:var(--dim)">Новым игрокам — ${fmt(E.START_BALANCE)} на армию и готовая база.</div>
  </div>`);
  menuCard.parentNode.insertBefore(authCard, menuCard);
  menuCard.style.display = 'none';
  let authMode = 'login';
  authCard.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
    authMode = b.dataset.t; authCard.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
    $('aGo').textContent = authMode === 'login' ? 'Войти' : 'Создать аккаунт';
    $('aPass').autocomplete = authMode === 'login' ? 'current-password' : 'new-password';
  });
  const submit = async () => {
    $('aErr').textContent = '';
    const r = await call(authMode === 'login' ? 'login' : 'register', { name: $('aName').value, pass: $('aPass').value });
    if (r.err) { $('aErr').textContent = ''; return notify(r.err); }
    token = r.token; try { localStorage.setItem('opg_tok', token); } catch (e) {}
    signedIn(r);
  };
  $('aGo').onclick = submit;
  for (const id of ['aName', 'aPass']) $(id).addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });

  // the home card: the old menu card plus the account bar, buttons, a way back into a running battle, the leaderboard
  const nameRow = $('name'); nameRow.style.display = 'none'; if (nameRow.previousElementSibling && nameRow.previousElementSibling.tagName === 'LABEL') nameRow.previousElementSibling.style.display = 'none';
  const bar = el(`<div id="acctBar"><div><div class="who" id="acWho"></div><small id="acStats"></small></div><div style="text-align:right"><div class="bal" id="acBal"></div><small id="acLoan"></small></div></div>`);
  const btns = el(`<div class="acctBtns"><button class="btn ghost" id="goShop">Магазин и ангар</button><button class="btn ghost" id="goBase">Моя база</button><button class="btn ghost" id="goFriends">Друзья</button></div>`);
  const resume = el(`<div id="resumeBox"><button class="btn" id="resumeGo" style="width:100%"></button></div>`);
  const out = el(`<div style="margin-top:14px;text-align:center"><button class="xbtn" id="acOut">Выйти из аккаунта</button></div>`);
  const sub = menuCard.querySelector('.sub');
  sub.after(bar); bar.after(btns); btns.after(resume);
  menuCard.appendChild(out);

  function renderBar() {
    if (!prof) return;
    $('acWho').textContent = prof.username;
    $('acStats').textContent = `победы ${prof.wins} · поражения ${prof.losses} · уничтожено ${prof.kills}`;
    $('acBal').textContent = fmt(prof.balance); $('acBal').classList.toggle('neg', prof.balance < 0);
    $('acLoan').textContent = prof.loan > 0 ? 'кредит ' + fmt(prof.loan) : prof.machines.length + ' машин';
  }
  function signedIn(r) {
    prof = r.profile;
    authCard.style.display = 'none'; menuCard.style.display = '';
    renderBar();
    if (r.battle) {
      $('resumeBox').style.display = 'block';
      $('resumeGo').textContent = (r.battle.state === 'playing' ? 'Вернуться в бой «' : 'Вернуться в игру «') + r.battle.title + '»';
    } else $('resumeBox').style.display = 'none';
    // a link with a battle code: straight in
    const code = (new URLSearchParams(location.search).get('code') || '').replace(/\D/g, '');
    if (code.length === 6 && !r.battle && !G.myId()) socket.emit('join', { code }, j => { if (j.ok) G.joined(j); else $('err').textContent = j.err; });
  }
  $('resumeGo').onclick = async () => { const r = await call('resume'); if (r.ok) { $('resumeBox').style.display = 'none'; G.joined(r); } else { notify(r.err || 'Бой уже закончился'); $('resumeBox').style.display = 'none'; } };
  $('acOut').onclick = async () => { await call('logout', { token }); try { localStorage.removeItem('opg_tok'); } catch (e) {} location.href = location.pathname; };
  socket.on('connect', async () => {
    if (!token) return;
    const r = await call('auth', { token });
    if (r.err) { token = null; try { localStorage.removeItem('opg_tok'); } catch (e) {} return; }
    signedIn(r);
  });
  socket.on('profile', p => { prof = p; renderBar(); if ($('shop').classList.contains('on')) renderShop(); });
  socket.on('kicked', () => location.reload());

  // ── shop & hangar ──
  const shop = el(`<div class="pscreen" id="shop"><div class="card">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px"><div><h2>Магазин и ангар</h2><div class="sub2" id="shBal"></div></div><button class="xbtn" id="shClose">✕ Закрыть</button></div>
    <div class="stabs"><button class="btn ghost on" data-t="m">Техника</button><button class="btn ghost" data-t="b">Постройки</button><button class="btn ghost" data-t="h">Мой ангар</button></div>
    <div id="shBody"></div><div class="msg" id="shMsg"></div></div></div>`);
  document.body.appendChild(shop);
  let shopTab = 'm';
  shop.querySelectorAll('.stabs button').forEach(b => b.onclick = () => { shopTab = b.dataset.t; shop.querySelectorAll('.stabs button').forEach(x => x.classList.toggle('on', x === b)); renderShop(); });
  const own = k => prof.machines.filter(m => m.kind === k).length + prof.buildings.filter(b => b.kind === k).length;
  const say = (t, ok) => { $('shMsg').textContent = ''; if (t) notify(t, ok ? 'ok' : 'err'); };
  function renderShop() {
    if (!prof) return;
    $('shBal').innerHTML = `Баланс: <b style="color:var(--acc)">${fmt(prof.balance)}</b>` + (prof.loan > 0 ? ` · кредит ${fmt(prof.loan)} (гасится из заработка)` : '') + ` · продажа — ${Math.round(E.SELL_RATE * 100)}% цены`;
    const body = $('shBody');
    if (shopTab === 'm' || shopTab === 'b') {
      const list = shopTab === 'm' ? MACHINE_ORDER : BUILD_ORDER;
      const std = shopTab === 'm' ? `<div class="item" style="grid-column:1/-1;flex-direction:row;align-items:center;gap:14px"><div style="display:flex;flex:none">${['ship', 'b2', 'jet', 'tank'].map(k => `<img src="thumbs/${k}.webp?v=1" alt="" style="width:76px;height:50px;object-fit:contain;margin-right:-14px">`).join('')}</div><div style="flex:1;padding-left:14px"><div class="nm">Стандартный набор</div><div class="ds">${Object.entries(E.STANDARD_ARMY).map(([k, n]) => E.CATALOG[k].name + ' ×' + n).join(', ')}</div></div><div class="pr">${fmt(E.START_BALANCE)}</div><button class="btn" data-set="1" style="width:auto;margin:0">Купить всё</button></div>` : '';
      body.innerHTML = `<div class="items">${std}${list.map(k => { const c = E.CATALOG[k]; return `<div class="item">
        <img class="ic" src="thumbs/${k}.webp?v=1" alt="${c.name}" loading="lazy"><div class="nm">${c.name}</div><div class="pr">${fmt(c.price)}</div>
        <div class="ds">${c.desc || needsText(k)}</div><div class="own">У вас: ${own(k)}</div>
        <div class="row2"><button class="btn" data-buy="${k}">Купить</button>${k === 'drone' || k === 'mg' ? `<button class="btn ghost" data-buy="${k}" data-n="5">×5</button>` : ''}</div></div>`; }).join('')}</div>`;
      body.querySelectorAll('[data-buy]').forEach(b => b.onclick = async () => { const r = await call('buy', { kind: b.dataset.buy, n: +(b.dataset.n || 1) }); if (r.err) return say(r.err); prof = r.profile; say('Куплено: ' + E.CATALOG[b.dataset.buy].name, true); renderShop(); renderBar(); });
      const set = body.querySelector('[data-set]'); if (set) set.onclick = async () => { const r = await call('buySet'); if (r.err) return say(r.err); prof = r.profile; say('Стандартный набор куплен', true); renderShop(); renderBar(); };
    } else {
      const ms = [...prof.machines].sort((a, b) => MACHINE_ORDER.indexOf(a.kind) - MACHINE_ORDER.indexOf(b.kind));
      const bs = [...prof.buildings].sort((a, b) => BUILD_ORDER.indexOf(a.kind) - BUILD_ORDER.indexOf(b.kind));
      const placedOn = id => Object.entries(prof.layouts).filter(([, items]) => items.some(it => it.id === id)).length;
      body.innerHTML = `<label>Техника (${ms.length})</label><div class="items" style="margin-top:8px">${ms.map(m => `<div class="item">
          <img class="ic" src="thumbs/${m.kind}.webp?v=1" alt="" loading="lazy"><div class="nm">${E.CATALOG[m.kind].name} <small style="color:var(--dim);font-weight:400">#${m.id}</small></div>
          <div class="ds">${m.battle ? '<span style="color:var(--acc)">● сейчас в бою</span>' : 'в ангаре'}</div>
          <label class="sw" title="Командир вашей команды сможет взять её в бой"><input type="checkbox" data-share="${m.id}" ${m.shared ? 'checked' : ''}>для командного боя</label>
          <div class="row2"><button class="btn ghost" data-sellm="${m.id}">Продать ${fmt(E.CATALOG[m.kind].price * E.SELL_RATE)}</button></div></div>`).join('') || '<div class="hg" style="grid-column:1/-1">Пусто — купите технику во вкладке «Техника»</div>'}</div>
        <div style="height:16px"></div><label>Постройки (${bs.length})</label><div class="items" style="margin-top:8px">${bs.map(b => `<div class="item">
          <img class="ic" src="thumbs/${b.kind}.webp?v=1" alt="" loading="lazy"><div class="nm">${E.CATALOG[b.kind].name} <small style="color:var(--dim);font-weight:400">#${b.id}</small></div>
          <div class="ds">на картах: ${placedOn(b.id)} из 3</div>
          <div class="row2"><button class="btn ghost" data-sellb="${b.id}">Продать ${fmt(E.CATALOG[b.kind].price * E.SELL_RATE)}</button></div></div>`).join('') || '<div class="hg" style="grid-column:1/-1">Нет построек</div>'}</div>
        ${prof.balance < E.LOAN && prof.loan <= 0 ? `<div style="height:14px"></div><button class="btn" id="takeLoan">Взять кредит до ${fmt(E.LOAN)} (без процентов)</button>` : ''}`;
      body.querySelectorAll('[data-share]').forEach(b => b.onchange = async () => { const r = await call('share', { id: +b.dataset.share, on: b.checked }); if (r.profile) prof = r.profile; });
      const sellIt = (what, id, name) => async () => {
        const price = E.CATALOG[(what === 'machine' ? prof.machines : prof.buildings).find(x => x.id === id).kind].price;
        if (!await ask(`Продать <b>${esc(name)}</b> за <b>${fmt(price * E.SELL_RATE)}</b>?<br><small style="color:var(--dim)">Цена покупки ${fmt(price)} — вы теряете ${Math.round((1 - E.SELL_RATE) * 100)}% (${fmt(price * (1 - E.SELL_RATE))}).</small>`, 'Продать', 'Отмена', 'Продажа')) return; const r = await call('sell', { what, id }); if (r.err) return say(r.err); prof = r.profile; say('Продано', true); renderShop(); renderBar(); };
      body.querySelectorAll('[data-sellm]').forEach(b => { const m = prof.machines.find(x => x.id === +b.dataset.sellm); b.onclick = sellIt('machine', m.id, E.CATALOG[m.kind].name); });
      body.querySelectorAll('[data-sellb]').forEach(b => { const m = prof.buildings.find(x => x.id === +b.dataset.sellb); b.onclick = sellIt('building', m.id, E.CATALOG[m.kind].name); });
      const ln = $('takeLoan'); if (ln) ln.onclick = async () => { const r = await call('loan'); if (r.err) return say(r.err); prof = r.profile; say('Кредит выдан', true); renderShop(); renderBar(); };
    }
  }
  const needsText = k => { const c = E.CATALOG[k]; if (!c.needs) return ''; return 'Нужно на базе: ' + c.needs.map(n => E.CATALOG[n].name.toLowerCase()).join(' + '); };
  $('goShop').onclick = () => { say(''); shop.classList.add('on'); renderShop(); };
  $('shClose').onclick = () => shop.classList.remove('on');

  // ── base builder panel (the 3D view is the game's) ──
  const bui = el(`<div id="builderUI"><h3>Моя база</h3>
    <div class="maps2" id="bMaps"></div>
    <div class="maps2" id="bSide"><button class="btn ghost on" data-s="0">◀ Левая сторона</button><button class="btn ghost" data-s="1">Правая сторона ▶</button></div>
    <div class="tip">Ставьте купленные постройки на свою половину карты. ПКМ — двигать карту, колесо — масштаб. <b>Клик по постройке или машине</b> — круговое меню: переместить, повернуть на 90° влево/вправо, на 180°, убрать. <b>Esc</b> — отменить. Площадка выравнивается; слишком крутые склоны и вода не годятся. Вы играете то слева, то справа — в зависимости от команды. База одна: справа она стоит зеркально. Поэтому место проверяется на обеих сторонах, а кнопки ниже показывают, как база выглядит слева и справа.</div>
    <label>Постройки — не размещены</label><div class="pal" id="bPal"></div>
    <label>Техника — где стоит в начале боя</label><div class="pal" id="bPalM"></div>
    <div class="tip">Если вы расставили технику на этой карте, в бой по умолчанию идёт только она (и авиация) — например, один танк из четырёх. Остальную можно добавить в лобби.</div>
    <div class="bad" id="bBad"></div>
    <div class="row3"><button class="btn ghost" id="bRot">Повернуть</button><button class="btn ghost" id="bDel">Убрать</button></div>
    <button class="btn ghost" id="bRand" style="margin:0">🎲 Расставить случайно</button>
    <div class="row3"><button class="btn" id="bSave">Сохранить</button><button class="btn ghost" id="bStd">Стандарт</button></div>
    <button class="btn ghost" id="bExit" style="margin:0">Выйти</button>
    <div class="tip" id="bWait"></div>
    <div class="tip" id="bInfo"></div></div>`);
  document.body.appendChild(bui);
  let bMap = 'valley';
  const B = G.builder;
  const bui_api = {
    render(b) {
      $('bMaps').innerHTML = G.MAP_LIST.map(m => `<button class="btn ghost ${m.id === bMap ? 'on' : ''}" data-m="${m.id}">${m.name}</button>`).join('');
      $('bMaps').querySelectorAll('button').forEach(x => x.onclick = () => switchMap(x.dataset.m));
      const all = [...b.items, ...(b.hold ? [b.hold] : [])];
      const placed = new Set(all.filter(i => i.id).map(i => i.id)), placedM = new Set(all.filter(i => i.mid).map(i => i.mid));
      const free = prof.buildings.filter(x => !placed.has(x.id)), byK = {};
      for (const x of free) (byK[x.kind] = byK[x.kind] || []).push(x.id);
      const freeM = prof.machines.filter(x => E.CATALOG[x.kind].place && !placedM.has(x.id)), byM = {};
      for (const x of freeM) (byM[x.kind] = byM[x.kind] || []).push(x.id);
      $('bPalM').innerHTML = MACHINE_ORDER.filter(k => byM[k]).map(k => `<button class="btn ghost" data-m="${k}"><span style="display:flex;align-items:center;gap:8px"><img src="thumbs/${k}.webp?v=1" alt="" style="width:42px;height:28px;object-fit:contain">${E.CATALOG[k].name}</span><b>×${byM[k].length}</b></button>`).join('') || '<div class="tip">Вся техника расставлена (самолёты и вертолёты стоят на своих местах сами).</div>';
      $('bPalM').querySelectorAll('button').forEach(x => x.onclick = () => B.take(byM[x.dataset.m][0], x.dataset.m, true));
      $('bPal').innerHTML = BUILD_ORDER.filter(k => byK[k]).map(k => `<button class="btn ghost" data-k="${k}"><span style="display:flex;align-items:center;gap:8px"><img src="thumbs/${k}.webp?v=1" alt="" style="width:42px;height:28px;object-fit:contain">${E.CATALOG[k].name}</span><b>×${byK[k].length}</b></button>`).join('') || '<div class="tip">Всё размещено. Новые постройки — в магазине.</div>';
      $('bPal').querySelectorAll('button').forEach(x => x.onclick = () => B.take(byK[x.dataset.k][0], x.dataset.k));
      const it = b.hold || b.sel;
      $('bBad').textContent = it && it.bad ? 'Нельзя: ' + it.bad : b.items.some(i => i.bad) ? 'Есть постройки на плохом месте — переставьте их' : '';
      const cnt = k => b.items.filter(i => i.k === k).length;
      $('bSide').querySelectorAll('button').forEach(x => x.classList.toggle('on', +x.dataset.s === (b.side || 0)));
      const jets = prof.machines.filter(m => m.kind === 'jet').length, helis = prof.machines.filter(m => m.kind === 'heli').length, b2 = prof.machines.filter(m => m.kind === 'b2').length;
      const nm = b.items.filter(i => i.mid).length;
      const wait = [['jet', cnt('runway') ? cnt('stand') : 0, 'стоянку самолёта' + (cnt('runway') ? '' : ' и взлётную полосу')], ['heli', cnt('helipad'), 'вертолётную площадку'], ['b2', cnt('runway') ? cnt('b2hangar') : 0, 'ангар B-2' + (cnt('runway') ? '' : ' и взлётную полосу')]]
        .map(([k, spots, need]) => { const n = prof.machines.filter(m => m.kind === k).length - spots; return n > 0 ? `<div style="display:flex;align-items:center;gap:8px;margin-top:6px"><img src="thumbs/${k}.webp?v=1" alt="" style="width:42px;height:28px;object-fit:contain">${E.CATALOG[k].name} ×${n} — купите ${need}</div>` : ''; }).join('');
      $('bWait').innerHTML = wait ? `<label style="margin-top:6px">Ждут места</label>${wait}` : '';
      $('bInfo').innerHTML = (nm ? `Расставлено техники: ${nm}. ` : 'Техника не расставлена — в бой пойдёт вся, на стандартных местах. ') + `На этой карте: самолётов поместится ${cnt('runway') ? Math.min(jets, cnt('stand')) : 0} из ${jets}, Апачей ${Math.min(helis, cnt('helipad'))} из ${helis}, B-2 ${cnt('runway') ? Math.min(b2, cnt('b2hangar')) : 0} из ${b2}.` + (cnt('runway') ? '' : ' <b style="color:var(--red)">Без взлётной полосы самолёты не взлетят.</b>');
    },
    say(t) { if (t && t !== 'Сохранено') notify(t); else if (t) notify('Расстановка сохранена', 'ok'); },
  };
  async function switchMap(m) {
    if (B.active() && dirty() && !await ask('Изменения на этой карте не сохранены. Перейти на другую карту?', 'Перейти', 'Остаться')) return;
    bMap = m; B.close(); B.open(m, prof, bui_api);
  }
  const norm = list => JSON.stringify(list.map(it => (it.mid ? 'm' + it.mid : 'b' + it.id) + ':' + it.x + ',' + it.z + ',' + it.r).sort());
  const dirty = () => norm(B.items()) !== norm(prof.layouts[bMap] || []);
  $('goBase').onclick = () => { G.showScreen(null); bui.classList.add('on'); bMap = 'valley'; B.open(bMap, prof, bui_api); };
  $('bSide').querySelectorAll('button').forEach(b => b.onclick = () => { $('bSide').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); B.side(+b.dataset.s); });
  $('bRot').onclick = () => B.rotate();
  $('bRand').onclick = () => { const miss = B.randomize(); notify(miss ? `Расставлено. Не нашлось места для ${miss} шт.` : 'Техника расставлена случайно — не забудьте сохранить', miss ? 'err' : 'ok'); };
  $('bDel').onclick = () => B.remove();
  $('bSave').onclick = async () => { if (B.hasBad()) return bui_api.say('Сначала переставьте то, что отмечено красным'); const r = await call('layoutSave', { map: bMap, items: B.items() }); if (r.err) return bui_api.say(r.err); prof = r.profile; bui_api.say('Сохранено'); setTimeout(() => bui_api.say(''), 1500); };
  $('bStd').onclick = async () => { if (!await ask('Расставить ваши постройки как на стандартной базе? Расстановка на этой карте заменится.', 'Расставить', 'Отмена')) return; const r = await call('layoutReset', { map: bMap }); if (r.err) return bui_api.say(r.err); prof = r.profile; B.close(); B.open(bMap, prof, bui_api); };
  $('bExit').onclick = async () => { if (dirty() && !await ask('Выйти без сохранения? Изменения пропадут.', 'Выйти', 'Остаться')) return; B.close(); bui.classList.remove('on'); G.showScreen('menu'); renderBar(); };

  // ── friends ──
  const fr = el(`<div class="pscreen" id="friendsP"><div class="card">
    <div style="display:flex;justify-content:space-between;align-items:flex-start"><div><h2>Друзья</h2><div class="sub2">Добавьте игрока по имени. Из лобби можно позвать друга в свою команду или вызвать на бой.</div></div><button class="xbtn" id="frClose">✕ Закрыть</button></div>
    <div style="display:flex;gap:8px"><input id="frName" class="txt" maxlength="16" placeholder="Имя игрока"><button class="btn" id="frAdd" style="width:auto;margin:0">Добавить</button></div>
    <div class="msg" id="frMsg"></div><div class="hgList" id="frList"></div></div></div>`);
  document.body.appendChild(fr);
  async function renderFriends() {
    const r = await call('friends'); if (!r.list) return;
    $('frList').innerHTML = r.list.map(f => `<div class="hg"><span style="color:${f.online ? 'var(--green)' : 'var(--dim)'}">●</span><span class="nm">${esc(f.name)} <small style="color:var(--dim)">${f.status === 'ok' ? (f.online ? 'в сети' : 'не в сети') : f.status === 'sent' ? 'запрос отправлен' : 'хочет дружить'}</small></span>
      ${f.status === 'asks' ? `<button class="xbtn" data-yes="${f.id}">Принять</button><button class="xbtn" data-no="${f.id}">Отклонить</button>` : `<button class="xbtn" data-del="${f.id}">Удалить</button>`}</div>`).join('') || '<div class="hg">Пока никого</div>';
    $('frList').querySelectorAll('[data-yes]').forEach(b => b.onclick = async () => { await call('friendAnswer', { id: +b.dataset.yes, yes: true }); renderFriends(); });
    $('frList').querySelectorAll('[data-no]').forEach(b => b.onclick = async () => { await call('friendAnswer', { id: +b.dataset.no, yes: false }); renderFriends(); });
    $('frList').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { await call('friendDel', { id: +b.dataset.del }); renderFriends(); });
  }
  $('goFriends').onclick = () => { fr.classList.add('on'); $('frMsg').textContent = ''; renderFriends(); };
  $('frClose').onclick = () => fr.classList.remove('on');
  $('frAdd').onclick = async () => { const r = await call('friendAdd', { name: $('frName').value }); notify(r.err || (r.accepted ? 'Теперь вы друзья' : 'Запрос отправлен'), r.err ? 'err' : 'ok'); $('frName').value = ''; renderFriends(); };
  socket.on('friendPing', d => { if (fr.classList.contains('on')) renderFriends(); if (d && d.from) toast(`<b>${esc(d.from)}</b> хочет добавить вас в друзья`, [['Открыть', () => $('goFriends').click()]]); });

  // ── toasts: friend requests, invitations ──
  // the game's pop-up from the top: a message, an error, or a question with buttons
  let toastDone = null;
  function toast(html, actions = [], ms = 15000, kind = '', title = '') {
    if (toastDone) { const f = toastDone; toastDone = null; f(); }
    tst.className = kind;
    tst.innerHTML = (title ? `<div class="ti">${title}</div>` : '') + html + (actions.length ? `<div class="row2">${actions.map((a, i) => `<button class="btn ${i ? 'ghost' : ''}" data-i="${i}">${a[0]}</button>`).join('')}${actions.noX ? '' : '<button class="btn ghost" data-x="1">✕</button>'}</div>` : '');
    void tst.offsetWidth; tst.classList.add('on');
    tst.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { toastDone = null; tst.classList.remove('on'); actions[+b.dataset.i][1](); });
    const x = tst.querySelector('[data-x]'); if (x) x.onclick = () => { tst.classList.remove('on'); if (toastDone) { const f = toastDone; toastDone = null; f(); } };
    clearTimeout(toastT); toastT = setTimeout(() => { tst.classList.remove('on'); if (toastDone) { const f = toastDone; toastDone = null; f(); } }, ms);
  }
  const notify = (text, kind = 'err', title) => toast(esc(text), [], kind === 'err' ? 6000 : 3500, kind, title || (kind === 'err' ? 'Внимание' : kind === 'ok' ? 'Готово' : ''));
  // a yes / no question in the pop-up; resolves false if it is closed or times out
  function ask(html, yes = 'Да', no = 'Отмена', title = 'Подтвердите') {
    return new Promise(res => {
      const acts = [[yes, () => res(true)], [no, () => res(false)]]; acts.noX = true;
      toast(html, acts, 20000, '', title); toastDone = () => res(false);
    });
  }
  window.gameNotify = notify;
  // the menu's old error line: whatever lands there pops up instead
  new MutationObserver(() => { const e = $('err'); if (e.textContent) { const t = e.textContent; e.textContent = ''; notify(t); } }).observe($('err'), { childList: true, characterData: true, subtree: true });
  socket.on('invite', d => {
    if (G.myId() && G.room() && G.room().code === d.code) return;
    const what = d.team === null ? 'на бой' : 'в свою команду';
    toast(`<b>${esc(d.from)}</b> зовёт вас ${what}: «${esc(d.title)}»`, [['Принять', () => {
      if (G.myId()) return notify('Сначала выйдите из текущей игры');
      socket.emit('join', { code: d.code, team: d.team }, j => { if (j.ok) G.joined(j); else notify(j.err); });
    }]], 30000);
  });

  // ── lobby: commander vote, the team's army, invitations ──
  const lobbyCard = document.querySelector('#lobby .card');
  const army = el(`<div id="armyBox"></div>`);
  lobbyCard.querySelector('.teams').after(army);
  socket.on('pool', p => { pool = p; renderArmy(); });
  socket.on('room', () => setTimeout(renderArmy, 0));
  socket.on('startErr', e => notify(e, 'err', 'Бой не начался'));
  function renderArmy() {
    const room = G.room(), me = G.me();
    if (!room || !me || room.state !== 'lobby') { army.innerHTML = ''; return; }
    const team = me.team, mates = room.players.filter(p => p.team === team && !p.bot);
    const cmdId = (room.cmd || [])[team], iAmCmd = cmdId === G.myId();
    const votes = id => mates.filter(p => p.vote === id).length;
    let html = `<label>Командир вашей команды</label><div class="cmdRow">${mates.map(p => `<button class="vbtn ${p.id === cmdId ? 'cmd' : ''} ${me.vote === p.id ? 'mine' : ''}" data-vote="${p.id}">${p.id === cmdId ? '★ ' : ''}${esc(p.name)} · ${votes(p.id)}</button>`).join('')}
      ${iAmCmd && mates.length > 1 ? `<span class="tip" style="font-size:11px;color:var(--dim);align-self:center">клик по голосу — проголосовать</span>` : ''}</div>`;
    if (iAmCmd && mates.length > 1) html += `<div class="cmdRow">${mates.filter(p => p.id !== me.id).map(p => `<button class="vbtn" data-give="${p.id}">Передать командование: ${esc(p.name)}</button>`).join('')}</div>`;
    if (pool && pool.team === team) {
      const on = pool.pool.filter(m => m.on), fits = pool.pool.filter(m => m.fits);
      const sum = fits.reduce((s, m) => s + E.CATALOG[m.kind].price, 0);
      html += `<label style="margin-top:10px">Армия команды · ${fits.length} машин на ${fmt(sum)}${on.length > fits.length ? ` · <span style="color:var(--red)">${on.length - fits.length} не помещаются на базе</span>` : ''}</label>`;
      html += `<div class="tip" style="font-size:11px;color:var(--dim);margin:4px 0 8px">${iAmCmd ? 'Вы командир: нажмите на машину, чтобы взять её в бой или оставить в ангаре. Чужие — те, что товарищи разрешили для командного боя.' : 'Армию выбирает командир. Свои машины для него отмечайте в ангаре: «для командного боя».'} Противник ваш выбор не видит.</div>`;
      html += `<div class="pool">${pool.pool.map(m => `<div class="pm ${m.on ? '' : 'off'} ${m.on && !m.fits ? 'nofit' : ''}" data-mid="${m.mid}">${KIND_ICON[m.kind]} ${E.CATALOG[m.kind].name}<small>${m.ownerName !== (me && me.name) ? ' · ' + esc(m.ownerName) : ''}</small></div>`).join('') || '<div class="tip">Нет машин. Купите их в магазине (главное меню).</div>'}</div>`;
    }
    html += `<div class="inv"><input class="txt" id="invName" maxlength="16" placeholder="Имя игрока"><button class="btn ghost" id="invMine">Позвать в команду</button><button class="btn ghost" id="invEnemy">Вызвать на бой</button></div><div class="msg" id="invMsg"></div>`;
    army.innerHTML = html;
    army.querySelectorAll('[data-vote]').forEach(b => b.onclick = () => socket.emit('vote', b.dataset.vote));
    army.querySelectorAll('[data-give]').forEach(b => b.onclick = () => socket.emit('giveCmd', b.dataset.give));
    if (iAmCmd && pool) army.querySelectorAll('[data-mid]').forEach(b => b.onclick = () => {
      const sel = new Set(pool.pool.filter(m => m.on).map(m => m.mid)), id = +b.dataset.mid;
      if (sel.has(id)) sel.delete(id); else sel.add(id);
      socket.emit('setArmy', [...sel]);
    });
    const inv = async team => { const r = await call('invite', { name: $('invName').value, team }); notify(r.err || 'Приглашение отправлено', r.err ? 'err' : 'ok'); };
    $('invMine').onclick = () => inv('mine'); $('invEnemy').onclick = () => inv('enemy');
  }

  // ── pause menu: the commander may give up the battle ──
  const pcard = document.querySelector('#pause .card');
  const sur = el(`<button class="btn ghost" id="surBtn" style="display:none;border-color:var(--red);color:var(--red)">Сдаться — бой закончится победой противника</button>`);
  const note = el(`<div class="tip" id="leaveNote" style="display:none;font-size:11px;color:var(--dim);margin-top:8px">«Сбежать» — уйти с поля боя: ваша техника останется, противник может добить её и забрать деньги. Через 3 часа бой закончится ничьей, уцелевшее вернётся вам. С остальной техникой можно сразу начать другой бой, а сюда вернуться, пока бой идёт.</div>`);
  pcard.appendChild(sur); pcard.appendChild(note);
  const updPause = () => { const r = G.room(), me = G.me(); const on = r && me && r.state === 'playing'; sur.style.display = on && (r.cmd || [])[me.team] === G.myId() ? '' : 'none'; note.style.display = on ? '' : 'none'; };
  socket.on('room', updPause); new MutationObserver(updPause).observe($('pause'), { attributes: true, attributeFilter: ['class'] });
  sur.onclick = async () => { if (await ask('Сдаться? Бой закончится, победит противник.', 'Сдаться', 'Отмена')) socket.emit('surrender'); };

  // a side ran away: its machines are still out there
  socket.on('fled', d => {
    const me = G.me(); if (!me || !d) return;
    const mine = d.team === me.team;
    if (d.back) { toast(mine ? 'Ваша команда вернулась в бой' : 'Противник вернулся в бой', [], 5000); return; }
    const h = new Date(d.until).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    toast(mine ? `Ваша команда покинула бой. Техника осталась на поле — противник может её уничтожить. Если никто не вернётся, в ${h} бой закончится ничьей и уцелевшая техника вернётся владельцам.`
      : `<b>Противник сбежал!</b> Его техника осталась на поле — уничтожайте её по одной, деньги ваши (50% цены). Не хотите — можно уйти: в ${h} бой закончится ничьей, уцелевшее вернётся владельцу.`, [], 14000);
  });
  // in a battle the Leave button is running away
  const leaveTxt = $('pLeaveBtn').textContent;
  socket.on('room', () => { const r = G.room(); $('pLeaveBtn').textContent = r && r.state === 'playing' ? 'Сбежать с поля боя' : leaveTxt; });

  // ── result: what the battle earned ──
  socket.on('matchEnd', d => {
    if (!prof || !d || !d.money) return;
    const m = d.money[prof.id] || 0;
    setTimeout(() => {
      const sub = $('resSub'); if (!sub) return;
      const old = document.querySelector('.resMoney'); if (old) old.remove();
      sub.after(el(`<div class="resMoney ${m > 0 ? 'pos' : m < 0 ? 'neg' : ''}">${m > 0 ? '+' : ''}${fmt(m)}${d.draw ? ' · ничья' : ''}</div>`));
    }, 50);
  });
}
