// 바탕화면 캐릭터 설정 정리 (자동 저장되는 값). Electron 없이 테스트해요.
const { cleanSize } = require('./pet-geometry');

// 픽셀 6종이 기본(앞쪽), 일러스트 6종도 고를 수 있어요.
const DEFAULT_IDS = ['dotori', 'camo', 'label', 'seoga', 'lamp', 'cofi', 'liv', 'bookjji', 'paper', 'chaekkkaebi', 'grimo', 'inky'];
const MAX_PETS = 6;
const SPEEDS = [0.5, 2.5];

const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 10) / 10)) : d; };
function cleanPet(raw, ids = DEFAULT_IDS) {
  const v = raw && typeof raw === 'object' ? raw : {};
  const seen = new Set();
  const list = [];
  for (const p of Array.isArray(v.list) ? v.list : []) {
    if (!p || !ids.includes(p.character) || list.length >= MAX_PETS) continue;
    let id = /^[a-z0-9]{1,16}$/i.test(String(p.id || '')) ? String(p.id) : '';
    if (!id || seen.has(id)) { let n = list.length + 1; while (seen.has(`p${n}`)) n++; id = `p${n}`; }
    seen.add(id);
    const pos = Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: Math.round(p.x), y: Math.round(p.y) } : {};
    list.push({ id, character: p.character, ...pos });
  }
  const speed = Number(v.speed);
  return {
    list: list.length ? list : [{ id: 'p1', character: ids[0] }],
    size: cleanSize(v.size ?? 128),
    speed: Number.isFinite(speed) ? Math.min(SPEEDS[1], Math.max(SPEEDS[0], Math.round(speed * 10) / 10)) : 1,
    autoMove: v.autoMove !== false,     // 자동으로 돌아다니기
    animate: v.animate !== false,       // 움직임·애니메이션 (끄면 정지 이미지로 가만히)
    top: v.top !== false,               // 항상 위에
    randomOnStart: v.randomOnStart === true,
    // V3: 활동 모드(조용한/일반/장난꾸러기/업무 집중), 행동 빈도, 장난 강도, 창 기어오르기·상호작용·커서 따라가기·효과음, 활동 범위
    mode: ['quiet', 'normal', 'playful', 'focus'].includes(v.mode) ? v.mode : 'normal',
    activity: num(v.activity, 0.3, 2, 1),
    mischief: num(v.mischief, 0, 2, 1),
    climb: v.climb !== false,
    interact: v.interact !== false,
    follow: v.follow !== false,
    sound: v.sound === true,
    range: v.range === 'primary' ? 'primary' : 'all'
  };
}

// 무작위 캐릭터: 지금 나와 있는 캐릭터와 겹치지 않게 고르고, 모두 나와 있으면 아무거나
function randomCharacter(ids = DEFAULT_IDS, taken = [], rng = Math.random) {
  const free = ids.filter(id => !taken.includes(id));
  const pool = free.length ? free : ids;
  return pool[Math.floor(rng() * pool.length) % pool.length];
}
function nextPetId(list) { let n = 1; const used = new Set(list.map(p => p.id)); while (used.has(`p${n}`)) n++; return `p${n}`; }

module.exports = { DEFAULT_IDS, MAX_PETS, cleanPet, randomCharacter, nextPetId };
