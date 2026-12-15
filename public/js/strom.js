// Strømmekatalog «Stream» (punkt 222): velg en strømmetjeneste i Norge og se alle filmene der, åpnes fra knappen under søkefeltet i Søk.
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.

const STREAM_GENRES = [
	[28, 'Action'], [12, 'Adventure'], [16, 'Animation'], [35, 'Comedy'], [80, 'Crime'], [99, 'Documentary'], [18, 'Drama'], [10751, 'Family'],
	[14, 'Fantasy'], [36, 'History'], [27, 'Horror'], [10402, 'Music'], [9648, 'Mystery'], [10749, 'Romance'], [878, 'Science Fiction'],
	[10770, 'TV Movie'], [53, 'Thriller'], [10752, 'War'], [37, 'Western'],
];
// Egne sjangre for TV-serier hos TMDB (punkt 243); noen id-er er felles med film
const STREAM_TV_GENRES = [
	[10759, 'Action & Adventure'], [16, 'Animation'], [35, 'Comedy'], [80, 'Crime'], [99, 'Documentary'], [18, 'Drama'], [10751, 'Family'],
	[10762, 'Kids'], [9648, 'Mystery'], [10763, 'News'], [10764, 'Reality'], [10765, 'Sci-Fi & Fantasy'], [10766, 'Soap'], [10767, 'Talk'],
	[10768, 'War & Politics'], [37, 'Western'],
];
const STREAM_LANGS = ['en', 'no', 'sv', 'da', 'fi', 'is', 'fr', 'de', 'it', 'es', 'pt', 'nl', 'pl', 'ru', 'ja', 'ko', 'zh', 'cn', 'hi', 'fa', 'tr', 'ar'];
// sel = valgte tjenester (punkt 229: flere samtidig). items = titlene vist så langt fra den lagrede katalogen.
// kinds = filmer og/eller TV-serier, person = { id, name } når bare én persons titler vises (punkt 243).
// sync er nøklet på «type:tjeneste», f.eks. «tv:8».
// title = tekst i søkefeltet (søk på tittel, punkt 276); showAll = vis alle tjenestene, ikke bare de 12 mest populære.
// Avkrysningen «Velg alle 12» (punkt 278) velger eller fjerner alle de 12 mest populære tjenestene på én gang.
// genres = sjangre som må være med, noGenres = sjangre som er valgt bort (punkt 301; før én sjanger i genre).
const streamUi = { providers: null, sel: [], kinds: ['movie'], person: null, title: '', showAll: false, genres: [], noGenres: [], genreOpen: false, lang: '', sort: 'popular', hideSeen: false, items: [], total: 0, all: 0, seen: 0, more: false, catalog: [], sync: {}, loading: false, seq: 0, lastKey: null };
try {
	const saved = JSON.parse(localStorage.getItem('filmtips_stream') || '{}');
	if (!Array.isArray(saved.sel)) saved.sel = saved.provider ? [saved.provider] : []; // lagret før punkt 229: én tjeneste
	delete saved.provider;
	if (!Array.isArray(saved.kinds) || !saved.kinds.length) saved.kinds = ['movie'];
	if (!Array.isArray(saved.genres)) saved.genres = saved.genre ? [Number(saved.genre)] : []; // lagret før punkt 301: én sjanger
	if (!Array.isArray(saved.noGenres)) saved.noGenres = [];
	delete saved.genre;
	Object.assign(streamUi, saved);
} catch {}
const saveStreamUi = () => {
	try {
		const { sel, kinds, genres, noGenres, lang, sort, hideSeen, showAll } = streamUi;
		localStorage.setItem('filmtips_stream', JSON.stringify({ sel, kinds, genres, noGenres, lang, sort, hideSeen, showAll }));
	} catch {}
};
const tall = (n) => Number(n).toLocaleString('nb-NO');

// Knappen under søkefeltet i Søk åpner Stream (punkt 225; lå under Lister i punkt 222)
$('#search-stream').addEventListener('click', () => setTab('stream'));
$('#stream-back').addEventListener('click', () => setTab('search'));

