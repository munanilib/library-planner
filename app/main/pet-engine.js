// 데스크톱 펫 V3 엔진: 물리·행동 상태 머신·상호작용 (Electron 없이 돌아가요 → tests/pet-engine.js)
// 좌표는 화면 DIP. 펫의 (x, y)는 발이 닿는 점(프레임 anchor)이에요.
// 참고: 첨부 V3의 window_runtime.js(PetController). 실제 Windows 창은 읽기만 하고 절대 건드리지 않아요.
'use strict';
const AW = require('./afterwork-moves');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = t => t * t * (3 - 2 * t);

// 몸 구조에 맞는 이동 방식: 날기(도토리), 둥실(페이퍼·램프), 나머지는 손발로 기어오르기
const MOTION = { dotori: 'fly', paper: 'float', lamp: 'float' };
// 캐릭터 성격: 걸음 속도·무게(중력)·행동 성향(배수). 1이 보통.
const PERSONA = {
  liv:         { speed: 1.0, weight: 1.0, climb: 1.0, jump: 0.9, run: 0.8, rest: 1.0, social: 1.2, special: 1.3, mischief: 0.6, book: true },
  bookjji:     { speed: 0.8, weight: 1.2, climb: 0.7, jump: 0.6, run: 0.6, rest: 1.4, social: 1.0, special: 1.4, mischief: 0.7, book: true },
  paper:       { speed: 0.9, weight: 0.5, climb: 1.0, jump: 0.5, run: 0.5, rest: 1.0, social: 0.9, special: 1.5, mischief: 1.0, book: true },
  chaekkkaebi: { speed: 1.3, weight: 0.9, climb: 1.5, jump: 1.4, run: 1.5, rest: 0.6, social: 1.4, special: 1.2, mischief: 1.5 },
  grimo:       { speed: 1.0, weight: 1.1, climb: 0.9, jump: 1.0, run: 0.9, rest: 0.8, social: 1.0, special: 1.6, mischief: 1.1, book: true },
  inky:        { speed: 0.9, weight: 1.0, climb: 1.0, jump: 0.8, run: 0.8, rest: 1.1, social: 1.0, special: 1.5, mischief: 0.9, book: true },
  dotori:      { speed: 0.8, weight: 0.7, climb: 1.0, jump: 0.5, run: 0.4, rest: 1.0, social: 1.0, special: 1.4, mischief: 0.6, book: true, nightOwl: true },
  camo:        { speed: 1.1, weight: 0.8, climb: 1.4, jump: 1.6, run: 1.4, rest: 1.8, social: 0.8, special: 1.3, mischief: 1.8, hunter: true },
  label:       { speed: 1.0, weight: 1.3, climb: 0.6, jump: 0.7, run: 0.9, rest: 0.6, social: 1.0, special: 1.8, mischief: 0.7, scanner: true },
  seoga:       { speed: 0.55, weight: 1.8, climb: 0.3, jump: 0.2, run: 0.3, rest: 1.2, social: 0.8, special: 1.6, mischief: 0.3, book: true },
  lamp:        { speed: 1.2, weight: 0.6, climb: 1.0, jump: 1.0, run: 1.1, rest: 0.7, social: 1.1, special: 1.5, mischief: 1.0, light: true },
  cofi:        { speed: 0.9, weight: 1.1, climb: 0.6, jump: 0.6, run: 0.7, rest: 1.2, social: 1.3, special: 1.4, mischief: 0.6 },
  chateo:      { speed: 1.15, weight: 0.9, climb: 1.2, jump: 1.2, run: 1.3, rest: 0.7, social: 1.4, special: 1.8, mischief: 2.0, book: true, potato: true }
};
// 활동 모드: 조용한 / 일반 / 장난꾸러기 / 업무 집중
const MODES = {
  quiet:   { walk: 0.6, run: 0,   climb: 0.25, jump: 0,   ceiling: 0, peek: 0.3, chase: 0,   rest: 1.8, special: 1.2, social: 0.7, decide: 0.6, mischief: 0 },
  normal:  { walk: 1,   run: 0.6, climb: 1,    jump: 1,   ceiling: 0.3, peek: 0.8, chase: 0.5, rest: 1,   special: 1,   social: 1,   decide: 1,   mischief: 0.6 },
  playful: { walk: 1.2, run: 7,   climb: 4,    jump: 5,   ceiling: 2, peek: 1.6, chase: 3, rest: 0.08, special: 0.25, social: 1.2, decide: 4, mischief: 2, hop: 6, fly: 6, runSpeed: 2.4 },
  focus:   { walk: 0.12, run: 0,  climb: 0,    jump: 0,   ceiling: 0, peek: 0,   chase: 0,   rest: 2.4, special: 0.6, social: 0,   decide: 0.4, mischief: 0 }
};
// 그림이 실제로 보는 방향(직접 확인). 매니페스트 값이 비어 있거나 실제 그림과 다른 클립을 바로잡아요.
// 이동 클립(걷기·달리기·점프·낙하·착지·잡힘)은 WALK, 나머지는 클립 값 → 캐릭터 기본값. front는 뒤집지 않아요.
const WALK_FACING = { liv: 'left', bookjji: 'left', paper: 'left', chaekkkaebi: 'left', grimo: 'left', inky: 'left', dotori: 'front', camo: 'left', label: 'left', seoga: 'front', lamp: 'front', cofi: 'left', chateo: 'left' };
const LOCO = new Set(['move', 'hurry', 'jump', 'fall', 'land', 'dragged', 'window_jump', 'window_fall', 'flap', 'wing_flap', 'float_wave', 'edge_walk', 'ceiling_move']);
const ON_TOP = new Set(['perch', 'edge_walk', 'edge_act', 'balance', 'land_top']);
const WALL = new Set(['climb', 'hang', 'pull_up', 'slide', 'peek']);

function valid(w) { return w && Number.isFinite(w.left) && Number.isFinite(w.top) && w.right > w.left + 40 && w.bottom > w.top + 30; }
function frameAt(clip, ms) {
  const total = clip.dur.reduce((a, b) => a + b, 0);
  let t = clip.loop ? ((ms % total) + total) % total : clamp(ms, 0, total - 0.001), i = 0;
  while (i < clip.n - 1 && t >= clip.dur[i]) t -= clip.dur[i++];
  return i;
}
const clipMs = clip => clip.dur.reduce((a, b) => a + b, 0);

// 눈앞에 보이는 창만: 다른 창에 15% 넘게 가려진 뒤쪽 창은 오르내리지 않아요(16×16 점 표본)
function frontWins(wins) {
  return wins.filter(w => {
    const above = wins.filter(o => o.z < w.z); if (!above.length) return true;
    let hidden = 0;
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) {
      const x = w.left + (i + 0.5) * (w.right - w.left) / 16, y = w.top + (j + 0.5) * (w.bottom - w.top) / 16;
      if (above.some(o => x >= o.left && x <= o.right && y >= o.top && y <= o.bottom)) hidden++;
    }
    return hidden / 256 <= 0.15;
  });
}
// 가려진 창 윗변 빼기: 위에 있는 창(z가 작은 창)이 덮은 구간을 뺀 '밟을 수 있는' 구간
function visibleTops(wins) {
  const sorted = [...wins].sort((a, b) => a.z - b.z);
  return sorted.map((w, i) => {
    let segs = [[w.left, w.right]];
    for (const o of sorted.slice(0, i)) {
      if (!(o.top <= w.top + 2 && o.bottom > w.top)) continue;
      segs = segs.flatMap(([l, r]) => (o.right <= l || o.left >= r) ? [[l, r]] : [[l, Math.min(r, o.left)], [Math.max(l, o.right), r]].filter(([a, b]) => b - a > 24));
    }
    return { ...w, segs };
  });
}

