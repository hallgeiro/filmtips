// Strømmekatalog «Stream» (punkt 222): velg en strømmetjeneste i Norge og se alle filmene der, åpnes fra knappen under søkefeltet i Søk.
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.

// Sjangrene i Stream er de felles sjangrene (GENRE_GROUPS i felles.js, punkt 327)
const STREAM_LANGS = ['en', 'no', 'sv', 'da', 'fi', 'is', 'fr', 'de', 'it', 'es', 'pt', 'nl', 'pl', 'ru', 'ja', 'ko', 'zh', 'cn', 'hi', 'fa', 'tr', 'ar'];
// sel = valgte tjenester (punkt 229: flere samtidig). items = titlene vist så langt fra den lagrede katalogen.
// kinds = filmer og/eller TV-serier, person = { id, name } når bare én persons titler vises (punkt 243).
// sync er nøklet på «type:tjeneste», f.eks. «tv:8».
// title = tekst i søkefeltet (søk på tittel, punkt 276); showAll = vis alle tjenestene, ikke bare de 12 mest populære.
// Avkrysningen «Velg alle 12» (punkt 278) velger eller fjerner alle de 12 mest populære tjenestene på én gang.
// genres = de avkryssede sjangrene (punkt 322: bare titler der alle sjangrene er krysset av; før én sjanger i genre, og
// «med/uten» i punkt 301 og 321; minst én fra punkt 331). hideGenres = «Skjul titler med» (punkt 332). genreOpen = om sjangerlisten er åpen.
const streamUi = { providers: null, sel: [], kinds: ['movie'], person: null, title: '', showAll: false, genres: [], hideGenres: [], genreOpen: false, lang: '', sort: 'popular', hideSeen: false, items: [], total: 0, all: 0, seen: 0, more: false, catalog: [], sync: {}, loading: false, seq: 0, lastKey: null };
try {
	const saved = JSON.parse(localStorage.getItem('filmtips_stream') || '{}');
	if (!Array.isArray(saved.sel)) saved.sel = saved.provider ? [saved.provider] : []; // lagret før punkt 229: én tjeneste
	delete saved.provider;
	if (!Array.isArray(saved.kinds) || !saved.kinds.length) saved.kinds = ['movie'];
	if (!Array.isArray(saved.genres)) saved.genres = saved.genre ? [Number(saved.genre)] : []; // lagret før punkt 301: én sjanger
	delete saved.noGenres; // fra punkt 301/321
	if (!Array.isArray(saved.hideGenres)) saved.hideGenres = [];
	delete saved.genre;
	Object.assign(streamUi, saved);
} catch {}
const saveStreamUi = () => {
	try {
		const { sel, kinds, genres, hideGenres, lang, sort, hideSeen, showAll } = streamUi;
		localStorage.setItem('filmtips_stream', JSON.stringify({ sel, kinds, genres, hideGenres, lang, sort, hideSeen, showAll }));
	} catch {}
};
const tall = (n) => Number(n).toLocaleString('nb-NO');

// Knappen under søkefeltet i Søk åpner Stream (punkt 225; lå under Lister i punkt 222)
$('#search-stream').addEventListener('click', () => setTab('stream'));
$('#stream-back').addEventListener('click', () => setTab('search'));

