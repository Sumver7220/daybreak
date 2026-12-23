// 上班晨報 dashboard 前端（規格：docs/specs/dashboard.md）
'use strict';

const $ = (sel) => document.querySelector(sel);
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
let data = null;
let peekDaily = false; // V-04：只在前端暫時切回早上模式

/** 建立元素；字串一律當文字，不當 HTML（外部資料防注入） */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

/** 台北時間 */
function taipei(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hhmm: `${p.hour}:${p.minute}`, minutes: +p.hour * 60 + +p.minute };
}
const toMin = (hhmm) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5);
const fmtHHMM = (iso) => taipei(new Date(iso)).hhmm;
const weekdayOf = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();

async function api(method, path, body) {
  const res = await fetch(path, {
    method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}

// ---------- 模式（V-01～V-04） ----------
function isAfter() {
  if (!data || peekDaily) return false;
  return data.dailyDone || taipei().minutes >= toMin(data.settings.autoSwitchTime);
}
function applyMode() {
  document.body.classList.toggle('after', isAfter());
  renderTodos();
}

// ---------- R-03：抓不到時的標示 ----------
function staleNote(key, status) {
  const el = document.querySelector(`[data-stale="${key}"]`);
  if (!el) return;
  const show = !status.ok && status.updatedAt;
  el.hidden = !show;
  el.textContent = show ? `抓不到，顯示 ${fmtHHMM(status.updatedAt)} 的資料` : '';
}
/** 從沒成功過：顯示原因 */
const neverOk = (status) => !status.ok && !status.updatedAt;
const errorLine = (status) => h('div', { class: 'error' }, status.error || '抓不到');

// ---------- 頁首 H、W ----------
function renderHeader() {
  const [, m, d] = data.today.split('-').map(Number);
  $('#date').textContent = `${m} 月 ${d} 日 星期${WEEK[weekdayOf(data.today)]}`;
  const t = data.timeline;
  const phase = $('#phase');
  phase.replaceChildren();
  if (t.ended) {
    phase.append(h('div', { class: 'ended' }, '時程已結束，請更新 config.json'));
    return;
  }
  const total = t.devDays + t.qaDays + t.bufferDays;
  const doneWidth = Math.min(100, Math.max(0, (t.todayRatio * total / t.devDays) * 100));
  const pct = (r) => `${(r * 100).toFixed(3)}%`;
  const track = h('div', { class: 'track', style: `grid-template-columns:${t.devDays}fr ${t.qaDays}fr ${t.bufferDays}fr` },
    h('div', { class: 'seg dev' }, h('i', { class: 'done', style: `width:${doneWidth}%` })),
    h('div', { class: 'seg qa' }),
    h('div', { class: 'seg buf' }),
    h('i', { class: 'now', style: `left:${pct(t.todayRatio)}` }));
  const marks = h('div', { class: 'marks' }, t.marks.map((mk) => {
    if (mk.isToday) return h('span', { class: 'today', style: `left:${pct(mk.ratio)}` }, mk.label);
    if (mk.ratio >= 1) return h('span', { class: 'end', style: 'right:0' }, mk.label);
    return h('span', { style: `left:${pct(mk.ratio)}` }, mk.label);
  }));
  phase.append(h('div', { class: 'top' }, h('span', {}, t.caption), h('strong', {}, t.status)), track, marks);
}

const ICONS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-2.93 1.41-1.41M17.66 6.34l1.41-1.41M2 12h2m16 0h2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41"/>',
  partly: '<path d="M12 2v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="M20 12h2"/><path d="m19.07 4.93-1.41 1.41"/><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  rain: '<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M16 14v6"/><path d="M8 14v6"/><path d="M12 16v6"/>',
  storm: '<path d="M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973"/><path d="m13 12-3 5h4l-3 5"/>',
  fog: '<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M16 17H7"/><path d="M17 21H9"/>',
};
function weatherText(code) {
  if (code === 0) return ['晴', 'sun'];
  if (code === 1) return ['晴時多雲', 'partly'];
  if (code === 2) return ['多雲', 'partly'];
  if (code === 3) return ['陰', 'cloud'];
  if (code === 45 || code === 48) return ['霧', 'fog'];
  if (code >= 51 && code <= 57) return ['毛毛雨', 'rain'];
  if (code >= 61 && code <= 67) return ['雨', 'rain'];
  if (code >= 80 && code <= 82) return ['陣雨', 'rain'];
  if (code >= 71 && code <= 77) return ['雪', 'cloud'];
  if (code >= 95) return ['雷雨', 'storm'];
  return ['', 'cloud'];
}

/** W-02：定位，5 秒逾時或拒絕用預設地點 */
function locate(fallback) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(fallback);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude, label: fallback.label }),
      () => resolve(fallback),
      { timeout: 5000, maximumAge: 3600000 });
  });
}

