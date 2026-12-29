// Sett og karakterer per bruker, «Å rette», «Vil se» og anbefalingene (feed).
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.

/* ---------- Hvordan og når en film ble sett ---------- */
const SEEN_HOW = [['kino', 'Kino'], ['streaming', 'Streaming'], ['bluray', 'Blu-ray'], ['4k', '4K UHD'], ['dvd', 'DVD'], ['fil', 'Fil / digital kopi'], ['tv', 'TV-sending'], ['annet', 'Annet']];
const howLabel = (v) => SEEN_HOW.find(([k]) => k === v)?.[1] ?? '';
const fmtDay = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/* ---------- Sett og karakterer per bruker ---------- */
const seenState = { user: '', filter: 'all', how: '', sort: 'recent', q: '', rows: [], limit: 200, partial: false, total: 0, rated: 0, cache: {}, load: 0 }; // limit: antall rader som vises (200 om gangen)

// Sett-listen hentes i to steg (punkt 182): de 200 nyeste først, så de vises med en gang, og resten etterpå. Filtre og
// antall i nedtrekkene trenger hele listen og kommer når alt er hentet. Listen huskes per bruker, så neste gang vises
// den med en gang og oppdateres i bakgrunnen.
const SEEN_FIRST = 200;
async function loadSeen() {
	$('#seen-user').innerHTML = users.map((u) => `<option>${esc(u)}</option>`).join('');
	if (!users.includes(seenState.user)) seenState.user = users.includes(me) ? me : users[0] || '';
	$('#seen-user').value = seenState.user;
	$('#seen-sort').value = seenState.sort;
	$('#seen-how-filter').innerHTML = '<option value="">Alle visninger</option>' + SEEN_HOW.map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
	$('#seen-how-filter').value = seenState.how;
	if (!seenState.user) return;
	const user = seenState.user;
	const load = ++seenState.load;
	const current = () => load === seenState.load && user === seenState.user;
	const url = (qs) => `/api/films/${encodeURIComponent(user)}?${qs}`;
	const show = (rows, partial, data) => {
		if (!current()) return;
		seenState.rows = rows;
		seenState.partial = partial;
		seenState.total = data.total ?? rows.length;
		seenState.rated = data.rated ?? 0;
		renderSeen();
	};
	try {
		const cached = seenState.cache[user];
		if (cached) {
			// Vist før: tegn den lagrede listen med en gang, og bytt til ny når den er hentet (plassen i listen beholdes)
			if (seenState.rows !== cached.rows) ((seenState.limit = SEEN_FIRST), show(cached.rows, false, cached));
			const data = await api(url('limit=20000'));
			seenState.cache[user] = { rows: data.results, total: data.total, rated: data.rated };
			return show(data.results, false, data);
		}
		$('#seen-status').textContent = 'Henter…';
		const first = await api(url(`limit=${SEEN_FIRST}`));
		if (!current()) return;
		seenState.limit = SEEN_FIRST;
		const done = first.results.length >= (first.total ?? 0);
		show(first.results, !done, first);
		if (done) return void (seenState.cache[user] = { rows: first.results, total: first.total, rated: first.rated });
		const rest = await api(url(`offset=${first.results.length}`));
		const rows = [...first.results, ...rest.results];
		seenState.cache[user] = { rows, total: rest.total, rated: rest.rated };
		show(rows, false, rest);
	} catch (err) {
		if (current()) $('#seen-status').textContent = err.message;
	}
}

