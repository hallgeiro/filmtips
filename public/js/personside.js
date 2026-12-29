// Personsider (regissør, skuespiller, foto, manus).
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.

/* ---------- Regissørside: filmene til én regissør, etter år ---------- */
const dirState = { data: null, sort: 'desc', back: null, role: 'director', only: '', seenBy: '', kinds: null }; // kinds: ['movie'] eller ['tv'] når valget i Søk er bare én av dem (punkt 499) // seenBy: vis bare filmene én bruker har sett (punkt 492) // only: én rolle valgt på siden for alle roller

function renderDirector() {
	const { person } = dirState.data;
	// Valget Filmer/TV-serier i Søk gjelder personsiden som ble åpnet derfra (punkt 499)
	const { films, tv: tvAll } = dirKinds();
	// Alle bidrag, men bare ett (f.eks. en ren skuespiller): vis som den rollen, uten knappene for bidrag
	const present = ROLE_ORDER.filter((r) => [...films, ...tvAll].some((f) => (f.roles || []).includes(r)));
	const isAll = dirState.role === 'all' && present.length > 1;
	const label = dirState.role === 'all' && present.length === 1 ? present[0] : dirState.role;
	const byRole = isAll && dirState.only ? films.filter((f) => (f.roles || []).includes(dirState.only)) : films;
	// TV-serier (punkt 495) i egen del, med samme rollevalg
	const tvByRole = isAll && dirState.only ? tvAll.filter((f) => (f.roles || []).includes(dirState.only)) : tvAll;
	// Sett (punkt 492): antall av filmene og seriene i valgt rolle hver bruker har sett; trykk viser bare de sette
	const seenCount = {};
	for (const f of [...byRole, ...tvByRole]) for (const u of f.seen_by || []) seenCount[u] = (seenCount[u] || 0) + 1;
	// Alle som har registrert sette filmer står med, også med 0 (punkt 496)
	for (const u of dirState.data.seen_users || []) seenCount[u] ??= 0;
	const seenUsers = Object.keys(seenCount).sort((a, b) => (a === me ? -1 : b === me ? 1 : seenCount[b] - seenCount[a] || a.localeCompare(b, 'nb')));
	if (dirState.seenBy && !seenCount[dirState.seenBy]) dirState.seenBy = '';
	const shown = dirState.seenBy ? byRole.filter((f) => (f.seen_by || []).includes(dirState.seenBy)) : byRole;
	const seenRow = seenUsers.length
		? `<div class="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-slate-400"><span class="mr-0.5">${ik('eye')} Sett</span>${seenUsers
				.map((u) => `<button data-dir-seen="${esc(u)}" ${seenCount[u] ? '' : 'disabled '}title="${!seenCount[u] ? `${esc(u)} har ikke sett noen av disse` : dirState.seenBy === u ? 'Vis alle filmene' : `Vis bare filmene ${esc(u)} har sett`}" class="rounded-full px-2.5 py-0.5 ${dirState.seenBy === u ? 'bg-amber-400 text-slate-900' : seenCount[u] ? 'bg-slate-800 text-slate-300 hover:text-white' : 'bg-slate-800 text-slate-500 opacity-60'}">${esc(ownerIni(u))} ${seenCount[u]}</button>`)
				.join('')}</div>`
		: '';
	const tvShown0 = dirState.seenBy ? tvByRole.filter((f) => (f.seen_by || []).includes(dirState.seenBy)) : tvByRole;
	// Filmer og TV-serier i samme årsliste (punkt 500), så «Messiah» står under 2001; seriene merkes «TV-serie»
	const merged = [...shown, ...tvShown0].sort((a, b) => (b.year ?? '').localeCompare(a.year ?? '') || byTitle(a.title, b.title));
	const rows = dirState.sort === 'asc' ? [...merged].reverse() : merged;
	const inLib = films.filter((f) => f.library_formats).length;
	// Per bibliotek (punkt 165): antall og én «Vis i …»-knapp per eier; ditt eget først.
	// Knappene følger bidraget som er valgt på siden (punkt 172): «Regi» for en ren skuespiller gir ingen knapp.
	const libBy = filmsByOwner(films);
	const libOwnersHere = Object.keys(libBy).sort(ownersFirst);
	const libByRole = filmsByOwner(dirLibFilms().films);
	const libOwnersRole = Object.keys(libByRole).sort(ownersFirst);
	const sortBtn = (k, label) => `<button data-dir-sort="${k}" class="rounded-full px-3 py-1 text-xs ${dirState.sort === k ? 'bg-amber-400 text-slate-900' : 'bg-slate-800 text-slate-300'}">${label}</button>`;
	// Alle roller: knapper for å vise bare én rolle, med antall filmer
	const onlyBtn = (r, label, n) => `<button data-dir-only="${r}" class="rounded-full px-3 py-1 text-xs ${dirState.only === r ? 'bg-amber-400 text-slate-900' : 'bg-slate-800 text-slate-300'}">${label} (${n})</button>`;
	const roleChips = isAll
		? `<div class="mt-3 flex flex-wrap gap-2">${onlyBtn('', 'Alle', films.length + tvAll.length)}${ROLE_ORDER.map((r) => {
				const n = [...films, ...tvAll].filter((f) => (f.roles || []).includes(r)).length;
				return n ? onlyBtn(r, `${ROLE_ICON[r]} ${ROLE_SHORT[r]}`, n) : '';
			}).join('')}</div>`
		: '';
	// Filmer / TV-serier (punkt 500): egne valg når personen har begge, så seriene ikke blir borte nederst under filmene.
	// Valget i Søk (bare Filmer eller bare TV-serier) er valgt fra start (punkt 499).
	const rawF = dirState.data.films || [];
	const rawT = dirState.data.tv || [];
	const kindBtn = (k, label) => {
		const on = (dirState.kinds?.[0] ?? '') === k;
		return `<button data-dir-kind="${k}" class="rounded-full px-3 py-1 text-xs ${on ? 'bg-amber-400 text-slate-900' : 'bg-slate-800 text-slate-300'}">${label}</button>`;
	};
	const kindChips =
		rawF.length && rawT.length
			? `<div class="mt-3 flex flex-wrap gap-2">${kindBtn('', 'Filmer og TV-serier')}${kindBtn('movie', `${ik('film')} Filmer (${rawF.length})`)}${kindBtn('tv', `${ik('tv')} TV-serier (${rawT.length})`)}</div>`
			: '';
	let lastYear = null;
	const grid = lib.view !== 'list'; // samme valg (▦/☰) som Søk, Bibliotek og lister
	// Kortene for filmene og TV-seriene (punkt 495), med årsoverskrifter i listevisning
	const cards = (list) => {
		lastYear = null;
		return list
				.map((f) => {
					// Årsoverskrifter bare i listevisning; i rutenettet står året på kortet (ellers blir det ofte én plakat per rad)
					const head = !grid && f.year !== lastYear ? `<div class="bg-slate-900 px-3 py-1 text-sm font-semibold text-amber-300">${esc(f.year ?? 'Uten år')}</div>` : '';
					lastYear = f.year;
					const attr = `data-movie='${esc(JSON.stringify({ id: f.id, media_type: f.media_type === 'tv' ? 'tv' : 'movie', title: f.title, year: f.year, poster_path: f.poster_path }))}'`;
					// Plakatvisning (punkt 174): samme kort som i lister, med bidrag og rollenavn under
					if (grid)
						return (
							listGridCard({
								attr,
								cls: 'dir-film',
								poster: f.poster_path,
								title: f.title,
								year: f.year,
								tv: f.media_type === 'tv',
								rating: f.avg_rating,
								formats: f.library_formats,
								runtime: f.runtime,
								// Rollene nederst i kortet, så de står på linje i raden selv om titler og merker tar ulik høyde
								bottom:
									(dirState.role === 'all' ? `<div>${roleBadges(f)}</div>` : '') +
									(f.as ? `<div class="mt-0.5 text-xs leading-tight text-slate-400">${dirState.role === 'actor' ? 'som ' : ''}${esc(f.as)}</div>` : ''),
							})
						);
					return (
						head +
						filmRow({
							attr,
							cls: 'dir-film',
							poster: f.poster_path,
							title: f.title,
							year: f.year,
							rating: f.avg_rating,
							formats: f.library_formats,
							runtime: f.runtime,
							notes:
								(f.media_type === 'tv' ? `<div class="text-xs text-amber-300">${ik('tv')} TV-serie</div>` : '') +
								// Listevisningen (punkt 558): «som …»-rollen skjules på mobil (CSS .dir-liste-roller i ikoner.css), ikke på PC
								(dirState.role === 'all' ? `<div class="dir-liste-roller">${roleBadges(f)}</div>` : '') +
								(f.as ? `<div class="${dirState.role === 'actor' ? 'dir-liste-som ' : ''}text-xs text-slate-400">${dirState.role === 'actor' ? 'som ' : ''}${esc(f.as)}</div>` : '') +
								(f.original_title && f.original_title !== f.title ? `<div class="text-xs text-slate-500">${esc(f.original_title)}</div>` : ''),
						})
					);
				})
			.join('');
	};
	$('#modal-body').innerHTML = `
		${dirState.back ? `<button data-dir-back class="mb-3 text-sm text-slate-400 hover:text-white">← ${esc(dirState.back.title)}</button>` : ''}
		<div class="flex items-center gap-4 pr-10">
			<div class="h-20 w-20 shrink-0 overflow-hidden rounded-full bg-slate-700">${person.profile_path ? `<img src="${IMG}w185${esc(person.profile_path)}" alt="" class="h-full w-full object-cover" />` : ''}</div>
			<div class="min-w-0">
				<h2 class="text-xl font-bold leading-tight">${esc(person.name)}</h2>
				<div class="text-sm text-slate-400">${(ROLE_LABEL[label] || 'regissør').replace(/^./, (ch) => ch.toUpperCase())} · ${[dirState.kinds?.includes('movie') !== false ? `${films.length} ${films.length === 1 ? 'film' : 'filmer'}` : '', tvAll.length ? `${tvAll.length} TV-${tvAll.length === 1 ? 'serie' : 'serier'}` : ''].filter(Boolean).join(' · ')}${inLib ? ` · ${ownerCounts(Object.fromEntries(libOwnersHere.map((o) => [o, libBy[o].length])))}` : ''}</div>
				${person.born ? `<div class="text-xs text-slate-500">Født ${esc(person.born)}${person.place ? `, ${esc(person.place)}` : ''}</div>` : ''}
				<div id="dir-follow"></div>
			</div>
		</div>
		${kindChips}
		${roleChips}
		${seenRow}
		<div id="dir-stream">${dirStreamHtml()}</div>
		<div class="mt-4 flex flex-wrap items-center gap-2">
			${sortBtn('desc', 'Nyeste først')}${sortBtn('asc', 'Eldste først')}
			<button data-dir-view type="button" class="rounded-lg border border-slate-700 bg-slate-800 px-2.5 text-base leading-7" aria-label="${grid ? 'Vis som liste' : 'Vis som bildegalleri'}" title="${grid ? 'Vis som liste' : 'Vis som bildegalleri'}">${ik(grid ? 'list' : 'layout-grid')}</button>
			${
				libOwnersRole.length
					? `<span class="ml-auto flex flex-wrap justify-end gap-1">${libOwnersRole
							.map((o) => `<button data-dir-lib="${esc(o)}" title="Vis i ${esc(genitive(o))} bibliotek" class="whitespace-nowrap rounded-full px-3 py-1 text-xs ${o === myLibrary ? 'bg-amber-400 text-slate-900' : 'bg-slate-800 text-slate-300 hover:text-white'}">${ik('disc-3')} Vis i ${esc(ownerIni(o))} (${libByRole[o].length})</button>`)
							.join('')}</span>`
					: isAll && dirState.only && libOwnersHere.length
						? `<span class="ml-auto text-xs text-slate-500">Ingen filmer som ${esc({ director: 'regissør', actor: 'skuespiller', writer: 'manusforfatter', photo: 'fotograf' }[dirState.only] || dirState.only)} i biblioteket</span>`
					: dirState.role === 'director' && kan('library')
						? `<button data-dir-lib="${esc(libOwner)}" class="ml-auto rounded-lg bg-slate-800 px-3 text-sm text-slate-300 hover:text-white min-h-[44px]">${ik('disc-3')} Vis i biblioteket</button>`
						: ''
			}
		</div>
		<div class="${grid ? 'mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3' : 'mt-3 overflow-hidden rounded-xl border border-slate-700'}">
			${cards(rows)}
		</div>
`;
	loadFollowButton(); // «Følg» (punkt 421, varsler.js)
}