async function loadWeather() {
  if (!data) return;
  const el = $('#weather');
  try {
    const loc = await locate(data.settings.weatherFallback);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat.toFixed(3)}&longitude=${loc.lon.toFixed(3)}`
      + '&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max'
      + '&timezone=Asia%2FTaipei&forecast_days=1';
    const w = await (await fetch(url, { signal: AbortSignal.timeout(8000) })).json();
    const [desc, icon] = weatherText(w.current.weather_code);
    const r = Math.round;
    el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[icon]}</svg>`;
    el.append(`${r(w.current.temperature_2m)}° ${desc}　${r(w.daily.temperature_2m_min[0])}–${r(w.daily.temperature_2m_max[0])}°　降雨 ${w.daily.precipitation_probability_max[0] ?? 0}%　${loc.label}`);
    el.hidden = false;
    el.dataset.ok = '1';
  } catch {
    // W-04：從沒成功過才整段隱藏；之前抓到過就保留舊的（W-05）
    if (!el.dataset.ok) el.hidden = true;
  }
}

// ---------- D daily ----------
function renderCountdown() {
  if (!data) return;
  const left = toMin(data.settings.dailyTime) - taipei().minutes;
  $('#soon').textContent = left > 0 ? `${data.settings.dailyTime.replace(/^0/, '')} 開始，還有 ${left} 分鐘` : '進行中';
}

function renderDaily() {
  const d = data.daily;
  staleNote('daily', d.status);
  const body = $('#daily-body');
  body.replaceChildren();
  if (neverOk(d.status) && d.yesterday.length === 0) return body.append(errorLine(d.status));
  const list = (items) => h('ul', {}, items.map((i) => h('li', {}, i.text, h('small', {}, i.tag))));
  if (!d.yesterdayDate) {
    body.append(h('div', { class: 'block' }, h('h3', {}, '昨天'),
      h('div', { class: 'empty' }, d.status.ok ? '最近兩週沒有工作紀錄' : '還沒有整理，8:30 會自動整理')));
    return;
  }
  body.append(h('div', { class: 'block' }, h('h3', {}, d.yesterdayLabel), list(d.yesterday)));
  if (d.today.length) body.append(h('div', { class: 'block' }, h('h3', {}, '今天'), list(d.today)));
}

// ---------- T 待辦 ----------
function renderTodos() {
  if (!data) return;
  const after = document.body.classList.contains('after');
  const box = $('#todo-list');
  box.replaceChildren();
  for (const t of data.todos) {
    const cb = h('input', { type: 'checkbox', checked: t.done, onchange: () => toggleTodo(t.id, cb.checked) });
    box.append(h('div', { class: `row${t.fromPlan ? ' plan' : ''}` },
      h('label', { class: t.done ? 'done' : '' }, cb, h('span', {}, t.text, t.fromPlan ? h('i', { class: 'from' }, '今天預計') : null)),
      h('button', { class: 'del', title: '刪除', 'aria-label': `刪除「${t.text}」`, onclick: () => removeTodo(t.id) }, '×')));
  }
  const visible = data.todos.filter((t) => after || !t.fromPlan);
  $('#todo-count').textContent = `${visible.filter((t) => !t.done).length} 件`;
  $('#todo-hint').hidden = after || data.daily.today.length === 0;
  if (visible.length === 0) box.append(h('div', { class: 'empty' }, '沒有待辦'));
}

async function toggleTodo(id, done) {
  try { data.todos = await api('PATCH', `/api/todos/${id}`, { done }); } catch { /* 以伺服器狀態為準 */ }
  renderTodos();
}
async function removeTodo(id) {
  try { data.todos = await api('DELETE', `/api/todos/${id}`); } catch { /* 已不存在 */ }
  renderTodos();
}

// ---------- L 午餐 ----------
let lunchPick = null; // L-01：前端選的日期；重新載入回到預設
const CATS = ['副食', '主菜', '副菜', '青菜', '湯品', '甜湯', '水果', '其他'];
const mdOf = (date) => `${+date.slice(5, 7)}/${+date.slice(8, 10)}`;