function renderSeen() {
	const all = seenState.rows;
	const partial = seenState.partial; // bare de første 200 er hentet; tallene kommer fra serveren
	const rated = all.filter((r) => r.rating);
	const total = partial ? seenState.total : all.length;
	const ratedN = partial ? seenState.rated : rated.length;
	const avg = !partial && rated.length ? Math.round((rated.reduce((a, r) => a + r.rating, 0) / rated.length) * 10) / 10 : null;
	const chip = (k, label) =>
		`<button data-seen-filter="${k}" class="rounded-full px-3 py-1 text-xs ${seenState.filter === k ? 'bg-amber-400 text-slate-900' : 'bg-slate-800 text-slate-300'}">${label}</button>`;
	$('#seen-filters').innerHTML = chip('all', `Alle (${total})`) + chip('rated', `Med karakter (${ratedN})`) + chip('unrated', `Uten karakter (${total - ratedN})`);

	const q = seenState.q.toLowerCase();
	let rows = all.filter(
		(r) =>
			(seenState.filter === 'rated' ? r.rating : seenState.filter === 'unrated' ? !r.rating : true) &&
			(!seenState.how || r.viewings.some((v) => v.how === seenState.how)) &&
			(!q || textMatch(r.title, q)),
	);
	if (partial) {
		// Nedtrekkene trenger alle filmene for riktige antall; valgte filtre brukes likevel på de som er hentet
		const f = facetsOf('seen');
		rows = rows.filter((r) => facetFits(r, f, (x) => x.rating));
		$('#seen-facets').innerHTML = '<p class="col-span-full text-xs text-slate-500">Henter resten av filmene før sjanger-, regissør-, karakter- og språkfiltrene vises …</p>';
	} else rows = renderFacets($('#seen-facets'), 'seen', rows, (r) => r.rating, 'Alle karakterer (min)');
	const byTitleOf = (a, b) => byTitle(a.title, b.title); // ordet etter «The» (2026-12-28)
	if (seenState.sort === 'title') rows = [...rows].sort(byTitleOf);
	else if (seenState.sort === 'rating') rows = [...rows].sort((a, b) => (b.rating || 0) - (a.rating || 0) || byTitleOf(a, b));
	else if (seenState.sort === 'rating_asc') rows = [...rows].sort((a, b) => (a.rating || 99) - (b.rating || 99) || byTitleOf(a, b));

	$('#seen-status').textContent = total
		? `${seenState.user}: ${total} sette · ${ratedN} med karakter${avg ? ` · snitt ${avg}/10` : ''}` +
			(partial ? ` · henter resten (${all.length} av ${total} hentet) …` : rows.length < all.length ? ` · ${rows.length} vises` : '')
		: `${seenState.user} har ikke sett eller gitt karakter på noen filmer ennå.`;
	const more = rows.length - seenState.limit;
	const grid = lib.view !== 'list';
	$('#seen-list').innerHTML = rows
		.slice(0, seenState.limit)
		.map((m) => {
			const v0 = m.viewings[0];
			if (grid)
				return listGridCard({
					attr: `data-movie='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path }))}'`,
					cls: 'seen-movie',
					poster: m.poster_path,
					title: m.title,
					year: m.year,
					tv: m.media_type === 'tv',
					rating: m.rating,
					formats: m.library_formats,
					runtime: rtOf(m),
					genres: m.genres,
					extra: `<div class="mt-1 text-xs text-slate-500">${[v0?.seen_on ? esc(fmtDay(v0.seen_on)) : '', m.viewings.length > 1 ? `${m.viewings.length} visninger` : '', m.rating ? '' : 'uten karakter'].filter(Boolean).join(' · ')}</div>`,
				});
			return filmRow({
				attr: `data-movie='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path }))}'`,
				cls: 'seen-movie',
				poster: m.poster_path,
				title: m.title,
				directors: m.director,
				year: m.year,
				tv: m.media_type === 'tv',
				rating: m.rating,
				ratingTitle: `Karakter fra ${esc(seenState.user)}`,
				formats: m.library_formats,
				runtime: rtOf(m),
					genres: m.genres,
				notes: m.rating ? '' : `<div class="text-xs text-slate-400">${EYE} Sett, uten karakter</div>`,
				right: [esc(howLabel(v0?.how)), v0?.seen_on ? esc(fmtDay(v0.seen_on)) : '', m.viewings.length > 1 ? `${m.viewings.length} visninger` : ''].filter(Boolean).join(' · '),
			});
		})
		.join('') +
		(more > 0 ? `<button id="seen-more" class="col-span-full w-full py-3 text-sm text-amber-300 hover:text-amber-200">Vis flere (${more} til)</button>` : '');
}
// Nytt filter, søk, sortering eller person: start på de 200 første igjen
const renderSeenFromTop = () => ((seenState.limit = 200), renderSeen());