function streamProviderBtn(p) {
	const on = streamUi.sel.includes(p.id);
	const logo = p.logo_path ? `<img src="${IMG}w92${esc(p.logo_path)}" alt="" loading="lazy" class="h-6 w-6 rounded" />` : '';
	return `<button data-stream-provider="${p.id}" aria-pressed="${on}" class="flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm ${on ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-800 text-slate-200 hover:ring-2 hover:ring-amber-400'}">${on ? '✓ ' : ''}${logo}${esc(p.name)}</button>`;
}

function renderStreamControls() {
	const ps = streamUi.providers ?? [];
	// De 12 mest populære i Norge vises alltid (punkt 276 og 278). Resten vises med «Vis alle tjenester»; valgte tjenester
	// utenom de 10 vises uansett, så de kan velges bort igjen.
	const top = ps.filter((p) => p.top);
	const rest = ps.filter((p) => !p.top);
	const shown = streamUi.showAll ? rest : rest.filter((p) => streamUi.sel.includes(p.id));
	$('#stream-providers').innerHTML = [...top, ...shown].map(streamProviderBtn).join('');
	$('#stream-show-all').checked = !!streamUi.showAll;
	const onTop = top.filter((p) => streamUi.sel.includes(p.id)).length;
	$('#stream-all-top').checked = top.length > 0 && onTop === top.length;
	$('#stream-all-top').indeterminate = onTop > 0 && onTop < top.length;
	$('#stream-all-top-text').textContent = `Velg alle ${tall(top.length)}`;
	$('#stream-all-top-label').classList.toggle('hidden', !top.length);
	$('#stream-show-all-label').classList.toggle('hidden', !rest.length);
	$('#stream-show-all-count').textContent = rest.length ? `(${tall(ps.length)})` : '';
	$('#stream-kinds').innerHTML = [['movie', 'film', 'Filmer'], ['tv', 'tv', 'TV-serier']]
		.map(([k, icon, label]) => {
			const on = streamUi.kinds.includes(k);
			return `<button data-stream-kind="${k}" aria-pressed="${on}" class="flex items-center gap-1.5 rounded-full px-3 py-1 text-sm ${on ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-800 text-slate-200 hover:ring-2 hover:ring-amber-400'}">${on ? '✓' : ik(icon)} ${label}</button>`;
		})
		.join('');
	renderStreamPerson();
	const opt = (v, label, sel) => `<option value="${esc(v)}" ${sel ? 'selected' : ''}>${esc(label)}</option>`;
	renderStreamGenres();
	$('#stream-lang').innerHTML =
		opt('', 'Alle språk', !streamUi.lang) +
		STREAM_LANGS.map((c) => [c, c === 'cn' ? 'Kantonesisk' : langName(c)])
			.sort((a, b) => a[1].localeCompare(b[1], 'nb'))
			.map(([c, label]) => opt(c, label, streamUi.lang === c))
			.join('');
	$('#stream-sort').value = streamUi.sort;
	$('#stream-hide-seen').checked = !!streamUi.hideSeen;
}

// Sjangrene følger typen: film, TV-serier eller begge (samme id kun én gang), sortert etter norsk navn
function streamGenreList() {
	const genres = new Map();
	if (streamUi.kinds.includes('movie')) for (const [id, name] of STREAM_GENRES) genres.set(id, name);
	if (streamUi.kinds.includes('tv')) for (const [id, name] of STREAM_TV_GENRES) if (!genres.has(id)) genres.set(id, name);
	return [...genres].map(([id, name]) => [id, genreName(name)]).sort((a, b) => a[1].localeCompare(b[1], 'nb'));
}

