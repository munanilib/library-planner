/* 바탕화면 캐릭터 V3 화면: 움직임은 메인의 엔진이 정하고, 이 창은 받은 프레임을 그리기만 해요. */
const api = window.planner;
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const nowHM = () => { const n = new Date(); return `${pad(n.getHours())}:${pad(n.getMinutes())}`; };
const addMin = (hm, d) => { const [h, m] = hm.split(':').map(Number), t = Math.max(0, Math.min(1439, h * 60 + m + d)); return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`; };
const sprite = $('#sprite'), stage = $('#stage');
const S = { init: null, ch: null, frame: null, hit: false, dragging: false, down: null, clickTimer: 0, bubbleTimer: 0, hoverTimer: 0, peeked: false, summary: null, summaryAt: 0 };

/* ---------- 그리기: 시트를 다 읽은 뒤에 바꿔서 깜빡이지 않게 ---------- */
const ready = new Map();
function sheet(url) { if (!ready.has(url)) ready.set(url, new Promise(res => { const i = new Image(); i.onload = () => i.decode().then(() => res(true), () => res(true)); i.onerror = () => res(false); i.src = url; })); return ready.get(url); }
let drawSeq = 0;
async function draw(f) {
  if (!S.ch || !f) return;
  const clip = S.ch.clips[f.clip]; if (!clip) return;
  const url = `pets3/${S.ch.id}/${clip.file}`, seq = ++drawSeq;
  await sheet(url);
  if (seq !== drawSeq) return;                                    // 더 새 프레임이 이미 왔어요
  const s = S.init.size, col = f.index % clip.cols, row = Math.floor(f.index / clip.cols);
  sprite.style.backgroundImage = `url("${url}")`;
  sprite.style.backgroundSize = `${clip.cols * s}px auto`;
  sprite.style.backgroundPosition = `${-col * s}px ${-row * s}px`;
  sprite.classList.toggle('flip', !!f.flip);                       // 방향을 바꿔도 프레임은 이어져요
  // 창 뒤에 숨기: 창과 겹치는 부분은 안 보이게
  const m = f.mask, W = innerWidth, H = innerHeight;
  stage.style.clipPath = m ? `path(evenodd, "M0 0H${W}V${H}H0Z M${m.left} ${m.top}H${m.right}V${m.bottom}H${m.left}Z")` : '';
  S.frame = f;
}
api.onPet3Frame(f => draw(f));
function setup(init) {
  if (!init) return;
  S.init = init; S.ch = init.character; ready.clear(); maskCache.clear();
  document.documentElement.style.setProperty('--s', init.size + 'px');
  document.body.classList.toggle('pixel', S.ch.style === 'pixel');
  document.title = `${S.ch.name} · 교무수첩`;
  sheet(`pets3/${S.ch.id}/${S.ch.clips.idle.file}`);
  if (S.frame) draw(S.frame);
}
api.onPet3Init(setup);

/* ---------- 클릭 통과: 불투명한 칸 위에서만 마우스 받기 (16x16 투명도 지도) ---------- */
const maskCache = new Map();
function maskBits(clip, i) { const k = clip + i; if (!maskCache.has(k)) { const b = atob(S.ch.clips[clip].masks[i] || ''); maskCache.set(k, Uint8Array.from(b, c => c.charCodeAt(0))); } return maskCache.get(k); }
function overSprite(x, y) {
  const f = S.frame; if (!f || !S.ch) return false;
  const s = S.init.size, left = (innerWidth - s) / 2, top = innerHeight - s;
  let u = (x - left) / s; const v = (y - top) / s;
  if (u < 0 || u >= 1 || v < 0 || v >= 1) return false;
  const m = f.mask; if (m && x >= m.left && x <= m.right && y >= m.top && y <= m.bottom) return false;
  if (f.flip) u = 1 - u;
  const cell = Math.floor(v * 16) * 16 + Math.floor(u * 16), bits = maskBits(f.clip, f.index);
  return !!(bits[cell >> 3] & (1 << (cell & 7)));
}
function overBubble(x, y) { const e = $('#bubble .b'); if (!e || $('#bubble').hidden) return false; const r = e.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }
function setHit(on) { if (S.hit !== on) { S.hit = on; api.petHit(on); } }
let lastXY = null;
function pointerAt(x, y) {
  lastXY = [x, y]; if (S.dragging) return;
  const over = overSprite(x, y);
  setHit(over || overBubble(x, y));
  if (over && !S.hoverTimer && !S.peeked) S.hoverTimer = setTimeout(peek, 900);
  // 캐릭터에서 말풍선으로 마우스를 옮기는 동안은 닫지 않아요(말풍선의 할 일을 누를 수 있게)
  if (!over) { clearTimeout(S.hoverTimer); S.hoverTimer = 0; if ($('#bubble').dataset.kind === 'peek' && !overBubble(x, y)) { S.peeked = false; clearTimeout(S.peekOff); S.peekOff = setTimeout(() => { if (!(lastXY && (overBubble(...lastXY) || overSprite(...lastXY)))) hideBubble('peek'); }, 500); } }
}
api.onPetCursor(pt => pt ? pointerAt(pt.x, pt.y) : (S.dragging || S.down ? 0 : (setHit(false), pointerAt(-1, -1))));
document.addEventListener('mousemove', e => pointerAt(e.clientX, e.clientY));

/* ---------- 잡기 · 클릭 · 두 번 클릭 · 오른쪽 클릭 ---------- */
document.addEventListener('pointerdown', e => {
  if (e.button !== 0 || !S.hit || overBubble(e.clientX, e.clientY)) return;
  S.down = { x: e.screenX, y: e.screenY, moved: false };
  document.body.setPointerCapture?.(e.pointerId);
});
document.addEventListener('pointermove', e => {
  if (!S.down || S.down.moved) return;
  if (Math.hypot(e.screenX - S.down.x, e.screenY - S.down.y) < 5) return;
  S.down.moved = true; S.dragging = true; document.body.classList.add('grab'); hideBubble(); api.pet3DragStart();   // 메인이 커서를 따라 옮겨요
});
document.addEventListener('pointerup', () => {
  if (!S.down) return;
  const moved = S.down.moved; S.down = null;
  if (moved) { S.dragging = false; document.body.classList.remove('grab'); api.pet3DragEnd(); if (S.offer.length || S.ready.length) showFeed(); return; }   // 옮긴 뒤 먹인 파일 방울 다시 띄우기
  if (S.clickTimer) { clearTimeout(S.clickTimer); S.clickTimer = 0; api.petOpenApp(); return; }   // 두 번 클릭: 교무수첩 열기
  S.clickTimer = setTimeout(() => { S.clickTimer = 0; api.pet3Click(); openPanel(); }, 260);   // 한 번: 캐릭터 창(오늘 요약·물어보기·할 일)
});
document.addEventListener('contextmenu', e => { e.preventDefault(); if (S.hit) api.petMenu(); });
// 파일을 끌어다 캐릭터에 놓으면(먹이면) PDF로 바꿔요. 끄는 동안에도 메인이 커서 위치를 보내 줘서 캐릭터 위에서만 받아요
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
document.addEventListener('dragover', e => { if (!hasFiles(e)) return; e.preventDefault(); const on = overSprite(e.clientX, e.clientY); e.dataTransfer.dropEffect = on ? 'copy' : 'none'; document.body.classList.toggle('feed', on); });
document.addEventListener('dragleave', () => document.body.classList.remove('feed'));
/* 먹인 파일: 말풍선에서 할 일을 고르고, 다 되면 [다운로드]로 다운로드 폴더에 저장 */
S.offer = []; S.ready = [];
// 비눗방울: 아이콘은 크게, 글자는 작게
const soap = (attrs, label, cls = '') => { const [icon, ...rest] = String(label).split(' '); return `<button type="button" class="soap ${cls}" ${attrs}><i>${esc(icon)}</i><span>${esc(rest.join(' '))}</span></button>`; };
const chip = names => `<div class="feed-file">${esc(names.length > 1 ? names[0] + ' 외 ' + (names.length - 1) + '개' : names[0])}</div>`;
function showFeed() {
  const offer = S.offer.map(g => chip(g.names) + `<div class="feed-btns">${g.jobs.map(j => soap(`data-job="${esc(j.kind)}" data-token="${esc(g.token)}"`, j.label)).join('')}${soap(`data-cancel="${esc(g.token)}"`, '💤 그만', 'small')}</div>`).join('');
  const ready = S.ready.map(r => chip([r.name]) + `<div class="feed-btns">${soap(`data-save="${esc(r.token)}"`, '💾 다운로드')}${soap(`data-drop="${esc(r.token)}"`, '💤 괜찮아', 'small')}</div>`).join('');
  if (!offer && !ready) return hideBubble('feed');
  bubble(offer + ready, { ms: 0, kind: 'feed' });
}
async function feedClick(btn) {
  const d = btn.dataset;
  btn.classList.add('pop'); sound('click'); await new Promise(r => setTimeout(r, 220));   // 퐁!
  if (d.drop) { S.ready = S.ready.filter(r => r.token !== d.drop); return showFeed(); }
  if (d.cancel) { S.offer = S.offer.filter(g => g.token !== d.cancel); return showFeed(); }
  if (d.job) { S.offer = S.offer.filter(g => g.token !== d.token); showFeed(); await api.petJob(d.token, d.job); return; }
  if (d.save) {
    btn.disabled = true; const name = await api.petSave(d.save);
    S.ready = S.ready.filter(r => r.token !== d.save);
    if (!name) { bubble('<p>앗, 저장하지 못했어요.</p>', { ms: 5000 }); return; }
    if (S.ready.length || S.offer.length) showFeed(); else bubble(`<p>다운로드 폴더에 저장했어요 💾</p><p><b>${esc(name)}</b></p>`, { ms: 6000 });
  }
}
api.onPetOffer(groups => { S.offer.push(...groups); showFeed(); });
api.onPetDone(r => { S.ready.push(r); showFeed(); });
document.addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('feed'); if (hasFiles(e) && overSprite(e.clientX, e.clientY)) api.petFeed(e.dataTransfer.files); });
$('#bubble').addEventListener('click', e => {
  const btn = e.target.closest('button');
  if (btn && btn.dataset.task) { e.stopPropagation(); toggleTask(btn); return; }   // 말풍선의 할 일: 누르면 완료
  if (btn) { e.stopPropagation(); feedClick(btn); return; }
  if ($('#bubble').dataset.kind === 'feed') return;            // 고르는 말풍선은 버튼으로만
  hideBubble(); api.petOpenPanel();
});

/* ---------- 말풍선 · 효과음 ---------- */
function bubble(html, { ms = 6000, kind = '' } = {}) {
  const b = $('#bubble'); clearTimeout(S.bubbleTimer);
  b.innerHTML = `<div class="b ${kind}" title="누르면 오늘 요약">${html}</div>`; b.hidden = false; b.dataset.kind = kind;
  if (ms) S.bubbleTimer = setTimeout(() => hideBubble(), ms);
}
function hideBubble(kind) { const b = $('#bubble'); if (kind && b.dataset.kind !== kind) return; clearTimeout(S.bubbleTimer); b.hidden = true; b.innerHTML = ''; b.dataset.kind = ''; }
let ac = null;
function sound(name) {
  if (!S.init?.sound) return;
  try {
    ac ||= new AudioContext();
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime, f = { jump: [520, 880], land: [300, 160], click: [700, 900], fall: [600, 200] }[name] || [600, 600];
    o.type = 'sine'; o.frequency.setValueAtTime(f[0], t); o.frequency.exponentialRampToValueAtTime(f[1], t + 0.12);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.18);
  } catch {}
}
api.onPet3Event(ev => {
  if (ev.type === 'say' && ev.text && (ev.kind === 'alarm' || ev.kind === 'work' || !['pin', 'feed'].includes($('#bubble').dataset.kind))) bubble(`<p>${esc(ev.text)}</p>`, { ms: ev.ms, kind: ev.kind === 'alarm' ? 'alarm' : '' });
  if (ev.type === 'sound') sound(ev.name);
});

/* ---------- 교무수첩 연동: 요약 · 반응 · 정해진 시각 안내(첫 번째 캐릭터만) ---------- */
async function summary(force) { if (!force && S.summary && Date.now() - S.summaryAt < 60000) return S.summary; try { S.summary = await api.miniSummary(); S.summaryAt = Date.now(); } catch {} return S.summary; }
function statusLine(d) {
  if (!d || d.error) return ''; if (d.locked) return '<p>🔒 잠겨 있어요</p>';
  const parts = [];
  if (d.weekday && d.now) parts.push(`지금 <b>${esc(d.now.label)}</b> ${d.now.classes.length ? d.now.classes.map(c => esc(c.group || '수업')).join(', ') : '(공강)'}`);
  if (d.weekday && d.next) parts.push(`다음 <b>${esc(d.next.label)}</b> ${esc(d.next.startTime)} · ${d.next.classes.map(c => esc(c.group || '수업')).join(', ')}`);
  // 남은 할 일을 바로 보여 줘요. 누르면 완료돼요. 다 하면 "다 했어요!"
  const open = d.tasks.filter(t => !t.done);
  if (open.length) parts.push(`<span class="pet-tasks">${open.slice(0, 3).map(t => `<button type="button" class="pet-task" data-task="${t.id}" title="누르면 완료">☐ ${esc(t.title)}</button>`).join('')}${open.length > 3 ? `<small>+${open.length - 3}개 더</small>` : ''}</span>`);
  else parts.push('✅ 오늘 할 일을 다 했어요!');
  if (d.dday) parts.push(`🎯 ${esc(d.dday.title)} <b>${esc(d.dday.label)}</b>`);
  for (const m of d.meal) parts.push(`🍱 ${d.meal.length > 1 ? `<b>${esc(m.type)}</b> ` : ''}${m.dishes.map(esc).join(', ')}`);
  // 점심이 지나면(또는 오늘 급식이 없으면) 다음 급식 날 메뉴도 보여줘요
  const nx = d.mealNext;
  if (nx?.meal?.length && (d.hm >= '13:00' || !d.meal.length)) { const w = '일월화수목금토'[new Date(nx.date + 'T12:00:00').getDay()]; for (const m of nx.meal) parts.push(`🍱 <b>${w}요일${nx.meal.length > 1 ? ' ' + esc(m.type) : ''}</b> ${m.dishes.map(esc).join(', ')}`); }
  return parts.map(p => `<p>${p}</p>`).join('');
}
async function peek() {
  S.hoverTimer = 0; if (S.dragging || !S.hit || $('#bubble').dataset.kind === 'feed') return;   // 먹인 파일 메뉴는 덮지 않아요
  const d = await summary(); if (!S.hit) return;
  S.peeked = true;
  bubble(`<p><b>${esc(S.ch.name)}</b></p>${statusLine(d)}<small>할 일은 눌러서 완료 · 캐릭터를 누르면 캐릭터 창 · 두 번 누르면 교무수첩</small>`, { ms: 0, kind: 'peek' });
}
// 한 번 누르면 캐릭터 옆 작은 창(오늘 요약·물어보기·할 일·브리핑 확인)을 열어요. 먹인 파일 메뉴가 떠 있으면 그대로 둬요
function openPanel() { clearTimeout(S.hoverTimer); S.hoverTimer = 0; S.peeked = false; hideBubble('peek'); hideBubble('pin'); api.petOpenPanel(); }
async function toggleTask(btn) {
  btn.disabled = true; btn.classList.add('pop'); sound('click');
  try { await api.toggleTask(Number(btn.dataset.task)); } catch {}
  const d = await summary(true); if ($('#bubble').dataset.kind === 'peek') bubble(`<p><b>${esc(S.ch.name)}</b></p>${statusLine(d)}<small>할 일은 눌러서 완료 · 캐릭터를 누르면 캐릭터 창 · 두 번 누르면 교무수첩</small>`, { ms: 0, kind: 'peek' });
}
window.addEventListener('blur', () => hideBubble('pin'));
async function checkSchedule() {
  if (!S.init?.leader) return;
  const d = await summary(true); if (!d || d.locked || d.error) return;
  const on = S.init.bubbles || {}, hm = nowHM(), key = 'petBubbles:' + d.date, focus = S.init.mode === 'focus';
  let seen; try { seen = JSON.parse(localStorage.getItem(key) || '[]'); } catch { seen = []; }
  const once = id => { if (seen.includes(id)) return false; seen.push(id); localStorage.setItem(key, JSON.stringify(seen)); return true; };
  // 모든 안내는 캐릭터가 달려와서 [확인] 버튼이 있는 캐릭터 창으로 전해요. 확인을 누르면 본 것으로 기록돼요
  const tell = (key, title, text) => api.petBrief({ key, title, lines: [text], kind: 'notice' });
  const within = (from, to) => hm >= from && hm < to;
  const classes = d.classes.filter(r => r.classes.length && r.startTime);
  // 수업 시작 전 준비: 캐릭터가 달려와서 알려요(업무 집중 모드에서도 꼭 필요한 알림이라 알려요)
  if (on.class) for (const r of classes) if (within(addMin(r.startTime, -5), r.startTime) && once('class:' + r.label)) return tell('class:' + r.label, `${r.label} 수업 준비`, `곧 ${r.label} ${r.classes.map(c => c.group || '수업').join(', ')} 수업이에요 (${r.startTime}). 준비물 챙기세요!`);
  // 시간이 정해진 오늘 일정(도서관 예약·구글 캘린더·앱 일정) 10분 전: 캐릭터가 달려와서 알려요
  if (on.class) for (const e of d.schedule) if (e.time && within(addMin(e.time, -10), e.time) && once('sched:' + e.id)) return tell('sched:' + e.id, '곧 시작하는 일정', `${e.time}에 ${e.title.replace(/^📚\s*/u, '')} 있어요. 곧 시작해요!`);
  if (focus) return;                                                                 // 집중 모드는 필요한 알림만
  // 아침 안내는 화면을 켜거나 앱을 켤 때 '오늘 일정' 브리핑으로 한 번에 보여 줘요(메인에서)
  const lunch = d.meal.find(m => /중식/.test(m.type)) || (d.meal.length === 1 ? d.meal[0] : null);
  if (on.meal && lunch && within(S.init.mealAt || '11:20', addMin(S.init.mealAt || '11:20', 70)) && once('meal')) return tell('meal', '오늘 점심', `오늘 점심: ${lunch.dishes.join(', ')}`);
  const due = d.tasks.filter(t => !t.done);
  if (on.due && due.length && within('15:30', '17:00') && once('due')) return tell('due', '남은 할 일', `오늘 할 일 ${due.length}개가 남았어요: ${due[0].title}${due.length > 1 ? ' 외' : ''}`);
  // 퇴근 인사: 마지막 교시가 끝나고 1시간 뒤(없으면 16:40)
  const lastEnd = d.weekday && d.classes.length ? d.classes[d.classes.length - 1].endTime : '';
  const leave = lastEnd ? addMin(lastEnd, 60) : '16:40';
  if (d.weekday && within(leave, addMin(leave, 90)) && once('bye')) return tell('bye', '퇴근 인사', '오늘도 수고 많으셨어요! 조심히 들어가세요 👋');
}

(async () => {
  setup(await api.pet3Init());
  setTimeout(checkSchedule, 4000); setInterval(checkSchedule, 20000);
})();