/* ---------- «Å rette»: filmer som ikke ble funnet ved import ---------- */
const fixState = { rows: [], hits: {} };
$('#lists-fix').addEventListener('click', () => {
	listsSub = 'fix';
	applyListsSub();
});
$('#fix-back').addEventListener('click', () => {
	listsSub = 'lists';
	applyListsSub();
});
async function loadFix() {
	$('#fix-status').textContent = 'Henter…';
	$('#fix-list').innerHTML = '';
	if (!me) return ($('#fix-status').textContent = 'Velg navnet ditt øverst først.');
	try {
		const { results } = await api(`/api/import/fix?username=${encodeURIComponent(me)}`);
		fixState.rows = results;
		fixState.hits = {};
		renderFix();
	} catch (err) {
		$('#fix-status').textContent = err.message;
	}
}
function fixGroup(r) {
	return r.kind === 'list' ? `Liste: ${r.list_title || r.source || 'slettet liste'}` : r.kind === 'seen' ? 'Sett og karakterer' : 'Vil se';
}
function renderFix() {
	const rows = fixState.rows;
	$('#fix-status').textContent = rows.length ? `${rows.length} ${rows.length === 1 ? 'film' : 'filmer'} å rette.` : 'Ingenting å rette.';
	let last = null;
	$('#fix-list').innerHTML = rows
		.map((r) => {
			const g = fixGroup(r);
			const head = g !== last ? `<h3 class="pt-3 text-sm font-semibold text-amber-300">${esc(g)}</h3>` : '';
			last = g;
			const dates = r.dates ? JSON.parse(r.dates) : [];
			const detail = [
				r.kind === 'list' && r.position ? `plass ${r.position}` : '',
				r.rating ? `${ik('star', 'ik-fylt')} ${r.rating}` : '',
				dates.length ? `${dates.length} ${dates.length === 1 ? 'visning' : 'visninger'}` : '',
				r.added ? `lagt til ${esc(fmtDay(r.added))}` : '',
			]
				.filter(Boolean)
				.join(' · ');
			return `${head}<div class="rounded-lg border border-slate-700 p-2" data-fix-row="${r.id}">
				<div class="flex items-start justify-between gap-2">
					<div class="text-sm">${esc(r.name)}${r.year ? ` <span class="text-slate-400">(${r.year})</span>` : ''}${detail ? `<div class="text-xs text-slate-400">${detail}</div>` : ''}</div>
					<button data-fix-del class="knapp-ik text-red-400" aria-label="Fjern fra «Å rette»">${ik('x')}</button>
				</div>
				<div class="mt-1 flex gap-2"><input data-fix-q value="${esc(r.name)}" class="min-w-0 flex-1 rounded-lg bg-slate-800 border border-slate-700 px-2 py-1 text-sm" /><button data-fix-search class="rounded-lg border border-slate-700 px-3 text-sm text-slate-300 min-h-[44px]">Søk</button></div>
				<div data-fix-hits class="mt-1 space-y-1"></div>
			</div>`;
		})
		.join('');
}
async function fixSearch(row) {
	const box = row.querySelector('[data-fix-hits]');
	const q = row.querySelector('[data-fix-q]').value.trim();
	if (q.length < 2) return;
	box.innerHTML = '<p class="text-xs text-slate-400">Søker…</p>';
	try {
		const { results } = await api('/api/search?type=multi&q=' + encodeURIComponent(q));
		fixState.hits[row.dataset.fixRow] = results.slice(0, 6);
		box.innerHTML = results.length
			? results
					.slice(0, 6)
					.map(
						(h, j) => `<button data-fix-pick="${j}" class="flex w-full items-center gap-2 rounded-lg p-1 text-left text-sm hover:bg-slate-700">
					<div class="h-12 w-8 shrink-0 overflow-hidden bg-slate-700">${h.poster_path ? `<img src="${posterSrc(h.poster_path, 'w92')}" alt="" loading="lazy" class="h-full w-full object-cover" />` : ''}</div>
					<span>${esc(h.title)}${h.year ? ` <span class="text-slate-400">(${esc(h.year)}${h.media_type === 'tv' ? ' · TV' : ''})</span>` : h.media_type === 'tv' ? ' <span class="text-slate-400">(TV)</span>' : ''}${h.director ? `<br><span class="text-xs text-slate-400">${esc(h.director.split('|')[0])}</span>` : ''}</span></button>`,
					)
					.join('')
			: '<p class="text-xs text-slate-400">Ingen treff. Prøv en annen tittel (f.eks. originaltittelen).</p>';
	} catch (err) {
		box.innerHTML = `<p class="text-xs text-rose-400">${esc(err.message)}</p>`;
	}
}
$('#fix-list').addEventListener('keydown', (e) => {
	if (e.key === 'Enter' && e.target.matches('[data-fix-q]')) fixSearch(e.target.closest('[data-fix-row]'));
});
$('#fix-list').addEventListener('click', async (e) => {
	const row = e.target.closest('[data-fix-row]');
	if (!row) return;
	const id = Number(row.dataset.fixRow);
	if (e.target.closest('[data-fix-search]')) return fixSearch(row);
	try {
		if (e.target.closest('[data-fix-del]')) {
			await api(`/api/import/fix/${id}?username=${encodeURIComponent(me)}`, { method: 'DELETE' });
		} else {
			const pick = e.target.closest('[data-fix-pick]');
			if (!pick) return;
			const h = fixState.hits[id][Number(pick.dataset.fixPick)];
			const r = await api(`/api/import/fix/${id}/resolve`, {
				method: 'POST',
				body: JSON.stringify({ username: me, tmdb_id: h.id, media_type: h.media_type || 'movie', title: h.title, year: h.year || null, poster_path: h.poster_path || null }),
			});
			if (r.note) alert(r.note);
		}
		// Plassene i samme liste kan ha flyttet seg; hent på nytt
		await loadFix();
	} catch (err) {
		alert(err.message);
	}
});

