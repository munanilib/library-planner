// 바탕화면 캐릭터 창의 위치 계산 (Electron 없이 테스트할 수 있게 순수 함수만)
// 창 안에서 캐릭터 그림은 아래쪽 가운데에 있고, 위쪽은 말풍선·소품 자리예요(투명, 클릭 통과).
const FOOT = 0.06;   // 그림 아래 여백 비율(발끝 아래 투명 부분). 이만큼은 작업표시줄 쪽으로 내려가도 돼요.

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
const SIZE_MIN = 64, SIZE_MAX = 256;
const SIZES = [64, 128, 192, 256];   // 픽셀 캐릭터가 선명하도록 64의 정수배
const cleanSize = s => Math.round(clamp(Number(s) || 128, SIZE_MIN, SIZE_MAX));

// 캐릭터 크기 → 창 크기
function winSize(size) {
  const s = cleanSize(size);
  return { width: Math.max(260, s + 150), height: s + 130, size: s };
}
// 창 위치 → 캐릭터 그림이 차지하는 화면 영역
function spriteRect(bounds, size) {
  const { width, height, size: s } = winSize(size);
  return { x: bounds.x + Math.round((width - s) / 2), y: bounds.y + height - s, width: s, height: s };
}
const footPad = size => Math.round(cleanSize(size) * FOOT);

// 창을 작업 영역 안에 두기. 아래쪽만 발끝 여백만큼 넘어가도 돼요(작업표시줄 위에 딱 붙어 앉게).
function clampWin(pos, size, area) {
  const { width, height } = winSize(size);
  return {
    x: Math.round(clamp(pos.x, area.x, area.x + area.width - width)),
    y: Math.round(clamp(pos.y, area.y, area.y + area.height - height + footPad(size)))
  };
}
// 바닥(작업표시줄 바로 위)에 앉을 때의 창 y
const floorY = (size, area) => area.y + area.height - winSize(size).height + footPad(size);
const onFloor = (pos, size, area, slack = 6) => Math.abs(pos.y - floorY(size, area)) <= slack;

// 다음 이동 목표. mode: 'line'(지금 높이에서 옆으로 걷기) | 'free'(화면 아무 곳) | 'floor'(작업표시줄 위로)
function pickTarget(mode, pos, size, area, rng = Math.random) {
  const { width } = winSize(size);
  const minX = area.x, maxX = area.x + area.width - width;
  let x;
  // 너무 짧게 움직이지 않게 최소 거리를 둬요.
  const far = () => { for (let i = 0; i < 6; i++) { const t = minX + rng() * Math.max(0, maxX - minX); if (Math.abs(t - pos.x) > Math.min(140, (maxX - minX) / 3)) return t; } return minX + rng() * Math.max(0, maxX - minX); };
  if (mode === 'floor') { x = clamp(pos.x + (rng() - 0.5) * 300, minX, maxX); return clampWin({ x, y: floorY(size, area) }, size, area); }
  x = far();
  if (mode === 'free') return clampWin({ x, y: area.y + rng() * (area.height - winSize(size).height) }, size, area);
  return clampWin({ x, y: pos.y }, size, area);
}

// 한 걸음: 목표 쪽으로 step(px)만큼. 도착하면 done.
function stepToward(pos, target, step) {
  const dx = target.x - pos.x, dy = target.y - pos.y, d = Math.hypot(dx, dy);
  if (d <= step || d === 0) return { x: target.x, y: target.y, done: true };
  return { x: pos.x + dx / d * step, y: pos.y + dy / d * step, done: false };
}

// 오늘 요약 창을 캐릭터 옆에: 위 → 왼쪽/오른쪽 → 아래 순서로 자리가 있는 곳
function placeBeside(rect, panel, area, gap = 8) {
  const fits = (x, y) => x >= area.x && y >= area.y && x + panel.width <= area.x + area.width && y + panel.height <= area.y + area.height;
  // 캐릭터와 겹치지 않는 쪽으로 붙이고, 다른 방향(가로/세로)은 화면 안으로 밀어 넣어요.
  const cx = clamp(rect.x + rect.width / 2 - panel.width / 2, area.x, area.x + area.width - panel.width);
  const cy = clamp(rect.y + rect.height / 2 - panel.height / 2, area.y, area.y + area.height - panel.height);
  const tries = [
    { x: cx, y: rect.y - panel.height - gap },
    { x: rect.x - panel.width - gap, y: cy },
    { x: rect.x + rect.width + gap, y: cy },
    { x: cx, y: rect.y + rect.height + gap }
  ];
  const ok = tries.find(t => fits(Math.round(t.x), Math.round(t.y))) || tries[0];
  return { x: Math.round(clamp(ok.x, area.x, area.x + area.width - panel.width)), y: Math.round(clamp(ok.y, area.y, area.y + area.height - panel.height)) };
}

module.exports = { FOOT, SIZES, SIZE_MIN, SIZE_MAX, cleanSize, winSize, spriteRect, footPad, clampWin, floorY, onFloor, pickTarget, stepToward, placeBeside };