// Sjangre med og uten (punkt 301): hver sjanger er en knapp som trykkes rundt nøytral → med (✓, gul) → uten (✕, rød) → nøytral.
// Knappen i filterraden oppsummerer valget, f.eks. «Action, uten Animasjon, Barn».
function renderStreamGenres() {
	const list = streamGenreList();
	const ok = new Set(list.map(([id]) => id));
	streamUi.genres = streamUi.genres.map(Number).filter((id) => ok.has(id));
	streamUi.noGenres = streamUi.noGenres.map(Number).filter((id) => ok.has(id) && !streamUi.genres.includes(id));
	const label = new Map(list);
	const names = (ids) => ids.map((id) => label.get(id)).sort((a, b) => a.localeCompare(b, 'nb')).join(', ');
	const on = streamUi.genres.length, off = streamUi.noGenres.length;
	const summary = [on ? names(streamUi.genres) : off ? 'Alle' : 'Alle sjangre', off ? `uten ${names(streamUi.noGenres)}` : ''].filter(Boolean).join(', ');
	const btn = $('#stream-genre');
	btn.textContent = `${summary} ${streamUi.genreOpen ? '▴' : '▾'}`;
	btn.title = `Sjangre: ${summary}`;
	btn.setAttribute('aria-expanded', String(streamUi.genreOpen));
	btn.classList.toggle('ring-2', on + off > 0);
	btn.classList.toggle('ring-amber-400', on + off > 0);
	$('#stream-genre-panel').classList.toggle('hidden', !streamUi.genreOpen);
	$('#stream-genre-chips').innerHTML = list
		.map(([id, name]) => {
			const state = streamUi.genres.includes(id) ? 'med' : streamUi.noGenres.includes(id) ? 'uten' : '';
			const cls = state === 'med' ? 'bg-amber-400 text-slate-900 font-semibold' : state === 'uten' ? 'bg-red-700 text-white font-semibold' : 'bg-slate-700 text-slate-200 hover:ring-2 hover:ring-amber-400';
			const mark = state === 'med' ? '✓ ' : state === 'uten' ? '✕ ' : '';
			const aria = state === 'med' ? 'tatt med' : state === 'uten' ? 'valgt bort' : 'ikke valgt';
			return `<button type="button" data-stream-genre="${id}" aria-label="${esc(name)}: ${aria}" class="rounded-full px-3 py-1 text-sm ${cls}">${mark}${esc(name)}</button>`;
		})
		.join('');
}

async function loadStream() {
	if (!streamUi.providers) {
		$('#stream-status').textContent = 'Henter strømmetjenestene…';
		try {
			streamUi.providers = (await api('/api/stream/providers')).results;
		} catch (err) {
			$('#stream-status').textContent = err.message;
			return;
		}
	}
	streamUi.sel = streamUi.sel.filter((id) => streamUi.providers.some((p) => p.id === id));
	renderStreamControls();
	applyLibView();
	await fetchStream(true);
}

