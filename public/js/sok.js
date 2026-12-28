// Faner, logo, lyst/mørkt utseende og Søk.
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.

/* ---------- Faner ---------- */
function setTab(tab) {
	// Deler som er slått av for brukeren (punkt 263), åpnes ikke; Søk i stedet
	if ((tab === 'feed' && !kan('lists')) || (tab !== 'feed' && tab !== 'search' && !kan(tab))) tab = 'search';
	// Anbefalinger ligger under Lister (punkt 204), ikke som egen fane
	if (tab === 'feed') {
		listsSub = 'feed';
		tab = 'lists';
	}
	// Stream (punkt 225) åpnes fra Søk og er en egen visning, med Søk markert i fanelinjen
	const stream = tab === 'stream';
	if (stream) tab = 'search';
	// Blank side på iPad (punkt 453, eieren 2026-12-28): byttes fanen mens siden er rullet ned, tømmes den nye siden
	// (Bibliotek viser bare «Henter…» et øyeblikk) og blir kortere enn der man sto. Safari på iPad tegnet da ikke det
	// nye innholdet før man rullet. En ny fane starter derfor alltid øverst.
	const forrige = !$('#tab-stream').classList.contains('hidden') ? 'stream' : document.querySelector('.tab.bg-amber-400')?.dataset.tab;
	if (forrige && forrige !== (stream ? 'stream' : tab)) window.scrollTo(0, 0);
	document.querySelectorAll('.tab').forEach((b) => {
		const on = b.dataset.tab === tab;
		b.classList.toggle('bg-amber-400', on);
		b.classList.toggle('text-slate-900', on);
		b.classList.toggle('bg-slate-800', !on);
	});
	// Sidetittelen (designrunde 5, punkt 418): stor i siden, liten i topplinjen når den er rullet ut av syne
	const tittel = stream ? 'Stream' : { search: 'Søk', library: 'Bibliotek', lists: 'Lister', nights: 'Filmkveld', stats: 'Statistikk', chat: 'Chat' }[tab] || '';
	$('#side-tittel').textContent = tittel;
	$('#topp-tittel').textContent = tittel;
	// ? ved tittelen åpner delen av Hjelp som handler om siden (punkt 425)
	const hjelp = stream ? 'stream' : { search: 'sok', library: 'bibliotek', lists: 'lister', nights: 'filmkveld', stats: 'statistikk', chat: 'chat' }[tab] || 'kom-i-gang';
	$('#side-hjelp').href = `/hjelp.html#${hjelp}`;
	$('#side-hjelp').setAttribute('aria-label', `Hjelp til ${tittel}`);
	$('#tab-search').classList.toggle('hidden', tab !== 'search' || stream);
	$('#tab-stream').classList.toggle('hidden', !stream);
	$('#tab-library').classList.toggle('hidden', tab !== 'library');
	$('#tab-nights').classList.toggle('hidden', tab !== 'nights');
	$('#tab-lists').classList.toggle('hidden', tab !== 'lists');
	$('#tab-stats').classList.toggle('hidden', tab !== 'stats');
	$('#tab-chat').classList.toggle('hidden', tab !== 'chat');
	if (typeof chatTab === 'function') chatTab(tab); // chatten (punkt 187), public/chat.js
	renderNightBanner();
	if (tab === 'lists') applyListsSub();
	if (tab === 'lists') checkListInvites();
	if (tab === 'nights') loadNights();
	if (tab === 'library') loadLibrary(true);
	if (tab === 'stats') loadStats(); // public/statistikk.js (punkt 189)
	if (stream) loadStream(); // public/js/strom.js (punkt 222)
}
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));

// Logoen øverst går til start (Søk-fanen, som når appen åpnes): lukker vinduer, går ut av åpne lister og kvelder, tømmer søket
$('#home').addEventListener('click', (e) => {
	e.preventDefault();
	closeModal(true);
	// Admin-vinduene «🔒 Tilgang» og «Sjangre → tagger» ligger i admin-raden og lukkes også (punkt 270)
	for (const id of ['#access-box', '#genre-rules-box']) $(id)?.classList.add('hidden');
	listId = null;
	combinedKey = null;
	listsSub = 'lists';
	nightId = null;
	const q = $('#q');
	q.value = '';
	// Sjanger og tagg (punkt 292) nullstilles også
	searchFacet.genres = [];
	searchFacet.hideGenres = [];
	searchFacet.genreOpen = false;
	searchFacet.tag = '';
	renderSearchFacets();
	clearTimeout(searchTimer);
	clearSearch();
	q.dispatchEvent(new Event('input', { bubbles: true })); // skjuler ✕ i feltet
	setTab('search');
	window.scrollTo({ top: 0 });
});