// «Strømmes nå» (punkt 243): personens filmer og TV-serier som ligger i en lagret Stream-katalog, med tjenestens logo.
// Bare tjenester noen har åpnet i Stream er med. Hentes etter at siden er tegnet; vises ikke når ingen er funnet.
// Sammenfoldet som standard (eieren 2026-12-14, punkt 256): bare én linje med antall og logoene til tjenestene; trykk folder ut.
const dirStream = { id: null, items: null, all: false, open: false };
function dirStreamHtml() {
	const items = dirStream.id === dirState.data?.person?.id ? dirStream.items : null;
	if (!items?.length) return '';
	const shown = dirStream.all ? items : items.slice(0, 8);
	const logos = (m) =>
		m.providers
			.map((id) => (streamUi.providers ?? []).find((p) => p.id === id))
			.filter(Boolean)
			.map((p) => (p.logo_path ? `<img src="${IMG}w92${esc(p.logo_path)}" alt="${esc(p.name)}" title="${esc(p.name)}" loading="lazy" class="h-5 w-5 rounded" />` : `<span class="rounded bg-slate-700 px-1 text-xs">${esc(p.name)}</span>`))
			.join('');
	const chip = (m) =>
		`<button data-movie='${esc(JSON.stringify({ id: m.id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path }))}' class="dir-film flex items-center gap-1.5 rounded-full bg-slate-800 py-1 pl-1 pr-3 text-xs text-slate-200 hover:ring-2 hover:ring-amber-400">${logos(m)}<span>${esc(m.title)}${m.year ? ` (${esc(m.year)})` : ''}${m.media_type === 'tv' ? ' · TV' : ''}</span></button>`;
	// Logoene til tjenestene (én gang hver) i den sammenfoldede linjen
	const services = [...new Set(items.flatMap((m) => m.providers))].slice(0, 6);
	const serviceLogos = logos({ providers: services });
	return `<div class="mt-3 rounded-xl border border-slate-700">
		<button data-dir-stream-toggle aria-expanded="${dirStream.open}" class="flex min-h-[44px] w-full items-center gap-2 px-3 py-2 text-left text-sm font-semibold">
			${ik('tv')} Strømmes nå <span class="font-normal text-slate-400">(${items.length})</span>
			${dirStream.open ? '' : `<span class="flex min-w-0 gap-1 overflow-hidden">${serviceLogos}</span>`}
			<span class="ml-auto text-slate-400"><span class="pil${dirStream.open ? ' pil-opp' : ''}" aria-hidden="true"></span></span>
		</button>
		${dirStream.open ? `<div class="flex flex-wrap gap-1.5 px-3 pb-3">${shown.map(chip).join('')}${items.length > shown.length ? `<button data-dir-stream-all class="rounded-full px-3 py-1 text-xs text-amber-300">Vis alle ${items.length}</button>` : ''}</div>` : ''}
	</div>`;
}
async function loadDirStream() {
	const id = dirState.data?.person?.id;
	if (!id || dirStream.id === id || !kan('stream')) return; // uten Stream (punkt 263)
	Object.assign(dirStream, { id, items: null, all: false, open: false });
	try {
		if (!streamUi.providers) streamUi.providers = (await api('/api/stream/providers')).results;
		const r = await api(`/api/stream/person/${encodeURIComponent(id)}`);
		if (dirStream.id !== id) return;
		dirStream.items = r.results;
		const el = $('#dir-stream');
		if (el && dirState.data?.person?.id === id) el.innerHTML = dirStreamHtml();
	} catch {}
}

