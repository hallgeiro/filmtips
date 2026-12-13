// Strømmekatalog «Stream» (punkt 222): velg en strømmetjeneste i Norge og se alle filmene der, åpnes fra knappen under søkefeltet i Søk.
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.

const STREAM_GENRES = [
	[28, 'Action'], [12, 'Adventure'], [16, 'Animation'], [35, 'Comedy'], [80, 'Crime'], [99, 'Documentary'], [18, 'Drama'], [10751, 'Family'],
	[14, 'Fantasy'], [36, 'History'], [27, 'Horror'], [10402, 'Music'], [9648, 'Mystery'], [10749, 'Romance'], [878, 'Science Fiction'],
	[10770, 'TV Movie'], [53, 'Thriller'], [10752, 'War'], [37, 'Western'],
];
const STREAM_LANGS = ['en', 'no', 'sv', 'da', 'fi', 'is', 'fr', 'de', 'it', 'es', 'pt', 'nl', 'pl', 'ru', 'ja', 'ko', 'zh', 'cn', 'hi', 'fa', 'tr', 'ar'];
const streamUi = { providers: null, provider: null, genre: '', lang: '', sort: 'popular', hideSeen: false, items: [], page: 0, pages: 0, total: 0, loading: false, seq: 0 };
try {
	Object.assign(streamUi, JSON.parse(localStorage.getItem('filmtips_stream') || '{}'));
} catch {}
const saveStreamUi = () => {
	try {
		const { provider, genre, lang, sort, hideSeen } = streamUi;
		localStorage.setItem('filmtips_stream', JSON.stringify({ provider, genre, lang, sort, hideSeen }));
	} catch {}
};

// Knappen under søkefeltet i Søk åpner Stream (punkt 225; lå under Lister i punkt 222)
$('#search-stream').addEventListener('click', () => setTab('stream'));
$('#stream-back').addEventListener('click', () => setTab('search'));

function streamProviderBtn(p) {
	const on = p.id === streamUi.provider;
	const logo = p.logo_path ? `<img src="${IMG}w92${esc(p.logo_path)}" alt="" loading="lazy" class="h-6 w-6 rounded" />` : '';
	return `<button data-stream-provider="${p.id}" class="flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm ${on ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-800 text-slate-200 hover:ring-2 hover:ring-amber-400'}">${logo}${esc(p.name)}</button>`;
}