/* ---------- «Vil se» (watchlist) ---------- */
const wantState = { user: '', sort: 'recent', q: '', rows: [], limit: 200 };
async function loadWant() {
	$('#want-user').innerHTML = users.map((u) => `<option>${esc(u)}</option>`).join('');
	if (!users.includes(wantState.user)) wantState.user = users.includes(me) ? me : users[0] || '';
	$('#want-user').value = wantState.user;
	$('#want-sort').value = wantState.sort;
	if (!wantState.user) return;
	$('#want-status').textContent = 'Henter…';
	try {
		const { results } = await api(`/api/watchlist/${encodeURIComponent(wantState.user)}`);
		wantState.rows = results;
		wantState.limit = 200;
		renderWant();
	} catch (err) {
		$('#want-status').textContent = err.message;
	}
}
function renderWant() {
	const all = wantState.rows;
	const q = wantState.q.toLowerCase();
	let rows = q ? all.filter((r) => textMatch(`${r.title} ${r.director ?? ''}`, q)) : all;
	rows = renderFacets($('#want-facets'), 'want', rows, (r) => r.avg_rating, 'Alle karakterer (snitt)');
	if (wantState.sort === 'title') rows = [...rows].sort((a, b) => byTitle(a.title, b.title));
	else if (wantState.sort === 'year') rows = [...rows].sort((a, b) => String(b.year ?? '').localeCompare(String(a.year ?? '')));
	else if (wantState.sort === 'rating') rows = [...rows].sort((a, b) => (b.avg_rating || 0) - (a.avg_rating || 0));
	wantState.shown = rows; // terningen trekker blant disse
	const own = wantState.user === me;
	$('#want-status').textContent = all.length
		? `${wantState.user} vil se ${all.length} ${all.length === 1 ? 'film' : 'filmer'}${rows.length < all.length ? ` · ${rows.length} treff` : ''}`
		: own
			? 'Ingen filmer på «Vil se» ennå. Trykk «Vil se» i et filmvindu, eller importer watchlist fra Letterboxd eller IMDb.'
			: `${wantState.user} har ingen filmer på «Vil se».`;
	const more = rows.length - wantState.limit;
	const grid = lib.view !== 'list';
	const delBtn = (m) => `<button data-want-del='${esc(JSON.stringify({ tmdb_id: m.tmdb_id, media_type: m.media_type }))}' class="knapp-ik text-red-400" aria-label="Fjern fra Vil se">${ik('x')}</button>`;
	$('#want-list').innerHTML =
		rows
			.slice(0, wantState.limit)
			.map((m) =>
				grid
					? listGridCard({
							attr: `data-movie='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path }))}'`,
							cls: 'want-movie',
							poster: m.poster_path,
							title: m.title,
							year: m.year,
							tv: m.media_type === 'tv',
							rating: m.avg_rating,
							formats: m.library_formats,
							runtime: rtOf(m),
					genres: m.genres,
							controls: own ? delBtn(m) : '',
						})
					: filmRow({
					attr: `data-movie='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path }))}'`,
					cls: 'want-movie',
					poster: m.poster_path,
					title: m.title,
					directors: m.director,
					year: m.year,
					tv: m.media_type === 'tv',
					rating: m.avg_rating,
					formats: m.library_formats,
					runtime: rtOf(m),
					genres: m.genres,
					right: m.added_day ? `Lagt til: ${esc(fmtDay(m.added_day))}` : '',
					trail: own
						? `<div class="flex shrink-0 items-center pr-1"><button data-want-del='${esc(JSON.stringify({ tmdb_id: m.tmdb_id, media_type: m.media_type }))}' class="knapp-ik text-red-400" aria-label="Fjern fra Vil se">${ik('x')}</button></div>`
						: '',
				}),
			)
			.join('') + (more > 0 ? `<button id="want-more" class="col-span-full w-full py-3 text-sm text-amber-300 hover:text-amber-200">Vis flere (${more} til)</button>` : '');
}
bindFacets($('#want-facets'), 'want', () => ((wantState.limit = 200), renderWant()));
bindFacets($('#seen-facets'), 'seen', () => renderSeenFromTop());
$('#want-user').addEventListener('change', (e) => {
	wantState.user = e.target.value;
	loadWant();
});
$('#want-sort').addEventListener('change', (e) => {
	wantState.sort = e.target.value;
	wantState.limit = 200;
	renderWant();
});
$('#want-q').addEventListener('input', (e) => {
	wantState.q = e.target.value.trim();
	wantState.limit = 200;
	renderWant();
});
// Terning (fra Samler): åpner en tilfeldig film blant dem som vises nå (søk og filtre gjelder)
$('#want-dice').addEventListener('click', () => {
	const rows = wantState.shown || [];
	if (!rows.length) return void ($('#want-status').textContent = 'Ingen filmer å trekke blant.');
	const m = rows[Math.floor(Math.random() * rows.length)];
	openMovie({ id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path });
});
$('#want-list').addEventListener('click', async (e) => {
	if (e.target.closest('#want-more')) return ((wantState.limit += 200), renderWant());
	const del = e.target.closest('[data-want-del]');
	if (del) {
		try {
			await api('/api/watchlist', { method: 'POST', body: JSON.stringify({ ...JSON.parse(del.dataset.wantDel), username: me, want: false }) });
			loadWant();
		} catch (err) {
			alert(err.message);
		}
		return;
	}
	const b = e.target.closest('.want-movie');
	if (b) openMovie(JSON.parse(b.dataset.movie));
});