// Søkefeltet (punkt 276): teksten søker på tittel i katalogen, og forslag fra personsøket vises under mens man skriver.
// Trykk på en person viser bare den personens titler (punkt 243); valgt person står som en brikke med ✕.
function renderStreamPerson() {
	const p = streamUi.person;
	$('#stream-person-chip').innerHTML = p
		? `<span class="mb-2 inline-flex items-center gap-2 rounded-full bg-amber-400 py-1 pl-3 pr-1 text-sm font-semibold text-slate-900">${esc(p.name)}<button id="stream-person-clear" class="knapp-ik rounded-full hover:bg-amber-300" aria-label="Fjern personen" title="Vis alle igjen">${ik('x')}</button></span>`
		: '';
	$('#stream-person').placeholder = p ? `Søk på tittel blant titlene til ${p.name}…` : 'Tittel, regissør eller skuespiller…';
}
let streamPersonTimer = null;
let streamTitleTimer = null;
$('#stream-person').addEventListener('input', (e) => {
	clearTimeout(streamPersonTimer);
	clearTimeout(streamTitleTimer);
	const q = e.target.value.trim();
	const box = $('#stream-person-hits');
	// Tittelsøket: listen oppdateres litt etter at man har sluttet å skrive
	if (q !== streamUi.title)
		streamTitleTimer = setTimeout(() => {
			streamUi.title = q;
			fetchStream(true);
		}, 350);
	if (q.length < 3 || streamUi.person) return void (box.innerHTML = '');
	streamPersonTimer = setTimeout(async () => {
		try {
			const r = await api(`/api/search/people?q=${encodeURIComponent(q)}`);
			if ($('#stream-person').value.trim() !== q || streamUi.person) return;
			const seen = new Set();
			const people = r.results.filter((p) => !seen.has(p.id) && seen.add(p.id)).slice(0, 5);
			box.innerHTML = people.length
				? `<p class="px-3 pt-2 text-xs text-slate-400">Personer – trykk for å se titlene deres. Listen under viser titler med «${esc(q)}».</p>` +
					people
						.map((p) => `<button data-stream-person='${esc(JSON.stringify({ id: p.id, name: p.name }))}' class="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-slate-700">
						<span class="h-8 w-8 shrink-0 overflow-hidden rounded-full bg-slate-700">${p.profile_path ? `<img src="${IMG}w92${esc(p.profile_path)}" alt="" class="h-full w-full object-cover" />` : ''}</span>
						<span class="min-w-0"><b>${esc(p.name)}</b>${p.known_for?.length ? `<span class="block truncate text-xs text-slate-400">${esc(p.known_for.join(', '))}</span>` : ''}</span></button>`)
						.join('')
				: '';
		} catch {}
	}, 300);
});
// Enter eller Esc lukker personforslagene og søker med en gang
$('#stream-person').addEventListener('keydown', (e) => {
	if (e.key !== 'Enter' && e.key !== 'Escape') return;
	clearTimeout(streamPersonTimer);
	$('#stream-person-hits').innerHTML = '';
	const q = e.target.value.trim();
	if (e.key === 'Enter' && q !== streamUi.title) {
		clearTimeout(streamTitleTimer);
		streamUi.title = q;
		fetchStream(true);
	}
});
$('#stream-person-hits').addEventListener('click', (e) => {
	const b = e.target.closest('[data-stream-person]');
	if (!b) return;
	streamUi.person = JSON.parse(b.dataset.streamPerson);
	// Teksten var personens navn, ikke en tittel: tøm feltet og tittelsøket
	$('#stream-person').value = '';
	$('#stream-person').dispatchEvent(new Event('input')); // skjuler × og forslagene
	clearTimeout(streamTitleTimer);
	streamUi.title = '';
	renderStreamPerson();
	fetchStream(true);
});
$('#stream-person-chip').addEventListener('click', (e) => {
	if (!e.target.closest('#stream-person-clear')) return;
	streamUi.person = null;
	renderStreamPerson();
	$('#stream-person').focus();
	fetchStream(true);
});
$('#stream-kinds').addEventListener('click', (e) => {
	const b = e.target.closest('[data-stream-kind]');
	if (!b) return;
	const k = b.dataset.streamKind;
	const next = streamUi.kinds.includes(k) ? streamUi.kinds.filter((x) => x !== k) : [...streamUi.kinds, k];
	if (!next.length) return; // minst én må være valgt
	streamUi.kinds = ['movie', 'tv'].filter((x) => next.includes(x));
	saveStreamUi();
	renderStreamControls();
	fetchStream(true);
});

const streamName = (id) => (streamUi.providers ?? []).find((p) => p.id === id)?.name ?? 'Tjenesten';