// Utseende: lyst (standard) eller det gamle mørke. Valget huskes i nettleseren. Se public/lys.css.
function renderTheme() {
	const light = document.documentElement.classList.contains('lys');
	$('#theme').innerHTML = light ? `${ik('moon')} Mørkt utseende` : `${ik('sun')} Lyst utseende`;
	$('#theme').title = light ? 'Bytt til mørkt utseende' : 'Bytt til lyst utseende';
	$('#profile-theme').innerHTML = $('#theme').innerHTML; // samme knapp i profilmenyen (punkt 351)
	document.querySelector('meta[name=theme-color]').content = light ? '#f7f7f5' : '#0f172a';
}
$('#profile-theme').addEventListener('click', () => $('#theme').click());
$('#theme').addEventListener('click', () => {
	const light = document.documentElement.classList.toggle('lys');
	try {
		localStorage.setItem('filmtips_utseende', light ? 'lys' : 'mork');
	} catch {}
	renderTheme();
});
renderTheme();

/* ---------- Søk ---------- */
// Filmer og/eller TV-serier i søket (punkt 275), samme knapper som i Stream. Minst én er valgt; valget huskes i nettleseren.
let searchKinds = ['movie'];
try {
	const saved = (localStorage.getItem('filmtips_sok_typer') || '').split(',').filter((k) => k === 'movie' || k === 'tv');
	if (saved.length) searchKinds = saved;
} catch {}
function renderSearchKinds() {
	$('#search-kinds').innerHTML = [['movie', 'film', 'Filmer'], ['tv', 'tv', 'TV-serier']]
		.map(([k, icon, label]) => {
			const on = searchKinds.includes(k);
			return `<button type="button" data-search-kind="${k}" aria-pressed="${on}" class="flex items-center gap-1.5 rounded-full px-3 py-1 text-sm ${on ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-800 text-slate-200 hover:ring-2 hover:ring-amber-400'}">${on ? ik('check') : ik(icon)} ${label}</button>`;
		})
		.join('');
	$('#q').placeholder = searchKinds.includes('tv')
		? searchKinds.includes('movie') ? 'Søk etter film eller TV-serie…' : 'Søk etter TV-serie eller IMDb-kode…'
		: 'Søk etter film eller IMDb-kode (tt1234567)…';
}
renderSearchKinds();
$('#search-kinds').addEventListener('click', (e) => {
	const b = e.target.closest('[data-search-kind]');
	if (!b) return;
	const k = b.dataset.searchKind;
	const next = searchKinds.includes(k) ? searchKinds.filter((x) => x !== k) : [...searchKinds, k];
	if (!next.length) return; // minst én må være valgt
	searchKinds = ['movie', 'tv'].filter((x) => next.includes(x));
	try {
		localStorage.setItem('filmtips_sok_typer', searchKinds.join(','));
	} catch {}
	renderSearchKinds();
	runSearchNow();
});

$('#q').addEventListener('input', (e) => {
	clearTimeout(searchTimer);
	const q = e.target.value.trim();
	if (q.length < 2 && searchScoped()) {
		searchTimer = setTimeout(() => search(q), 350); // tomt felt: alle i sjangeren/taggen
		return;
	}
	if (q.length < 2) clearSearch();
	else searchTimer = setTimeout(() => search(q), 350);
});
function clearSearch() {
	lastSearchResults = [];
	searchMore = false;
	searchPeopleSeq++;
	$('#search-lib').before($('#search-people')); // personene kan stå inne i #results (punkt 346)
	$('#results').innerHTML = '';
	$('#search-people').innerHTML = '';
	$('#search-lib').innerHTML = '';
	$('#search-more').innerHTML = '';
	$('#search-tools').classList.add('hidden');
	$('#search-status').textContent = '';
}

// Plakat fra TMDB, eller et eget omslag i stil med gamle filmplakater når filmen ikke har plakat (punkt 494, eieren 2026-12-28:
// «et generisk cover … kanskje et for hver sjanger», «i stilen til gamle filmplakater»). opts: { genres: «Western | Drama», year, tv } (tv gir «En serie fra …»).
function posterTag(path, title, size = 'w342', opts = {}) {
	return path
		? `<img src="${posterSrc(path, size)}" alt="${esc(title)}" loading="lazy" class="w-full h-full object-cover" />`
		: vintagePoster(title, opts);
}