function streamProviderBtn(p) {
	const on = streamUi.sel.includes(p.id);
	const logo = p.logo_path ? `<img src="${IMG}w92${esc(p.logo_path)}" alt="" loading="lazy" class="h-6 w-6 rounded" />` : '';
	return `<button data-stream-provider="${p.id}" aria-pressed="${on}" class="flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm ${on ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-800 text-slate-200 hover:ring-2 hover:ring-amber-400'}">${on ? ik('check') + ' ' : ''}${logo}${esc(p.name)}</button>`;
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
			return `<button data-stream-kind="${k}" aria-pressed="${on}" class="flex items-center gap-1.5 rounded-full px-3 py-1 text-sm ${on ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-800 text-slate-200 hover:ring-2 hover:ring-amber-400'}">${on ? ik('check') : ik(icon)} ${label}</button>`;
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
// De felles sjangrene (punkt 327) som finnes for valgt type, f.eks. ikke Skrekk når bare TV-serier er valgt
function streamGenreList() {
	return GENRE_GROUPS.filter((g) => streamUi.kinds.some((k) => g[k].length)).map((g) => [g.label, g.label]);
}

// Sjangerlisten (punkt 322, felles med Søk: genreButtonsHtml i felles.js). Sjangre som ikke finnes for valgt type (film/TV), tas bort.
const streamGenre = {
	get sel() { return streamUi.genres; },
	set sel(v) { streamUi.genres = v; },
	get hide() { return streamUi.hideGenres; },
	set hide(v) { streamUi.hideGenres = v; },
	get open() { return streamUi.genreOpen; },
	set open(v) { streamUi.genreOpen = v; },
};
function renderStreamGenres() {
	const list = streamGenreList();
	const ok = new Set(list.map(([id]) => id));
	streamUi.genres = streamUi.genres.filter((g) => ok.has(g)); // lagret før punkt 327 som TMDB-id-er: tas bort
	streamUi.hideGenres = streamUi.hideGenres.filter((g) => ok.has(g));
	$('#stream-genre').innerHTML = genreButtonsHtml('stream', list, streamUi.genres, streamUi.genreOpen, streamUi.hideGenres);
	$('#stream-genre-panel').innerHTML = genrePanelHtml('stream', list, streamUi.genres, streamUi.genreOpen, streamUi.hideGenres);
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
			streamPeople = { q, people: r.results.filter((p) => !seen.has(p.id) && seen.add(p.id)).slice(0, 5), all: false };
			renderStreamPeople();
		} catch {}
	}, 300);
});
// Personforslagene (punkt 338): to vises, resten med «Vis … til»; «Skjul» legger dem bort (samme valg som i Søk)
let streamPeople = { q: '', people: [], all: false };
function renderStreamPeople() {
	const { q, people, all } = streamPeople;
	const box = $('#stream-person-hits');
	if (!people.length) return void (box.innerHTML = '');
	const hidden = peopleHidden();
	const extra = people.length - PEOPLE_SHOWN;
	box.innerHTML =
		`<div class="flex items-center gap-2 px-3 pt-2 text-xs text-slate-400"><span class="min-w-0 flex-1">${hidden ? `Personer · ${people.length}` : `Personer – trykk for å se titlene deres. Listen under viser titler med «${esc(q)}».`}</span>
			<button data-stream-people-toggle class="shrink-0 rounded-full bg-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:text-amber-300">${hidden ? 'Vis <span class=\"pil\" aria-hidden=\"true\"></span>' : 'Skjul <span class="pil pil-opp" aria-hidden="true"></span>'}</button></div>` +
		(hidden
			? '<div class="h-2"></div>'
			: (all ? people : people.slice(0, PEOPLE_SHOWN))
					.map((p) => `<button data-stream-person='${esc(JSON.stringify({ id: p.id, name: p.name }))}' class="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-slate-700">
						<span class="h-8 w-8 shrink-0 overflow-hidden rounded-full bg-slate-700">${p.profile_path ? `<img src="${IMG}w92${esc(p.profile_path)}" alt="" class="h-full w-full object-cover" />` : ''}</span>
						<span class="min-w-0"><b>${esc(p.name)}</b>${p.known_for?.length ? `<span class="block truncate text-xs text-slate-400">${esc(p.known_for.join(', '))}</span>` : ''}</span></button>`)
					.join('') +
				(!all && extra > 0 ? `<button data-stream-people-more class="w-full px-3 py-2 text-left text-sm text-amber-300 hover:bg-slate-700">Vis ${extra} ${extra === 1 ? 'person' : 'personer'} til <span class="pil" aria-hidden="true"></span></button>` : ''));
}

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
	if (e.target.closest('[data-stream-people-toggle]')) {
		setPeopleHidden(!peopleHidden());
		return renderStreamPeople();
	}
	if (e.target.closest('[data-stream-people-more]')) {
		streamPeople.all = true;
		return renderStreamPeople();
	}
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
// quiet (punkt 393): oppdatering etter at en katalog er hentet. Lista blir stående til svaret er her, og byttes bare
// ut når den ikke er lengre enn første side (ellers ville du miste plassen du har bladd til); tallene oppdateres uansett.
async function fetchStream(reset, quiet = false) {
	if (quiet && streamUi.loading) return; // en vanlig henting er på vei og tar med det nye
	const seq = reset ? ++streamUi.seq : streamUi.seq;
	if (reset && !quiet) {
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
	if (!quiet) {
		streamUi.loading = true;
		$('#stream-more').classList.add('hidden');
		if (reset) $('#stream-status').textContent = streamUi.person ? `Henter titlene til ${streamUi.person.name}…` : 'Henter…';
	}
	try {
		const q = new URLSearchParams({ providers: streamUi.sel.join(','), kinds: streamUi.kinds.join(','), sort: streamUi.sort, offset: quiet ? '0' : String(streamUi.items.length) });
		if (streamUi.person) q.set('person', streamUi.person.id);
		if (streamUi.title) q.set('q', streamUi.title);
		if (streamUi.genres.length) q.set('only', streamUi.genres.join(','));
		if (streamUi.hideGenres.length) q.set('hide', streamUi.hideGenres.join(','));
		if (streamUi.lang) q.set('lang', streamUi.lang);
		if (streamUi.hideSeen) q.set('hide_seen', '1');
		const d = await api(`/api/stream?${q}`);
		if (seq !== streamUi.seq) return; // brukeren har valgt noe annet i mellomtiden
		if (quiet) {
			if (streamUi.loading) return; // en vanlig henting startet i mellomtiden og tar med det nye
			const replace = streamUi.items.length <= d.results.length;
			if (replace) streamUi.items = d.results;
			Object.assign(streamUi, { total: d.total, all: d.all, seen: d.seen, more: replace ? d.more : streamUi.items.length < d.total, catalog: d.catalog });
			if (replace) renderStream(true);
			else renderStreamStatus();
			return;
		}
		const have = new Set(streamUi.items.map(streamKey));
		const fresh = d.results.filter((m) => !have.has(streamKey(m)));
		streamUi.items.push(...fresh);
		Object.assign(streamUi, { total: d.total, all: d.all, seen: d.seen, more: d.more, catalog: d.catalog });
		streamUi.loading = false;
		renderStream(reset, reset ? streamUi.items : fresh);
		// Kataloger som mangler eller er over tre døgn gamle hentes fra TMDB (i bakgrunnen; gamle vises så lenge). Ellers
		// fornyes de av nattjobben (punkt 393).
		for (const c of d.catalog) if (c.state !== 'ready' && !streamUi.sync[`${c.kind}:${c.provider}`]) syncCatalog(c.provider, c.kind);
	} catch (err) {
		if (quiet) return; // lista som vises, gjelder fortsatt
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
// Lista oppdateres stille (punkt 393): underveis bare når tjenesten ikke hadde noe fra før, og ellers én gang når
// alle katalogene som hentes, er ferdige.
async function syncCatalogRun(provider, kind, key, st) {
	const hadFilms = streamUi.catalog.find((c) => c.provider === provider && c.kind === kind)?.state === 'stale';
	let n = 0;
	try {
		for (; n < 600; n++) {
			const r = await api('/api/stream/sync', { method: 'POST', body: JSON.stringify({ provider, kind }) });
			Object.assign(st, { fetched: r.fetched, pages: r.pages });
			if (r.done) break;
			if (!streamWanted(provider, kind)) return void delete streamUi.sync[key]; // valgt bort: fortsett senere
			if (!hadFilms && n % 3 === 0) fetchStream(true, true);
			else renderStreamStatus();
		}
	} catch {
		st.failed = true;
		renderStreamStatus();
		return;
	}
	delete streamUi.sync[key];
	if (!streamWanted(provider, kind)) return;
	const busy = Object.values(streamUi.sync).some((s) => !s.failed && streamWanted(s.provider, s.kind));
	if (busy) renderStreamStatus();
	else fetchStream(true, true);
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
			notes:
				(m.original_title && m.original_title !== m.title ? `<div class="text-xs text-slate-500">${esc(m.original_title)}</div>` : '') +
				(marks || logos ? `<div class="flex flex-wrap items-center gap-1">${marks}${logos}</div>` : ''),
		});
	}
	return `<button data-stream-movie='${data}' class="relative flex flex-col justify-start text-left bg-slate-800 plakatkort overflow-hidden hover:ring-2 hover:ring-amber-400">
			<div class="relative aspect-[2/3] bg-slate-700">${posterTag(m.poster_path, m.title, 'w342', { genres: m.genres, year: m.year, tv: m.media_type === 'tv' })}${marks ? `<div class="absolute left-1 top-1 flex flex-col items-start gap-1">${marks}</div>` : ''}</div>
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
		const ch = sortTitle(m.title).charAt(0).toLocaleUpperCase('nb'); // ordet etter «The», som sorteringen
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
	const filtered = (streamUi.title ? ` med «${streamUi.title}» i tittelen` : '') + (streamUi.person ? ` med ${streamUi.person.name}` : '') + (streamUi.genres.length || streamUi.hideGenres.length || streamUi.lang ? ' med dette filteret' : '');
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
for (const el of ['#stream-genre', '#stream-genre-panel'])
	for (const type of ['click', 'change'])
		$(el).addEventListener(type, (e) =>
			handleGenreEvent(e, 'stream', streamGenre, (changed) => {
				renderStreamGenres();
				if (!changed) return;
				saveStreamUi();
				fetchStream(true);
			}),
		);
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