class Pet {
  constructor(engine, id, char, opt = {}) {
    this.e = engine; this.id = id; this.c = char; this.p = PERSONA[char.id] || PERSONA.liv; this.motion = MOTION[char.id] || 'climb';
    this.x = opt.x ?? 200; this.y = opt.y ?? 200; this.dir = opt.dir || 1; this.vx = 0; this.vy = 0;
    this.state = 'fall'; this.clipKey = null; this.elapsed = 0; this.anim = 0; this.wait = 2;
    this.target = null; this.lastRect = null; this.offset = 0; this.side = 'left'; this.goal = null;
    this.cool = {}; this.history = []; this.ride = null; this.mask = null; this.drag = null; this.with = null;
  }
  get b() { return this.c.behavior || {}; }
  clip(k) { return this.c.clips[k] ? k : null; }
  get size() { return this.e.prefs.size; }
  get scale() { return this.size / this.c.frame; }
  get gravity() { return (this.motion === 'climb' ? 1500 : 500) * this.p.weight; }
  get speed() { return 55 * (this.size / 128) * this.e.prefs.speed * this.p.speed; }
  set(state, clip = null, hold = null) {
    this.state = state; this.elapsed = 0; this.anim = 0; this.clipKey = clip;
    this.wait = hold ?? (1.5 + this.e.rng() * 2.5);
    return this;
  }
  play(clipKey, hold) {
    const k = this.clip(clipKey); if (!k) return false;
    const c = this.c.clips[k], len = clipMs(c) / 1000, on = this.target !== null && ON_TOP.has(this.state);
    let h = hold ?? Math.max(len, 1.6);
    // 한 번 재생하는 동작은 끝난 뒤 마지막 장면에 오래 멈춰 있지 않게(잠·휴식 자세는 그대로 머물러도 자연스러워요)
    if (!c.loop && !/sleep|snooze|rest|doze|nap|faint/.test(k)) h = Math.min(h, Math.max(len + 0.5, 1.6));
    this.set(on ? 'edge_act' : 'act', k, h); return true;
  }
  detach(state = 'fall', clip = null) { this.target = null; this.lastRect = null; this.ride = null; this.mask = null; this.with = null; return this.set(state, clip); }
  anchorAt(w, x = this.x) { this.target = w.id; this.lastRect = { ...w }; this.x = clamp(x, w.left + 14, w.right - 14); this.y = w.top; this.offset = this.x - w.left; this.vx = this.vy = 0; return this; }
  area() { return this.e.areaAt(this.x); }
  floor() { return this.area().bottom; }
  // 지금 상태에 맞는 클립
  currentClip() {
    const b = this.b, w = b.window_actions || {};
    const map = {
      idle: b.idle || 'idle', walk: b.walk || 'move', run: b.run || 'hurry', fall: this.target === null && this.lastWasWindow ? (w.window_fall || 'window_fall') : (b.fall || 'fall'),
      jump: w.window_jump || b.jump || 'jump', land: b.land || 'land', land_top: w.window_land || 'window_land', dragged: b.drag || 'dragged',
      climb: w.climb || 'climb', hang: w.hang || 'hang', pull_up: w.pull_up || 'pull_up', perch: w.perch || 'perch', edge_walk: w.edge_walk || 'edge_walk',
      balance: w.balance || 'balance', slide: w.slide || 'slide', peek: w.peek || 'peek', ceiling_hang: w.ceiling_hang || 'ceiling_hang', ceiling_move: w.ceiling_move || 'ceiling_move',
      fly: this.c.clips.flap ? 'flap' : this.c.clips.wing_flap ? 'wing_flap' : (this.c.clips.float_wave ? 'float_wave' : 'move'), ride: this.c.clips.sleep ? 'sleep' : (b.sleep || 'sleep_rest')
    };
    const k = this.clipKey || map[this.state] || 'idle';
    return this.c.clips[k] ? k : 'idle';
  }
  pose() {
    const key = this.currentClip(), clip = this.c.clips[key], n = this.c.frame;
    const i = frameAt(clip, this.anim * 1000);
    const a = (clip.anchors && clip.anchors[i]) ? clip.anchors[i].slice() : this.c.anchor.slice();
    const facing = LOCO.has(key) ? (WALK_FACING[this.c.id] || clip.facing || this.c.facing) : (clip.facing || this.c.facing);
    const flip = facing === 'left' ? this.dir > 0 : facing === 'right' ? this.dir < 0 : false;
    if (flip) a[0] = n - a[0];
    return { id: this.id, character: this.c.id, state: this.state, clip: key, index: i, flip, x: this.x, y: this.y, anchor: a, size: this.size, scale: this.scale, mask: this.mask, target: this.target, hidden: !!this.aw?.gone };
  }
  // 방향 바꾸기: 너무 자주 바꾸면 좌우로 떨려 보여서 0.35초 안에는 다시 안 바꿔요
  face(d, force) { d = d < 0 ? -1 : 1; if (d === this.dir) return; if (!force && this.e.time - (this.turnAt ?? -9) < 0.35) return; this.dir = d; this.turnAt = this.e.time; }
  // 행동 재사용 대기
  ready(k) { return (this.cool[k] || 0) <= this.e.time; }
  rest(k, sec) { this.cool[k] = this.e.time + sec; }
}