// Sjangrene fra TMDB (engelsk navn i film_info/library) → stil. Første sjanger som har en stil, bestemmer; ellers «Film».
// Rekkefølgen avgjør når en film har flere: Western og Skrekk er tydeligere enn Drama og Eventyr.
const VPLAKAT = [
	['western', ['Western'], 'Western'],
	['skrekk', ['Horror', 'Skrekk'], 'Skrekk'],
	['scifi', ['Science Fiction', 'Science fiction', 'Sci-Fi & Fantasy'], 'Sci-fi'],
	['krig', ['War', 'Krig', 'War & Politics'], 'Krig'],
	['noir', ['Film Noir', 'Film noir', 'Crime', 'Krim', 'Mystery', 'Thriller', 'Suspense', 'Spenning'], 'Krim'],
	['fantasy', ['Fantasy'], 'Fantasy'],
	['musikk', ['Music', 'Musikk', 'Musical', 'Musikal', 'Concert', 'Konsert'], 'Musikk'],
	['animasjon', ['Animation', 'Animasjon', 'Anime', 'Family', 'Familie', 'Kids', 'Children', 'Barn'], 'Familie'],
	['komedie', ['Comedy', 'Komedie'], 'Komedie'],
	['romantikk', ['Romance', 'Romantikk'], 'Romantikk'],
	['eventyr', ['Action', 'Adventure', 'Eventyr', 'Action & Adventure', 'Martial Arts', 'Kampsport'], 'Eventyr'],
	['dokumentar', ['Documentary', 'Dokumentar', 'History', 'Historie', 'Biography', 'Biografi'], 'Dokumentar'],
	['drama', ['Drama'], 'Drama'],
];
// Enkle motiver (viewBox 0 0 100 100), tegnet med currentColor
const VPLAKAT_MOTIV = {
	western: '<circle cx="50" cy="34" r="18"/><path d="M0 100V80l14-4h12l6-12h18l4 12h18l8-6h10l10 6v24z" fill-opacity=".9"/><path d="M74 98V66c0-5 7-5 7 0v10h4v-7c0-4 6-4 6 0v11c0 3-2 5-5 5h-5v13zM74 80h-4c-3 0-5-2-5-5v-8c0-4 6-4 6 0v6h3z"/>',
	skrekk: '<circle cx="60" cy="40" r="24"/><path d="M0 100V82l10-12 6 8 8-16 10 14 8-6 10 12 12-20 10 16 8-8 18 18v12z"/>',
	scifi: '<circle cx="50" cy="52" r="20"/><ellipse cx="50" cy="52" rx="40" ry="9" fill="none" stroke="currentColor" stroke-width="4" transform="rotate(-18 50 52)"/><circle cx="16" cy="18" r="2.5"/><circle cx="84" cy="24" r="2"/><circle cx="78" cy="86" r="2.5"/><circle cx="22" cy="84" r="1.8"/>',
	krig: '<path d="M50 14l9 26h27l-22 16 8 27-22-16-22 16 8-27-22-16h27z"/>',
	noir: '<path d="M22 46c0-10 12-16 28-16s28 6 28 16l12 4c0 6-18 10-40 10s-40-4-40-10z"/><path d="M14 66h72v4H14zm0 10h72v4H14zm0 10h72v4H14z" fill-opacity=".55"/>',
	fantasy: '<path d="M12 100V54h10v-8h6v8h10V34h-4l16-22 16 22h-4v20h10v-8h6v8h10v46z"/>',
	musikk: '<path d="M38 22l40-10v54c0 8-8 13-15 11s-8-11-1-14c3-2 7-2 10-1V30l-28 7v39c0 8-8 13-15 11s-8-11-1-14c3-2 7-2 10-1z"/>',
	animasjon: '<path d="M50 8l10 28 30-4-22 20 18 26-28-10-8 28-8-28-28 10 18-26-22-20 30 4z"/>',
	komedie: '<circle cx="50" cy="50" r="32"/><circle cx="39" cy="42" r="5" fill="var(--vp-papir)"/><circle cx="61" cy="42" r="5" fill="var(--vp-papir)"/><path d="M33 58c6 12 28 12 34 0z" fill="var(--vp-papir)"/>',
	romantikk: '<path d="M50 86C22 64 12 50 12 36c0-12 9-20 20-20 8 0 14 5 18 11 4-6 10-11 18-11 11 0 20 8 20 20 0 14-10 28-38 50z"/>',
	eventyr: '<path d="M50 6l8 36 36 8-36 8-8 36-8-36-36-8 36-8z"/><circle cx="50" cy="50" r="38" fill="none" stroke="currentColor" stroke-width="3"/>',
	dokumentar: '<circle cx="50" cy="50" r="36"/><g fill="var(--vp-papir)"><circle cx="50" cy="30" r="8"/><circle cx="50" cy="70" r="8"/><circle cx="30" cy="50" r="8"/><circle cx="70" cy="50" r="8"/><circle cx="50" cy="50" r="4"/></g>',
	drama: '<path d="M22 20c18-8 38-8 56 0 2 30-6 56-28 66C28 76 20 50 22 20z"/><g fill="var(--vp-papir)"><path d="M33 40c4-5 10-5 14 0-4 3-10 3-14 0zm20 0c4-5 10-5 14 0-4 3-10 3-14 0z"/><path d="M36 66c8-10 20-10 28 0-8-4-20-4-28 0z"/></g>',
	film: '<rect x="14" y="26" width="72" height="50" rx="4"/><g fill="var(--vp-papir)"><rect x="20" y="30" width="6" height="6"/><rect x="20" y="64" width="6" height="6"/><rect x="74" y="30" width="6" height="6"/><rect x="74" y="64" width="6" height="6"/></g>',
};
function vintageStyle(genres) {
	const list = String(genres ?? '').split(/\s*[|,]\s*/).filter(Boolean);
	return VPLAKAT.find(([, g]) => g.some((x) => list.includes(x))) ?? ['film', [], 'Film'];
}
function vintagePoster(title, opts = {}) {
	const [key, , label] = vintageStyle(opts.genres);
	const year = String(opts.year ?? '').slice(0, 4);
	// Lange ord får mindre skrift, så de ikke deles midt i ordet
	const lengst = Math.max(0, ...String(title ?? '').split(/\s+/).map((w) => w.length));
	const lengde = String(title ?? '').length;
	const str = lengde > 60 ? ' vp-xxlang' : lengst > 12 || lengde > 30 ? ' vp-xlang' : lengst > 8 || lengde > 18 ? ' vp-lang' : '';
	return `<div class="vplakat vp-${key}${str}" role="img" aria-label="${esc(title)}${year ? ` (${esc(year)})` : ''}"><div class="vp-inni">
		<div class="vp-topp">★ ${esc(label)} ★</div>
		<div class="vp-kunst"><svg class="vp-motiv" viewBox="0 0 100 100" aria-hidden="true">${VPLAKAT_MOTIV[key]}</svg></div>
		<div class="vp-tittel">${esc(title)}</div>
		${year ? `<div class="vp-aar">${opts.tv ? 'En serie' : 'En film'} fra ${esc(year)}</div>` : ''}
	</div></div>`;
}