// Rollen «Vis i biblioteket» gjelder, og personens filmer i den rollen (samme regel for knappene og filteret).
// Alle bidrag: rollen som er valgt på siden, eller den ene rollen personen har.
function dirLibFilms() {
	const all = dirKinds().films;
	const present = ROLE_ORDER.filter((r) => all.some((f) => (f.roles || []).includes(r)));
	const role = dirState.role !== 'all' ? dirState.role : dirState.only || (present.length === 1 ? present[0] : 'all');
	const films = all.filter((f) => role === 'all' || !f.roles || f.roles.includes(role));
	return { role, present, films };
}

function returnToDirector() {
	filmFromDirector = false;
	currentModalMovie = null;
	renderDirector();
	$('#modal-body').parentElement.scrollTop = dirScroll;
}

// film: { id, media_type } for filmen navnet ble trykket fra; da finner serveren regissøren i filmens medvirkende
// Filmene og seriene som vises, etter valget i Søk (punkt 499)
function dirKinds() {
	const k = dirState.kinds;
	return { films: !k || k.includes('movie') ? dirState.data.films || [] : [], tv: !k || k.includes('tv') ? dirState.data.tv || [] : [] };
}

async function openDirector(name, personId, back, film, role = 'director', hint = '', kinds = null) {
	filmFromDirector = false;
	currentModalMovie = null;
	$('#modal').classList.remove('hidden');
	document.body.classList.add('overflow-hidden');
	$('#modal-body').parentElement.scrollTop = 0;
	$('#modal-body').innerHTML = `<p class="text-sm text-slate-400">Henter filmene til ${esc(name)}…</p>`;
	try {
		const filmQ = !personId && film?.id ? `film=${encodeURIComponent(film.id)}&kind=${film.media_type === 'tv' ? 'tv' : 'movie'}&` : '';
		const data = await api(`/api/director?role=${encodeURIComponent(role)}&${hint ? `hint=${encodeURIComponent(hint)}&` : ''}${personId ? `id=${encodeURIComponent(personId)}&` : ''}${filmQ}name=${encodeURIComponent(name)}`);
		dirState.data = data;
		dirState.role = data.role || role;
		dirState.back = back || null;
		dirState.sort = 'desc';
		dirState.only = '';
		dirState.seenBy = '';
		dirState.kinds = kinds?.length === 1 ? [...kinds] : null;
		renderDirector();
		loadDirStream();
	} catch (err) {
		$('#modal-body').innerHTML = `<p class="pr-10 text-sm text-red-400">${esc(err.message)}</p>`;
	}
}

