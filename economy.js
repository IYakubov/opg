// ═══════════════════════════════════════════════════════
//  ОПГ — prices, the standard lineup, base buildings and their footprints (shared by the server and the client)
// ═══════════════════════════════════════════════════════
(function (root) {
const MAPS = ['valley', 'ice', 'storm'];
const M = 1e6;
// real-world prices (see the design doc for sources); cat: machine | building
const CATALOG = {
  ship:     { cat: 'machine', name: 'Эсминец', price: 2500 * M, type: 'ship' , hx: 5, hz: 26, place: true },
  b2:       { cat: 'machine', name: 'B-2 Spirit', price: 2100 * M, type: 'plane', skin: 'b2', needs: ['runway', 'b2hangar'] },
  jet:      { cat: 'machine', name: 'F-35A', price: 92 * M, type: 'plane', needs: ['runway', 'stand'] },
  heli:     { cat: 'machine', name: 'AH-64 Апач', price: 52 * M, type: 'plane', skin: 'heli', needs: ['helipad'] },
  tank:     { cat: 'machine', name: 'Танк Абрамс', price: 10.6 * M, type: 'tank' , hx: 2.3, hz: 4.3, place: true },
  jeep:     { cat: 'machine', name: 'Джип M-ATV', price: 470e3, type: 'jeep' , hx: 1.7, hz: 3, place: true },
  l9:       { cat: 'machine', name: 'Li L9 с пулемётом', price: 68e3, type: 'jeep', skin: 'l9' , hx: 1.4, hz: 2.8, place: true },
  harley:   { cat: 'machine', name: 'Харлей', price: 22e3, type: 'moto', skin: 'harley' , hx: 0.8, hz: 1.4, place: true },
  moto:     { cat: 'machine', name: 'Мотоцикл с коляской', price: 20e3, type: 'moto' , hx: 1.3, hz: 1.9, place: true },
  drone:    { cat: 'machine', name: 'FPV-дрон', price: 500, type: 'drone' , hx: 1, hz: 1, place: true },
  runway:   { cat: 'building', name: 'Взлётная полоса', price: 130 * M, hx: 225, hz: 32, desc: 'Без неё самолёты не взлетают. Неразрушима' },
  stand:    { cat: 'building', name: 'Стоянка самолёта', price: 5 * M, hx: 15, hz: 17, spotFor: ['jet'], desc: 'Место для одного F-35' },
  b2hangar: { cat: 'building', name: 'Ангар B-2', price: 32.8 * M, hx: 26, hz: 22, spotFor: ['b2'], desc: 'Место для одного B-2' },
  helipad:  { cat: 'building', name: 'Вертолётная площадка', price: 2 * M, hx: 12, hz: 12, spotFor: ['heli'], desc: 'Место для одного Апача' },
  repair:   { cat: 'building', name: 'Ремонтный ангар', price: 41.8 * M, hx: 22, hz: 17, desc: 'Чинит машины в бою. Можно разрушить' },
  sam:      { cat: 'building', name: 'ПВО (NASAMS)', price: 90 * M, hx: 13, hz: 13, desc: 'Сбивает вражескую авиацию в радиусе 1,5 км' },
  mg:       { cat: 'building', name: 'Пулемётная точка', price: 14e3, hx: 4, hz: 4, desc: 'Пулемёт M2 с расчётом. Можно разрушить' },
};
const STANDARD_ARMY = { ship: 2, b2: 1, jet: 2, heli: 2, tank: 5, jeep: 3, l9: 1, harley: 1, moto: 2, drone: 2 };
const STARTER_MACHINES = [];                     // a new account owns no machines: the money buys them
const STARTER_BUILDINGS = ['runway', 'stand', 'stand', 'b2hangar', 'helipad', 'helipad', 'repair', 'sam', 'sam', 'sam', 'mg', 'mg', 'mg'];
const START_BALANCE = Object.entries(STANDARD_ARMY).reduce((s, [k, n]) => s + CATALOG[k].price * n, 0);   // ≈ $7.44B: exactly the standard army
const SELL_RATE = 0.8, PAY_RATE = 0.5, BOT_RATE = 0.1;
const LOAN = CATALOG.tank.price * 2;
const fmt = n => { const a = Math.abs(n), s = n < 0 ? '−$' : '$'; return a >= 1e9 ? s + (a / 1e9).toFixed(a >= 1e10 ? 1 : 2) + ' млрд' : a >= 1e6 ? s + (a / 1e6).toFixed(a >= 1e8 ? 0 : 1) + ' млн' : a >= 1e3 ? s + (a / 1e3).toFixed(a >= 1e5 ? 0 : 1) + ' тыс' : s + Math.round(a); };

// ── base plan: positions in the frame of the left (red) base; the right base is its mirror in x.
// r = rotation in quarter turns; an aircraft on a stand / pad faces r·90° (0 = towards +z)
const DEFAULT = [
  { k: 'runway', x: -1230, z: -250, r: 0 },
  { k: 'stand', x: -1170, z: -345, r: 0 }, { k: 'stand', x: -1050, z: -345, r: 0 },
  { k: 'b2hangar', x: -1110, z: -350, r: 0 },
  { k: 'helipad', x: -1430, z: 250, r: 1 }, { k: 'helipad', x: -1430, z: 205, r: 1 },
  { k: 'repair', x: -1195, z: -75, r: 0 },
  { k: 'sam', x: -1010, z: -110, r: 0 }, { k: 'sam', x: -1310, z: 335, r: 0 }, { k: 'sam', x: -1450, z: -60, r: 0 },
  { k: 'mg', x: -985, z: 40, r: 1 }, { k: 'mg', x: -1010, z: 215, r: 1 }, { k: 'mg', x: -1165, z: 390, r: 0 },
];
const defaultLayout = () => DEFAULT.map(b => ({ ...b }));
// a building's half sizes on the ground after its rotation
const ext = (k, r) => { const c = CATALOG[k]; return (r & 1) ? [c.hz, c.hx] : [c.hx, c.hz]; };
// your own side of the map, short of the towns in the middle
const TERRITORY = { x0: -1560, x1: -700, z0: -1000, z1: 1000 };
const inTerritory = (x, z) => x >= TERRITORY.x0 && x <= TERRITORY.x1 && z >= TERRITORY.z0 && z <= TERRITORY.z1;
// each map has two base setups: the left side (key 'valley') and the right side (key 'valley@1'), both in map coordinates
const sideOf = key => String(key).endsWith('@1') ? 1 : 0;
const mapOf = key => String(key).replace('@1', '');
const inSide = (side, x, z) => inTerritory(side ? -x : x, z);
const mirror = list => list.map(b => ({ ...b, x: -b.x, r: (4 - b.r) & 3 }));
function overlaps(items, gap = 2) {
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j], [ax, az] = ext(a.k, a.r), [bx, bz] = ext(b.k, b.r);
    if (Math.abs(a.x - b.x) < ax + bx + gap && Math.abs(a.z - b.z) < az + bz + gap) return true;
  }
  return false;
}
// machines with a start spot of their own (aircraft start on their stands, pads and hangars)
const PLACEABLE = Object.keys(CATALOG).filter(k => CATALOG[k].place);
// where machines without a place of their own start (left side's plan; the right side is its mirror)
const GROUND_SPOTS = { tank: [[-1110, -10], [-1110, 25], [-1110, 60], [-1070, 5], [-1070, 45]], jeep: [[-1170, 150], [-1150, 165], [-1130, 180]], l9: [[-1110, 200]],
  moto: [[-1235, 75], [-1235, 90]], harley: [[-1235, 105]], drone: [[-1185, 14], [-1185, 22]] };