let lastSearchResults = [];
// «Vis flere treff» i Søk (punkt 242): neste side fra TMDB for samme søk
let searchQuery = '';
let searchPage = 1;
let searchMore = false;

function searchItemHtml(m) {
	const data = esc(JSON.stringify({ id: m.id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path, overview: m.overview }));
	const meta = `${esc(m.year ?? '')}${m.media_type === 'tv' ? ' · TV' : ''}`;
	if (lib.view === 'list') {
		return filmRow({
			attr: `data-movie='${data}'`,
			cls: 'movie',
			poster: m.poster_path,
			title: m.title,
			directors: m.director,
			year: m.year,
			tv: m.media_type === 'tv',
			rating: m.avg_rating,
			formats: m.library_formats,
			runtime: rtOf(m),
					genres: m.genres,
			notes: m.original_title && m.original_title !== m.title ? `<div class="text-xs text-slate-500">${esc(m.original_title)}</div>` : '',
		});
	}
	return `
			<button data-movie='${data}'
				class="movie flex flex-col justify-start text-left bg-slate-800 plakatkort overflow-hidden hover:ring-2 hover:ring-amber-400">
				<div class="aspect-[2/3] bg-slate-700">${posterTag(m.poster_path, m.title, 'w342', { genres: m.genres, year: m.year, tv: m.media_type === 'tv' })}</div>
				<div class="p-2">
					${gridTitle(m.title, m.avg_rating)}
					<div class="text-xs text-slate-400">${withRuntime(meta, rtOf(m))}</div>
					${libBadge(m.library_formats)}
				</div>
			</button>`;
}

// Treffene i Søk ordnes i grupper etter hvor godt tittelen passer søket, og innen gruppen etter valgt rekkefølge
// (punkt 245, eieren valgte «Grupper + velg sortering»). «Best treff» beholder rekkefølgen fra TMDB (mest populære først).
let searchSort = 'rel';
try {
	searchSort = localStorage.getItem('filmtips_sok_rekkefolge') || 'rel';
} catch {}
$('#search-sort').value = searchSort;
$('#search-sort').addEventListener('change', (e) => {
	searchSort = e.target.value;
	try {
		localStorage.setItem('filmtips_sok_rekkefolge', searchSort);
	} catch {}
	renderSearchResults();
});


// 0: tittelen er søket, 1: begynner med søket, 2: søket står i tittelen, 3: andre treff (f.eks. bare i en annen tittel hos TMDB)
function searchGroup(m, qk) {
	const keys = [textKey(m.title), textKey(m.original_title)].filter(Boolean);
	if (!qk) return 0;
	if (keys.some((k) => k === qk)) return 0;
	if (keys.some((k) => k.startsWith(qk))) return 1;
	if (keys.some((k) => ` ${k} `.includes(` ${qk}`))) return 2;
	return 3;
}

function searchGroupTitles(q) {
	// Samme opprydding som plainQuery() i Workeren: ’ blir ', og en apostrof alene på slutten tas bort
	const s = `«${q.replace(/[\u2018\u2019\u02bc\u00b4`]/g, "'").replace(/'(?=\s|$)/g, '').trim()}»`;
	return [`Tittelen er ${s}`, `Begynner med ${s}`, `${s} i tittelen`, 'Andre treff'];
}

