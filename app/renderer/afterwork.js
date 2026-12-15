// 퇴근 타이머 창: 메인이 1초마다 보내는 상태를 그려요(남은 시간·버튼·야근·축하 효과·효과음)
const api = window.planner;
const $ = s => document.querySelector(s);
const card = $('#card'), fx = $('#fx'), g = fx.getContext('2d');
let S = null, parts = [], lastPhase = '', raf = 0, lastT = 0, burstAt = 0;

$('#leave').addEventListener('click', () => api.awClick());

api.onAwState(st => {
  const first = !S; S = st;
  const { card: c, head, side } = st;
  document.documentElement.style.setProperty('--s', st.scale);
  Object.assign(card.style, { left: side + 'px', top: head + 'px', width: c.w + 'px', height: c.h + 'px' });
  fx.width = innerWidth; fx.height = innerHeight;
  const party = ['relief', 'celebrate', 'exit'].includes(st.phase);
  card.className = 'card ' + (party ? 'party' : st.phase === 'impatient' ? 'pout' : st.phase);
  $('#label').textContent = st.label;
  const tm = $('#time');
  if (party) tm.textContent = st.phase === 'exit' ? '내일 만나요 👋' : st.phase === 'relief' ? '😮 …😊' : '오늘도 고생하셨습니다!';
  else {   // 숫자는 두 자리씩 타일로
    const plus = st.text.startsWith('+'), parts = st.text.replace('+', '').split(':');
    tm.replaceChildren(...(plus ? [Object.assign(document.createElement('span'), { className: 'plus', textContent: '+' })] : []),
      ...parts.flatMap((p, i) => [...(i ? [Object.assign(document.createElement('i'), { textContent: ':' })] : []), Object.assign(document.createElement('span'), { className: 't', textContent: p })]));
  }
  $('#time').classList.toggle('msg', party);
  $('#time').hidden = st.button && st.phase === 'ready';
  $('#leave').hidden = !st.button;
  $('#test').hidden = !st.test;
  if (st.phase !== lastPhase) { enter(st.phase, first); lastPhase = st.phase; }
  if (!raf && st.effects && wantsFx()) raf = requestAnimationFrame(loop);
});

function enter(phase) {
  if (phase === 'celebrate') { chime('party'); burstAt = 0; }
  if (phase === 'relief' || phase === 'ready') chime('soft');
  if (phase === 'overtime') chime('low');
}
const wantsFx = () => S && ['celebrate', 'relief', 'overtime', 'final'].includes(S.phase);

/* ---- 효과: 타이머 둘레에서만(색종이·하트·별빛·폭죽 / 야근 불꽃) ---- */
const COLORS = ['#f4c84a', '#ef7d6f', '#7cc48a', '#6fb7e8', '#c59be8', '#ff9fc2'];
function spawn(kind, n) {
  const c = S.card, x0 = S.side, y0 = S.head, k = S.level === 'low' ? 0.4 : 1;
  for (let i = 0; i < Math.ceil(n * k); i++) {
    if (kind === 'confetti') parts.push({ t: 'c', x: x0 + Math.random() * c.w, y: y0 + 4, vx: (Math.random() - 0.5) * 140, vy: -160 - Math.random() * 160, life: 1.8, col: COLORS[i % COLORS.length], r: Math.random() * 6 });
    else if (kind === 'heart' || kind === 'star') parts.push({ t: kind === 'heart' ? '♥' : '✦', x: x0 + Math.random() * c.w, y: y0 + 6, vx: (Math.random() - 0.5) * 50, vy: -50 - Math.random() * 60, life: 2, col: kind === 'heart' ? '#ff7aa2' : '#f4c84a', size: 12 + Math.random() * 10 });
    else if (kind === 'firework') { const cx = x0 + Math.random() * c.w, cy = Math.max(20, y0 - 50 - Math.random() * 60), col = COLORS[Math.floor(Math.random() * COLORS.length)]; for (let j = 0; j < 14; j++) { const a = j / 14 * Math.PI * 2; parts.push({ t: 'f', x: cx, y: cy, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90, life: 1, col }); } }
    else if (kind === 'flame') { const left = Math.random() < 0.5; parts.push({ t: 'fl', x: x0 + (left ? 4 + Math.random() * 20 : c.w - 24 + Math.random() * 20), y: y0 + c.h * 0.4, vx: (Math.random() - 0.5) * 12, vy: -40 - Math.random() * 30, life: 0.9, size: 10 + Math.random() * 8 }); }
  }
}
function loop(t) {
  raf = 0; const dt = Math.min(0.05, (t - (lastT || t)) / 1000); lastT = t;
  if (!S) return;
  if (S.effects) {
    if (S.phase === 'celebrate') { burstAt -= dt; if (burstAt <= 0) { burstAt = 0.45; spawn('confetti', 10); spawn(Math.random() < 0.5 ? 'heart' : 'star', 2); if (Math.random() < 0.35) spawn('firework', 1); } }
    if (S.phase === 'relief' && Math.random() < 0.1) spawn('star', 1);
    if (S.phase === 'overtime' && Math.random() < (S.level === 'low' ? 0.04 : 0.12)) spawn('flame', 1);
    if (S.phase === 'final' && Math.random() < 0.05) spawn('star', 1);
  }
  g.clearRect(0, 0, fx.width, fx.height);
  parts = parts.filter(p => (p.life -= dt) > 0);
  for (const p of parts) {
    p.x += p.vx * dt; p.y += p.vy * dt; if (p.t === 'c') p.vy += 260 * dt; if (p.t === 'f') { p.vx *= 0.96; p.vy = p.vy * 0.96 + 30 * dt; }
    g.globalAlpha = Math.min(1, p.life * 1.5);
    if (p.t === 'c') { g.fillStyle = p.col; g.save(); g.translate(p.x, p.y); g.rotate(p.life * 6 + p.r); g.fillRect(-3, -2, 6, 4); g.restore(); }
    else if (p.t === 'f') { g.fillStyle = p.col; g.beginPath(); g.arc(p.x, p.y, 2.2, 0, 7); g.fill(); }
    else if (p.t === 'fl') { const r = p.size * p.life; const grd = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); grd.addColorStop(0, '#ffe27a'); grd.addColorStop(0.5, '#ff8a3d'); grd.addColorStop(1, 'rgba(220,40,20,0)'); g.fillStyle = grd; g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.fill(); }
    else { g.fillStyle = p.col; g.font = `${p.size}px sans-serif`; g.fillText(p.t, p.x, p.y); }
  }
  g.globalAlpha = 1;
  if (parts.length || (S.effects && wantsFx())) raf = requestAnimationFrame(loop); else lastT = 0;
}

/* ---- 효과음(짧게, 끌 수 있어요) ---- */
let ac = null;
function chime(kind) {
  if (!S || !S.sound) return;
  try {
    ac = ac || new AudioContext();
    const notes = kind === 'party' ? [523, 659, 784, 1047] : kind === 'low' ? [330, 262] : [659, 880];
    notes.forEach((f, i) => {
      const o = ac.createOscillator(), v = ac.createGain(), t0 = ac.currentTime + i * 0.13;
      o.type = kind === 'low' ? 'triangle' : 'sine'; o.frequency.value = f;
      v.gain.setValueAtTime(0.0001, t0); v.gain.exponentialRampToValueAtTime(0.18, t0 + 0.02); v.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
      o.connect(v).connect(ac.destination); o.start(t0); o.stop(t0 + 0.4);
    });
  } catch {}
}
