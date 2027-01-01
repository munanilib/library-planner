/* 위젯 창(?view=widget)과 바탕화면 캐릭터 옆 '오늘 요약' 창(?view=panel)이 같이 쓰는 화면 */
const api = window.planner;
const VIEW = new URLSearchParams(location.search).get('view') === 'panel' ? 'panel' : 'widget';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const nowHM = () => { const n = new Date(); return `${pad(n.getHours())}:${pad(n.getMinutes())}`; };
const addMin = (hm, d) => { const [h, m] = hm.split(':').map(Number), t = Math.max(0, Math.min(1439, h * 60 + m + d)); return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`; };
const ITEM_LABELS = { classes: '오늘 시간표', today: '할 일·일정', meal: '급식', memo: '메모', alarms: '다음 알람' };
const LAYOUT_LABELS = { single: '단일', horizontal: '가로', vertical: '세로', quad: '4분할' };
document.body.dataset.view = VIEW;

let data = null, prefs = null, busy = false;

async function boot() {
  try {
    const b = await api.bootstrap();
    document.documentElement.dataset.mode = b.appearanceMode === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = b.setupProfile?.theme || 'blue';
  } catch {}
  prefs = (await api.viewGet()).prefs;
  if (VIEW === 'panel') await Panel.init(); else Widget.init();
  await load();
  setInterval(load, 60000);
  window.addEventListener('focus', load);
  api.onMiniRefresh(load);
  api.onMiniPrefs(p => { prefs = p; render(); });
  api.onLock(() => load());
  api.onBubble(b => { if (VIEW === 'widget') Widget.flash(b.text); });
}
async function load() {
  if (busy) return;
  busy = true;
  try { data = await api.miniSummary(); } catch (e) { data = { error: e.message || '불러오지 못했어요.' }; }
  busy = false;
  render();
}
function render() { if (VIEW === 'panel') Panel.render(); else Widget.render(); }
async function act(fn) { try { await fn(); } catch (e) { (VIEW === 'panel' ? Panel.flash : Widget.flash)(e.message || '처리하지 못했어요.'); } await load(); }

/* ---- 공통 조각 ---- */
const emptyHtml = t => `<p class="m-empty">${esc(t)}</p>`;
const sameText = (a, b) => String(a || '').replace(/\s+/g, '') === String(b || '').replace(/\s+/g, '');
const extraTitle = c => (c?.title && !sameText(c.group, c.title) ? String(c.title) : '');
function classesHtml(d, { compact = false } = {}) {
  if (!d.weekday) return emptyHtml('주말이에요. 수업이 없어요.');
  if (!d.classes.length) return emptyHtml('교시 시간을 설정하면 시간표가 나와요.');
  const hm = d.hm;
  const rows = compact ? d.classes.filter(r => r.classes.length || r.changed) : d.classes;
  if (!rows.length) return emptyHtml('오늘은 수업이 없어요.');
  return `<ul class="m-tt">${rows.map(r => {
    const now = r.startTime <= hm && hm < r.endTime, past = r.endTime <= hm;
    // 학급 칩과 제목이 같으면 칩만 그려요(같은 글자가 두 번 나오지 않게)
    const what = r.classes.length ? r.classes.map(c => `<span class="m-cls">${esc(c.group || c.title || '수업')}</span>${c.group && extraTitle(c) ? `<small>${esc(extraTitle(c))}</small>` : ''}`).join(' ') : `<span class="m-free">${r.changed ? '수업 없음' : '공강'}</span>`;
    const clash = r.clash && !compact ? `<span class="m-clash"><small>격주가 겹쳐요 · 오늘 수업은?</small>${r.clash.map(c => `<button type="button" data-tt-pick="${c.id}">${esc(c.label)}</button>`).join('')}</span>` : '';
    return `<li class="${now ? 'now' : ''} ${past ? 'past' : ''}"><b>${esc(r.label)}</b><time>${esc(r.startTime)}</time><span class="m-what">${what}${r.changed ? `<em class="m-chg" title="${esc(r.note || '변동 시간표')}">변동</em>` : ''}${clash}</span></li>`;
  }).join('')}</ul>`;
}
/* 할 일 칸에 "5교시 수업", "5교시 2-3 수업"처럼 쓰면: 수업 탭(오늘 수업)에 넣을지 먼저 물어봐요 */
let pendingClass = null;   // { data, text, err }
let qcDone = null;         // { msg, until } 넣은 뒤 잠깐 보여 주는 한 줄
const cleanErr = e => String(e?.message || e || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
function pendingHtml() {
  const p = pendingClass;
  if (!p) return qcDone && Date.now() < qcDone.until ? `<p class="m-qc-done">✅ ${esc(qcDone.msg)}</p>` : '';
  return `<div class="m-qc" role="group" aria-label="수업으로 넣을까요"><p class="m-qc-q">📚 <b>${esc(p.data.label)}</b><br>수업 탭에 추가할까요?</p>${p.err ? `<p class="m-qc-err">${esc(p.err)}</p>` : ''}<div class="m-qc-btns"><button type="button" class="m-qc-todo" data-qc-todo>할 일로 추가</button><button type="button" class="m-qc-yes" data-qc-yes>${p.err ? '다시 시도' : '수업 탭에 추가'}</button></div></div>`;
}
function todayHtml(d) {
  const tasks = d.tasks.map(t => `<li class="${t.done ? 'done' : ''}"><label><input type="checkbox" data-task="${t.id}" ${t.done ? 'checked' : ''}><span>${esc(t.title)}</span></label>${t.time ? `<time>${esc(t.time)}</time>` : ''}${t.due < d.date && !t.done ? '<em class="m-late">밀림</em>' : ''}</li>`).join('');
  const sched = d.schedule.map(s => `<li class="m-sched"><span class="m-dot ${s.source ? 'src-' + esc(s.source) : ''}"></span><span>${esc(s.title)}</span><time>${esc(s.time || '종일')}</time></li>`).join('');
  const allDone = d.tasks.length && d.tasks.every(t => t.done) ? '<p class="p-alldone">✅ 오늘 할 일을 다 했어요!</p>' : '';
  return `${tasks || sched ? `<ul class="m-list">${sched}${tasks}</ul>` : emptyHtml('오늘 할 일과 일정이 없어요.')}${allDone}<form class="m-add" data-add="task"><input name="t" placeholder="할 일 추가" autocomplete="off" maxlength="120"><button aria-label="추가">＋</button></form>${pendingHtml()}`;
}
function mealHtml(d) {
  if (!d.meal.length) return emptyHtml('급식 정보가 없어요. 설정에서 학교를 고르면 자동으로 받아와요.');
  return d.meal.map(m => `<div class="m-meal">${d.meal.length > 1 ? `<h4>${esc(m.type)}</h4>` : ''}<p>${m.dishes.map(esc).join('<span class="m-sep">·</span>')}</p>${m.cal ? `<small>${esc(m.cal)}</small>` : ''}</div>`).join('');
}
function memoHtml(d) {
  return `${d.memos.length ? `<ul class="m-memos">${d.memos.map(m => `<li class="c-${esc(m.color)}">${esc(m.body)}</li>`).join('')}</ul>` : emptyHtml('메모가 없어요.')}<form class="m-add" data-add="memo"><input name="t" placeholder="메모 남기기" autocomplete="off" maxlength="500"><button aria-label="추가">＋</button></form>`;
}
function alarmsHtml(d) {
  return d.alarms.length ? `<ul class="m-list">${d.alarms.map(a => `<li><span>🔔 ${esc(a.title)}</span><time>${esc(a.time)}</time></li>`).join('')}</ul>` : emptyHtml('오늘 남은 알람이 없어요.');
}
const ITEM_HTML = { classes: classesHtml, today: todayHtml, meal: mealHtml, memo: memoHtml, alarms: alarmsHtml };
function wireItems(root) {
  root.querySelectorAll('[data-task]').forEach(x => x.onchange = () => act(() => api.toggleTask(Number(x.dataset.task))));
  root.querySelectorAll('[data-tt-pick]').forEach(b => b.onclick = () => act(() => api.timetablePickWeek(Number(b.dataset.ttPick), data.date)));
  root.querySelectorAll('form[data-add]').forEach(f => f.onsubmit = e => {
    e.preventDefault();
    const v = f.t.value.trim(); if (!v) return;
    f.t.value = '';
    if (f.dataset.add === 'memo') return act(() => api.saveMemo(v));
    act(async () => {
      qcDone = null;
      let qc = null; try { qc = await api.quickClassParse(v); } catch {}
      if (qc) { pendingClass = { data: qc, text: v, err: '' }; return; }   // 수업이면 먼저 물어봐요(할 일로는 아직 안 넣어요)
      pendingClass = null;
      return api.saveTask({ title: v, dueDate: data.date, priority: 0 });
    });
  });
  root.querySelectorAll('[data-qc-yes]').forEach(b => b.onclick = () => { const p = pendingClass; if (!p) return; b.disabled = true;
    let msg = '';
    act(async () => {
      try { const r = await api.quickClassAdd(p.data); pendingClass = null; msg = `${r.periods.join('·')} 수업을 ${r.date === data.date ? '오늘 수업에' : '수업 탭에'} 넣었어요.`; }
      catch (e) { p.err = cleanErr(e) || '추가하지 못했어요.'; }
      if (msg) { qcDone = { msg, until: Date.now() + 8000 }; setTimeout(() => { qcDone = null; render(); }, 8100); }
    }); });
  root.querySelectorAll('[data-qc-todo]').forEach(b => b.onclick = () => { const p = pendingClass; if (!p) return; pendingClass = null; b.disabled = true;
    act(() => api.saveTask({ title: p.text, dueDate: data.date, priority: 0 })); });
}
const lockedHtml = () => `<div class="m-locked"><span>🔒</span><p>잠겨 있어요.</p><button type="button" data-open-app>앱에서 PIN 입력</button></div>`;

/* ---- 위젯 창 ---- */
const Widget = {
  tab: 0, settingsOpen: false,
  init() {
    document.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.openApp !== undefined) api.viewMode('full');
      if (b.dataset.toIcon !== undefined) api.viewMode('icon');
      if (b.dataset.close !== undefined) window.close();
      if (b.dataset.settings !== undefined) { this.settingsOpen = !this.settingsOpen; this.render(); }
      if (b.dataset.tab !== undefined) { this.tab = Number(b.dataset.tab); this.render(); }
      if (b.dataset.layout) this.save({ layout: b.dataset.layout });
    });
    setInterval(() => { const c = $('#wClock'); if (c) c.textContent = nowHM(); }, 5000);
  },
  async save(patch) { const r = await api.viewSet({ widget: patch }); prefs = r.prefs; this.render(); },
  flash(text) {
    let t = $('#wFlash'); if (!t) { t = document.createElement('div'); t.id = 'wFlash'; document.body.append(t); }
    t.textContent = text; t.classList.add('show'); clearTimeout(t._x); t._x = setTimeout(() => t.classList.remove('show'), 8000);
    t.onclick = () => t.classList.remove('show');
  },
  render() {
    if (!prefs) return;
    const w = prefs.widget, d = data;
    let body;
    if (!d) body = emptyHtml('불러오는 중…');
    else if (d.error) body = emptyHtml(d.error);
    else if (d.locked) body = lockedHtml();
    else if (w.layout === 'single') {
      const items = w.items, i = Math.min(this.tab, items.length - 1);
      body = `${items.length > 1 ? `<nav class="w-tabs">${items.map((k, n) => `<button type="button" data-tab="${n}" class="${n === i ? 'on' : ''}">${ITEM_LABELS[k]}</button>`).join('')}</nav>` : ''}<section class="w-item">${ITEM_HTML[items[i]](d)}</section>`;
    } else {
      body = w.items.map(k => `<section class="w-item"><h3>${ITEM_LABELS[k]}</h3>${ITEM_HTML[k](d)}</section>`).join('');
    }
    const settings = this.settingsOpen ? `<div class="w-settings">
      <div class="w-row"><span>배치</span><div class="w-seg">${Object.entries(LAYOUT_LABELS).map(([k, l]) => `<button type="button" data-layout="${k}" class="${w.layout === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="w-row w-items"><span>보일 내용 <small>(최대 4개)</small></span><div>${Object.entries(ITEM_LABELS).map(([k, l]) => `<label><input type="checkbox" data-item="${k}" ${w.items.includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div></div>
      <div class="w-row"><span>투명도</span><input type="range" id="wOpacity" min="40" max="100" step="5" value="${Math.round(w.opacity * 100)}" aria-label="위젯 투명도"><b>${Math.round(w.opacity * 100)}%</b></div>
      <div class="w-row"><label><input type="checkbox" id="wTop" ${w.top ? 'checked' : ''}> 항상 위에 표시</label></div>
    </div>` : '';
    $('#root').innerHTML = `<div class="w-shell">
      <header class="w-bar"><span class="w-drag" title="끌어서 옮기기"><strong>${esc(d?.bookName || '교무수첩')}</strong><span id="wClock" class="w-clock">${nowHM()}</span></span>
        <span class="w-btns"><button type="button" data-settings title="위젯 설정" aria-label="위젯 설정" class="${this.settingsOpen ? 'on' : ''}">⚙</button><button type="button" data-to-icon title="아이콘으로 접기" aria-label="아이콘으로 접기">◉</button><button type="button" data-open-app title="교무수첩 열기" aria-label="교무수첩 열기">⤢</button><button type="button" data-close title="위젯 닫기 (트레이에서 다시 열 수 있어요)" aria-label="위젯 닫기">×</button></span></header>
      ${settings}
      <main class="w-body layout-${w.layout} n-${w.items.length}">${body}</main></div>`;
    wireItems($('#root'));
    document.querySelectorAll('[data-item]').forEach(c => c.onchange = () => {
      const items = [...document.querySelectorAll('[data-item]')].filter(x => x.checked).map(x => x.dataset.item);
      if (!items.length || items.length > 4) { c.checked = !c.checked; this.flash(items.length ? '4개까지 고를 수 있어요.' : '하나는 골라 주세요.'); return; }
      this.save({ items });
    });
    const op = $('#wOpacity'); if (op) { op.oninput = () => { op.nextElementSibling.textContent = op.value + '%'; }; op.onchange = () => this.save({ opacity: Number(op.value) / 100 }); }
    const top = $('#wTop'); if (top) top.onchange = () => this.save({ top: top.checked });
  }
};

/* ---- 캐릭터 창: 바탕화면 캐릭터 옆에 뜨는 작은 창 하나 ----
   · 브리핑: 내용 + [확인] — 확인을 눌러야 닫히고, 누르면 본 것으로 기록돼요
   · 물어보기: 입력칸에 "교무실 번호", "김민지 선생님" 처럼 치면 내선번호부에서 찾아요(인터넷 없이)
   · 오늘 요약: 수업 · 남은 할 일(눌러서 완료, 한 줄 입력으로 추가) · 일정 · 급식 */
const Panel = {
  st: { mode: 'home', brief: null, left: 0, name: '교무수첩', seen: [] }, ext: null, answer: null, q: '',
  async init() {
    document.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.openApp !== undefined) { api.panelClose(); api.viewMode('full'); }
      if (b.dataset.toWidget !== undefined) { api.panelClose(); api.viewMode('widget'); }
      if (b.dataset.close !== undefined) api.panelClose();
      if (b.dataset.briefOk !== undefined) this.confirm(b);
      if (b.dataset.briefYes !== undefined) this.confirm(b, true);
      if (b.dataset.qcAdd !== undefined) this.addClass(b);
      if (b.dataset.extImport !== undefined) this.importExt();
      if (b.dataset.extClear !== undefined) this.clearExt();
      if (b.dataset.extTemplate !== undefined) this.saveTemplate();
      if (b.dataset.copy) { navigator.clipboard?.writeText(b.dataset.copy).then(() => this.flash(`${b.dataset.copy} 복사했어요.`), () => {}); }
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.st.mode !== 'brief') api.panelClose();
      if (e.key === 'Enter' && this.st.mode === 'brief' && !(e.target.tagName === 'INPUT') && !this.st.brief?.action) { const b = $('[data-brief-ok]'); if (b) this.confirm(b); }
    });
    api.onPanelState(st => { const was = this.st.mode; this.st = st; if (st.mode === 'home' && was === 'brief') { this.answer = null; } this.render(true); });
    try { this.st = await api.panelState(); } catch {}
    try { this.ext = await api.extInfo(); } catch {}
  },
  // 안내 한 줄: 창을 다시 그려도 6초 동안은 남아 있어요
  flash(text) { this.note = { text, until: Date.now() + 6000 }; const n = $('#pNote'); if (n) { n.textContent = text; n.hidden = false; } clearTimeout(this._noteT); this._noteT = setTimeout(() => { this.note = null; const m = $('#pNote'); if (m) m.hidden = true; }, 6000); },
  async confirm(btn, yes = false) {
    btn.disabled = true;
    const b = this.st.brief;
    if (yes && b?.action?.type === 'quickclass') {
      try { const r = await api.quickClassAdd(b.action.data); this.briefErr = ''; this.lastAdded = `${r.periods.join('·')} 수업을 넣었어요.`; }
      catch (e) { this.briefErr = (e.message || '추가하지 못했어요.').replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); btn.disabled = false; return this.render(true); }
    }
    if (yes && b?.action?.type === 'lostcard') { try { await api.lostOpen(); } catch {} }
    this.briefErr = '';
    try { this.st = await api.briefDone(b?.key); } catch {}
    this.render(true);
    if (this.lastAdded && this.st.mode !== 'brief') { this.flash(this.lastAdded); this.lastAdded = ''; }
  },
  async addClass(btn) {
    const data = this.answer?.local?.data; if (!data) return;
    btn.disabled = true;
    try { const r = await api.quickClassAdd(data); this.answer = { local: { kind: 'answer', title: '수업 탭에 넣었어요 ✅', lines: [`📚 ${data.label}`, '그날 시간표와 브리핑, 수업 5분 전 알림에 나와요.'] } }; this.q = ''; }
    catch (e) { this.answer = { local: { kind: 'answer', title: '추가하지 못했어요', lines: [(e.message || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '')] } }; }
    this.render(true);
  },
  async importExt() {
    await api.panelHold(true);
    try { const r = await api.extImport(); if (!r.canceled) { this.ext = r; this.flash(`${r.file}에서 번호 ${r.count}개를 불러왔어요.`); if (this.q) await this.ask(this.q); } }
    catch (e) { this.flash(e.message || '불러오지 못했어요.'); }
    finally { await api.panelHold(false); this.render(true); }
  },
  async saveTemplate() {
    await api.panelHold(true);
    try { const r = await api.extTemplate(); if (!r.canceled) this.flash(`${r.file}로 저장했어요. 이름과 내선번호를 채운 뒤 "파일 불러오기"로 넣어 주세요.`); }
    catch (e) { this.flash(cleanErr(e) || '양식을 저장하지 못했어요.'); }
    finally { await api.panelHold(false); this.render(true); }
  },
  async clearExt() { this.ext = await api.extClear(); this.answer = null; this.flash('내선번호부를 지웠어요.'); this.render(true); },
  async ask(q) {
    this.q = q;
    if (!q.trim()) { this.answer = null; return this.render(true); }
    // 급식·다음 수업·이번 주 일정·연수·마감, "3교시 수업 1-1" 같은 수업 추가는 먼저 알아듣고, 아니면 내선번호를 찾아요
    let local = null; try { local = await api.askLocal(q); } catch {}
    if (this.q !== q) return;
    if (local) { this.answer = { local }; return this.render(true); }
    try { this.answer = await api.extLookup(q); } catch (e) { this.answer = { error: e.message }; }
    this.render(true);
  },
  briefHtml() {
    const b = this.st.brief; if (!b) return emptyHtml('브리핑이 없어요.');
    const icon = b.kind === 'alarm' ? '🔔' : b.kind === 'break' ? '☕' : '📣';
    return `<div class="p-panel p-brief"><header><strong>${icon} ${esc(this.st.name)}의 브리핑</strong>${this.st.left ? `<small class="p-left">${this.st.left}개 더 있어요</small>` : ''}</header>
      <h3 class="p-btitle">${esc(b.title)}</h3><div class="p-lines">${b.lines.map(l => `<p>${esc(l)}</p>`).join('')}</div>
      ${this.briefErr ? `<p class="p-berr">${esc(this.briefErr)}</p>` : ''}${b.action ? `<footer class="p-bfoot p-bask"><button type="button" class="p-no" data-brief-ok>${esc(b.action.no || '아니요')}</button><button type="button" class="p-ok" data-brief-yes autofocus>${esc(b.action.yes || '예')}</button></footer>` : `<footer class="p-bfoot"><small>확인을 누르면 본 것으로 기록돼요</small><button type="button" class="p-ok" data-brief-ok autofocus>확인</button></footer>`}</div>`;
  },
  answerHtml() {
    const a = this.answer; if (!a) return '';
    if (a.local) { const l = a.local; return `<div class="p-answer p-local"><h4 class="p-ltitle">${esc(l.title)}</h4>${l.lines.map(x => `<p>${esc(x)}</p>`).join('')}${l.kind === 'quickclass' ? '<button type="button" class="p-ok" data-qc-add>수업 탭에 추가</button>' : ''}</div>`; }
    if (a.error) return `<div class="p-answer">${emptyHtml(a.error)}</div>`;
    if (!a.count) return `<div class="p-answer"><p class="m-empty">아직 내선번호 파일을 안 불러왔어요. 이름·부서·내선번호 칸이 있는 엑셀이나 CSV를 넣어 주세요.</p><button type="button" class="p-mini" data-ext-import>📒 파일 불러오기</button> <button type="button" class="p-mini" data-ext-template>📄 양식 받기</button></div>`;
    if (!a.terms.length) return `<div class="p-answer"><p class="m-empty">누구 번호를 찾을까요? 이름이나 부서를 쳐 주세요.</p></div>`;
    if (!a.matches.length) return `<div class="p-answer"><p class="m-empty">"${esc(a.terms.map(x => x[0]).join(' '))}"에 맞는 번호를 못 찾았어요. 이름이나 부서 한 단어로 다시 쳐 보세요.</p></div>`;
    return `<div class="p-answer"><ul class="p-ext">${a.matches.map(m => `<li><span><b>${esc(m.name || m.dept)}</b>${m.name && m.dept ? `<small>${esc(m.dept)}</small>` : ''}</span><button type="button" class="p-num" data-copy="${esc(m.ext)}" title="눌러서 복사">☎ ${esc(m.ext)}</button></li>`).join('')}</ul>${a.total > a.matches.length ? `<small class="p-more">${a.total - a.matches.length}개 더 있어요. 조금 더 자세히 쳐 보세요.</small>` : ''}</div>`;
  },
  tasksHtml(d) {
    const open = d.tasks.filter(t => !t.done), shown = open.slice(0, 5);
    const list = open.length ? `<ul class="m-list p-tasks">${shown.map(t => `<li><label><input type="checkbox" data-task="${t.id}"><span>${esc(t.title)}</span></label>${t.time ? `<time>${esc(t.time)}</time>` : ''}${t.due < d.date ? '<em class="m-late">밀림</em>' : ''}</li>`).join('')}</ul>${open.length > shown.length ? `<small class="p-more">${open.length - shown.length}개 더 있어요</small>` : ''}` : '<p class="p-alldone">✅ 오늘 할 일을 다 했어요!</p>';
    return `${list}<form class="m-add" data-add="task"><input name="t" placeholder="할 일 추가 (Enter) · 예: 5교시 2-3 수업" autocomplete="off" maxlength="120"><button aria-label="추가">＋</button></form>${pendingHtml()}`;
  },
  render(force) {
    if (this.st.mode === 'brief') {
      $('#root').innerHTML = this.briefHtml();
      const el = $('.p-panel');
      setTimeout(() => api.panelSize({ w: 340, h: Math.ceil(el.scrollHeight) + 12 }), 0);   // 숨은 창에서는 requestAnimationFrame이 멈춰서 창이 안 떴어요
      ($('[data-brief-yes]') || $('[data-brief-ok]'))?.focus({ preventScroll: true });
      return;
    }
    const d = data;
    // 글을 쓰는 중이면 다시 그리지 않아요(쓰던 글이 지워지지 않게). 질문 답을 보여 줄 때(force)는 다시 그려요.
    const a = document.activeElement; if (!force && a && a.tagName === 'INPUT' && a.value) return;
    let body;
    if (!d) body = emptyHtml('불러오는 중…');
    else if (d.error) body = emptyHtml(d.error);
    else if (d.locked) body = lockedHtml();
    else {
      const lunch = d.meal.find(m => /중식/.test(m.type)) || d.meal[0];
      body = `${d.weekday ? `<section><h4>오늘 수업</h4>${classesHtml(d, { compact: true })}</section>` : ''}<section><h4>오늘 할 일</h4>${this.tasksHtml(d)}</section>${d.schedule.length ? `<section><h4>일정</h4><ul class="m-list">${d.schedule.map(s => `<li class="m-sched"><span class="m-dot ${s.source ? 'src-' + esc(s.source) : ''}"></span><span>${esc(s.title)}</span><time>${esc(s.time || '종일')}</time></li>`).join('')}</ul></section>` : ''}${lunch ? `<section><h4>급식</h4>${mealHtml(d)}</section>` : ''}`;
    }
    const title = d?.date ? `${Number(d.date.slice(5, 7))}월 ${Number(d.date.slice(8, 10))}일 오늘` : '오늘';
    const seen = (this.st.seen || []).slice(-4);
    const ext = this.ext || { count: 0 };
    const focused = a && a.name === 'q';
    $('#root').innerHTML = `<div class="p-panel"><header><strong>${esc(this.st.name)} · ${title}</strong><span><button type="button" data-to-widget title="위젯으로 보기" aria-label="위젯으로 보기">▦</button><button type="button" data-open-app title="교무수첩 열기" aria-label="교무수첩 열기">⤢</button><button type="button" data-close title="닫기 (Esc)" aria-label="닫기">×</button></span></header>
      <form class="p-ask" data-ask><input name="q" value="${esc(this.q)}" placeholder="물어보기: 교무실 번호, 급식, 다음 수업, 연수…" autocomplete="off" maxlength="80"><button aria-label="찾기">🔍</button></form>
      ${this.answerHtml()}<p id="pNote" class="m-empty" ${this.note && Date.now() < this.note.until ? '' : 'hidden'}>${esc(this.note && Date.now() < this.note.until ? this.note.text : '')}</p>${body}
      <footer class="p-foot">${seen.length ? `<small title="오늘 확인한 브리핑">✔ 브리핑 확인: ${seen.map(x => `${esc(x.title)} ${esc(x.at)}`).join(' · ')}</small>` : ''}<small>📒 내선번호 ${ext.count ? `${ext.count}개${ext.file ? ` (${esc(ext.file)})` : ''}` : '없음'} <button type="button" class="p-link" data-ext-import>${ext.count ? '다시 불러오기' : '파일 불러오기'}</button> <button type="button" class="p-link" data-ext-template>양식 받기</button>${ext.count ? ' <button type="button" class="p-link" data-ext-clear>지우기</button>' : ''}</small></footer></div>`;
    wireItems($('#root'));
    const f = $('form[data-ask]'), qi = f.querySelector('input[name="q"]');
    f.onsubmit = e => { e.preventDefault(); this.ask(qi.value); };
    let t; qi.oninput = () => { clearTimeout(t); t = setTimeout(() => { if (qi.value.trim().length >= 2) this.ask(qi.value); }, 350); };
    const el = $('.p-panel');
    setTimeout(() => api.panelSize({ w: 340, h: Math.ceil(el.scrollHeight) + 12 }), 0);   // 숨은 창에서는 requestAnimationFrame이 멈춰서 창이 안 떴어요
    // 쓰던 칸에 그대로 이어서 쓸 수 있게 포커스를 돌려줘요(처음 열 때는 물어보기 칸)
    const back = a && a.name === 't' && a.closest('form[data-add]') ? $('#root form[data-add="task"] input') : $('#root input[name="q"]');
    if (back) { back.focus({ preventScroll: true }); if (focused || this.q) back.setSelectionRange(back.value.length, back.value.length); }
  }
};

boot();