// Sjanger og tagg under søkefeltet (punkt 292, erstatter filteret fra punkt 284): velges før søket og avgrenser hva det søkes i.
// Sjanger = alle filmer i sjangeren hos TMDB (eieren valgte det 2026-12-15); uten tekst vises de mest populære.
// Tagg = filmene med taggen i appen; uten tekst vises alle, alfabetisk. Begge kan kombineres. Valget huskes ikke etter omlasting.
// Sjangerlisten (punkt 322/327/331/332): genres = «Vis titler med» (minst én), hideGenres = «Skjul titler med».
const searchFacet = { genres: [], hideGenres: [], genreOpen: false, tag: '', imdb: '' };
const searchGenre = {
	get sel() { return searchFacet.genres; },
	set sel(v) { searchFacet.genres = v; },
	get hide() { return searchFacet.hideGenres; },
	set hide(v) { searchFacet.hideGenres = v; },
	get open() { return searchFacet.genreOpen; },
	set open(v) { searchFacet.genreOpen = v; },
};
// IMDb-karakter (punkt 300): avgrenser treffene; alene (uten tekst, sjanger og tagg) vises titlene med best IMDb-karakter først
// [verdi, tekst i nedtrekket, kort tekst på knappen]
const SEARCH_IMDB = [['8-11', 'IMDb 8 og over', 'IMDb 8+'], ['7-11', 'IMDb 7 og over', 'IMDb 7+'], ['6-11', 'IMDb 6 og over', 'IMDb 6+'], ['5-11', 'IMDb 5 og over', 'IMDb 5+'], ['1-6', 'IMDb under 6', 'IMDb < 6']];
let searchTags = [];
const searchScoped = () => !!(searchFacet.genres.length || searchFacet.hideGenres.length || searchFacet.tag || searchFacet.imdb);
function renderSearchFacets() {
	// Samme utseende som Filmer/TV-serier-knappene (punkt 297): en rund knapp med teksten, gul og fet med ✓ når noe er valgt.
	// Selve nedtrekket ligger usynlig over knappen, så knappen blir like smal som teksten (et <select> blir like bredt som det lengste valget).
	const opt = (v, label, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(label)}</option>`;
	const genres = GENRE_LABELS.map((g) => [g, g]); // de felles sjangrene (punkt 327)
	const tags = searchFacet.tag && !searchTags.some((t) => t.name === searchFacet.tag) ? [...searchTags, { name: searchFacet.tag, n: 0 }] : searchTags;
	const chip = (key, shown, title, options) => {
		const on = !!searchFacet[key];
		return `<label class="relative flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-sm focus-within:ring-2 focus-within:ring-amber-400 ${on ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-800 text-slate-200 hover:ring-2 hover:ring-amber-400'}" title="${title}">${on ? ik('check') + ' ' : ''}${esc(shown)}<select data-search-facet="${key}" class="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label="${title}">${options}</select></label>`;
	};
	$('#search-facets').innerHTML =
		genreButtonsHtml('search', genres, searchFacet.genres, searchFacet.genreOpen, searchFacet.hideGenres) +
		chip('tag', searchFacet.tag || 'Tagg', 'Søk bare blant filmene med en tagg', opt('', 'Alle tagger', !searchFacet.tag) + tags.map((t) => opt(t.name, `${t.name}${t.n ? ` (${t.n})` : ''}`, searchFacet.tag === t.name)).join('')) +
		chip('imdb', searchFacet.imdb ? (SEARCH_IMDB.find(([v]) => v === searchFacet.imdb)?.[2] ?? 'IMDb') : 'IMDb', 'Bare treff med denne IMDb-karakteren', opt('', 'Alle IMDb-karakterer', !searchFacet.imdb) + SEARCH_IMDB.map(([v, l]) => opt(v, l, searchFacet.imdb === v)).join(''));
	$('#search-genre-panel').innerHTML = genrePanelHtml('search', genres, searchFacet.genres, searchFacet.genreOpen, searchFacet.hideGenres);
}
renderSearchFacets();
api('/api/tags')
	.then(({ tags }) => {
		searchTags = tags ?? [];
		renderSearchFacets();
	})
	.catch(() => {});
for (const el of ['#search-facets', '#search-genre-panel'])
	for (const type of ['click', 'change'])
		$(el).addEventListener(type, (e) =>
			handleGenreEvent(e, 'search', searchGenre, (changed) => {
				renderSearchFacets();
				if (changed) runSearchNow();
			}),
		);