$('#seen-user').addEventListener('change', (e) => {
	seenState.user = e.target.value;
	loadSeen();
});
$('#seen-sort').addEventListener('change', (e) => {
	seenState.sort = e.target.value;
	renderSeenFromTop();
});
$('#seen-how-filter').addEventListener('change', (e) => {
	seenState.how = e.target.value;
	renderSeenFromTop();
});
$('#seen-q').addEventListener('input', (e) => {
	seenState.q = e.target.value.trim();
	renderSeenFromTop();
});
$('#seen-filters').addEventListener('click', (e) => {
	const b = e.target.closest('[data-seen-filter]');
	if (!b) return;
	seenState.filter = b.dataset.seenFilter;
	renderSeenFromTop();
});
$('#seen-list').addEventListener('click', (e) => {
	if (e.target.closest('#seen-more')) return ((seenState.limit += 200), renderSeen());
	const b = e.target.closest('.seen-movie');
	if (b) openMovie(JSON.parse(b.dataset.movie));
});

/* ---------- Feed ---------- */
async function loadFeed() {
	$('#feed-status').textContent = 'Henter…';
	try {
		const { results } = await api('/api/recommendations?limit=100');
		$('#feed-status').textContent = results.length ? '' : 'Ingen anbefalinger ennå. Søk opp en film og bli den første!';
		$('#feed').innerHTML = results
			.map(
				(r) => `
			<div class="border-b border-slate-700 bg-slate-800 last:border-b-0">
				${filmRow({
					flat: true,
					attr: `data-movie='${esc(JSON.stringify({ id: r.tmdb_id, title: r.title, poster_path: r.poster_path }))}'`,
					cls: 'movie-feed',
					poster: r.poster_path,
					title: r.title,
					directors: r.director,
					rating: r.rating,
					ratingTitle: `Karakter fra ${esc(r.username)}`,
					formats: r.library_formats,
					runtime: rtOf(r),
					notes: r.comment ? `<p class="break-words text-sm text-slate-300">${esc(r.comment)}</p>` : '',
					right: `${esc(r.username)} · ${fmtDate(r.created_at)}`,
				})}
				${commentStrip(r, r.username === me || isAdmin ? `<button data-feed-del="${r.id}" class="px-2 py-1 text-xs text-red-400 hover:underline">Slett</button>` : '')}
			</div>`,
			)
			.join('');
	} catch (err) {
		$('#feed-status').textContent = err.message;
	}
}

$('#feed').addEventListener('submit', threadSubmit);
$('#feed').addEventListener('click', async (e) => {
	if (await threadClick(e)) return;
	const del = e.target.closest('[data-feed-del]');
	if (del) {
		if (!confirm('Slette denne anbefalingen?')) return;
		try {
			await api(`/api/recommendations/${del.dataset.feedDel}?username=${encodeURIComponent(me)}`, { method: 'DELETE' });
			loadFeed();
		} catch (err) {
			alert(err.message);
		}
		return;
	}
	const btn = e.target.closest('.movie-feed');
	if (btn) openMovie(JSON.parse(btn.dataset.movie));
});