// Henter neste 60 filmer fra den lagrede katalogen (punkt 229). Sortering, filtre og «Skjul sette» gjelder hele katalogen.
async function fetchStream(reset) {
	const seq = reset ? ++streamUi.seq : streamUi.seq;
	if (reset) {
		streamUi.items = [];
		streamUi.more = false;
		streamUi.total = 0;
	}
	if (!streamUi.sel.length) {
		streamUi.catalog = [];
		streamUi.loading = false; // et svar som er på vei, gjelder ikke lenger (seq er økt)
		renderStream(true);
		return;
	}
	streamUi.loading = true;
	$('#stream-more').classList.add('hidden');
	if (reset) $('#stream-status').textContent = streamUi.person ? `Henter titlene til ${streamUi.person.name}…` : 'Henter…';
	try {
		const q = new URLSearchParams({ providers: streamUi.sel.join(','), kinds: streamUi.kinds.join(','), sort: streamUi.sort, offset: String(streamUi.items.length) });
		if (streamUi.person) q.set('person', streamUi.person.id);
		if (streamUi.title) q.set('q', streamUi.title);
		if (streamUi.genres.length) q.set('genre', streamUi.genres.join(','));
		if (streamUi.noGenres.length) q.set('no_genre', streamUi.noGenres.join(','));
		if (streamUi.lang) q.set('lang', streamUi.lang);
		if (streamUi.hideSeen) q.set('hide_seen', '1');
		const d = await api(`/api/stream?${q}`);
		if (seq !== streamUi.seq) return; // brukeren har valgt noe annet i mellomtiden
		const have = new Set(streamUi.items.map(streamKey));
		const fresh = d.results.filter((m) => !have.has(streamKey(m)));
		streamUi.items.push(...fresh);
		Object.assign(streamUi, { total: d.total, all: d.all, seen: d.seen, more: d.more, catalog: d.catalog });
		streamUi.loading = false;
		renderStream(reset, reset ? streamUi.items : fresh);
		// Kataloger som mangler eller er over et døgn gamle hentes fra TMDB (i bakgrunnen; gamle vises så lenge)
		for (const c of d.catalog) if (c.state !== 'ready' && !streamUi.sync[`${c.kind}:${c.provider}`]) syncCatalog(c.provider, c.kind);
	} catch (err) {
		streamUi.loading = false;
		if (seq === streamUi.seq) $('#stream-status').textContent = err.message;
	}
}

const streamKey = (m) => `${m.media_type === 'tv' ? 'tv' : 'movie'}:${m.id}`;
const streamWanted = (provider, kind) => streamUi.sel.includes(provider) && streamUi.kinds.includes(kind);

// Henter hele katalogen til en tjeneste (filmer eller TV-serier), 20 sider om gangen, og viser framdriften. Listen
// lastes på nytt underveis når tjenesten ikke hadde noe fra før, og når hentingen er ferdig.
// Høyst 3 kataloger hentes samtidig (punkt 278: «Velg alle 12» kan starte 24 hentinger); de andre venter i kø.
const STREAM_SYNC_MAX = 3;
let streamSyncRunning = 0;
const streamSyncQueue = [];
const streamSyncSlot = () => (streamSyncRunning < STREAM_SYNC_MAX ? (streamSyncRunning++, Promise.resolve()) : new Promise((r) => streamSyncQueue.push(r)));
const streamSyncRelease = () => {
	const next = streamSyncQueue.shift();
	if (next) next(); // plassen går rett videre til den neste i køen
	else streamSyncRunning--;
};
async function syncCatalog(provider, kind = 'movie') {
	const key = `${kind}:${provider}`;
	const st = (streamUi.sync[key] = { provider, kind, fetched: 0, pages: null, failed: false, waiting: true });
	renderStreamStatus();
	await streamSyncSlot();
	st.waiting = false;
	try {
		// Valgt bort mens den ventet: hent senere
		if (!streamWanted(provider, kind)) return void delete streamUi.sync[key];
		await syncCatalogRun(provider, kind, key, st);
	} finally {
		streamSyncRelease();
	}
}
async function syncCatalogRun(provider, kind, key, st) {
	const hadFilms = streamUi.catalog.find((c) => c.provider === provider && c.kind === kind)?.state === 'stale';
	let n = 0;
	try {
		for (; n < 600; n++) {
			const r = await api('/api/stream/sync', { method: 'POST', body: JSON.stringify({ provider, kind }) });
			Object.assign(st, { fetched: r.fetched, pages: r.pages });
			if (r.done) break;
			if (!streamWanted(provider, kind)) return void delete streamUi.sync[key]; // valgt bort: fortsett senere
			if (!hadFilms && n % 3 === 0 && !streamUi.loading) fetchStream(true);
			else renderStreamStatus();
		}
	} catch {
		st.failed = true;
		renderStreamStatus();
		return;
	}
	delete streamUi.sync[key];
	if (streamWanted(provider, kind)) fetchStream(true);
}