const SHIP_SPOTS = [[-1260, 560], [-1150, 590], [-1370, 545], [-1040, 610], [-1480, 540], [-930, 625]];
function* extraSpots() { for (let row = 0; ; row++) for (let col = 0; col < 4; col++) yield [-1290 + col * 15, 135 + row * 15]; }
// the automatic place of each machine in `list` (kinds, in order) on a side: {x, z, yaw} in map coordinates
function autoSpots(side, map, base, taken, list) {
  const cnt = {}, extra = extraSpots(), out = [], isle = map === 'ice' || map === 'storm';
  const W = (x, z, yaw) => side ? { x: -x, z, yaw: -yaw } : { x, z, yaw };
  const inB = (b, x, z, m) => { const [hx, hz] = ext(b.k, b.r); return Math.abs(x - b.x) < hx + m && Math.abs(z - b.z) < hz + m; };
  const free = p => !base.some(b => inB(b, p.x, p.z, 5)) && !taken.some(q => Math.hypot(q.x - p.x, q.z - p.z) < 9);
  for (const k of list) {
    cnt[k] = (cnt[k] || 0) + 1;
    if (k === 'ship') { if (map === 'storm') { out.push(null); continue; } const p = SHIP_SPOTS[(cnt.ship - 1) % SHIP_SPOTS.length]; out.push(W(p[0], p[1] + Math.floor((cnt.ship - 1) / SHIP_SPOTS.length) * 60 + (side && isle ? 260 : 0), 0.25)); continue; }
    if (!GROUND_SPOTS[k]) { out.push(null); continue; }
    const p = GROUND_SPOTS[k][cnt[k] - 1];
    let sp = p ? W(p[0], p[1], Math.PI / 2) : null;
    while (!sp || !free(sp)) { const q = extra.next().value; sp = W(q[0], q[1], Math.PI / 2); }
    taken = [...taken, sp]; out.push(sp);
  }
  return out;
}
const api = { PLACEABLE, autoSpots, MAPS, CATALOG, STANDARD_ARMY, STARTER_MACHINES, STARTER_BUILDINGS, START_BALANCE, SELL_RATE, PAY_RATE, BOT_RATE, LOAN, fmt, defaultLayout, ext, TERRITORY, inTerritory, overlaps, sideOf, mapOf, inSide, mirror };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ECON = api;
})(typeof window !== 'undefined' ? window : globalThis);
