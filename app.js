/* ПРИЛОЖЕНИЕ «ПОЛКА»: экраны и действия. Настройки в config.js, связь с таблицей в store.js, базы в fresh.js, вид в style.css */
{
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const num = (n) => Number(n).toFixed(1).replace('.', ',');
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
const pressed = (on) => `aria-pressed="${!!on}"`;
const { uid, find } = Store;
const PLAN = 'В планах', NOW = 'Сейчас', DONE = 'Готово', DROP = 'Неинтересно', ENDED = [DONE, 'Брошено'];
const title = (x) => String(x.name || x.orig), genres = (x) => String(x.genre || '').split(',').map((g) => g.trim()).filter(Boolean);

let past = [], tab = 'deck', page = '', mode = 'new', kind = 'all', list = PLAN, busy = false, late = false, cur = null, sid = null;
const say = (t) => { $('#say').textContent = t; };
let hush; const toast = (t) => { $('#toast').textContent = t; $('#toast').hidden = false; clearTimeout(hush); hush = setTimeout(() => { $('#toast').hidden = true; }, 5000); };

/* ---------- Правки: каждая уходит в таблицу и умеет отменяться ---------- */
const idOf = (x) => ({ code: x.code || '', orig: x.orig, name: x.name });
function remember(undo) { past.push(undo); if (past.length > 40) past.shift(); }
function edit(id, set, quiet) {
  const x = find(id); if (!x) return;
  if (ENDED.includes(set.list) && !x.done) set = { ...set, done: today() };
  const old = Object.fromEntries(Object.keys(set).map((k) => [k, x[k] ?? '']));
  if (!quiet) remember({ op: 'set', kind: x.kind, id: idOf(x), set: old });
  Store.push({ op: 'set', kind: x.kind, id: idOf(x), set });
}
function create(x, where) {
  const { kind: k, about, ...rest } = x;
  const row = { orig: '', name: '', year: '', rate: '', want: false, stop: '', genre: '', author: '', note: '', ext: '', cover: '', code: '', ...rest, list: where, added: today(), done: ENDED.includes(where) ? today() : '' };
  remember({ op: 'del', kind: k, id: idOf(row), quiet: true });
  Store.push({ op: 'add', kind: k, row });
  return uid({ kind: k, ...row });
}
function remove(id) {
  const { kind: k, ...row } = find(id);
  remember({ op: 'add', kind: k, row });
  Store.push({ op: 'del', kind: k, id: idOf(row) });
}
function undo() { if (!past.length || busy) return; Store.push(past.pop()); draw(); say('Отменено'); }

/* ---------- Прогноз: средняя оценка + поправка за жанры + поправка за общую оценку ---------- */
function taste() {
  const all = Store.items.map((c) => ({ c, r: +c.rate || 0 })), rated = all.filter((x) => x.r);
  const mean = rated.length ? rated.reduce((a, x) => a + x.r, 0) / rated.length : 7, g = {};
  // неинтересное и брошенное без оценки слегка опускает свои жанры
  const seen = rated.concat(all.filter((x) => !x.r && [DROP, 'Брошено'].includes(x.c.list)).map((x) => ({ c: x.c, r: mean - 1.5, drop: 1 })));
  for (const x of seen) for (const k of genres(x.c)) (g[k] ??= []).push(x);
  const G = Object.fromEntries(Object.entries(g).map(([k, l]) => [k, { shift: (l.reduce((a, x) => a + x.r, 0) / l.length - mean) * l.length / (l.length + 1), tops: l.filter((x) => !x.drop && x.r >= 8).sort((a, b) => b.r - a.r) }]));
  return (c) => {
    const mine = genres(c), ext = +c.ext || 0; let sum = 0, best = null;
    for (const k of mine) { const t = Object.hasOwn(G, k) && G[k]; if (!t) continue;
      sum += t.shift;
      // в пример берём любимое того же вида, а если его нет, любое
      const near = t.tops.find((x) => x.c.kind == c.kind), top = near || t.tops[0], w = top && top.r + (near ? 10 : 0);
      if (top && (!best || w > best.w)) best = { x: top, k, w };
    }
    const p = Math.min(10, Math.max(1, mean + sum / Math.max(1, mine.length) * 1.6 + (ext ? (ext - 8.3) * 0.4 : 0) + (c.want ? 1 : 0)));
    return { p, why: c.want ? 'ты очень хотел' : best ? `${best.k}: «${title(best.x.c)}» у тебя на ${best.x.r}` : ext ? `общая оценка ${num(ext)}` : 'для разнообразия' };
  };
}
const pool = () => mode == 'new' ? Fresh.list(Store.items) : Store.items.filter((x) => x.list == PLAN);
function queue() {
  const f = taste();
  const l = pool().filter((c) => kind == 'all' || c.kind == kind).map((c) => ({ c, ...f(c) })).sort((a, b) => b.p - a.p);
  // один вид не показывать два раза подряд
  if (kind == 'all') for (let i = 1; i < l.length; i++) if (l[i].c.kind == l[i - 1].c.kind) {
    const j = l.findIndex((x, n) => n > i && x.c.kind != l[i].c.kind);
    if (j < 0) break;
    l.splice(i, 0, l.splice(j, 1)[0]);
  }
  return l;
}
async function refill() {
  if (tab != 'deck' || mode != 'new' || !Store.linked || !Store.at) return;
  const empty = !cur, got = await Fresh.more(Store.items, kind);
  if (empty && (got || Fresh.failed)) redraw();
}

/* ---------- Рисование ---------- */
const PATH = {
  x: 'M6 6l12 12M18 6 6 18', check: 'M4.5 12.5l5 5 10-11', plus: 'M12 5v14M5 12h14', undo: 'M8.5 5 4 9.5 8.5 14M4.5 9.5H14a5 5 0 0 1 0 10h-3',
  back: 'M15 4l-8 8 8 8', next: 'M9 4l8 8-8 8', filter: 'M4 7h16M7 12h10M10 17h4', heart: 'M12 20C5 15 3 11.5 3 8.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 9 1.5C21 11.5 19 15 12 20z',
  deck: 'M7 8h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zM7 5h10M9 2.5h6', shelf: 'M4 4h4v16H4zM10 4h4v16h-4zM16.3 5l3.4-.8 3 15-3.4.8z',
  star: 'M12 2.5l2.9 6.1 6.7.9-4.9 4.6 1.2 6.7L12 17.5l-5.9 3.3 1.2-6.7L2.4 9.5l6.7-.9z',
};
const svg = (d, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const icon = (n, cls) => svg(PATH[n], cls), kicon = (k) => svg(KINDS[k].icon);
const star = (r) => `<span class="st">${icon('star', 'star')}${r}</span>`;
const BLANK = ['#7b2f2c', '#2f5d62', '#4a4e7c', '#6b5a2a', '#5a3f63'], broken = new Set();
const tone = (c) => BLANK[[...title(c)].reduce((a, h) => a + h.charCodeAt(0), 0) % BLANK.length];
const pic = (c) => /^https:\/\//.test(c.cover) && !broken.has(c.cover) ? c.cover : '';
const blank = (t, color) => `<span class="no" style="background:${color}"><span>${esc(t)}</span></span>`;
const cover = (c) => pic(c) ? `<img src="${esc(pic(c))}" alt="" draggable="false" loading="lazy" decoding="async" data-t="${esc(title(c))}" data-c="${tone(c)}">` : blank(title(c), tone(c));
const mist = (c) => `<div class="mist" style="--c:${tone(c)};${pic(c) ? `background-image:url(&quot;${esc(pic(c).replace(/["\\\s]/g, ''))}&quot;)` : ''}"></div>`;
// Обложка не загрузилась: вместо неё плитка с названием
document.addEventListener('error', (e) => { const i = e.target; if (i.tagName != 'IMG' || !i.dataset.t) return; if (navigator.onLine) broken.add(i.getAttribute('src')); i.outerHTML = blank(i.dataset.t, i.dataset.c); }, true);
const meta = (c) => [c.year, KINDS[c.kind].one, ...genres(c).slice(0, 2)].filter(Boolean).map(esc).join(' · ');
const round = (attr, n, name, off) => `<button class="rnd" ${attr} aria-label="${name}" ${off ? 'disabled' : ''}>${icon(n)}</button>`;
const ofList = (k, l) => Store.items.filter((x) => x.kind == k && x.list == l);
const own = (x) => star(esc(String(x.rate).replace('.', ',')));

function draw() {
  late = false;
  $('#app').dataset.v = tab == 'deck' ? 'deck' : page ? 'page' : 'home';
  $('#tabs').innerHTML = [['deck', 'Что дальше'], ['shelf', 'Полка']].map(([v, t]) => `<button data-v="${v}" ${pressed(v == tab)}>${icon(v)}${t}</button>`).join('');
  if (tab == 'deck') deck(); else if (page) library(); else home();
}
// Обновление со стороны не должно выдёргивать карточку из-под пальца
function redraw() { if (busy) late = true; else draw(); }

function deck() {
  const q = queue(), c = cur = q[0]?.c || null, p = q[0], loading = !Store.at || (mode == 'new' && Fresh.busy);
  const none = mode == 'plan' ? ['В планах пусто', 'Смахни вправо что-нибудь из нового'] : kind != 'all' && !Fresh.kinds.includes(kind) ? ['Пока без новинок', `Новое пока приходит только для: ${Fresh.kinds.join(', ').toLowerCase()}`]
    : loading ? ['Загружаю', 'Подбираю карточки'] : Fresh.failed ? ['База не отвечает', 'Проверь интернет и попробуй ещё раз'] : ['Новое закончилось', 'Всё из базы уже разобрано'];
  $('#deck').innerHTML = `${c ? mist(c) : ''}<div class="nav"><button class="rnd ${kind == 'all' ? '' : 'on'}" data-x="menu" aria-haspopup="menu" aria-label="Выбрать вид" ${kind == 'all' ? '' : `style="--k:${KINDS[kind].color}"`}>${kind == 'all' ? icon('filter') : kicon(kind)}</button>
    <div class="seg"><button data-m="new" ${pressed(mode == 'new')}>Новое</button><button data-m="plan" ${pressed(mode == 'plan')}>Из планов</button></div>${round('data-a="undo"', 'undo', 'Отменить', !past.length)}</div>
    <div id="stage">${c ? `${q[1] ? `<div class="under" aria-hidden="true">${cover(q[1].c)}</div>` : ''}<article class="card"><div class="pic">${cover(c)}</div>
      <h2 class="${title(c).length > 26 ? 'long' : ''}">${esc(title(c))}</h2><p class="meta">${meta(c)}</p><p class="meta one">${star(num(p.p))} ${esc(p.why)}</p><p class="desc">${esc(c.about || c.note || '')}</p></article>`
    : `<div class="empty"><h2>${none[0]}</h2><p>${none[1]}</p>${loading ? '' : `<button class="pill" data-go>${mode == 'new' && Fresh.failed ? 'Ещё раз' : kind != 'all' ? 'Все виды' : mode == 'new' ? 'Открыть планы' : 'Открыть новое'}</button>`}</div>`}</div>
    ${c ? `<div id="acts"><button data-a="left"><span>${icon('x')}</span>Неинтересно</button><button data-a="right" class="main"><span>${mode == 'new' ? 'В планы' : 'Начать'}</span></button><button data-a="down"><span>${icon('check')}</span>${KINDS[c.kind].past}</button></div>` : ''}`;
  if (c) grab($('.card'));
}
function link() {
  const at = Store.at ? new Date(Store.at).toLocaleString('ru', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : 'ещё не было';
  const t = { busy: 'Связываюсь с таблицей', off: 'Нет связи с таблицей', key: 'Код больше не подходит' }[Store.state] || 'Таблица на связи';
  return `<div class="link"><span><b>${t}</b><small>${Store.waiting ? `Ждут отправки: ${Store.waiting}` : `Обновлено: ${at}`}</small></span><button data-x="sync">Обновить</button></div>`;
}
function home() {
  const now = Store.items.filter((x) => x.list == NOW);
  $('#home').innerHTML = `<div class="big"><h1>Полка</h1>${round('data-x="add"', 'plus', 'Добавить своё')}</div>
    ${now.length ? `<h2 class="h">Сейчас</h2><div class="strip">${now.map((x) => `<button class="wide" data-id="${esc(uid(x))}" style="--c:${tone(x)}">${cover(x)}<span><b>${esc(title(x))}</b><small>${esc(x.stop || KINDS[x.kind].one)}</small></span></button>`).join('')}</div>` : ''}
    <h2 class="h">Коллекция</h2><div class="stack">${Object.entries(KINDS).map(([k, t]) => {
      const all = Store.items.filter((x) => x.kind == k && x.list != DROP), fan = all.slice().sort((a, b) => (b.rate || 0) - (a.rate || 0) || !!pic(b) - !!pic(a)).slice(0, 3).reverse();
      return `<button class="kind" data-page="${k}" style="--k:${t.color}"><span class="ki">${kicon(k)}</span><span class="fan">${fan.map(cover).join('')}</span><b>${k}</b><small>${all.length ? `${all.length}, в планах ${ofList(k, PLAN).length}` : 'пока пусто'}</small></button>`;
    }).join('')}</div>${link()}<button class="quiet" data-x="forget">Отключить это устройство</button>`;
}
function library() {
  const f = taste(), t = KINDS[page], plan = ofList(page, PLAN).map((c) => ({ c, ...f(c) })).sort((a, b) => b.p - a.p), top = plan[0];
  const when = (x) => x.done || x.added || '';
  const l = list == PLAN ? plan.map((r) => r.c) : ofList(page, list).sort((a, b) => (b.rate || 0) - (a.rate || 0) || when(b).localeCompare(when(a)));
  $('#page').style.setProperty('--k', t.color);
  const at = $('#page .pills')?.scrollLeft || 0;
  $('#page').innerHTML = `<div class="nav">${round('data-page=""', 'back', 'Назад')}<h1>${page}</h1>${round('data-x="add"', 'plus', 'Добавить своё')}</div>
    ${top ? `<button class="hero" data-id="${esc(uid(top.c))}" style="--c:${tone(top.c)}">${cover(top.c)}<span><small>Советую начать</small><b>${esc(title(top.c))}</b><small>${star(num(top.p))}</small><small>${esc(top.why)}</small></span></button>` : ''}
    <div class="pills">${LISTS.map((x) => `<button data-l="${x}" ${pressed(x == list)}>${x}<i>${ofList(page, x).length}</i></button>`).join('')}</div>
    ${l.length ? `<div class="grid">${l.map((x) => `<button data-id="${esc(uid(x))}">${cover(x)}<b>${esc(title(x))}</b><small>${x.rate ? own(x) : esc(x.year)}</small></button>`).join('')}</div>` : '<p class="none">Здесь пока пусто</p>'}`;
  $('#page .pills').scrollLeft = at;
}
function menu() {
  const l = pool(), kinds = mode == 'new' ? Fresh.kinds : Object.keys(KINDS);
  $('#menu').innerHTML = `<div role="menu">${['all', ...kinds].map((k) => `<button role="menuitemradio" aria-checked="${k == kind}" data-k="${k}" style="--k:${KINDS[k]?.color || '#fff'}">${k == 'all' ? `${icon('filter')}Все виды` : kicon(k) + k}${mode == 'new' ? '' : `<i>${l.filter((c) => k == 'all' || c.kind == k).length}</i>`}</button>`).join('')}</div>`;
  $('#menu').hidden = false;
}

/* ---------- Страница вещи, оценка, добавление, подключение ---------- */
const nums = (r) => `<div class="nums">${Array.from({ length: 10 }, (_, i) => `<button data-r="${i + 1}" ${pressed(r == i + 1)}>${i + 1}</button>`).join('')}</div>`;
const options = (o, sel) => o.map((k) => `<option value="${k}" ${k == sel ? 'selected' : ''}>${KINDS[k]?.one || k}</option>`).join('');
function item(id, stay) {
  const x = find(id), at = $('#item').scrollTop; if (!x) { $('#item').hidden = true; return; }
  sid = id; $('#item').style.setProperty('--c', tone(x));
  $('#item').innerHTML = `${mist(x)}<div class="nav">${round('data-x="back"', 'back', 'Назад')}<span></span><span></span></div>
    <div class="art">${cover(x)}</div><h1 id="ih">${esc(title(x))}</h1><p class="meta">${meta(x)}</p>${x.name && x.orig && x.name != x.orig ? `<p class="meta">${esc(x.orig)}</p>` : ''}${x.author ? `<p class="meta">${esc(x.author)}</p>` : ''}${x.ext ? `<p class="meta">${star(num(x.ext))} общая оценка</p>` : ''}
    <label class="pill sel"><select id="status" aria-label="Список">${options(LISTS, x.list)}</select>${icon('next')}</label>
    ${x.list == PLAN ? `<button class="pill dim wish" data-x="want" ${pressed(x.want)}>${icon('heart')}Очень хочу</button>` : ''}
    ${x.list != PLAN || x.rate ? `<h2 class="h">Моя оценка</h2>${nums(x.rate)}` : ''}
    <h2 class="h">Заметки</h2><input id="stop" class="box" maxlength="120" placeholder="Где остановился" aria-label="Где остановился" value="${esc(x.stop)}"><input id="note" class="box" maxlength="300" placeholder="Заметка" aria-label="Заметка" value="${esc(x.note)}">
    <button class="quiet" data-x="del">Убрать с полки</button>`;
  $('#item').hidden = false; $('#item').scrollTop = stay ? at : 0;
}
const open = (html) => { $('#sheet').innerHTML = html; $('#veil').hidden = false; $('#sheet').focus({ preventScroll: true }); };
const close = () => { $('#veil').hidden = true; };
function rate(id) {
  sid = id; const x = find(id);
  open(`<div class="ask">${cover(x)}<div><h2 id="sh">Как тебе?</h2><p>${esc(title(x))}</p></div></div>${nums(0)}<div class="two"><button class="pill dim" data-x="undo">Вернуть</button><button class="pill dim" data-x="close">Без оценки</button></div>`);
}
function add() {
  open(`<form id="form"><h2 id="sh">Добавить своё</h2><input id="f-o" class="box" placeholder="Название в оригинале" aria-label="Название в оригинале" maxlength="120" autocomplete="off"><input id="f-n" class="box" placeholder="Название в переводе" aria-label="Название в переводе" maxlength="120" autocomplete="off"><input id="f-y" class="box" placeholder="Год" aria-label="Год" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off">
  <div class="two"><select id="f-k" class="box" aria-label="Вид">${options(Object.keys(KINDS), page)}</select><select id="f-l" class="box" aria-label="Список">${options(LISTS, list)}</select></div>
  <div class="two"><button class="pill dim" type="button" data-x="close">Отмена</button><button class="pill" type="submit">Добавить</button></div></form>`);
}
function start(bad = '') {
  $('#start').innerHTML = `<form id="join"><h1>Полка</h1><p>Вставь код из таблицы «Медиатека»: меню «Полка», пункт «Код для приложения».</p>
    <textarea id="code" class="box" aria-label="Код для приложения" placeholder="Код" autocomplete="off" autocapitalize="off" spellcheck="false" required></textarea><button class="pill" type="submit">Подключить</button>${bad ? `<p class="bad" role="alert">${bad}</p>` : ''}</form>`;
  $('#start').hidden = false;
}

/* ---------- Действия ---------- */
function act(d) {
  const c = cur; if (!c) return;
  const to = d == 'left' ? DROP : d == 'down' ? DONE : mode == 'new' ? PLAN : NOW;
  let id = uid(c);
  if (mode == 'new') id = create(c, to); else edit(id, { list: to });
  say(title(c) + ': ' + to); draw(); refill();
  if (d == 'down') rate(id);
}

/* ---------- Свайп по рельсам: влево-вправо или строго вниз, вверх хода нет ---------- */
const still = matchMedia('(prefers-reduced-motion:reduce)');
function pose(el, x, y) {
  el.style.transform = x || y ? `translate3d(${x}px,${y}px,0)` : '';
  const d = y > 0 ? 'down' : x > 0 ? 'right' : x < 0 ? 'left' : '', m = Math.min(1, Math.max(Math.abs(x), y) / 90);
  // следующая обложка подрастает, нужная кнопка наливается цветом
  $('.under')?.style.setProperty('--m', m);
  document.querySelectorAll('#acts button').forEach((b) => { b.style.setProperty('--m', b.dataset.a == d ? m : 0); b.classList.toggle('hot', b.dataset.a == d && m == 1); });
}
function fly(d) {
  const el = $('.card'); if (!el || busy) return; busy = true;
  el.style.transition = 'transform .24s cubic-bezier(.4,0,1,.7)';
  pose(el, d == 'down' ? 0 : (d == 'right' ? 1.1 : -1.1) * innerWidth, d == 'down' ? innerHeight : 0);
  setTimeout(() => { busy = false; act(d); }, still.matches ? 0 : 230);
}
function grab(el) {
  let id = null, axis = '', x0, y0, t0, p = 0;
  el.addEventListener('pointerdown', (e) => { if (busy || id !== null || e.button) return; id = e.pointerId; busy = true; el.setPointerCapture(id); x0 = e.clientX; y0 = e.clientY; t0 = e.timeStamp; p = 0; axis = ''; el.style.transition = 'none'; });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const x = e.clientX - x0, y = e.clientY - y0;
    // рельсы выбираются по первым 8 точкам и до отпускания не меняются
    if (!axis && Math.max(Math.abs(x), Math.abs(y)) > 8) axis = Math.abs(x) >= Math.abs(y) ? 'x' : 'y';
    p = axis == 'x' ? x : axis == 'y' ? Math.max(0, y) : 0;
    pose(el, axis == 'x' ? p : 0, axis == 'y' ? p : 0);
  });
  const end = (e) => {
    if (e.pointerId !== id) return; id = null; busy = false;
    const rest = () => { if (late) draw(); };
    const m = Math.abs(p), v = m / Math.max(1, e.timeStamp - t0);
    if (e.type == 'pointerup' && !axis) { el.classList.toggle('open'); return rest(); }
    if (e.type == 'pointerup' && (m > 90 || (m > 35 && v > 0.55))) return fly(axis == 'y' ? 'down' : p > 0 ? 'right' : 'left');
    el.style.transition = 'transform .38s cubic-bezier(.3,1.5,.5,1)'; pose(el, 0, 0); if (late) setTimeout(() => { if (!busy) draw(); }, 380);
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}

/* ---------- Нажатия ---------- */
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (e.target.id == 'join') {
    const b = e.target.querySelector('button'), code = $('#code').value;
    if (!Store.connect(code)) { start('Это не похоже на код. Скопируй его из таблицы целиком.'); $('#code').value = code; return; }
    b.disabled = true; b.textContent = 'Подключаю';
    await Store.sync();
    if (Store.state == 'ok') { $('#start').hidden = true; draw(); refill(); return; }
    const bad = Store.state == 'key' ? 'Код устарел. Возьми новый в таблице.' : 'Таблица не ответила. Проверь интернет и настройку доступа «Все».';
    Store.forget(); start(bad); $('#code').value = code; return;
  }
  const orig = $('#f-o').value.trim(), name = $('#f-n').value.trim(), k = $('#f-k').value, l = $('#f-l').value; if (!orig && !name) return $('#f-o').focus();
  const low = Store.low, same = Store.items.find((x) => x.kind == k && [orig, name].some((t) => t && [low(x.orig), low(x.name)].includes(low(t))));
  close(); page = k; tab = 'shelf';
  if (same) { list = same.list; draw(); item(uid(same)); toast('Уже есть на полке'); return; }
  const id = create({ kind: k, orig, name, year: +$('#f-y').value || '' }, l); list = l; draw(); say((name || orig) + ': добавлено');
  if (l == DONE) rate(id);
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id == 'note' || t.id == 'stop') { edit(sid, { [t.id]: t.value.trim() }); draw(); }
  if (t.id == 'status') { edit(sid, { list: t.value }); list = t.value; draw(); item(sid, true); }
});
document.addEventListener('click', (e) => {
  if (e.target.id == 'veil') return close();
  if (e.target.id == 'menu') { $('#menu').hidden = true; return; }
  const b = e.target.closest('button'); if (!b || busy) return; const D = b.dataset;
  if (D.m) { mode = D.m; if (mode == 'new' && !Fresh.kinds.includes(kind)) kind = 'all'; draw(); refill(); }
  else if (D.k) { kind = D.k; $('#menu').hidden = true; draw(); refill(); }
  else if ('page' in D) { page = D.page; draw(); $('#page').scrollTop = 0; }
  else if ('go' in D) { if (mode == 'new' && Fresh.failed) { refill(); return; } if (kind != 'all') kind = 'all'; else mode = mode == 'new' ? 'plan' : 'new'; draw(); refill(); }
  else if (D.a == 'undo') undo();
  else if (D.a) fly(D.a);
  else if (D.l) { list = D.l; draw(); }
  else if (D.v) { if (D.v == tab) page = ''; tab = D.v; $('#item').hidden = true; draw(); refill(); }
  else if (D.id) item(D.id);
  else if (D.r) {
    const asked = !$('#veil').hidden, same = !asked && find(sid)?.rate == D.r;
    edit(sid, { rate: same ? '' : +D.r }); draw(); say(same ? 'Оценка снята' : 'Оценка ' + D.r);
    if (asked) close(); else item(sid, true);
  }
  else if (D.x == 'menu') menu();
  else if (D.x == 'back') $('#item').hidden = true;
  else if (D.x == 'close') close();
  else if (D.x == 'add') add();
  else if (D.x == 'undo') { close(); undo(); }
  else if (D.x == 'want') { edit(sid, { want: !find(sid).want }); draw(); item(sid, true); }
  else if (D.x == 'del') { remove(sid); $('#item').hidden = true; draw(); toast('Убрано. Вернуть можно стрелкой в «Что дальше»'); }
  else if (D.x == 'sync') Store.sync();
  else if (D.x == 'forget') open(`<h2 id="sh">Отключить?</h2><p>Список останется в таблице, а с этого устройства сотрётся.${Store.waiting ? ` <b>Не отправлено правок: ${Store.waiting}, они пропадут.</b>` : ''}</p><div class="two"><button class="pill dim" data-x="close">Отмена</button><button class="pill" data-x="off">Отключить</button></div>`);
  else if (D.x == 'off') { Store.forget(); Fresh.clear(); past = []; close(); page = ''; tab = 'deck'; draw(); start(); }
});
document.addEventListener('keydown', (e) => {
  if (e.key == 'Escape') { if (!$('#menu').hidden) $('#menu').hidden = true; else if (!$('#veil').hidden) close(); else $('#item').hidden = true; return; }
  if (!$('#veil').hidden || !$('#menu').hidden || !$('#item').hidden || !$('#start').hidden || tab != 'deck') return;
  const d = { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'down' }[e.key];
  if (d && cur) { e.preventDefault(); fly(d); }
});

/* ---------- Запуск и обновление ---------- */
Store.onChange((fresh, errors) => {
  if (errors?.length) { console.warn(errors); toast('Таблица не приняла правку: ' + errors[0].replace(/^Error: /, '')); }
  if (Store.state == 'key' && Store.at) toast('Код больше не подходит: отключи устройство внизу «Полки» и введи новый');
  if (Store.full) toast('В телефоне кончилось место, правки могут не сохраниться');
  if (fresh) { redraw(); refill(); } else if ($('.link')) $('.link').outerHTML = link();
});
const wake = () => { if (Store.linked && $('#start').hidden) Store.sync(); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
addEventListener('online', wake);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.warn(e));
draw(); if (Store.linked) { wake(); refill(); } else start();
}