function renderStreamControls() {
	const ps = streamUi.providers ?? [];
	const main = ps.filter((p) => p.main);
	const rest = ps.filter((p) => !p.main).sort((a, b) => a.name.localeCompare(b.name, 'nb'));
	const chosenRest = rest.find((p) => p.id === streamUi.provider);
	$('#stream-providers').innerHTML =
		main.map(streamProviderBtn).join('') +
		(rest.length
			? `<select id="stream-more-providers" class="rounded-full bg-slate-800 border border-slate-700 px-3 py-1 text-sm ${chosenRest ? 'ring-2 ring-amber-400' : ''}" title="Flere tjenester">
				<option value="">Flere tjenester…</option>${rest.map((p) => `<option value="${p.id}" ${p.id === streamUi.provider ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`
			: '');
	const opt = (v, label, sel) => `<option value="${esc(v)}" ${sel ? 'selected' : ''}>${esc(label)}</option>`;
	$('#stream-genre').innerHTML =
		opt('', 'Alle sjangre', !streamUi.genre) +
		STREAM_GENRES.map(([id, name]) => [id, genreName(name)])
			.sort((a, b) => a[1].localeCompare(b[1], 'nb'))
			.map(([id, label]) => opt(id, label, String(streamUi.genre) === String(id)))
			.join('');
	$('#stream-lang').innerHTML =
		opt('', 'Alle språk', !streamUi.lang) +
		STREAM_LANGS.map((c) => [c, c === 'cn' ? 'Kantonesisk' : langName(c)])
			.sort((a, b) => a[1].localeCompare(b[1], 'nb'))
			.map(([c, label]) => opt(c, label, streamUi.lang === c))
			.join('');
	$('#stream-sort').value = streamUi.sort;
	$('#stream-hide-seen').checked = !!streamUi.hideSeen;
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
	if (streamUi.provider && !streamUi.providers.some((p) => p.id === streamUi.provider)) streamUi.provider = null;
	renderStreamControls();
	applyLibView();
	if (!streamUi.provider) {
		streamUi.items = [];
		renderStream();
		$('#stream-status').textContent = 'Velg en tjeneste over.';
		return;
	}
	await fetchStream(true);
}

// Henter neste side (20 filmer) fra TMDB. Med «Skjul sette» hentes flere sider til minst 20 nye vises (høyst 5 om gangen).
async function fetchStream(reset) {
	const seq = reset ? ++streamUi.seq : streamUi.seq;
	if (reset) {
		streamUi.items = [];
		streamUi.page = 0;
		streamUi.pages = 0;
		renderStream();
	}
	streamUi.loading = true;
	$('#stream-more').classList.add('hidden');
	$('#stream-status').textContent = 'Henter filmer…';
	try {
		let shown = 0;
		for (let n = 0; n < 5; n++) {
			const q = new URLSearchParams({ provider: streamUi.provider, page: String(streamUi.page + 1), sort: streamUi.sort });
			if (streamUi.genre) q.set('genre', streamUi.genre);
			if (streamUi.lang) q.set('lang', streamUi.lang);
			const d = await api(`/api/stream?${q}`);
			if (seq !== streamUi.seq) return; // brukeren har valgt noe annet i mellomtiden
			const have = new Set(streamUi.items.map((m) => m.id));
			const fresh = d.results.filter((m) => !have.has(m.id));
			streamUi.items.push(...fresh);
			streamUi.page = d.page;
			streamUi.pages = d.total_pages;
			streamUi.total = d.total_results;
			shown += streamUi.hideSeen ? fresh.filter((m) => !m.seen).length : fresh.length;
			if (shown >= 20 || streamUi.page >= streamUi.pages) break;
		}
	} catch (err) {
		if (seq === streamUi.seq) $('#stream-status').textContent = err.message;
		streamUi.loading = false;
		return;
	}
	streamUi.loading = false;
	renderStream();
}

function streamMarks(m) {
	return [
		m.seen ? `<span class="rounded bg-emerald-600/80 px-1.5 py-0.5 text-[11px] font-semibold text-white">${EYE} Sett${m.my_rating ? ` · ${esc(m.my_rating)}` : ''}</span>` : '',
		m.want ? `<span class="rounded bg-sky-600/80 px-1.5 py-0.5 text-[11px] font-semibold text-white">${ik('target')} Vil se</span>` : '',
	].join(' ');
}

function streamItemHtml(m) {
	const data = esc(JSON.stringify({ id: m.id, media_type: 'movie', title: m.title, year: m.year, poster_path: m.poster_path, overview: m.overview }));
	const marks = streamMarks(m);
	if (lib.view === 'list') {
		return filmRow({
			attr: `data-stream-movie='${data}'`,
			poster: m.poster_path,
			title: m.title,
			directors: m.director,
			year: m.year,
			rating: m.avg_rating,
			formats: m.library_formats,
			runtime: m.runtime,
			genres: m.genres,
			dim: m.seen && !m.want,
			notes: (m.original_title && m.original_title !== m.title ? `<div class="text-xs text-slate-500">${esc(m.original_title)}</div>` : '') + (marks ? `<div class="flex gap-1">${marks}</div>` : ''),
		});
	}
	return `<button data-stream-movie='${data}' class="relative flex flex-col justify-start text-left bg-slate-800 plakatkort overflow-hidden hover:ring-2 hover:ring-amber-400">
			<div class="relative aspect-[2/3] bg-slate-700">${posterTag(m.poster_path, m.title)}${marks ? `<div class="absolute left-1 top-1 flex flex-col items-start gap-1">${marks}</div>` : ''}</div>
			<div class="p-2">
				${gridTitle(m.title, m.avg_rating)}
				<div class="text-xs text-slate-400">${withRuntime(esc(m.year ?? ''), m.runtime)}</div>
				${genreLine(m.genres)}
				${libBadge(m.library_formats)}
			</div>
		</button>`;
}

function renderStream() {
	const list = lib.view === 'list';
	$('#stream-list').className = list ? 'mt-3 empty:hidden rounded-xl overflow-hidden border border-slate-700' : 'mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3';
	const items = streamUi.hideSeen ? streamUi.items.filter((m) => !m.seen) : streamUi.items;
	$('#stream-list').innerHTML = items.map(streamItemHtml).join('');
	if (streamUi.loading) return;
	const p = (streamUi.providers ?? []).find((x) => x.id === streamUi.provider);
	const more = streamUi.page < streamUi.pages;
	$('#stream-more').classList.toggle('hidden', !more);
	if (!streamUi.provider) return;
	const seenN = streamUi.items.filter((m) => m.seen).length;
	const tall = (n) => Number(n).toLocaleString('nb-NO');
	$('#stream-status').textContent = streamUi.total
		? `${p ? p.name : 'Tjenesten'}: ${tall(streamUi.total)} ${streamUi.total === 1 ? 'film' : 'filmer'}${streamUi.genre || streamUi.lang ? ' med dette filteret' : ''}. Viser ${tall(items.length)}${seenN ? `, du har sett ${tall(seenN)} av de ${tall(streamUi.items.length)} hentet` : ''}.${streamUi.total > 10000 ? ' TMDB viser høyst 10 000.' : ''}`
		: 'Ingen filmer funnet. Prøv et annet filter.';
}

$('#stream-providers').addEventListener('click', (e) => {
	const b = e.target.closest('[data-stream-provider]');
	if (!b) return;
	streamUi.provider = Number(b.dataset.streamProvider);
	saveStreamUi();
	renderStreamControls();
	fetchStream(true);
});
$('#stream-providers').addEventListener('change', (e) => {
	if (e.target.id !== 'stream-more-providers' || !e.target.value) return;
	streamUi.provider = Number(e.target.value);
	saveStreamUi();
	renderStreamControls();
	fetchStream(true);
});
for (const [id, key] of [['#stream-genre', 'genre'], ['#stream-lang', 'lang'], ['#stream-sort', 'sort']]) {
	$(id).addEventListener('change', (e) => {
		streamUi[key] = e.target.value;
		saveStreamUi();
		if (streamUi.provider) fetchStream(true);
	});
}
$('#stream-hide-seen').addEventListener('change', (e) => {
	streamUi.hideSeen = e.target.checked;
	saveStreamUi();
	renderStream();
	// For få filmer igjen etter at de sette er skjult: hent flere
	if (streamUi.hideSeen && streamUi.provider && !streamUi.loading && streamUi.items.filter((m) => !m.seen).length < 20 && streamUi.page < streamUi.pages) fetchStream(false);
});
$('#stream-more').addEventListener('click', () => {
	if (!streamUi.loading) fetchStream(false);
});
$('#stream-list').addEventListener('click', (e) => {
	const b = e.target.closest('[data-stream-movie]');
	if (b) openMovie(JSON.parse(b.dataset.streamMovie));
});

// Kalles når filmvinduet lukkes mens Stream vises: hent merkene (Sett, Vil se, karakter) på nytt for filmen som var åpen
async function refreshStreamMarks() {
	const id = currentModalMovie?.id;
	const m = streamUi.items.find((x) => x.id === id);
	if (!m) return;
	try {
		const [r] = (await api(`/api/stream/marks?ids=${id}`)).results;
		if (r && (r.seen !== m.seen || r.want !== m.want || r.my_rating !== m.my_rating)) {
			Object.assign(m, { seen: r.seen, want: r.want, my_rating: r.my_rating });
			renderStream();
		}
	} catch {}
}