$('#search-facets').addEventListener('change', (e) => {
	const s = e.target.closest('[data-search-facet]');
	if (!s) return;
	searchFacet[s.dataset.searchFacet] = s.value;
	renderSearchFacets();
	runSearchNow();
});
// Søker med det som står i feltet nå, eller tømmer treffene når det verken er tekst eller sjanger/tagg
function runSearchNow() {
	clearTimeout(searchTimer);
	const q = $('#q').value.trim();
	if (q.length >= 2 || searchScoped()) search(q);
	else clearSearch();
}
const searchParams = (q, page = 1) =>
	`/api/search?kinds=${searchKinds.join(',')}&q=${encodeURIComponent(q)}` +
	(searchFacet.genres.length ? `&only=${encodeURIComponent(searchFacet.genres.join(','))}` : '') +
	(searchFacet.hideGenres.length ? `&hide=${encodeURIComponent(searchFacet.hideGenres.join(','))}` : '') +
	(searchFacet.tag ? `&tag=${encodeURIComponent(searchFacet.tag)}` : '') +
	(searchFacet.imdb ? `&imdb=${encodeURIComponent(searchFacet.imdb)}` : '') +
	(page > 1 ? `&page=${page}` : '');

function renderSearchResults() {
	$('#search-legend').classList.toggle('hidden', !lastSearchResults.some((m) => m.library_formats));
	$('#search-tools').classList.toggle('hidden', lastSearchResults.length < 2);
	const qk = textKey(searchQuery);
	const groups = [[], [], [], []];
	lastSearchResults.forEach((m, i) => groups[searchGroup(m, qk)].push({ m, i }));
	const year = (x) => Number(x.m.year) || (searchSort === 'old' ? 9999 : 0);
	for (const g of groups) {
		if (searchSort === 'old') g.sort((a, b) => year(a) - year(b) || a.i - b.i);
		else if (searchSort === 'new') g.sort((a, b) => year(b) - year(a) || a.i - b.i);
	}
	const used = groups.filter((g) => g.length);
	// Personene flyttes ut før listen tegnes på nytt (ellers forsvinner de med innerHTML), og settes inn igjen under
	$('#search-lib').before($('#search-people'));
	// Overskrifter bare når treffene faktisk deler seg i flere grupper
	const titles = searchGroupTitles(searchQuery.trim());
	$('#results').innerHTML = groups
		.map((g, n) =>
			!g.length
				? ''
				: (used.length > 1
						? `<h3 class="col-span-full px-3 py-2 text-sm font-semibold text-amber-300">${esc(titles[n])} <span class="font-normal text-slate-400">· ${g.length}</span></h3>`
						: '') +
					g.map((x) => searchItemHtml(x.m)).join('') +
					(n === 0 ? '<div data-people-slot class="col-span-full empty:hidden"></div>' : ''),
		)
		.join('');
	// Treffer søket en tittel eksakt, står de filmene først og personene rett under dem («alien» → filmen Alien,
	// «kubrick» → filmene som heter Kubrick, så Stanley Kubrick). Ellers står personene øverst (punkt 346, designforslag F7).
	const slot = $('#results [data-people-slot]');
	if (slot) slot.append($('#search-people'));
	$('#search-more').innerHTML = searchMore
		? `<button id="search-more-btn" class="w-full py-3 text-sm text-amber-300 hover:text-amber-200">Vis flere treff</button>`
		: '';
}

let searchPeopleSeq = 0;
// Personkort (bilde, navn, rolle, «Vis filmer →») i Søk og Bibliotek. Trykk åpner personsiden.
// roles: rollene til en person med flere roller; gir knappen «Vis bidrag ▾» inne i raden.
// Raden er da en <div> (en knapp kan ikke ligge inne i en knapp); klikk fanges av [data-director]-lytteren lenger ned.
function personCard(p, roles = null) {
	const tag = roles ? 'div' : 'button';
	return `<${tag} data-director="${esc(p.name)}" data-person-id="${p.id}" data-role="${esc(p.role || 'director')}"${roles ? ' role="button" tabindex="0"' : ''} class="flex w-full cursor-pointer items-center gap-3 rounded-xl bg-slate-800 p-2 text-left ring-1 ring-amber-400/40 hover:ring-2 hover:ring-amber-400">
				<div class="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-slate-700">${p.profile_path ? `<img src="${IMG}w185${esc(p.profile_path)}" alt="" loading="lazy" class="h-full w-full object-cover" />` : ''}</div>
				<div class="min-w-0 flex-1">
					<div class="text-sm font-semibold">${ROLE_ICON[p.role] || ROLE_ICON.director} ${esc(p.name)} <span class="font-normal text-slate-400">· ${ROLE_LABEL[p.role] || 'regissør'}</span></div>
					${p.count ? `<div class="text-xs text-slate-300">${p.count} ${p.count === 1 ? 'film' : 'filmer'}${p.in_library ? ` · ${p.in_library_by ? ownerCounts(p.in_library_by) : `${p.in_library} i biblioteket`}` : ''}</div>` : ''}
					<div class="truncate text-xs text-slate-400">${esc(p.known_for.join(', '))}</div>
					${roles ? `<button data-roles-toggle class="mt-1 rounded-full bg-slate-700 px-2 py-0.5 text-xs text-slate-200 hover:text-amber-300"><span>Vis bidrag <span class="pil" aria-hidden="true"></span></span> ${roles.map((r) => ROLE_ICON[r.role]).join(' ')}</button>` : ''}
				</div>
				<div class="shrink-0 text-sm text-amber-300">Vis filmer →</div>
			</${tag}>`;
}