function renderLunch() {
  const l = data.lunch;
  staleNote('lunch', l.status);
  const tabs = $('#lunch-tabs');
  const body = $('#lunch-body');
  tabs.replaceChildren();
  body.replaceChildren();
  $('#lunch-all').hidden = l.days.length === 0;
  if (neverOk(l.status)) return body.append(errorLine(l.status));
  if (l.days.length === 0) return body.append(h('div', { class: 'empty' }, '沒有菜單'));
  if (!l.days.some((d) => d.date === lunchPick)) lunchPick = (l.days.find((d) => d.isToday) ?? l.days[0]).date;
  tabs.append(...l.days.map((d) => h('button', {
    role: 'tab', class: d.isToday ? 'today' : '', 'aria-selected': String(d.date === lunchPick),
    title: `${mdOf(d.date)}（${d.weekday}）${d.isToday ? '今天' : ''}`,
    onclick: () => { lunchPick = d.date; renderLunch(); },
  }, d.weekday)));
  // L-08：五天疊在同一格、只顯示選到的那天，卡片高度固定為一週最高那天，切換不跳動
  body.append(h('div', { class: 'stack' }, l.days.map((d) => h('div', { class: 'day', 'aria-hidden': String(d.date !== lunchPick) },
    d.rows.length === 0
      ? h('div', { class: 'empty' }, '這天沒有菜單')
      : h('dl', {}, d.rows.flatMap((r) => [h('dt', {}, r.category), h('dd', { class: r.main ? 'main' : '' }, r.dishes.join('、'))]))))));
}

/** L-06：整週表格，列＝類別、欄＝週一到週五 */
function openLunchDialog() {
  const days = data.lunch.days;
  const dish = (d, c) => d.rows.find((r) => r.category === c)?.dishes ?? [];
  const all = new Set(days.flatMap((d) => d.rows.map((r) => r.category)));
  const cats = [...CATS.filter((c) => all.has(c)), ...[...all].filter((c) => !CATS.includes(c))];
  $('#lunch-dlg-sub').textContent = `${mdOf(days[0].date)}–${mdOf(days.at(-1).date)}`;
  $('#lunch-dlg-body').replaceChildren(h('table', {},
    h('thead', {}, h('tr', {}, h('th', {}, ''), days.map((d) => h('th', { class: d.isToday ? 'today' : '' },
      h('b', {}, `週${d.weekday}`), h('span', {}, d.isToday ? `${mdOf(d.date)} 今天` : mdOf(d.date)))))),
    h('tbody', {}, cats.map((c) => h('tr', { class: c === '主菜' ? 'main' : '' }, h('th', {}, c),
      days.map((d) => h('td', { class: d.isToday ? 'today' : '' }, dish(d, c).map((x) => h('div', {}, x)))))))));
  $('#lunch-dlg').showModal();
}
$('#lunch-all').addEventListener('click', openLunchDialog);
$('#lunch-dlg-x').addEventListener('click', () => $('#lunch-dlg').close());
// L-07：點背景（dialog 本身，不是內容）關閉；Esc 由 <dialog> 內建處理
$('#lunch-dlg').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

// ---------- A 請假 ----------
function renderLeave() {
  const l = data.leave;
  staleNote('leave', l.status);
  const body = $('#leave-body');
  body.replaceChildren();
  if (neverOk(l.status)) return body.append(errorLine(l.status));
  if (l.rows.length === 0) return body.append(h('div', { class: 'empty' }, '今天沒有人請假'));
  body.append(...l.rows.map((r) => h('div', { class: 'lv' },
    h('span', { class: 'n' }, r.name), h('span', { class: 'tm' }, r.time), h('span', { class: 'ag' }, r.agent ? `代理 ${r.agent}` : ''))));
}

// ---------- M MR ----------
function renderMrs() {
  const m = data.mrs;
  staleNote('mrs', m.status);
  $('#mr-count').textContent = m.count ? `${m.count} 件要看` : '';
  const body = $('#mr-body');
  body.replaceChildren();
  if (neverOk(m.status)) return body.append(errorLine(m.status));
  const item = (x) => h('a', { href: x.url, target: '_blank', rel: 'noopener', class: x.level === 'failed' ? 'alert' : '' },
    h('i', { class: `dot ${x.level}` }),
    h('span', { class: 't' }, h('b', {}, x.title), h('span', {}, x.note ? `${x.project}　${x.note}` : x.project)),
    h('span', { class: 'age' }, x.age));
  if (m.review.length) body.append(h('div', { class: 'group' }, '等你 review'), ...m.review.map(item));
  if (m.mine.length) {
    const order = [...m.mine.filter((x) => x.level === 'failed'), ...m.mine.filter((x) => x.level !== 'failed')];
    body.append(h('div', { class: 'group' }, '你發的'), ...order.map(item));
  }
  if (!m.review.length && !m.mine.length) body.append(h('div', { class: 'empty' }, '沒有要看的 MR'));
  const rest = [];
  if (m.waitingApproval) rest.push(`另有 ${m.waitingApproval} 支等核准`);
  if (m.botMrs) rest.push(`依賴升版 ${m.botMrs} 支，可以批次處理`);
  if (rest.length) body.append(h('div', { class: 'rest' }, rest.flatMap((t, i) => (i ? [h('br'), t] : [t]))));
}