function createEngine({ chars, rng = Math.random }) {
  const e = { rng, time: 0, pets: new Map(), areas: [{ left: 0, top: 0, right: 1920, bottom: 1040, screenTop: 0 }], wins: [], cursor: null, events: [],
    prefs: { size: 128, speed: 1, mode: 'normal', activity: 1, mischief: 1, climb: true, interact: true, follow: true, autoMove: true, animate: true } };
  const say = (pet, text, ms = 5000, kind = '') => e.events.push({ type: 'say', id: pet.id, text, ms, kind });
  const sound = (pet, name) => e.events.push({ type: 'sound', id: pet.id, name });
  e.areaAt = x => e.areas.find(a => x >= a.left && x < a.right) || e.areas.reduce((best, a) => Math.min(Math.abs(x - a.left), Math.abs(x - a.right)) < Math.min(Math.abs(x - best.left), Math.abs(x - best.right)) ? a : best, e.areas[0]);
  e.bounds = () => ({ left: Math.min(...e.areas.map(a => a.left)), right: Math.max(...e.areas.map(a => a.right)) });
  const mode = () => MODES[e.prefs.mode] || MODES.normal;

  e.setWorld = ({ areas, wins }) => {
    if (areas?.length) e.areas = areas;
    e.wins = visibleTops(frontWins((wins || []).filter(valid)));
  };
  e.setPrefs = p => { Object.assign(e.prefs, p); for (const pet of e.pets.values()) if (e.prefs.mode === 'focus' && (WALL.has(pet.state) || pet.state.startsWith('ceiling'))) pet.detach('fall'); };
  e.setPets = list => {
    for (const id of [...e.pets.keys()]) if (!list.some(p => p.id === id)) e.pets.delete(id);
    list.forEach((p, i) => {
      const cur = e.pets.get(p.id);
      if (cur && cur.c.id === p.character) return;
      const char = chars[p.character]; if (!char) return;
      const a = e.areas[0];
      const pet = new Pet(e, p.id, char, { x: cur?.x ?? p.x ?? (a.right - 120 - i * 140), y: cur?.y ?? p.y ?? a.top + 40, dir: cur?.dir });
      e.pets.set(p.id, pet);
    });
  };
  // 캐릭터마다 가진 '읽기' 동작(책 읽기·책장 넘기기·깃펜 쓰기·책 꺼내기…) 중 있는 것
  const readClip = p => ['read', 'read_blink', 'page_turn', 'write_note', 'found_book', 'take_book', 'think'].find(k => p.c.clips[k]);
  const win = id => e.wins.find(w => w.id === id) || null;
  const onSeg = (w, x) => w.segs.some(([l, r]) => x >= l + 10 && x <= r - 10);

  // ---- 자율 행동: 가중치 + 모드 + 성격 + 재사용 대기 + 같은 행동 반복 줄이기 ----
  function choose(pet) {
    const m = mode(), P = pet.p, act = e.prefs.activity, mis = e.prefs.mischief * m.mischief * P.mischief;
    const b = pet.b, hour = new Date().getHours(), opts = [];
    const add = (k, w, fn) => { if (w > 0 && pet.ready(k)) opts.push({ k, w: w * (pet.history.slice(-3).includes(k) ? 0.2 : 1), fn }); };
    const moving = e.prefs.autoMove;
    if (moving) {
      add('walk', 3 * m.walk * act, () => { const a = pet.area(), span = a.right - a.left - pet.size; let x = a.left + pet.size / 2 + e.rng() * span; if (Math.abs(x - pet.x) < span * 0.25) x = pet.x < (a.left + a.right) / 2 ? x + span * 0.4 : x - span * 0.4; pet.goal = { walkTo: true, x }; pet.set('walk', null, 30); });
      add('run', 0.8 * m.run * P.run * act, () => { pet.dir = e.rng() < 0.5 ? -1 : 1; pet.set('run', null, 1.5 + e.rng() * 2); });
      const near = nearWall(pet, 400);
      if (e.prefs.climb && near) add('climb', 1.2 * m.climb * P.climb * act, () => { pet.goal = near; pet.dir = near.x > pet.x ? 1 : -1; pet.set('walk', null, 8); });
      const hop = jumpTarget(pet);
      if (e.prefs.climb && hop) add('jump', 0.8 * m.jump * P.jump * act, () => jumpTo(pet, hop));
      add('ceiling', 0.15 * m.ceiling * mis, () => { if (pet.motion === 'climb' && e.prefs.climb) toCeiling(pet); });
      add('edgePeek', 0.3 * m.peek * mis, () => { const a = pet.area(); pet.goal = { edge: true, x: pet.x < (a.left + a.right) / 2 ? a.left : a.right }; pet.dir = pet.goal.x > pet.x ? 1 : -1; pet.set('walk', null, 10); });
      if (e.prefs.follow && e.cursor) add('follow', 0.7 * m.chase * act * (P.hunter ? 2 : 1), () => { pet.goal = { cursor: true, until: e.time + 6 + e.rng() * 5 }; pet.set('run', null, 12); });
      if (pet.motion !== 'climb') add('fly', 1.2 * act * (m.fly || m.walk), () => flyTo(pet, randomSky(pet)));
      if (m.hop && pet.motion === 'climb') add('hop', m.hop * act * pet.p.jump, () => { pet.dir = e.rng() < 0.5 ? -1 : 1; const g = pet.gravity, h = pet.size * (0.5 + e.rng() * 0.7); pet.detach('jump'); pet.vy = -Math.sqrt(2 * g * h); pet.vx = pet.dir * pet.speed * (1.5 + e.rng()); sound(pet, 'jump'); });
    }
    const rest = m.rest * P.rest * (hour >= 13 && hour < 16 ? 1.5 : 1) * (P.nightOwl && hour < 12 ? 1.4 : 1);
    add('sleep', 0.5 * rest, () => pet.play(b.sleep || 'sleep_rest', 8 + e.rng() * 10));
    add('snooze', 0.5 * rest, () => pet.play('snooze', 5 + e.rng() * 5));
    add('tired', 0.4 * rest, () => pet.play('tired'));
    add('stretch', 0.4, () => pet.play(pet.clip('stretch') || 'stretch_body'));
    add('blank', 0.6 * rest, () => pet.set('idle', null, 4 + e.rng() * 6));                       // 멍하니 있기
    add('look', 0.7, () => pet.play('look_around'));
    add('think', 0.4, () => pet.play('think'));
    for (const k of b.special_actions || []) add('sp:' + k, 1.1 * m.special * P.special, () => pet.play(k, 3 + e.rng() * 4));
    for (const k of (b.random_idle_actions || []).filter(k => !(b.special_actions || []).includes(k))) add('ri:' + k, 0.35, () => pet.play(k));
    if (P.potato) add('potatoTrick', 0.3 * (mis + 0.2), () => pet.play(['potato_hide', 'potato_stash', 'summon_basket', 'potato_spot', 'potato_drop'][Math.floor(e.rng() * 5)]));   // 챗어 고구마 장난
    add('mood', 0.25 * (mis + 0.3), () => pet.play(['happy', 'cheer', 'dance', 'surprise', 'sad'][Math.floor(e.rng() * 5)]));
    if (moving) add('trip', 0.12 * mis, () => { pet.dir = e.rng() < 0.5 ? -1 : 1; pet.set('walk', null, 1.2); pet.trip = true; });   // 가끔 넘어지기
    const total = opts.reduce((s, o) => s + o.w, 0); let r = e.rng() * total;
    const pick = opts.find(o => (r -= o.w) < 0) || opts[0];
    if (!pick) return pet.set('idle');
    pet.history.push(pick.k); if (pet.history.length > 6) pet.history.shift();
    const wild = e.prefs.mode === 'playful' ? 0.35 : 1;
    pet.rest(pick.k, ({ sleep: 60, snooze: 40, ceiling: 90, edgePeek: 70, follow: 40, jump: 8, climb: 12, trip: 120, mood: 25, hop: 2 }[pick.k] ?? (pick.k.startsWith('sp:') ? 20 : 6)) * wild);
    pick.fn();
  }
  function chooseOnTop(pet, w) {
    const m = mode(), act = e.prefs.activity, b = pet.b.window_actions || {}, opts = [];
    const add = (k, wt, fn) => { if (wt > 0 && pet.ready(k)) opts.push({ k, w: wt * (pet.history.slice(-2).includes(k) ? 0.25 : 1), fn }); };
    add('edge_walk', 2 * m.walk * act, () => pet.set('edge_walk', null, 2 + e.rng() * 3));
    add('edge_read', 1.2 * m.rest, () => pet.set('edge_act', b.edge_read || 'edge_read', 4 + e.rng() * 6));
    add('edge_sleep', 0.8 * m.rest * pet.p.rest, () => pet.set('edge_act', b.edge_sleep || 'edge_sleep', 6 + e.rng() * 8));
    add('edge_greet', 0.5, () => pet.set('edge_act', b.edge_greet || 'edge_greet', 2));
    add('sit', 1, () => pet.set('perch', null, 3 + e.rng() * 4));                                           // 걸터앉아 다리 흔들기
    if (e.prefs.autoMove) {
      add('slide', 0.6 * m.climb * act, () => { pet.side = pet.x < (w.left + w.right) / 2 ? 'left' : 'right'; beginWall(pet, w, pet.side, 'slide'); });
      add('peek', 0.4 * m.peek, () => { pet.side = pet.x < (w.left + w.right) / 2 ? 'left' : 'right'; beginWall(pet, w, pet.side, 'peek'); });
      const hop = jumpTarget(pet, w.id); if (hop) add('jump', 0.7 * m.jump * pet.p.jump, () => jumpTo(pet, hop));
      add('down', 0.5, () => pet.detach('fall'));
    }
    const total = opts.reduce((s, o) => s + o.w, 0); let r = e.rng() * total;
    const pick = opts.find(o => (r -= o.w) < 0) || opts[0]; if (!pick) return pet.set('perch');
    pet.history.push(pick.k); if (pet.history.length > 6) pet.history.shift(); pet.rest(pick.k, pick.k === 'edge_sleep' ? 40 : 5);
    pick.fn();
  }
  function nearWall(pet, range) {
    const floor = pet.floor(); let best = null;
    for (const w of e.wins.filter(q => !q.aw)) for (const side of ['left', 'right']) {
      const x = side === 'left' ? w.left : w.right;
      if (w.bottom < floor - 60 || w.top > floor - 80 || Math.abs(x - pet.x) > range) continue;      // 바닥에 닿는 창 옆면만
      if (!best || Math.abs(x - pet.x) < Math.abs(best.x - pet.x)) best = { id: w.id, side, x };
    }
    return best;
  }
  function jumpTarget(pet, exclude) {
    const g = pet.gravity, maxUp = 0.5 * (520 ** 2) / g;   // 최대 점프 높이
    const cands = e.wins.filter(w => !w.aw && w.id !== exclude && w.top < pet.y - 20 && pet.y - w.top < maxUp && w.segs.some(([l, r]) => Math.abs((l + r) / 2 - pet.x) < 360));
    return cands.length ? cands[Math.floor(e.rng() * cands.length)] : null;
  }
  function jumpTo(pet, w, tx) {
    const seg = w.segs.slice().sort((a, b) => Math.abs((a[0] + a[1]) / 2 - pet.x) - Math.abs((b[0] + b[1]) / 2 - pet.x))[0]; if (!seg) return false;
    const x = tx ?? clamp(pet.x, seg[0] + 20, seg[1] - 20), g = pet.gravity, dy = w.top - pet.y, dx = x - pet.x;
    if (pet.motion !== 'climb') { flyTo(pet, { x, y: w.top, land: w.id }); return true; }   // 나는 캐릭터는 날아서 가요
    const t = Math.max(0.5, Math.abs(dx) / 300, Math.sqrt(Math.max(0, -2 * dy / g)) + 0.25);
    if (t > 1.6) return false;
    pet.detach('jump'); pet.goal = { jumpTo: w.id }; pet.vx = dx / t; pet.vy = (dy - 0.5 * g * t * t) / t; pet.dir = dx < 0 ? -1 : 1; sound(pet, 'jump');
    return true;
  }
  function beginWall(pet, w, side, state = 'climb') {
    pet.target = w.id; pet.lastRect = { ...w }; pet.side = side; pet.dir = side === 'left' ? 1 : -1;
    pet.x = side === 'left' ? w.left : w.right;
    if (state === 'climb') pet.y = Math.min(pet.y, pet.floor());
    if (state === 'slide' || state === 'peek') pet.y = w.top + pet.size * 0.25;
    pet.vx = pet.vy = 0; pet.set(state);
  }
  function toCeiling(pet) { const a = pet.area(); pet.detach('ceiling_move'); pet.x = clamp(pet.x, a.left + pet.size * 0.5, a.right - pet.size * 0.5); pet.y = a.screenTop + 1; }
  function randomSky(pet) {
    const a = pet.area(), plats = e.wins.filter(w => !w.aw && w.top > a.top + 40 && w.segs.length);
    if (plats.length && e.rng() < 0.55) { const w = plats[Math.floor(e.rng() * plats.length)], s = w.segs[0]; return { x: s[0] + 20 + e.rng() * Math.max(1, s[1] - s[0] - 40), y: w.top, land: w.id }; }
    return { x: a.left + 60 + e.rng() * (a.right - a.left - 120), y: a.top + 80 + e.rng() * (a.bottom - a.top) * 0.6 };
  }
  function flyTo(pet, goal) { pet.detach('fly'); pet.goal = goal; pet.dir = goal.x > pet.x ? 1 : -1; }

  // ---- 상호작용: 위치와 지금 행동을 보고 자연스럽게 ----
  function interact() {
    if (!e.prefs.interact || e.prefs.mode === 'focus') return;
    const mv = e.prefs.autoMove;   // 움직여야 하는 놀이는 자동 이동이 켜져 있을 때만
    const list = [...e.pets.values()].filter(p => p.state !== 'dragged' && !isAw(p) && !p.aw?.gone);
    for (const a of list) for (const b of list) {
      if (a === b || !a.ready('social') || !b.ready('social') || e.rng() > 0.04 * mode().social * a.p.social) continue;
      const dx = b.x - a.x, near = Math.abs(dx) < a.size * 2.5 && Math.abs(b.y - a.y) < 20, sameSurface = a.target === b.target;
      const idleA = ['idle', 'act', 'perch', 'edge_act', 'walk'].includes(a.state);
      if (!idleA) continue;
      const faceEach = () => { a.dir = dx > 0 ? 1 : -1; b.dir = -a.dir; };
      const done = (sec = 25) => { a.rest('social', sec); b.rest('social', sec); };
      const reading = /read|page|write|found_book|take_book/.test(b.clipKey || '');
      const sleeping = /sleep|snooze|nap|doze/.test(b.clipKey || '') || b.state === 'ride';
      // 라벨이 독서 중인 친구 책을 스캔
      if (a.p.scanner && reading && near) { faceEach(); a.play(a.clip('scan') || 'scan_print', 3); say(a, '삑! 대출 확인 완료', 3000); return done(); }
      // 램프가 독서 중인 친구를 비춰 주기
      if (a.p.light && reading && near) { faceEach(); a.play(a.clip('glow_lamp') || 'glow', 6); return done(); }
      // 카모가 서가 위에서 낮잠
      if (mv && a.c.id === 'camo' && b.c.id === 'seoga' && near && sameSurface && ['idle', 'act'].includes(b.state)) { a.detach('ride'); a.ride = b.id; a.wait = 15 + e.rng() * 15; return done(60); }
      // 도토리가 높은 곳 친구 찾아가기
      if (mv && a.c.id === 'dotori' && b.target !== null && ON_TOP.has(b.state) && b.y < a.y - 120) { flyTo(a, { x: b.x + (e.rng() < 0.5 ? -1 : 1) * a.size * 0.7, y: b.y, land: b.target }); return done(40); }
      const grounded = a.target === null;
      if (mv && sleeping && near && grounded) { a.goal = { besideOf: b.id }; a.dir = dx > 0 ? 1 : -1; a.set('walk', null, 5); return done(60); }   // 잠든 친구 옆에 앉기
      if (mv && b.target !== null && ON_TOP.has(b.state) && a.target === null && e.prefs.climb && mode().climb > 0) { const w = win(b.target); if (w && !w.aw && jumpTo(a, w, clamp(b.x + (a.x < b.x ? -1 : 1) * a.size * 0.6, w.left + 20, w.right - 20))) return done(40); }   // 함께 창 위에 걸터앉기
      if (!near || !sameSurface) continue;
      // 챗어: 친구에게 고구마 나눠 주기 / 친구 몰래 고구마 숨기기
      if (a.p.potato && e.rng() < 0.45) { faceEach(); if (e.rng() < 0.6) { a.play('potato_share', 3); b.play(b.clip('heart') || 'happy', 2); say(a, '군고구마 반쪽 줄게요! 🍠', 2600); } else { a.play('potato_hide', 3); b.play('look_around', 3); say(a, '이건 내 고구마… 쉿!', 2400); } return done(); }
      if (b.p.potato && /potato|read_eat|snack/.test(b.clipKey || '') && e.rng() < 0.5) { faceEach(); a.play('look_around', 2); say(a, '고구마 냄새 나요…', 2200); return done(); }
      const r = e.rng();
      if (r < 0.3) { faceEach(); a.play(a.b.greet || 'greet', 2); b.play(b.b.greet || 'greet', 2); return done(); }                         // 인사
      if (r < 0.45 && a.p.book && b.p.book) { faceEach(); a.play(readClip(a), 8); b.play(readClip(b), 8); return done(40); }   // 함께 독서
      if (r < 0.6 && a.p.book) { faceEach(); a.play('happy', 2); b.play('heart', 2); say(a, '이 책 재밌어요! 📖', 2500); return done(); }   // 책 주고받기
      if (r < 0.75 && e.prefs.autoMove && grounded && b.target === null) { a.goal = { followPet: b.id, until: e.time + 8 }; a.set('walk', null, 9); b.set('walk', null, 6); return done(); }   // 따라다니기
      if (r < 0.9 && e.prefs.autoMove && mode().run > 0 && grounded && b.target === null) { b.dir = dx > 0 ? 1 : -1; b.set('run', null, 4); a.goal = { chase: b.id, until: e.time + 4 }; a.set('run', null, 5); say(b, '잡아 봐요~', 2000); return done(40); }   // 추격전
      const hideWins = e.wins.filter(q => !q.aw);
      if (mv && mode().peek > 0.5 && hideWins.length && b.target === null) { const w = hideWins[Math.floor(e.rng() * hideWins.length)]; b.goal = null; beginWall(b, w, e.rng() < 0.5 ? 'left' : 'right', 'peek'); a.play('look_around', 4); return done(60); }   // 숨바꼭질
      faceEach(); a.play('nod', 2); b.play('shake_head', 2); return done();                                                                    // 장난
    }
  }

  // ---- 한 걸음 ----
  function stepPet(pet, dt) {
    pet.elapsed += dt;
    const b = e.bounds(), floor = pet.floor(), clipNow = pet.c.clips[pet.currentClip()];
    let rate = 1;
    if (pet.aw?.gone) return;
    if (pet.state === 'dragged') { pet.anim += dt; return; }
    const w = pet.target !== null ? win(pet.target) : null;
    if (pet.target !== null && !w) { pet.lastWasWindow = true; sound(pet, 'fall'); pet.detach('fall'); }   // 창이 닫히거나 최소화되면 떨어져요
    // 창이 움직이면 같이 움직여요
    if (w && pet.lastRect && (w.left !== pet.lastRect.left || w.top !== pet.lastRect.top)) {
      const ddx = w.left - pet.lastRect.left, ddy = w.top - pet.lastRect.top; pet.x += ddx; pet.y += ddy;
      if (Math.abs(ddx) + Math.abs(ddy) > 25 && ON_TOP.has(pet.state)) pet.set('balance');      // 크게 흔들리면 균형 잡기
    }
    if (w) pet.lastRect = { ...w };
    if (isAw(pet) && awStep(pet, dt)) return;

    // 벽(창 옆면)
    if (w && WALL.has(pet.state)) {
      const edge = pet.side === 'left' ? w.left : w.right; pet.x = edge; pet.dir = pet.side === 'left' ? 1 : -1;
      if (pet.state === 'climb') { const v = pet.speed * 0.7; pet.y -= v * dt; rate = 1; if (pet.y <= w.top + pet.size * 0.28) { pet.y = w.top; pet.set('hang', null, 0.6 + e.rng()); } }
      else if (pet.state === 'hang') { pet.y = w.top; if (pet.elapsed > pet.wait) pet.set('pull_up'); }
      else if (pet.state === 'pull_up') { const t = clamp(pet.elapsed / (clipMs(clipNow) / 1000), 0, 1); pet.y = w.top; pet.x = edge + pet.dir * 16 * smooth(t); if (t >= 1) { pet.anchorAt(w, pet.x); pet.set('perch'); } }
      else if (pet.state === 'slide') { pet.y += pet.speed * 1.3 * dt; if (pet.y >= Math.min(w.bottom, floor)) { pet.y = Math.min(pet.y, floor); pet.lastWasWindow = false; pet.detach('fall'); } }
      else if (pet.state === 'peek') {
        // 창 뒤에 숨었다가 얼굴 내밀기: 창과 겹치는 부분은 그리지 않아요(마스크)
        pet.y = Math.min(w.bottom - 4, w.top + pet.size * 0.7); pet.mask = { left: w.left, top: w.top, right: w.right, bottom: w.bottom };
        if (pet.elapsed > Math.max(2.5, clipMs(clipNow) / 1000)) { pet.mask = null; pet.state = 'climb'; pet.elapsed = 0; }
      }
      pet.anim += dt * rate; return;
    }
    // 창 위
    if (w && (ON_TOP.has(pet.state))) {
      pet.y = w.top;
      if (pet.state === 'edge_walk') {
        pet.x += pet.dir * pet.speed * 0.8 * dt; rate = 0.8;
        if (!onSeg(w, pet.x)) { pet.x -= pet.dir * pet.speed * 0.8 * dt; pet.dir *= -1; pet.set('balance'); }
      } else if (!onSeg(w, pet.x)) { pet.lastWasWindow = true; pet.detach('fall'); return; }   // 다른 창에 덮이면 떨어져요
      pet.offset = pet.x - w.left;
      pet.anim += dt * rate;
      const done = pet.elapsed >= Math.max(pet.wait, clipMs(clipNow) / 1000 * (pet.state === 'land_top' || pet.state === 'balance' ? 1 : 0));
      if ((pet.state === 'land_top' || pet.state === 'balance') && pet.elapsed >= clipMs(clipNow) / 1000) return pet.set('perch');
      if (pet.state !== 'land_top' && pet.state !== 'balance' && done) { if (e.prefs.animate) chooseOnTop(pet, w); else pet.set('perch', null, 9e9); }
      return;
    }
    // 다른 펫 위(카모가 서가 위에서 낮잠)
    if (pet.state === 'ride') {
      const host = e.pets.get(pet.ride);
      if (!host || host.state === 'dragged') { pet.detach('fall'); return; }
      pet.x = host.x; pet.y = host.y - host.size * 0.62; pet.anim += dt;
      if (pet.elapsed > pet.wait) { pet.ride = null; pet.detach('fall'); }
      return;
    }
    // 천장
    if (pet.state === 'ceiling_hang' || pet.state === 'ceiling_move') {
      const a = pet.area(); pet.y = a.screenTop + 1;
      if (pet.state === 'ceiling_move') { pet.x += pet.dir * pet.speed * 0.6 * dt; if (pet.x < a.left + pet.size * 0.5 || pet.x > a.right - pet.size * 0.5) { pet.x = clamp(pet.x, a.left + pet.size * 0.5, a.right - pet.size * 0.5); pet.dir *= -1; } }
      pet.anim += dt; if (pet.elapsed > 5 + e.rng() * 3) pet.detach('fall'); return;
    }
    // 날기·둥실
    if (pet.state === 'fly') {
      const g = pet.goal || randomSky(pet), dx = g.x - pet.x, dy = g.y - pet.y, d = Math.hypot(dx, dy), v = pet.speed * (pet.motion === 'fly' ? 1.6 : 1.0);
      if (d < 4) { const lw = g.land !== undefined ? win(g.land) : null; pet.goal = null; if (lw && onSeg(lw, pet.x)) { pet.anchorAt(lw, pet.x); pet.set('land_top'); } else pet.detach('fall'); return; }
      const s = Math.min(v * dt, d);
      pet.x += dx / d * s; pet.y = clamp(pet.y + dy / d * s + Math.sin(pet.elapsed * 3) * (pet.motion === 'float' ? 0.35 : 0.15), pet.area().screenTop + pet.size * 0.9, pet.floor()); pet.dir = dx > 0 ? 1 : -1; pet.anim += dt;
      if (pet.elapsed > 20) pet.detach('fall');
      return;
    }
    // 떨어지기·점프 (포물선, 창 윗변 착지)
    if (pet.state === 'fall' || pet.state === 'jump') {
      const g = pet.gravity, px = pet.x, py = pet.y;
      if (Math.abs(pet.vx) > 30) pet.face(pet.vx, true);
      pet.vy = Math.min(pet.vy + g * dt, 1800); pet.x += pet.vx * dt; pet.y += pet.vy * dt; pet.vx *= (1 - 0.15 * dt);
      pet.x = clamp(pet.x, b.left + pet.size * 0.3, b.right - pet.size * 0.3); pet.anim += dt;
      const top = pet.area().screenTop + pet.size * 0.9; if (pet.y < top) { pet.y = top; pet.vy = Math.max(0, pet.vy); }   // 화면 위로 나가지 않게
      if (pet.vy >= 0) {
        const hit = e.wins.map(q => ({ q, ix: px + (pet.x - px) * ((q.top - py) / Math.max(1e-4, pet.y - py)) })).filter(o => py <= o.q.top && pet.y >= o.q.top && onSeg(o.q, o.ix)).sort((u, v) => u.q.top - v.q.top)[0];
        if (hit) { pet.anchorAt(hit.q, hit.ix); pet.set('land_top'); sound(pet, 'land'); pet.goal = null; return; }
        if (pet.y >= floor) {
          const hard = pet.vy > 900; pet.y = floor; pet.vx = pet.vy = 0; pet.goal = null;
          // 높은 데서 떨어지면 엉덩방아(window_fall → land), 아니면 가볍게 착지
          pet.set('land', hard && pet.lastWasWindow ? (pet.b.window_actions?.window_land || 'window_land') : null); pet.lastWasWindow = false; sound(pet, 'land');
          if (hard) e.events.push({ type: 'landed', id: pet.id });
        }
      }
      return;
    }
    // 바닥 (창 연결은 끊어요)
    if (pet.target !== null) { pet.target = null; pet.lastRect = null; }
    pet.y = floor;
    const margin = pet.size * 0.3, a = pet.area();
    if (pet.state === 'land') { pet.anim += dt; if (pet.elapsed >= clipMs(clipNow) / 1000) pet.set('idle', null, 0.6 + e.rng()); return; }
    if (pet.state === 'walk' || pet.state === 'run') {
      const goal = pet.goal;
      let target = null;
      if (goal?.cursor && e.cursor) target = e.cursor.x;
      if (goal?.x !== undefined && (goal.edge || goal.walkTo)) target = goal.x;
      if (goal?.id !== undefined && goal.side) target = goal.x;
      if (goal?.besideOf) { const h = e.pets.get(goal.besideOf); target = h ? h.x + (pet.x < h.x ? -1 : 1) * pet.size * 0.55 : null; }
      if (goal?.followPet) { const h = e.pets.get(goal.followPet); target = h ? h.x - h.dir * pet.size * 0.8 : null; }
      if (goal?.chase) { const h = e.pets.get(goal.chase); target = h ? h.x : null; }
      if (goal?.until && e.time > goal.until) { pet.goal = null; target = null; if (goal.chase) { pet.play('happy', 2); return; } }
      if (target !== null && Math.abs(target - pet.x) > pet.size * 0.15) pet.face(target - pet.x);
      // 커서 쫓기는 전력 질주(보통 달리기의 약 5배, 초당 약 500px): 화면 끝에서 끝까지 몇 초면 따라와요
      const chasing = !!(goal?.cursor && e.cursor) || !!goal?.aw;   // 퇴근 타이머로도 전력 질주
      const runMul = chasing ? 9 : mode().runSpeed || 1.7, want = pet.speed * (pet.state === 'run' || chasing ? runMul : 1) * (e.prefs.mode === 'focus' ? 0.6 : 1);
      // 가속·감속: 목표 근처에서는 천천히 멈춰요
      const dist = target === null ? Infinity : Math.abs(target - pet.x);
      const tv = pet.dir * want * Math.min(1, dist / (pet.size * 0.6));
      const acc = chasing ? 2400 : 500;
      pet.vx += clamp(tv - pet.vx, -acc * dt, acc * dt);
      const before = pet.x; pet.x += pet.vx * dt;
      if (target !== null && (before - target) * (pet.x - target) < 0) { pet.x = target; pet.vx = 0; }   // 목표를 지나치지 않게
      pet.x = clamp(pet.x, a.left, a.right);
      rate = Math.abs(pet.vx) / Math.max(1, pet.speed * (pet.state === 'run' ? (chasing ? 1.7 : runMul) : 1));          // 걸음과 프레임 맞추기
      pet.anim += dt * clamp(rate, 0.25, chasing ? 3.5 : 1.6);
      if (pet.x <= a.left + margin && !(goal?.edge)) { pet.x = a.left + margin; pet.dir = 1; pet.vx = 0; }
      if (pet.x >= a.right - margin && !(goal?.edge)) { pet.x = a.right - margin; pet.dir = -1; pet.vx = 0; }
      if (pet.trip && pet.elapsed > 0.8) { pet.trip = false; pet.vx = 0; pet.play(pet.b.fall || 'fall', 1.4); say(pet, '앗!', 1500); return; }   // 넘어지기
      if (goal?.id !== undefined && goal.side && dist < 6) { const gw = win(goal.id); pet.goal = null; if (gw) return beginWall(pet, gw, goal.side, 'climb'); }
      if (goal?.walkTo && dist < 6) { pet.goal = null; pet.set('idle', null, 0.5 + e.rng() * 2); return; }   // 목적지 도착
      if (goal?.edge && dist < 4) { pet.goal = null; pet.x = goal.x; pet.dir = goal.x <= a.left ? -1 : 1; pet.play('peek', 3); pet.edgePeek = true; return; }   // 화면 가장자리에서 빼꼼
      if (goal?.cursor && e.cursor && dist < pet.size * 0.4) {
        // 커서 잡으려고 뛰어오르기
        if (e.cursor.y < pet.y - pet.size * 0.6 && e.cursor.y > pet.y - 420) { const g = pet.gravity, h = pet.y - e.cursor.y; pet.detach('jump', pet.b.jump || 'jump'); pet.vy = -Math.sqrt(2 * g * h); pet.vx = 0; sound(pet, 'jump'); pet.rest('follow', 20); return; }
        if (pet.elapsed > 3) { pet.goal = null; pet.play('happy', 1.5); return; }
      }
      if ((goal?.besideOf || goal?.followPet) && dist < 6) { const h = e.pets.get(goal.besideOf || goal.followPet); pet.goal = goal.followPet ? goal : null; if (goal.besideOf && h) { pet.dir = h.x > pet.x ? 1 : -1; pet.play(pet.b.sleep || 'snooze', 10); return; } }
      if (pet.elapsed > pet.wait && !goal) { pet.set('idle', null, 0.4 + e.rng()); }
      return;
    }
    pet.vx = 0; pet.anim += dt;
    if (pet.edgePeek && pet.state !== 'act') pet.edgePeek = false;
    if (pet.state === 'act' && pet.elapsed >= pet.wait) { if (pet.edgePeek) { pet.edgePeek = false; pet.x = clamp(pet.x, a.left + margin, a.right - margin); } pet.set('idle', null, 0.5 + e.rng() * 1.5); return; }
    if (pet.state === 'idle' && e.prefs.animate && pet.elapsed >= pet.wait / (mode().decide * e.prefs.activity)) choose(pet);
  }

  e.step = dt => {
    if (!Number.isFinite(dt) || dt <= 0) return [];
    dt = Math.min(dt, 0.2); e.time += dt; e.events = [];
    for (const pet of e.pets.values()) { let t = dt; while (t > 1e-6) { const h = Math.min(t, 0.025); stepPet(pet, h); t -= h; } if (!e.prefs.animate) pet.anim = 0; }
    if (e.prefs.animate && Math.floor(e.time) !== Math.floor(e.time - dt)) interact();
    return e.events;
  };
  e.poses = () => [...e.pets.values()].map(p => p.pose());
  // ---- 사용자 조작 ----
  e.dragStart = (id, pt) => { const p = e.pets.get(id); if (!p) return; p.drag = { dx: p.x - pt.x, dy: p.y - pt.y }; p.detach('dragged'); say(p, ['앗, 놔 주세요!', '으앗!', '어디 가요?'][Math.floor(e.rng() * 3)], 1500); };
  e.dragMove = (id, pt) => { const p = e.pets.get(id); if (!p?.drag) return; p.x = pt.x + p.drag.dx; p.y = pt.y + p.drag.dy; };
  e.dragEnd = id => {
    const p = e.pets.get(id); if (!p) return; p.drag = null;
    const bb = e.bounds(); p.x = clamp(p.x, bb.left + 10, bb.right - 10);
    // 창 위에 놓으면 윗변을 발판으로 착지
    const w = e.wins.filter(q => onSeg(q, p.x) && Math.abs(p.y - q.top) <= Math.max(26, p.size * 0.3)).sort((a, b) => Math.abs(a.top - p.y) - Math.abs(b.top - p.y))[0];
    if (w) { p.anchorAt(w, p.x); p.set('land_top'); return; }
    // 창 옆면에 대면 매달려 오르기
    const side = e.prefs.climb && e.prefs.mode !== 'focus' && p.motion === 'climb' ? e.wins.flatMap(q => [{ q, s: 'left', d: Math.abs(p.x - q.left) }, { q, s: 'right', d: Math.abs(p.x - q.right) }]).filter(o => o.d < 22 && p.y > o.q.top && p.y < o.q.bottom).sort((a, b) => a.d - b.d)[0] : null;
    if (side) return beginWall(p, side.q, side.s, 'climb');
    p.lastWasWindow = true; p.vx = 0; p.vy = 0; p.detach(p.motion === 'climb' ? 'fall' : 'fly'); if (p.state === 'fly') p.goal = randomSky(p);
  };
  e.click = id => {
    const p = e.pets.get(id); if (!p || p.state === 'dragged') return;
    // 놀라거나 도망가기(장난기에 따라)
    if (p.target === null && ['idle', 'act', 'walk'].includes(p.state) && e.prefs.autoMove && e.rng() < 0.35 * e.prefs.mischief * mode().mischief * p.p.mischief) {
      p.dir = e.cursor && e.cursor.x > p.x ? -1 : 1; p.set('run', null, 1.6); say(p, '히익!', 1200); return;
    }
    if (e.cursor) p.face(e.cursor.x - p.x, true);
    const k = p.b.click || 'surprise';
    if (p.target !== null && ON_TOP.has(p.state)) p.set('edge_act', p.b.window_actions?.edge_greet || 'edge_greet', 2); else p.play(k, 2);
    sound(p, 'click');
  };
  e.command = (id, clipKey) => { const p = e.pets.get(id); if (p && p.state !== 'dragged') { p.goal = null; if (!p.play(clipKey, Math.max(3, clipMs(p.c.clips[clipKey] || { dur: [0] }) / 1000))) p.set('idle'); } };
  // 교무수첩 알림: 리더가 커서 쪽으로 달려와 캐릭터별 반응
  e.alert = (kind, text) => {
    const pets = [...e.pets.values()]; const p = pets[0]; if (!p) return null;
    const clipKey = p.clip(p.c.id === 'lamp' ? 'lamp_alarm' : 'alarm') || 'surprise';
    if (e.prefs.autoMove && e.prefs.mode !== 'focus' && e.cursor && p.target === null && p.motion === 'climb' && ['idle', 'act', 'walk', 'run'].includes(p.state)) { p.goal = { cursor: true, until: e.time + 4 }; p.set('run', null, 4); setTimeoutPlay(p, clipKey); }
    else p.play(clipKey, 3);
    say(p, text, kind === 'alarm' ? 20000 : 9000, kind);
    return p.id;
  };
  function setTimeoutPlay(p, clipKey) { p.afterRun = clipKey; }
  // 달려온 뒤 알람 동작
  const baseStep = e.step;
  e.step = dt => { const ev = baseStep(dt); for (const p of e.pets.values()) if (p.afterRun && !p.goal) { const k = p.afterRun; p.afterRun = null; p.play(k, 3); } return ev; };
  e.pet = id => e.pets.get(id);

  // ---- 퇴근·야근 이벤트: 참여 캐릭터만 타이머(창 id = s.timer)로 가서 단계별 동작 ----
  // s = { timer, phase, ids:[펫 id], eventMs, celebrateMs, speech } 또는 null
  e.aw = null; e.awSaidAt = -1e9;
  function isAw(p) { return !!(e.aw && e.aw.ids.includes(p.id)); }
  e.setAfterwork = s => {
    e.aw = s && s.phase !== 'hidden' ? s : null;
    for (const p of e.pets.values()) if (p.aw && !isAw(p)) awRelease(p);
  };
  function awRelease(p) {
    const A = p.aw; p.aw = null; if (p.goal?.aw) p.goal = null;
    if (A.gone) { const a = p.area(); p.x = A.dirOut < 0 ? a.left + p.size * 0.4 : a.right - p.size * 0.4; p.y = p.floor(); p.vx = p.vy = 0; p.dir = -A.dirOut; p.detach('walk'); p.wait = 2; return; }
    if (p.target !== null && win(p.target)?.aw) { p.lastWasWindow = true; p.detach('fall'); }
  }
  // 자리: 가운데를 기준으로 캐릭터 폭의 0.8배씩 띄워 앉아요(카드가 작아도 안 겹치게)
  const slotX = (pet, T) => { const ids = e.aw.ids, i = Math.max(0, ids.indexOf(pet.id)), gap = pet.size * 0.8, cx = (T.left + T.right) / 2; return clamp(cx + (i - (ids.length - 1) / 2) * gap, T.left + 10, T.right - 10); };
  function awSay(pet, phase, force) {
    const s = e.aw; if (!s.speech) return;
    const gap = e.time - e.awSaidAt, A = pet.aw;
    if (!force && (gap < 8 || e.time - A.said < 70)) return;
    const lines = AW.linesFor(pet.c.id, phase); if (!lines.length) return;
    const text = lines[Math.floor(e.rng() * lines.length)];
    e.awSaidAt = e.time; A.said = e.time;
    say(pet, text, 3500);
  }
  function awStep(pet, dt) {
    const s = e.aw, T = win(s.timer);
    const A = pet.aw || (pet.aw = { seen: false, clip: null, phase: null, said: -1e9, gone: false, exiting: false, bye: false });
    if (s.phase === 'exit') return awExit(pet, dt);
    if (!T) return false;
    const onT = pet.target === T.id && ON_TOP.has(pet.state);
    if (onT) {
      if (pet.state === 'balance' || pet.state === 'land_top' || (pet.state === 'perch' && pet.elapsed < 1.2)) return false;
      pet.y = T.top;
      const slot = slotX(pet, T), d = slot - pet.x;
      if (Math.abs(d) > 6) {                                                    // 내 자리로 걸어가기(서로 안 겹치게)
        if (pet.state !== 'edge_walk') pet.set('edge_walk', null, 99);
        pet.face(d, true); pet.x += Math.sign(d) * Math.min(Math.abs(d), pet.speed * 0.9 * dt); pet.anim += dt; return true;
      }
      const ph = s.phase, frac = s.celebrateMs ? s.eventMs / s.celebrateMs : 0;
      const want = ph === 'celebrate' ? AW.celebrateClip(pet.c.clips, pet.c.id, frac) : null;
      if (pet.state !== 'edge_act' || A.phase !== ph || pet.elapsed >= pet.wait || (want && want !== pet.clipKey)) {
        const k = want || AW.pickClip(pet.c.clips, pet.c.id, ph, A.clip, e.rng);
        const len = clipMs(pet.c.clips[k]) / 1000;
        const hold = ph === 'celebrate' ? Math.max(len, 1) : ph === 'final' || ph === 'relief' ? 99 : Math.max(len * (ph === 'overtime' ? 2 : 3), 2.5);
        pet.set('edge_act', k, hold); A.clip = k;
        if (A.phase !== ph) { const first = s.ids.indexOf(pet.id) === 0; A.phase = ph; if (first || ph === 'overtime') awSay(pet, ph, first); }
        else if (['ready', 'impatient', 'overtime'].includes(ph)) awSay(pet, ph);
        // 축하 환호 때는 옆 친구와 마주 보기(하이파이브), 그 밖에는 앞을 봐요
        const mates = s.ids.map(id => e.pets.get(id)).filter(q => q && q !== pet && q.target === T.id);
        if (ph === 'celebrate' && k === 'off_cheer' && mates.length) { const m = mates.sort((a, b) => Math.abs(a.x - pet.x) - Math.abs(b.x - pet.x))[0]; pet.face(m.x - pet.x, true); }
        if (ph === 'celebrate' && k === 'off_farewell' && !A.bye) { A.bye = true; if (s.ids.indexOf(pet.id) === 0) { e.awSaidAt = -1e9; awSay(pet, 'farewell', true); } }
        if (ph === 'celebrate' && k === 'off_cheer' && A.phase === ph && s.ids.indexOf(pet.id) === 0 && !A.hooray) { A.hooray = true; e.awSaidAt = -1e9; awSay(pet, 'celebrate', true); }
      }
      pet.anim += dt; return true;
    }
    // 이동·낙하·벽 타기(타이머 쪽)는 물리 엔진에 맡겨요
    if (WALL.has(pet.state) && pet.target === T.id) return false;
    if (WALL.has(pet.state) || pet.state.startsWith('ceiling') || pet.state === 'ride') { pet.lastWasWindow = true; pet.detach('fall'); return true; }
    if (pet.target !== null && ON_TOP.has(pet.state)) { pet.lastWasWindow = true; pet.detach('fall'); return true; }   // 다른 창 위에 있으면 내려와요
    if (['fall', 'jump', 'land', 'land_top', 'fly', 'dragged'].includes(pet.state)) return false;
    if (pet.goal?.aw) return false;
    if (pet.state === 'act' && pet.elapsed < pet.wait) return false;
    const cx = (T.left + T.right) / 2;
    // 타이머가 다른 모니터에 있으면: 모니터 끝까지 달려가서 타이머 쪽 모니터 끝에서 나타나요
    const ta = e.areaAt(cx), pa = pet.area();
    if (ta !== pa && A.seen) {
      const toRight = ta.left >= pa.right, edge = toRight ? pa.right - pet.size * 0.3 : pa.left + pet.size * 0.3;
      if (Math.abs(pet.x - edge) > 8) { pet.goal = { walkTo: true, x: edge, aw: true }; pet.face(edge - pet.x, true); pet.set('run', null, 30); return true; }
      pet.x = toRight ? ta.left + pet.size * 0.3 : ta.right - pet.size * 0.3; pet.y = ta.bottom; pet.vx = pet.vy = 0; pet.set('run', null, 0.2); return true;
    }
    if (!A.seen) { A.seen = true; pet.face(cx - pet.x, true); pet.play(pet.clip('surprise') && e.rng() < 0.4 ? 'surprise' : 'happy', 1.3); if (s.ids.indexOf(pet.id) === 0 && s.speech) say(pet, '앗, 퇴근 타이머다!', 2200); return true; }   // 발견하고 기뻐하기
    const slot = slotX(pet, T);
    if (pet.motion !== 'climb') { flyTo(pet, { x: slot, y: T.top, land: T.id }); pet.goal.aw = true; return true; }
    if (T.bottom >= pet.floor() - pet.size * 0.6) {                              // 바닥에 닿은 타이머: 옆면으로 달려가 기어올라요
      const side = pet.x < cx ? 'left' : 'right';
      pet.goal = { id: T.id, side, x: side === 'left' ? T.left : T.right, aw: true }; pet.face(pet.goal.x - pet.x, true); pet.set('run', null, 30); return true;
    }
    // 높이 떠 있는 타이머: 아래로 달려가서 힘껏 뛰어올라요
    if (Math.abs(pet.x - slot) > pet.size * 0.3) { pet.goal = { walkTo: true, x: clamp(slot, pet.area().left + pet.size, pet.area().right - pet.size), aw: true }; pet.face(slot - pet.x, true); pet.set('run', null, 30); return true; }
    const g = pet.gravity, h = Math.max(20, pet.y - T.top) + pet.size * 0.3, vy = -Math.sqrt(2 * g * h), t = -vy / g + Math.sqrt(2 * pet.size * 0.3 / g);
    pet.detach('jump'); pet.vy = vy; pet.vx = (slot - pet.x) / t; pet.goal = { jumpTo: T.id, aw: true }; sound(pet, 'jump');
    return true;
  }
  // 퇴장: 타이머에서 뛰어내려 가까운 화면 밖으로 신나게 달려가요
  function awExit(pet, dt) {
    const A = pet.aw, a = pet.area();
    if (!A.exiting) {
      A.exiting = true; A.dirOut = pet.x < (a.left + a.right) / 2 ? -1 : 1; pet.goal = null;
      if (pet.target !== null || pet.state !== 'run') { pet.lastWasWindow = false; pet.detach('jump'); pet.vy = -Math.sqrt(2 * pet.gravity * pet.size * 0.5); pet.vx = A.dirOut * pet.speed * 2.5; pet.dir = A.dirOut; return true; }
    }
    if (['fall', 'jump', 'fly'].includes(pet.state) && pet.y < pet.floor() - 1) { if (pet.state === 'fly') { pet.state = 'fall'; } return false; }
    if (pet.state !== 'run') pet.set('run', null, 99);
    pet.y = pet.floor(); pet.dir = A.dirOut; pet.x += A.dirOut * pet.speed * 2.6 * dt; pet.anim += dt * 1.4;
    if (pet.x < a.left - pet.size * 0.6 || pet.x > a.right + pet.size * 0.6) A.gone = true;
    return true;
  }
  return e;
}

module.exports = { createEngine, visibleTops, frontWins, frameAt, PERSONA, MODES, MOTION };