// Personer med flere roller vises som én rad («alle bidrag»); rollene hver for seg foldes ut med «Vis bidrag ▾» i raden
function renderSearchPeople(people, target = '#search-people') {
	const groups = [];
	for (const p of people) {
		const g = groups.at(-1);
		if (g && g.all && g.all.id === p.id && p.role !== 'all') g.roles.push(p);
		else groups.push(p.role === 'all' ? { all: p, roles: [] } : { single: p });
	}
	if (!groups.length) return void ($(target).innerHTML = '');
	// Punkt 338: bare de to første personene vises, resten med «Vis alle»; «Skjul» legger alle bort (huskes på enheten)
	const hidden = peopleHidden();
	const head = `<div class="flex items-center gap-3 text-sm"><span class="font-semibold text-amber-300">Personer <span class="font-normal text-slate-400">· ${groups.length}</span></span>
			<button data-people-toggle class="ml-auto rounded-full bg-slate-800 px-3 py-1 text-slate-200 ring-1 ring-slate-700 hover:ring-amber-400">${hidden ? 'Vis <span class="pil" aria-hidden="true"></span>' : 'Skjul <span class="pil pil-opp" aria-hidden="true"></span>'}</button></div>`;
	const cards = groups.map((g, i) =>
		`<div ${i >= PEOPLE_SHOWN ? 'data-people-extra class="hidden"' : ''}>${
			g.single
				? personCard(g.single)
				: `<div data-person-group>
				${personCard(g.all, g.roles)}
				<div data-roles class="mt-2 ml-6 hidden space-y-2">${g.roles.map((r) => personCard(r)).join('')}</div>
			</div>`
		}</div>`,
	);
	const extra = groups.length - PEOPLE_SHOWN;
	$(target).innerHTML =
		head +
		(hidden
			? ''
			: `<div class="space-y-2">${cards.join('')}</div>` +
				(extra > 0 ? `<button data-people-more class="w-full py-1 text-sm text-amber-300 hover:text-amber-200">Vis ${extra} ${extra === 1 ? 'person' : 'personer'} til <span class="pil" aria-hidden="true"></span></button>` : ''));
	$(target)._people = people;
}
// Personene i Søk, Bibliotek og Stream (punkt 338): to vises, resten med «Vis … til»; «Skjul» gjelder til man trykker «Vis»
const PEOPLE_SHOWN = 2;
const peopleHidden = () => localStorage.getItem('filmtips_skjul_personer') === '1';
const setPeopleHidden = (v) => {
	try {
		localStorage.setItem('filmtips_skjul_personer', v ? '1' : '0');
	} catch {}
};
// «Vis bidrag ▾» / «Skjul bidrag ▴» i Søk og Bibliotek
for (const sel of ['#search-people', '#lib-people']) {
	$(sel).addEventListener('click', (e) => {
		if (e.target.closest('[data-people-toggle]')) {
			setPeopleHidden(!peopleHidden());
			return renderSearchPeople($(sel)._people ?? [], sel);
		}
		const more = e.target.closest('[data-people-more]');
		if (more) {
			$(sel).querySelectorAll('[data-people-extra]').forEach((x) => x.classList.remove('hidden'));
			return more.remove();
		}
		const t = e.target.closest('[data-roles-toggle]');
		if (!t) return;
		const box = t.closest('[data-person-group]').querySelector('[data-roles]');
		const open = box.classList.toggle('hidden') === false;
		t.firstElementChild.innerHTML = open ? 'Skjul bidrag <span class="pil pil-opp" aria-hidden="true"></span>' : 'Vis bidrag <span class="pil" aria-hidden="true"></span>';
	});
	// Raden med «alle roller» er en <div>: Enter åpner personsiden som for de andre radene
	$(sel).addEventListener('keydown', (e) => {
		if (e.key === 'Enter' && e.target.matches('div[data-director]')) e.target.click();
	});
}

// Antall treff over listen (punkt 312 for tagg, punkt 340 for sjanger og ellers): «1 234 TV-serier i sjangeren», «Viser 20 treff»
let searchTotal = null;
function renderSearchStatus() {
	const n = lastSearchResults.length;
	const [one, many] = searchKinds.length > 1 ? ['tittel', 'titler'] : searchKinds[0] === 'tv' ? ['TV-serie', 'TV-serier'] : ['film', 'filmer'];
	const count = (x) => `${Number(x).toLocaleString('nb-NO')} ${x === 1 ? one : many}`;
	const shown = n < searchTotal ? `, viser ${n.toLocaleString('nb-NO')}` : '';
	let text;
	if (!n && !$('#search-lib').innerHTML) text = searchScoped() ? 'Ingen treff med valgt sjanger, tagg og IMDb-karakter.' : 'Ingen treff.';
	else if (searchTotal != null && searchFacet.tag) text = `${count(searchTotal)} med taggen «${searchFacet.tag}»${searchFacet.genres.length || searchFacet.hideGenres.length || searchQuery ? ' som passer søket' : ''}${shown}.`;
	else if (searchTotal != null) text = `Ca. ${count(searchTotal)} med valgte sjangre${shown}.`;
	else if (n) text = `Viser ${count(n)}${searchMore ? ' (flere under)' : ''}.`;
	else text = '';
	$('#search-status').textContent = text;
}

