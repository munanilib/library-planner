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
  if (VIEW === 'panel') Panel.init(); else Widget.init();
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
function classesHtml(d, { compact = false } = {}) {
  if (!d.weekday) return emptyHtml('주말이에요. 수업이 없어요.');
  if (!d.classes.length) return emptyHtml('교시 시간을 설정하면 시간표가 나와요.');
  const hm = d.hm;
  const rows = compact ? d.classes.filter(r => r.classes.length || r.changed) : d.classes;
  if (!rows.length) return emptyHtml('오늘은 수업이 없어요.');
  return `<ul class="m-tt">${rows.map(r => {
    const now = r.startTime <= hm && hm < r.endTime, past = r.endTime <= hm;
    const what = r.classes.length ? r.classes.map(c => `<span class="m-cls">${esc(c.group || '수업')}</span>${c.title ? `<small>${esc(c.title)}</small>` : ''}`).join(' ') : `<span class="m-free">${r.changed ? '수업 없음' : '공강'}</span>`;
    return `<li class="${now ? 'now' : ''} ${past ? 'past' : ''}"><b>${esc(r.label)}</b><time>${esc(r.startTime)}</time><span class="m-what">${what}${r.changed ? `<em class="m-chg" title="${esc(r.note || '변동 시간표')}">변동</em>` : ''}</span></li>`;
  }).join('')}</ul>`;
}
function todayHtml(d) {
  const tasks = d.tasks.map(t => `<li class="${t.done ? 'done' : ''}"><label><input type="checkbox" data-task="${t.id}" ${t.done ? 'checked' : ''}><span>${esc(t.title)}</span></label>${t.time ? `<time>${esc(t.time)}</time>` : ''}${t.due < d.date && !t.done ? '<em class="m-late">밀림</em>' : ''}</li>`).join('');
  const sched = d.schedule.map(s => `<li class="m-sched"><span class="m-dot ${s.source ? 'src-' + esc(s.source) : ''}"></span><span>${esc(s.title)}</span><time>${esc(s.time || '종일')}</time></li>`).join('');
  return `${tasks || sched ? `<ul class="m-list">${sched}${tasks}</ul>` : emptyHtml('오늘 할 일과 일정이 없어요.')}<form class="m-add" data-add="task"><input name="t" placeholder="할 일 추가" autocomplete="off" maxlength="120"><button aria-label="추가">＋</button></form>`;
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
  root.querySelectorAll('form[data-add]').forEach(f => f.onsubmit = e => {
    e.preventDefault();
    const v = f.t.value.trim(); if (!v) return;
    f.t.value = '';
    act(() => f.dataset.add === 'memo' ? api.saveMemo(v) : api.saveTask({ title: v, dueDate: data.date, priority: 0 }));
  });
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

/* ---- 오늘 요약 창: 바탕화면 캐릭터 옆에 떠요 (캐릭터 메뉴·말풍선에서 열기) ---- */
const Panel = {
  init() {
    document.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.openApp !== undefined) { api.panelClose(); api.viewMode('full'); }
      if (b.dataset.toWidget !== undefined) { api.panelClose(); api.viewMode('widget'); }
      if (b.dataset.close !== undefined) api.panelClose();
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') api.panelClose(); });
  },
  flash(text) { const n = $('#pNote'); if (n) { n.textContent = text; n.hidden = false; } },
  render() {
    const d = data;
    // 글을 쓰는 중이면 다시 그리지 않아요(쓰던 글이 지워지지 않게).
    const a = document.activeElement; if (a && a.tagName === 'INPUT' && a.value) return;
    let body;
    if (!d) body = emptyHtml('불러오는 중…');
    else if (d.error) body = emptyHtml(d.error);
    else if (d.locked) body = lockedHtml();
    else {
      const lunch = d.meal.find(m => /중식/.test(m.type)) || d.meal[0];
      body = `${d.weekday ? `<section><h4>오늘 수업</h4>${classesHtml(d, { compact: true })}</section>` : ''}<section><h4>할 일·일정</h4>${todayHtml(d)}</section>${lunch ? `<section><h4>급식</h4>${mealHtml(d)}</section>` : ''}`;
    }
    const title = d?.date ? `${Number(d.date.slice(5, 7))}월 ${Number(d.date.slice(8, 10))}일 오늘` : '오늘';
    $('#root').innerHTML = `<div class="p-panel"><header><strong>${title}</strong><span><button type="button" data-to-widget title="위젯으로 보기" aria-label="위젯으로 보기">▦</button><button type="button" data-open-app title="교무수첩 열기" aria-label="교무수첩 열기">⤢</button><button type="button" data-close title="닫기 (Esc)" aria-label="닫기">×</button></span></header><p id="pNote" class="m-empty" hidden></p>${body}</div>`;
    wireItems($('#root'));
    const el = $('.p-panel');
    requestAnimationFrame(() => api.panelSize({ w: 320, h: Math.ceil(el.scrollHeight) + 12 }));
    $('#root input')?.focus({ preventScroll: true });
  }
};

boot();
