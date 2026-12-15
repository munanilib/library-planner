// 퇴근·야근 단계별 동작과 말풍선. V5 클립(off_*/ot_*) + 캐릭터마다 원래 가진 고유 동작을 섞어요.
// 캐릭터 고유 동작(대기/준비/축하/야근): 원래 V3 클립 중 요청한 행동에 가장 가까운 것
const EXTRA = {
  liv:         { wait: ['edge_read', 'leaf_sway'], prepare: ['page_turn'], cheer: ['bloom'], angry: [] },
  bookjji:     { wait: ['stack_books'], prepare: ['stack_books'], cheer: ['stack_success'], angry: ['hat_balance'] },
  paper:       { wait: ['float_wave'], prepare: [], cheer: ['ghost_fade'], angry: ['float_wave'] },
  chaekkkaebi: { wait: ['perch'], prepare: ['bookmark_flutter'], cheer: ['wave'], angry: [] },
  grimo:       { wait: ['edge_read'], prepare: ['magic_cast'], cheer: ['magic_success'], angry: [] },
  inky:        { wait: ['write_note'], prepare: ['write_note'], cheer: ['feather_sway'], angry: [] },
  dotori:      { wait: ['look_around'], prepare: ['adjust_glasses'], cheer: ['flap'], angry: ['flap'] },
  camo:        { wait: ['edge_sleep', 'tail_sway'], prepare: ['stretch'], cheer: ['hurry'], angry: ['tail_sway'] },
  label:       { wait: ['scan'], prepare: ['charge'], cheer: ['print'], angry: ['scan'] },
  seoga:       { wait: ['shelve'], prepare: ['dust'], cheer: ['vine_sway'], angry: ['take_book'] },
  lamp:        { wait: ['glow_lamp'], prepare: ['glow'], cheer: ['excited_hop'], angry: ['lamp_alarm'] },
  cofi:        { wait: ['steam'], prepare: ['refill'], cheer: ['coffee_heart'], angry: ['steam'] },
  chateo:      { wait: ['edge_eat', 'potato_chew'], prepare: ['potato_stash'], cheer: ['potato_happy'], angry: ['sulk'] }
};
// 단계별 후보(앞쪽일수록 자주). 같은 클립을 연달아 고르지 않아요.
const POOL = {
  wait:      [['off_wait', 4], ['off_check', 1], ['extra:wait', 2], ['blink', 0.6], ['yawn', 0.4], ['snooze', 0.4]],
  prepare:   [['off_prepare', 3], ['extra:prepare', 1.5], ['off_check', 1], ['off_wait', 1]],
  excited:   [['off_ready', 3], ['happy', 1], ['off_check', 1], ['cheer', 0.6]],
  final:     [['off_ready', 1]],
  ready:     [['off_ready', 3], ['happy', 1]],
  impatient: [['off_check', 2], ['ot_tap', 2], ['think', 1]],
  pout:      [['ot_pout', 3], ['ot_sigh', 1.5], ['sulk', 1], ['extra:angry', 0.6]],
  overtime:  [['ot_angry', 1.5], ['ot_stomp', 1.5], ['ot_tap', 1.5], ['ot_pout', 1.2], ['ot_sigh', 1.2], ['tired', 0.8], ['extra:angry', 0.8]],
  relief:    [['ot_relief', 1]]
};
// 축하: 시간 순서(비율). 환호 → 춤 → 고유 축하 → 작별
const CELEBRATE = [[0.28, 'off_cheer'], [0.6, 'off_dance'], [0.82, 'off_special'], [1, 'off_farewell']];

const LINES = {
  wait: ['퇴근까지 한 시간! 여기서 기다릴게요 😊', '타이머 위 명당 차지!'],
  prepare: ['10분 남았어요. 슬슬 가방 챙겨요!', '책이랑 소품 정리할게요~'],
  excited: ['5분 남았어요! 두근두근', '곧 퇴근이에요!'],
  final: ['10초! 같이 세요!'],
  ready: ['선생님! 퇴근 시간이에요!', '얼른 눌러 주세요!', '우리 이제 집에 가요!', '퇴근! 퇴근! 퇴근!'],
  impatient: ['선생님…? 퇴근 시간 지났어요!', '버튼 여기 있어요! 톡톡'],
  pout: ['흥… 벌써 3분 지났다고요.', '저 삐졌어요…'],
  overtime: ['퇴근 시간 지났잖아요!', '아직도 일하고 있어요?!', '지금 야근 중이라고요!', '퇴근 버튼 좀 눌러 주세요!', '그만 일하고 집에 가요!', '도대체 언제 퇴근하는 거예요?'],
  relief: ['어? 드디어?!'],
  celebrate: ['퇴근이다!'],
  farewell: ['오늘도 고생하셨습니다! 내일 봬요 👋']
};
const CHATEO_LINES = { wait: ['고구마 먹으면서 기다릴게요 🍠'], prepare: ['고구마 가방에 챙겨야지!'], ready: ['고구마 먹으러 가자!'], pout: ['고구마 안고 삐질 거예요…'], overtime: ['내 고구마 시간 돌려줘!'], celebrate: ['고구마 먹으러 출발! 🍠'] };

function linesFor(charId, phase) {
  const own = charId === 'chateo' ? CHATEO_LINES[phase] || [] : [];
  return [...own, ...(LINES[phase] || [])];
}
// 단계에 맞는 클립 고르기(없는 클립은 빼요)
function pickClip(clips, charId, phase, prev, rng) {
  const ex = EXTRA[charId] || {};
  const opts = (POOL[phase] || POOL.wait).flatMap(([k, w]) => k.startsWith('extra:') ? (ex[k.slice(6)] || []).map(x => [x, w / Math.max(1, (ex[k.slice(6)] || []).length)]) : [[k, w]])
    .filter(([k]) => clips[k]);
  const pool = opts.length > 1 ? opts.filter(([k]) => k !== prev) : opts;
  const total = pool.reduce((s, o) => s + o[1], 0); let r = rng() * total;
  return (pool.find(o => (r -= o[1]) < 0) || pool[0] || ['idle'])[0];
}
function celebrateClip(clips, charId, frac) {
  const k = (CELEBRATE.find(([f]) => frac < f) || CELEBRATE[CELEBRATE.length - 1])[1];
  if (k === 'off_special' && (EXTRA[charId]?.cheer || []).some(x => clips[x]) && frac > 0.72) return EXTRA[charId].cheer.find(x => clips[x]);
  return clips[k] ? k : 'cheer';
}

module.exports = { EXTRA, POOL, LINES, linesFor, pickClip, celebrateClip };