// Små logoer for tjenestene tittelen ligger på, når flere tjenester er valgt eller en person vises
function streamProviderLogos(m) {
	if ((streamUi.sel.length < 2 && !streamUi.person) || !m.providers?.length) return '';
	return m.providers
		.map((id) => (streamUi.providers ?? []).find((p) => p.id === id))
		.filter(Boolean)
		.map((p) => (p.logo_path ? `<img src="${IMG}w92${esc(p.logo_path)}" alt="${esc(p.name)}" title="${esc(p.name)}" loading="lazy" class="h-5 w-5 rounded" />` : `<span class="rounded bg-slate-700 px-1 text-[10px]">${esc(p.name)}</span>`))
		.join('');
}

function streamMarks(m) {
	return [
		m.seen ? `<span class="rounded bg-emerald-600/80 px-1.5 py-0.5 text-[11px] font-semibold text-white">${EYE} Sett</span>` : '',
		m.want ? `<span class="rounded bg-sky-600/80 px-1.5 py-0.5 text-[11px] font-semibold text-white">${ik('target')} Vil se</span>` : '',
	].join(' ');
}

function streamItemHtml(m) {
	const tvTag = m.media_type === 'tv' && streamUi.kinds.length > 1 ? `<span class="rounded bg-slate-700 px-1.5 py-0.5 text-[11px] font-semibold text-slate-200">TV</span>` : '';
	const data = esc(JSON.stringify({ id: m.id, media_type: m.media_type === 'tv' ? 'tv' : 'movie', title: m.title, year: m.year, poster_path: m.poster_path, overview: m.overview }));
	const marks = streamMarks(m) + (tvTag ? ` ${tvTag}` : '');
	const logos = streamProviderLogos(m);
	if (lib.view === 'list') {
		return filmRow({
			attr: `data-stream-movie='${data}'`,
			poster: m.poster_path,
			title: m.title,
			directors: m.director,
			year: m.year,
			rating: m.avg_rating,
			formats: m.library_formats,
			runtime: rtOf(m),
			genres: m.genres,
			dim: m.seen && !m.want,
			notes:
				(m.original_title && m.original_title !== m.title ? `<div class="text-xs text-slate-500">${esc(m.original_title)}</div>` : '') +
				(marks || logos ? `<div class="flex flex-wrap items-center gap-1">${marks}${logos}</div>` : ''),
		});
	}
	return `<button data-stream-movie='${data}' class="relative flex flex-col justify-start text-left bg-slate-800 plakatkort overflow-hidden hover:ring-2 hover:ring-amber-400">
			<div class="relative aspect-[2/3] bg-slate-700">${posterTag(m.poster_path, m.title)}${marks ? `<div class="absolute left-1 top-1 flex flex-col items-start gap-1">${marks}</div>` : ''}</div>
			<div class="p-2">
				${gridTitle(m.title, m.avg_rating)}
				<div class="text-xs text-slate-400">${withRuntime(esc(m.year ?? ''), rtOf(m))}</div>
				${genreLine(m.genres)}
				${libBadge(m.library_formats)}
				${logos ? `<div class="mt-1 flex flex-wrap gap-1">${logos}</div>` : ''}
			</div>
		</button>`;
}

// Overskrift per bokstav (Tittel A–Å) eller per år (Nyeste / Eldste, bare i listevisning, som i Bibliotek)
function streamHeading(m) {
	let key = null;
	if (streamUi.sort === 'title') {
		const ch = (m.title || '').trim().charAt(0).toLocaleUpperCase('nb');
		key = /\p{L}/u.test(ch) ? ch : '#';
	} else if ((streamUi.sort === 'new' || streamUi.sort === 'old') && lib.view === 'list') key = m.year ? String(m.year) : 'Ukjent år';
	if (key === null || key === streamUi.lastKey) return '';
	streamUi.lastKey = key;
	return lib.view === 'list'
		? `<h3 class="bg-slate-900 px-3 py-1 text-sm font-semibold text-amber-300">${esc(key)}</h3>`
		: `<h3 class="col-span-full text-sm font-semibold text-amber-300 mt-3 first:mt-0">${esc(key)}</h3>`;
}