async function search(q) {
	$('#search-status').textContent = 'Søker…';
	const seq = ++searchPeopleSeq;
	$('#search-people').innerHTML = '';
	$('#search-lib').innerHTML = '';
	// Personer og «Bare i biblioteket» bare i vanlig søk, ikke innenfor en sjanger eller tagg
	if (!searchScoped() && q.length >= 2) api('/api/search/people?q=' + encodeURIComponent(q))
		.then(({ results }) => seq === searchPeopleSeq && renderSearchPeople(results))
		.catch(() => {});
	// Filmer i biblioteket som ikke finnes som film hos TMDB (f.eks. Small Axe-filmene), på tittel, regissør eller medvirkende
	if (kan('library') && !searchScoped() && q.length >= 2) api('/api/library?notmdb=1&count=0&limit=12&q=' + encodeURIComponent(q))
		.then(({ results }) => {
			if (seq !== searchPeopleSeq || !results.length) return;
			const wrap = lib.view === 'list' ? 'space-y-2' : 'grid grid-cols-2 sm:grid-cols-3 gap-3';
			$('#search-lib').innerHTML = `<h3 class="mb-2 text-sm font-semibold text-amber-300">${ik('disc-3')} Bare i biblioteket</h3><div class="${wrap}">${results.map(libItemHtml).join('')}</div>`;
		})
		.catch(() => {});
	$('#search-more').innerHTML = '';
	try {
		const { results, more, next, total } = await api(searchParams(q));
		if (seq !== searchPeopleSeq) return; // et nyere søk er i gang
		imdbSeed(results);
		lastSearchResults = results;
		searchQuery = q;
		searchPage = next ?? 2; // neste side for «Vis flere treff»
		searchMore = !!more;
		searchTotal = total ?? null;
		renderSearchStatus();
		renderSearchResults();
	} catch (err) {
		$('#search-status').textContent = err.message;
	}
}

$('#search-lib').addEventListener('click', (e) => {
	const fix = e.target.closest('.fix-btn');
	if (fix) return openFix(JSON.parse(fix.dataset.fix));
	const ep = e.target.closest('.lib-item[data-episode]');
	if (ep) openEpisode(JSON.parse(ep.dataset.episode));
});
$('#search-more').addEventListener('click', async (e) => {
	const btn = e.target.closest('#search-more-btn');
	if (!btn) return;
	const seq = searchPeopleSeq;
	btn.disabled = true;
	btn.textContent = 'Henter…';
	try {
		const { results, more, next } = await api(searchParams(searchQuery, searchPage));
		if (seq !== searchPeopleSeq) return;
		imdbSeed(results);
		const seen = new Set(lastSearchResults.map((m) => `${m.media_type}:${m.id}`));
		lastSearchResults = [...lastSearchResults, ...results.filter((m) => !seen.has(`${m.media_type}:${m.id}`))];
		searchPage = next ?? searchPage + 1;
		searchMore = !!more && results.length > 0;
		renderSearchStatus();
		renderSearchResults();
	} catch (err) {
		btn.disabled = false;
		btn.textContent = 'Vis flere treff';
		$('#search-status').textContent = err.message;
	}
});
$('#results').addEventListener('click', (e) => {
	const btn = e.target.closest('.movie');
	if (btn) openMovie(JSON.parse(btn.dataset.movie));
});

// Liten sidetittel i topplinjen når den store er rullet ut av syne (designrunde 5, punkt 418)
if ('IntersectionObserver' in window)
	new IntersectionObserver(([e]) => document.body.classList.toggle('tittel-ute', !e.isIntersecting && e.boundingClientRect.top < 0)).observe($('#side-tittel'));

// Første gang (punkt 425): «Ny her? Se hvordan Filmtip virker». Lukkes for godt med ✕ eller når Hjelp åpnes herfra.
{
	const NOKKEL = 'filmtip_hjelp_tips';
	let sett = true;
	try { sett = !!localStorage.getItem(NOKKEL); } catch {}
	const ferdig = () => {
		try { localStorage.setItem(NOKKEL, '1'); } catch {}
		$('#hjelp-tips').classList.add('hidden');
	};
	$('#hjelp-tips').classList.toggle('hidden', sett);
	$('#hjelp-tips-lukk').addEventListener('click', ferdig);
	$('#hjelp-tips-lenke').addEventListener('click', ferdig);
}