// ---------- N 公司消息 ----------
function renderNews() {
  const n = data.news;
  staleNote('news', n.status);
  $('#news-count').textContent = n.newCount ? `${n.newCount} 則新的` : '';
  const body = $('#news-body');
  body.replaceChildren();
  if (neverOk(n.status)) return body.append(errorLine(n.status));
  if (n.items.length === 0) return body.append(h('div', { class: 'empty' }, '沒有消息'));
  body.append(h('ul', {}, n.items.map((it) => h('li', { class: it.isNew ? '' : 'old' },
    h('i', { class: 'new' }),
    h('span', { class: `k ${it.kind === 'notice' ? 'a' : 's'}` }, it.kind === 'notice' ? '公告' : '開講'),
    h('a', { href: it.url, target: '_blank', rel: 'noopener', title: it.title }, it.title)))));
}

function render() {
  renderHeader();
  renderCountdown();
  renderDaily();
  renderLunch();
  renderLeave();
  renderMrs();
  renderNews();
  $('#updated').textContent = data.demo ? '展示模式：以上都是虛構資料' : data.lastUpdatedAt ? `${fmtHHMM(data.lastUpdatedAt)} 更新` : '還沒有資料';
  applyMode();
}

// ---------- 事件 ----------
$('#done-btn').addEventListener('click', async () => {
  peekDaily = false;
  data.dailyDone = true;
  applyMode();
  try { data = await api('POST', '/api/daily-done', { done: true }); render(); } catch { /* 下次載入會同步 */ }
});
$('#back-btn').addEventListener('click', () => { peekDaily = true; applyMode(); });
$('#todo-add').addEventListener('keydown', async (e) => {
  if (e.key !== 'Enter' || e.isComposing) return;
  const input = e.target;
  const text = input.value.trim();
  if (!text) return; // T-02
  try {
    data.todos = await api('POST', '/api/todos', { text });
    input.value = '';
    renderTodos();
  } catch { /* 失敗時保留輸入內容 */ }
});
let refreshing = false;
let lastAttempt = 0; // 自動更新失敗時也要等滿間隔才再試；0 代表剛開頁面、資料若已過期就馬上更新
async function doRefresh() {
  if (refreshing) return;
  refreshing = true;
  lastAttempt = Date.now();
  const btn = $('#refresh-btn');
  btn.disabled = true;
  btn.textContent = '更新中…';
  loadWeather(); // W-05：天氣跟著一起更新（前端直接抓，不等後端）
  try { data = await api('POST', '/api/refresh'); render(); } catch { /* 保留目前畫面 */ } finally {
    refreshing = false;
    btn.disabled = false;
    btn.textContent = '重新整理';
  }
}
$('#refresh-btn').addEventListener('click', doRefresh);

/** R-05：上班時間、視窗看得到、距上次更新滿 N 分鐘才自動重新整理 */
function maybeAutoRefresh() {
  if (!data || document.hidden) return;
  const { autoRefreshMinutes: n, workHours: w } = data.settings;
  const now = taipei().minutes;
  if (now < toMin(w.start) || now >= toMin(w.end)) return;
  const last = Math.max(lastAttempt, data.lastUpdatedAt ? Date.parse(data.lastUpdatedAt) : 0);
  if (Date.now() - last >= n * 60000) doRefresh();
}
document.addEventListener('visibilitychange', maybeAutoRefresh);

// ---------- 啟動 ----------
let loadedDate = taipei().date;
async function start() {
  try {
    data = await api('POST', '/api/opened');
    loadedDate = data.today;
    render();
    loadWeather();
    maybeAutoRefresh(); // R-05：打開時資料已超過間隔就馬上更新一次
  } catch {
    $('#daily-body').replaceChildren(h('div', { class: 'error' }, '服務沒有回應，請確認 Daybreak 有在執行'));
  }
  setTimeout(() => document.documentElement.classList.add('m-enter-done'), 40);
}
start();

// 每分鐘：倒數、自動切換（V-02）、跨日重新載入（V-05）、自動重新整理檢查（R-05）
setInterval(() => {
  if (taipei().date !== loadedDate) return location.reload();
  renderCountdown();
  if (data) applyMode();
  maybeAutoRefresh();
}, 60000);

// S-08：外部連結交給系統預設瀏覽器；後端失敗時退回一般開新視窗
document.addEventListener('click', async (e) => {
  if (e.defaultPrevented || e.button !== 0) return;
  const a = e.target.closest?.('a[href]');
  if (!a || a.origin === location.origin || !/^https?:$/.test(a.protocol)) return;
  e.preventDefault();
  try { await api('POST', '/api/open-url', { url: a.href }); }
  catch { window.open(a.href, '_blank', 'noopener'); }
});