// reset = tegn hele listen på nytt; ellers legges bare nye filmer til nederst
function renderStream(reset = true, add = []) {
	const list = lib.view === 'list';
	const el = $('#stream-list');
	el.className = list ? 'mt-3 empty:hidden rounded-xl overflow-hidden border border-slate-700' : 'mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3';
	if (reset) {
		streamUi.lastKey = null;
		el.innerHTML = streamUi.items.map((m) => streamHeading(m) + streamItemHtml(m)).join('');
	} else el.insertAdjacentHTML('beforeend', add.map((m) => streamHeading(m) + streamItemHtml(m)).join(''));
	if (streamUi.loading) return;
	$('#stream-more').classList.toggle('hidden', !streamUi.more);
	renderStreamStatus();
}

function renderStreamStatus() {
	if (!streamUi.sel.length) return void ($('#stream-status').textContent = 'Velg en eller flere tjenester over.');
	// Mange tjenester (f.eks. «Velg alle 12») gir en for lang linje med navn
	const names = streamUi.sel.length > 3 ? `${streamUi.sel.length} tjenester` : streamUi.sel.map(streamName).join(' + ');
	const syncing = Object.values(streamUi.sync).filter((s) => streamWanted(s.provider, s.kind));
	const what = (k) => (k === 'tv' ? 'TV-seriene' : 'filmene');
	// Med mange kataloger på vei (f.eks. etter «Velg alle 12», punkt 278) vises de som venter, som ett tall
	const waiting = syncing.filter((s) => s.waiting && !s.failed).length;
	const progress = [
		...syncing
			.filter((s) => s.failed || !s.waiting)
			.map((s) => (s.failed ? `Kunne ikke hente alle ${what(s.kind)} på ${streamName(s.provider)} fra TMDB, prøv igjen senere.` : `Henter ${what(s.kind)} på ${streamName(s.provider)}${s.pages ? `: ${tall(s.fetched)} av ${tall(s.pages)} sider` : ' …'}`)),
		waiting ? `${tall(waiting)} ${waiting === 1 ? 'katalog venter' : 'kataloger venter'} på tur.` : '',
	]
		.filter(Boolean)
		.join(' ');
	const filtered = (streamUi.title ? ` med «${streamUi.title}» i tittelen` : '') + (streamUi.person ? ` med ${streamUi.person.name}` : '') + (streamUi.genres.length || streamUi.noGenres.length || streamUi.lang ? ' med dette filteret' : '');
	const [one, many] = streamUi.kinds.length > 1 ? ['tittel', 'titler'] : streamUi.kinds[0] === 'tv' ? ['TV-serie', 'TV-serier'] : ['film', 'filmer'];
	let text;
	if (!streamUi.all) text = syncing.length ? '' : `${names}: ingen ${many}${filtered}.${streamUi.person && !streamUi.title ? '' : streamUi.title ? ' Prøv et annet ord, eller flere tjenester.' : ' Prøv et annet filter.'}`;
	else
		text =
			`${names}: ${tall(streamUi.all)} ${streamUi.all === 1 ? one : many}${filtered}` +
			(streamUi.seen ? `, du har sett ${tall(streamUi.seen)}` : '') +
			(streamUi.hideSeen && streamUi.seen ? ` (skjult, ${tall(streamUi.total)} igjen)` : '') +
			`. Viser ${tall(streamUi.items.length)}.` +
			(streamUi.catalog.some((c) => c.total_results > 10000) ? ' TMDB gir høyst 10 000 titler per tjeneste.' : '');
	$('#stream-status').textContent = [text, progress].filter(Boolean).join(' ');
}

