/* ДАННЫЕ: копия таблицы в телефоне и очередь правок.
   Правка сразу видна в приложении и ждёт в очереди, пока её не примет таблица. Без интернета ничего не теряется. */
const Store = (() => {
  const KEY = 'polka-1';
  const low = (t) => String(t ?? '').trim().toLowerCase();
  const copy = (x) => JSON.parse(JSON.stringify(x));
  let D = { url: '', key: '', items: [], ops: [], at: 0 };
  try { D = { ...D, ...JSON.parse(localStorage.getItem(KEY)) }; } catch {}
  let full = false;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); full = false; } catch { full = true; } };

  // Вещь узнаём по коду базы, а без кода по виду и обоим названиям
  const uid = (x) => x.code ? `${x.kind}|${low(x.code)}` : `${x.kind}|${low(x.orig)}|${low(x.name)}`;
  const opUid = (o) => uid({ kind: o.kind, ...(o.op == 'add' ? o.row : o.id) });
  const find = (id) => D.items.find((x) => uid(x) == id);

  function apply(o) {
    const id = opUid(o), i = D.items.findIndex((x) => uid(x) == id);
    if (o.op == 'add') { if (i < 0) D.items.unshift({ kind: o.kind, ...copy(o.row) }); }
    else if (i < 0) return;
    else if (o.op == 'del') D.items.splice(i, 1);
    else Object.assign(D.items[i], o.set);
  }

  let sent = 0, timer, running = null, state = '', changed = () => {};
  function push(o) {
    apply(o);
    // правки одной вещи подряд склеиваются, если ещё не улетели
    const last = D.ops.length > sent ? D.ops[D.ops.length - 1] : null;
    if (last && last.op == 'set' && o.op == 'set' && opUid(last) == opUid(o)) Object.assign(last.set, o.set);
    else D.ops.push(o);
    save(); clearTimeout(timer); timer = setTimeout(sync, 1500);
  }

  async function talk(body) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 60000);
    try {
      // простой текст: иначе браузер шлёт предварительный запрос, а скрипты Google на него не отвечают
      const r = await fetch(D.url, { method: 'POST', body: JSON.stringify({ key: D.key, ...body }), signal: stop.signal, credentials: 'omit' });
      if (!r.ok) throw new Error('ответ ' + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  }

  function sync() { return running ??= run().finally(() => { running = null; }); }
  async function run() {
    if (!D.url) return;
    clearTimeout(timer);
    const url = D.url;
    state = 'busy'; changed(false);
    let errors = [], fresh = false;
    try {
      // правки, сделанные во время отправки, уходят следующим кругом
      do {
        sent = Math.min(D.ops.length, 50);
        const r = await talk({ ops: D.ops.slice(0, sent) });
        if (D.url != url) return;
        if (r.error == 'key') { state = 'key'; return; }
        if (!r.ok || !Array.isArray(r.items)) throw new Error(r.error || 'непонятный ответ');
        errors = errors.concat(r.done.filter((x) => x.error).map((x) => x.error));
        D.ops.splice(0, sent); sent = 0;
        const before = JSON.stringify(D.items);
        D.items = r.items; D.ops.forEach(apply); D.at = Date.now();
        if (JSON.stringify(D.items) != before) fresh = true;
        save();
      } while (D.ops.length);
      state = 'ok';
    } catch (e) { console.warn('связь с таблицей:', e); state = 'off'; }
    finally { sent = 0; changed(fresh, errors); }
  }

  function connect(code) {
    const [url, key] = code.trim().split('#');
    const local = ['localhost', '127.0.0.1'].includes(location.hostname) && url?.startsWith(location.origin);
    if (!key || !(local || /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url))) return false;
    D = { url, key, items: [], ops: [], at: 0 }; state = ''; return true;
  }
  function forget() { clearTimeout(timer); D = { url: '', key: '', items: [], ops: [], at: 0 }; state = ''; save(); }

  return { uid, low, find, push, sync, connect, forget, save,
    onChange: (f) => { changed = f; },
    get items() { return D.items; }, get waiting() { return D.ops.length; }, get at() { return D.at; },
    get state() { return state; }, get full() { return full; }, get linked() { return !!D.url; } };
})();