// Fanger klikk på regissørnavn hvor som helst (lister, feed, Sett, filmvinduet) før raden under åpner filmen
document.addEventListener(
	'click',
	(e) => {
		if (e.target.closest('[data-roles-toggle]')) return; // «Vis bidrag ▾» inne i en personrad
		const el = e.target.closest('[data-director]');
		if (!el) return;
		e.preventDefault();
		e.stopPropagation();
		const inModal = !$('#modal').classList.contains('hidden');
		let film = null;
		const host = el.closest('[data-movie]');
		if (host) {
			try {
				film = JSON.parse(host.dataset.movie);
			} catch {}
		} else if (inModal) film = currentModalMovie;
		// Navn i filmvinduet og lister åpner alle bidrag; rollen navnet stod med, hjelper serveren å finne personen.
		// Personkortene i søket har person-id og egen rolle (eller «alle bidrag»).
		const role = el.dataset.personId ? el.dataset.role || 'director' : 'all';
		openDirector(el.dataset.director, el.dataset.personId || '', inModal ? currentModalMovie : null, film, role, el.dataset.role || 'director', el.closest('#search-people') ? searchKinds : null);
	},
	true,
);

$('#modal-body').addEventListener('click', (e) => {
	if (e.target.closest('[data-dir-back]')) {
		const b = dirState.back;
		if (b) openMovie(b);
		return;
	}
	const sort = e.target.closest('[data-dir-sort]');
	if (sort) {
		dirState.sort = sort.dataset.dirSort;
		return renderDirector();
	}
	if (e.target.closest('[data-dir-view]')) {
		toggleView(); // lagrer valget og oppdaterer knappene i de andre fanene
		return renderDirector();
	}
	const kind = e.target.closest('[data-dir-kind]');
	if (kind) {
		dirState.kinds = kind.dataset.dirKind ? [kind.dataset.dirKind] : null;
		dirState.only = '';
		return renderDirector();
	}
	const seenBtn = e.target.closest('[data-dir-seen]');
	if (seenBtn) {
		dirState.seenBy = dirState.seenBy === seenBtn.dataset.dirSeen ? '' : seenBtn.dataset.dirSeen;
		return renderDirector();
	}
	const only = e.target.closest('[data-dir-only]');
	if (only) {
		dirState.only = only.dataset.dirOnly;
		return renderDirector();
	}
	if (e.target.closest('[data-dir-lib]')) {
		// Biblioteket knappen gjelder, blir valgt i menyen i Bibliotek (punkt 165)
		const libFor = e.target.closest('[data-dir-lib]').dataset.dirLib;
		if (libFor && libFor !== libOwner) {
			libOwner = libFor;
			try {
				localStorage.setItem(LIB_OWNER_KEY, libOwner);
			} catch {}
			lib.facets = null;
			lib.review = false;
		}
		// Filmene fra personsiden som finnes i biblioteket (alle roller)
		const { person } = dirState.data;
		const { role, present, films } = dirLibFilms();
		// Alle roller, også regi, filtreres på TMDB-id-ene fra personsiden og medvirkende i biblioteket, ikke på
		// regissørfeltet: «Shohei Imamura» i CLZ og «Shōhei Imamura» hos TMDB ga ellers bare noen av filmene.
		lib.director = '';
		lib.genre = '';
		lib.rating = '';
		lib.lang = '';
		lib.tag = '';
		clearLibQuery(); // søketeksten ville ellers også måtte passe («detoth» + André de Toth ga ingen filmer)
		// Regi blant bidragene: ta også med bibliotekfilmer med navnet i regissørfeltet som TMDB ikke har regi for
		const directs = role === 'director' || (role === 'all' && present.includes('director'));
		lib.person = { id: person.id, name: person.name, role, ids: films.filter((f) => f.library_formats).map((f) => f.id), dirname: directs ? person.name : '' };
		lib.kind = '';
		lib.format = '';
		lib.tv = false;
		lib.box = false;
		closeModal(true);
		setTab('library'); // laster biblioteket selv (loadLibrary(true)) med filteret over
		return;
	}
	if (e.target.closest('[data-film-back]')) return returnToDirector();
	if (e.target.closest('[data-dir-stream-toggle]')) {
		dirStream.open = !dirStream.open;
		$('#dir-stream').innerHTML = dirStreamHtml();
		return;
	}
	if (e.target.closest('[data-dir-stream-all]')) {
		dirStream.all = true;
		$('#dir-stream').innerHTML = dirStreamHtml();
		return;
	}
	const film = e.target.closest('.dir-film');
	if (film) {
		dirScroll = $('#modal-body').parentElement.scrollTop;
		filmFromDirector = true;
		openMovie(JSON.parse(film.dataset.movie));
	}
});