// Tjenestene er av/på-knapper: trykk for å ta med eller fjerne en tjeneste (punkt 229)
const toggleStreamProvider = (id) => {
	streamUi.sel = streamUi.sel.includes(id) ? streamUi.sel.filter((x) => x !== id) : [...streamUi.sel, id];
	saveStreamUi();
	renderStreamControls();
	fetchStream(true);
};
$('#stream-providers').addEventListener('click', (e) => {
	const b = e.target.closest('[data-stream-provider]');
	if (b) toggleStreamProvider(Number(b.dataset.streamProvider));
});
$('#stream-all-top').addEventListener('change', (e) => {
	const top = (streamUi.providers ?? []).filter((p) => p.top).map((p) => p.id);
	streamUi.sel = e.target.checked ? [...new Set([...streamUi.sel, ...top])] : streamUi.sel.filter((id) => !top.includes(id));
	saveStreamUi();
	renderStreamControls();
	fetchStream(true);
});
$('#stream-show-all').addEventListener('change', (e) => {
	streamUi.showAll = e.target.checked;
	saveStreamUi();
	renderStreamControls();
});
$('#stream-genre').addEventListener('click', () => {
	streamUi.genreOpen = !streamUi.genreOpen;
	renderStreamGenres();
});
$('#stream-genre-close').addEventListener('click', () => {
	streamUi.genreOpen = false;
	renderStreamGenres();
});
$('#stream-genre-clear').addEventListener('click', () => {
	if (!streamUi.genres.length && !streamUi.noGenres.length) return;
	streamUi.genres = [];
	streamUi.noGenres = [];
	saveStreamUi();
	renderStreamGenres();
	fetchStream(true);
});
// Nøytral → med → uten → nøytral. Panelet holdes åpent, så flere sjangre kan velges etter hverandre.
$('#stream-genre-chips').addEventListener('click', (e) => {
	const b = e.target.closest('[data-stream-genre]');
	if (!b) return;
	const id = Number(b.dataset.streamGenre);
	if (streamUi.genres.includes(id)) {
		streamUi.genres = streamUi.genres.filter((x) => x !== id);
		streamUi.noGenres = [...streamUi.noGenres, id];
	} else if (streamUi.noGenres.includes(id)) streamUi.noGenres = streamUi.noGenres.filter((x) => x !== id);
	else streamUi.genres = [...streamUi.genres, id];
	saveStreamUi();
	renderStreamGenres();
	fetchStream(true);
});
for (const [id, key] of [['#stream-lang', 'lang'], ['#stream-sort', 'sort']]) {
	$(id).addEventListener('change', (e) => {
		streamUi[key] = e.target.value;
		saveStreamUi();
		fetchStream(true);
	});
}
$('#stream-hide-seen').addEventListener('change', (e) => {
	streamUi.hideSeen = e.target.checked;
	saveStreamUi();
	fetchStream(true);
});
$('#stream-more').addEventListener('click', () => {
	if (!streamUi.loading) fetchStream(false);
});
$('#stream-list').addEventListener('click', (e) => {
	const b = e.target.closest('[data-stream-movie]');
	if (b) openMovie(JSON.parse(b.dataset.streamMovie));
});

// Kalles når filmvinduet lukkes mens Stream vises: hent merkene (Sett, Vil se, karakter) på nytt for tittelen som var åpen
async function refreshStreamMarks() {
	if (!currentModalMovie) return;
	const key = streamKey(currentModalMovie);
	const m = streamUi.items.find((x) => streamKey(x) === key);
	if (!m) return;
	try {
		const [r] = (await api(`/api/stream/marks?ids=${m.id}&type=${m.media_type === 'tv' ? 'tv' : 'movie'}`)).results;
		if (r && (r.seen !== m.seen || r.want !== m.want || r.my_rating !== m.my_rating)) {
			Object.assign(m, { seen: r.seen, want: r.want, my_rating: r.my_rating });
			renderStream();
		}
	} catch {}
}
