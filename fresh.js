/* «НОВОЕ»: карточки из открытых баз. Сейчас Shikimori, аниме и манга.
   Новая база = ещё одна функция в SOURCES: берёт номер страницы, отдаёт карточки в том же виде */
const Fresh = (() => {
  const KEY = 'polka-new-1';
  let P = { page: {}, cards: [] };
  try { P = { ...P, ...JSON.parse(localStorage.getItem(KEY)) }; } catch {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch {} };
  const RENAME = { 'экшен': 'боевик' }, SKIP = ['удостоено наград'];

  async function shikimori(kind, type, args, extra, author, page) {
    const query = `{${type}(limit:50,page:${page},order:popularity,score:7,${args}){id name russian score airedOn{year} genres{russian kind} poster{mainUrl} description ${extra}}}`;
    const r = await fetch('https://shikimori.io/api/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) });
    if (!r.ok) throw new Error('Shikimori ' + r.status);
    return (await r.json()).data[type].map((x) => ({
      kind, orig: x.name, name: x.russian || '', year: x.airedOn?.year || '', ext: x.score || '',
      genre: x.genres.filter((g) => g.kind != 'demographic').map((g) => g.russian.toLowerCase()).filter((g) => !SKIP.includes(g)).map((g) => RENAME[g] || g).slice(0, 5).join(', '),
      author: author(x) || '', cover: x.poster?.mainUrl || '', code: `shikimori:${type.slice(0, -1)}:${x.id}`,
      about: (x.description || '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 420),
    }));
  }
  const SOURCES = {
    'Аниме': (p) => shikimori('Аниме', 'animes', 'kind:"tv,movie"', 'studios{name}', (x) => x.studios[0]?.name, p),
    'Манга': (p) => shikimori('Манга', 'mangas', 'kind:"manga,manhwa,manhua,one_shot"', 'personRoles{rolesRu person{name russian}}',
      (x) => { const a = x.personRoles.find((r) => r.rolesRu.some((s) => /сюжет|автор/i.test(s)))?.person; return a && (a.russian || a.name); }, p),
  };

  // Чего ещё нет на полке: сверяем код и названия
  function list(shelf) {
    const low = Store.low, seen = new Set();
    for (const x of shelf) { if (x.code) seen.add(low(x.code)); for (const t of [x.orig, x.name]) if (t) seen.add(x.kind + low(t)); }
    return P.cards.filter((c) => !seen.has(low(c.code)) && !seen.has(c.kind + low(c.orig)) && !(c.name && seen.has(c.kind + low(c.name))));
  }

  let running = false, failed = false;
  // Догружаем вид, когда карточек осталось мало. Вернёт true, если появились новые
  async function more(shelf, kind) {
    if (running) return false;
    running = true; failed = false; let got = false;
    try {
      for (const k of Object.keys(SOURCES)) {
        if (kind != 'all' && kind != k) continue;
        for (let tries = 0; tries < 4 && P.page[k] !== 'end' && list(shelf).filter((c) => c.kind == k).length < 12; tries++) {
          const page = (P.page[k] || 0) + 1, cards = await SOURCES[k](page);
          P.page[k] = cards.length < 50 ? 'end' : page;
          const have = new Set(P.cards.map((c) => c.code));
          // уже разобранное в памяти не держим
          P.cards = list(shelf).concat(cards.filter((c) => !have.has(c.code)));
          got = true; save();
        }
      }
    } catch (e) { console.warn('база:', e); failed = true; }
    running = false; return got;
  }
  return { list, more, kinds: Object.keys(SOURCES), clear: () => { P = { page: {}, cards: [] }; save(); }, get busy() { return running; }, get failed() { return failed; } };
})();
