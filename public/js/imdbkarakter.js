/* ---------- IMDb-karakterer (punkt 295) ----------
   Snittkarakter og antall stemmer fra IMDbs datasett, hentet hver natt av Workeren (src/felles/imdb.ts).
   Kortene og radene (filmRow, gridTitle) har en tom <span class="imdb-slot">. Når nye kort kommer på siden, samles
   filmene (data-movie / data-stream-movie på knappen rundt) og hentes med ett kall til /api/imdb, og merket settes inn.
   Kilde oppgitt etter vilkårene: «Information courtesy of IMDb (https://www.imdb.com). Used with permission.» */
const IMDB_KILDE = 'Information courtesy of IMDb (https://www.imdb.com). Used with permission.';
const imdbCache = new Map(); // «movie:603» → { imdb, rating, votes } eller null (ingen karakter)
const imdbVenter = new Set();
let imdbTimer = null;

(() => {
	const css = document.createElement('style');
	css.textContent = `.imdb-badge{display:inline-flex;align-items:center;gap:.25rem;white-space:nowrap;font-size:.75rem;line-height:1;font-weight:600}
	.imdb-badge b{background:#f5c518;color:#000;border-radius:3px;padding:.15rem .25rem;font-weight:800;font-size:.65rem;letter-spacing:-.01em}
	.imdb-slot:empty{display:none}`;
	document.head.appendChild(css);
})();

const imdbTall = (r) => (Math.round(r * 10) / 10).toFixed(1).replace('.', ',');
function imdbStemmer(n) {
	if (!n) return '';
	if (n >= 1e6) return `${String(Math.round(n / 1e5) / 10).replace('.', ',')} mill. stemmer`;
	if (n >= 1e4) return `${Math.round(n / 1000)} k stemmer`;
	return `${n.toLocaleString('nb-NO')} ${n === 1 ? 'stemme' : 'stemmer'}`;
}
const imdbBadge = (v) =>
	v && v.rating ? `<span class="imdb-badge" title="IMDb: ${imdbTall(v.rating)}/10, ${imdbStemmer(v.votes)}"><b>IMDb</b>${imdbTall(v.rating)}</span>` : '';

// Nøkkelen til filmen et merke hører til, fra knappen rundt (samme JSON som åpner filmvinduet)
function imdbKey(el) {
	const host = el.closest('[data-movie],[data-stream-movie]');
	if (!host) return null;
	try {
		const m = JSON.parse(host.dataset.movie || host.dataset.streamMovie);
		const id = Number(m.id);
		return Number.isInteger(id) && id > 0 ? `${m.media_type === 'tv' ? 'tv' : 'movie'}:${id}` : null;
	} catch {
		return null;
	}
}

function imdbFyll(root = document) {
	for (const el of root.querySelectorAll('.imdb-slot:not([data-imdb])')) {
		const k = imdbKey(el);
		el.dataset.imdb = k || '-';
		if (!k) continue;
		if (imdbCache.has(k)) el.innerHTML = imdbBadge(imdbCache.get(k));
		else imdbVenter.add(k);
	}
	if (imdbVenter.size && !imdbTimer) imdbTimer = setTimeout(imdbHent, 60);
}

async function imdbHent() {
	imdbTimer = null;
	const keys = [...imdbVenter].slice(0, 300);
	keys.forEach((k) => imdbVenter.delete(k));
	try {
		const { ratings } = await api(`/api/imdb?k=${encodeURIComponent(keys.join(','))}`);
		for (const k of keys) imdbCache.set(k, ratings[k] || null);
	} catch {
		return; // ingen IMDb-karakter er ikke en feil som trenger melding
	} finally {
		if (imdbVenter.size) imdbTimer = setTimeout(imdbHent, 60);
	}
	const set = new Set(keys);
	for (const el of document.querySelectorAll('.imdb-slot[data-imdb]')) if (set.has(el.dataset.imdb)) el.innerHTML = imdbBadge(imdbCache.get(el.dataset.imdb));
}

// Søket sender IMDb-karakteren med treffene (punkt 299), så merket kan settes uten et eget kall
function imdbSeed(rows) {
	for (const m of rows ?? []) if ('imdb' in m && Number.isInteger(m.id)) imdbCache.set(`${m.media_type === 'tv' ? 'tv' : 'movie'}:${m.id}`, m.imdb || null);
}

// Filmvinduet: karakter, antall stemmer og lenke til IMDb
async function imdbFilmvindu(mt, id) {
	const k = `${mt}:${id}`;
	const el = $('#modal-imdb');
	if (!el) return;
	el.dataset.for = k;
	let v = imdbCache.get(k);
	if (v === undefined) {
		try {
			v = (await api(`/api/imdb?k=${k}`)).ratings[k] || null;
			imdbCache.set(k, v);
		} catch {
			return;
		}
	}
	if (!v || el.dataset.for !== k || $('#modal-imdb') !== el) return;
	const lenke = `https://www.imdb.com/title/${encodeURIComponent(v.imdb)}/`;
	el.innerHTML = v.rating
		? `<a href="${lenke}" target="_blank" rel="noopener" title="${esc(IMDB_KILDE)}" class="mt-1 inline-flex items-center gap-1.5 text-sm text-slate-300 hover:text-white"><span class="imdb-badge"><b>IMDb</b>${imdbTall(v.rating)}/10</span><span class="text-xs text-slate-500">${imdbStemmer(v.votes)} ↗</span></a>`
		: `<a href="${lenke}" target="_blank" rel="noopener" class="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-white"><span class="imdb-badge"><b>IMDb</b></span>ingen karakter ennå ↗</a>`;
}

new MutationObserver(() => imdbFyll()).observe(document.body, { childList: true, subtree: true });
