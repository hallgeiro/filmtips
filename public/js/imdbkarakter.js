/* ---------- IMDb-karakterer (punkt 295) ----------
   Snittkarakter og antall stemmer fra IMDbs datasett, hentet hver natt av Workeren (src/felles/imdb.ts).
   Kortene og radene (filmRow, gridTitle) har en tom <span class="imdb-slot">. Når nye kort kommer på siden, samles
   filmene (data-movie / data-stream-movie på knappen rundt) og hentes med ett kall til /api/imdb, og merket settes inn.
   Kilde oppgitt etter vilkårene: «Information courtesy of IMDb (https://www.imdb.com). Used with permission.» */
const IMDB_KILDE = 'Information courtesy of IMDb (https://www.imdb.com). Used with permission.';
const imdbCache = new Map(); // «movie:603» → { imdb, rating, votes } eller null (ingen karakter)
const imdbVenter = new Set();
const imdbForsok = new Map(); // «movie:603» → antall ganger serveren svarte «ikke slått opp ennå»
let imdbTimer = null;

// Karaktermerkene (punkt 328): «Filmtip 8,5» (egen karakter, logofargen) først og «IMDb 8,7» (gult) etter. Etiketten har
// fast bredde og høyde (3 × 1,15 rem; punkt 562: Filmtip og IMDb er like store overalt, også i Safari, der Filmtip-merket i
// filmvinduet ble lavere fordi det står i en knapp) og tallet står høyrestilt med like brede sifre, så merkene står i rette kolonner i lister, kort og filmvinduet.
// Filmtip-merket er svart med hvit tekst overalt, i lyst og mørkt tema, som formatmerkene (skisse A «én stil for alt»,
// docs/profil.md; punkt 557). Før var det oransje i listene og bare svart i filmvinduet.
(() => {
	const css = document.createElement('style');
	css.textContent = `.kar-merke{display:inline-grid;grid-template-columns:3rem 1.75rem;column-gap:.3rem;align-items:center;white-space:nowrap;font-size:.8rem;line-height:1;font-weight:700;font-variant-numeric:tabular-nums}
	.kar-merke b{display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:3rem;height:1.15rem;padding:0;border-radius:3px;line-height:1;font-weight:800;font-size:12px;letter-spacing:-.01em;color:#000}
	[data-til-karakter]{-webkit-appearance:none;appearance:none}
	.kar-merke i{font-style:normal;text-align:right}
	.imdb-badge b{background:#f5c518}
	.ft-badge b{background:#111;color:#fff;box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)}
	.kar-tom{visibility:hidden}
	.kar-merke.kar-stor{grid-template-columns:3rem 2.9rem;font-size:.875rem}
	.kar-kolonne{display:flex;flex-shrink:0;flex-direction:column;align-items:flex-end;gap:.3rem}
	.kar-aar{min-height:1.25rem;line-height:1.25rem}
	.kar-rad{display:flex;flex-wrap:wrap;gap:.25rem .5rem;margin:.3rem 0 .15rem}
	.kar-vindu{display:flex;flex-direction:column;gap:.3rem;margin-top:.35rem}
	.kar-vindu > div:empty{display:none}
	.imdb-slot:empty{display:none}`;
	document.head.appendChild(css);
})();

const imdbTall = (r) => (Math.round(r * 10) / 10).toFixed(1).replace('.', ',');
// Egen karakter med én desimal og komma, som IMDb (8 → «8,0», 8.5 → «8,5»), så tallene står likt under hverandre
const karTall = (v) => (Number.isFinite(Number(v)) && v !== '' ? imdbTall(Number(v)) : String(v));
function imdbStemmer(n) {
	if (!n) return '';
	if (n >= 1e6) return `${String(Math.round(n / 1e5) / 10).replace('.', ',')} mill. stemmer`;
	if (n >= 1e4) return `${Math.round(n / 1000)} k stemmer`;
	return `${n.toLocaleString('nb-NO')} ${n === 1 ? 'stemme' : 'stemmer'}`;
}
const imdbBadge = (v) =>
	v && v.rating ? `<span class="kar-merke imdb-badge" title="IMDb: ${imdbTall(v.rating)}/10, ${imdbStemmer(v.votes)}"><b>IMDb</b><i>${imdbTall(v.rating)}</i></span>` : '';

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
	let igjen = false;
	keys.forEach((k) => imdbVenter.delete(k));
	try {
		const { ratings, pending = [] } = await api(`/api/imdb?k=${encodeURIComponent(keys.join(','))}`);
		// Serveren slår opp høyst 24 nye IMDb-id-er per kall. De som ikke ble slått opp, spørres om igjen (punkt 328),
		// ellers fikk lange lister som Stream merke bare på noen få filmer. Høyst 8 forsøk per tittel.
		const venter = new Set(pending);
		for (const k of keys) {
			if (venter.has(k) && (imdbForsok.get(k) || 0) < 8) {
				imdbForsok.set(k, (imdbForsok.get(k) || 0) + 1);
				imdbVenter.add(k);
				igjen = true;
			} else imdbCache.set(k, ratings[k] || null);
		}
	} catch {
		return; // ingen IMDb-karakter er ikke en feil som trenger melding
	} finally {
		if (imdbVenter.size && !imdbTimer) imdbTimer = setTimeout(imdbHent, igjen ? 300 : 60);
	}
	const set = new Set(keys.filter((k) => imdbCache.has(k)));
	for (const el of document.querySelectorAll('.imdb-slot[data-imdb]')) if (set.has(el.dataset.imdb)) el.innerHTML = imdbBadge(imdbCache.get(el.dataset.imdb));
}

// Søket sender IMDb-karakteren med treffene (punkt 300), så merket kan settes uten et eget kall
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
		? `<a href="${lenke}" target="_blank" rel="noopener" title="${esc(IMDB_KILDE)}" class="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white"><span class="kar-merke kar-stor imdb-badge"><b>IMDb</b><i>${imdbTall(v.rating)}/10</i></span><span class="whitespace-nowrap text-xs text-slate-500">${imdbStemmer(v.votes)} ↗</span></a>`
		: `<a href="${lenke}" target="_blank" rel="noopener" class="inline-flex items-center gap-2 text-xs text-slate-500 hover:text-white"><span class="kar-merke kar-stor imdb-badge"><b>IMDb</b><i></i></span>ingen karakter ennå ↗</a>`;
}

// Filmvinduet: vår egen snittkarakter øverst, over IMDb (punkt 328). Fylles hver gang «Karakter» lastes, også etter at du har gitt karakter.
// Trykk hopper ned til «Karakter».
function filmtipFilmvindu(data) {
	const el = $('#modal-filmtip');
	if (!el) return;
	const n = data?.count || 0;
	el.innerHTML = `<button type="button" data-til-karakter class="inline-flex items-center gap-2 text-left text-sm text-slate-300 hover:text-white"><span class="kar-merke kar-stor ft-badge"><b>Filmtip</b><i>${n ? `${karTall(data.avg)}/10` : ''}</i></span><span class="text-xs text-slate-500">${n ? `${n} ${n === 1 ? 'karakter' : 'karakterer'}` : 'ingen karakter ennå'} ↓</span></button>`;
	el.querySelector('[data-til-karakter]').addEventListener('click', () => $('#ratings')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

new MutationObserver(() => imdbFyll()).observe(document.body, { childList: true, subtree: true });
