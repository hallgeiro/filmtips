/* ---------- Rette sjangre og tagger i filmvinduet (punkt 246 og 254) ---------- */
// «✎» ved sjangrene og «🏷» ved taggene åpner en velger: kryss av blant navnene som finnes i appen, eller lag et nytt.
// Begge gjelder for alle brukere. Sjangre overstyrer TMDB og CLZ (src/ruter/sjangre.ts); tagger er appens egne
// merkelapper, f.eks. «Director's cut» (src/ruter/tagger.ts).
let allGenresCache = null; // [{ name, n }] fra /api/genres, hentes én gang per innlasting
let allTagsCache = null; // [{ name, n }] fra /api/tags

// Norsk navn skrevet inn («Skrekk») → lagret navn («Horror»), så samme sjanger ikke får to navn
function genreKey(typed, known) {
	const t = typed.replace(/[|\s]+/g, ' ').trim();
	const group = genreGroupOf(t) || genreGroupOf(Object.keys(GENRE_NO).find((k) => GENRE_NO[k].toLowerCase() === t.toLowerCase()));
	if (group) return group; // «Skrekk», «Horror» og «Krim og thriller» blir en av de felles sjangrene (punkt 327)
	const lc = t.toLowerCase();
	const hit = known.find((g) => g.toLowerCase() === lc || genreName(g).toLowerCase() === lc);
	if (hit) return hit;
	const en = Object.keys(GENRE_NO).find((k) => k.toLowerCase() === lc || GENRE_NO[k].toLowerCase() === lc);
	return en || t;
}
// Tagger: samme tagg med annen stor/liten bokstav blir den som finnes fra før
function tagKey(typed, known) {
	const t = typed.replace(/[|\s]+/g, ' ').trim();
	return known.find((g) => g.toLowerCase() === t.toLowerCase()) || t;
}

function showModalGenres(movie, genres, by) {
	const el = $('#modal-genres');
	if (!el) return;
	const gs = [...new Set(genres.map(genreName))].join(', ');
	el.textContent = gs ? `${movie.year ? ' · ' : ''}${gs}` : '';
	const btn = $('#genre-edit');
	if (btn) {
		btn.classList.toggle('hidden', !me);
		btn.title = by ? `Rett sjangrene (sist rettet av ${by})` : 'Rett sjangrene';
		btn.dataset.genres = JSON.stringify(genres);
		btn.dataset.by = by || '';
	}
}

function showModalTags(tags) {
	const el = $('#modal-tags');
	if (!el) return;
	el.dataset.tags = JSON.stringify(tags);
	const chips = tags.map((t) => `<span class="tagg-chip">${esc(t)}</span>`).join('');
	el.innerHTML =
		chips || me
			? `<div class="mt-1 flex flex-wrap items-center gap-1">${chips}${me ? `<button type="button" id="tag-edit" class="-my-2 px-2 py-2 text-xs text-slate-500 hover:text-amber-300" aria-label="Rett taggene">${tags.length ? '✎' : '🏷 Legg til tagg'}</button>` : ''}</div>`
			: '';
}

// Felles velger. o: { title, note, loading, all() → [{ name, n }], chosen, label(name), key(typed, known), placeholder,
// emptyMsg (null = tom liste er lov), save(list) → Promise, reset (valgfri) → Promise, resetLabel }
async function openChipEditor(box, o) {
	if (!box) return;
	if (!box.classList.contains('hidden')) return box.classList.add('hidden');
	let chosen = [...o.chosen];
	let all;
	box.classList.remove('hidden');
	box.innerHTML = `<p class="mt-3 text-sm text-slate-400">${esc(o.loading)}</p>`;
	// Velgeren står under medvirkende og Wikipedia-omtalen i filmvinduet (punkt 395/472), langt under knappen. Uten å
	// rulle dit så det ut som om ingenting skjedde på iPhone (eieren 2026-12-28, punkt 507).
	const vis = () => box.scrollIntoView({ behavior: 'smooth', block: 'start' });
	vis();
	try {
		all = await o.all();
	} catch (err) {
		box.innerHTML = `<p class="mt-3 text-sm text-red-400">${esc(err.message)}</p>`;
		return;
	}
	const known = () => [...new Set([...all.map((g) => g.name), ...chosen])];
	const draw = (msg = '', bad = false) => {
		const list = known().sort((a, b) => o.label(a).localeCompare(o.label(b), 'nb'));
		box.innerHTML = `
			<div class="mt-3 rounded-lg border border-slate-700 p-3 text-sm">
				<div class="mb-2 flex items-baseline justify-between gap-2">
					<span class="font-semibold">${esc(o.title)}</span>
					<span class="text-xs text-slate-500">${esc(o.note)}</span>
				</div>
				<div class="flex flex-wrap gap-1.5">
					${list
						.map((g) => {
							const on = chosen.includes(g);
							return `<button type="button" data-chip="${esc(g)}" aria-pressed="${on}" class="rounded-full px-3 py-1 text-sm ${on ? 'bg-amber-400 text-slate-900 font-semibold' : 'border border-slate-700 text-slate-200 hover:ring-2 hover:ring-amber-400'}">${on ? ik('check') + ' ' : ''}${esc(o.label(g))}</button>`;
						})
						.join('')}
				</div>
				<form data-chip-new class="mt-3 flex gap-2">
					<input name="g" maxlength="40" placeholder="${esc(o.placeholder)}" class="min-w-0 flex-1 rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-400" />
					<button type="button" data-chip-add class="rounded-lg border border-slate-700 px-3 text-slate-200 hover:text-white min-h-[44px]">Legg til</button>
				</form>
				<p data-chip-msg class="mt-2 text-xs ${bad ? 'text-red-400' : 'text-slate-500'}">${esc(msg || `${chosen.length} valgt. Trykk på et navn for å velge eller fjerne det.`)}</p>
				<div class="mt-3 flex flex-wrap gap-2">
					<button type="button" data-chip-save class="rounded-lg bg-amber-400 px-4 font-semibold text-slate-900 hover:bg-amber-300 min-h-[44px]">Lagre</button>
					<button type="button" data-chip-cancel class="rounded-lg border border-slate-700 px-4 text-slate-300 hover:text-white min-h-[44px]">Avbryt</button>
					${o.reset ? `<button type="button" data-chip-reset class="rounded-lg border border-slate-700 px-4 text-slate-300 hover:text-white min-h-[44px]">${esc(o.resetLabel)}</button>` : ''}
				</div>
			</div>`;
	};
	draw();
	vis();
	// Teksten i feltet legges til de valgte. Gir en feilmelding (tekst) hvis navnet ikke kan brukes, ellers ''.
	const addTyped = () => {
		const input = box.querySelector('[data-chip-new] input');
		const typed = input?.value ?? '';
		if (!typed.trim()) return '';
		const g = o.key(typed, known());
		if (g.length > 40) return 'Navnet er for langt (maks 40 tegn).';
		if (!chosen.includes(g)) chosen = [...chosen, g];
		if (!all.some((x) => x.name === g)) all = [...all, { name: g, n: 0 }];
		input.value = '';
		return '';
	};
	box.onclick = async (e) => {
		if (e.target.closest('[data-chip-add]')) {
			const bad = addTyped();
			return draw(bad, !!bad);
		}
		const chip = e.target.closest('[data-chip]');
		if (chip) {
			const g = chip.dataset.chip;
			chosen = chosen.includes(g) ? chosen.filter((x) => x !== g) : [...chosen, g];
			return draw();
		}
		if (e.target.closest('[data-chip-cancel]')) return box.classList.add('hidden');
		const save = e.target.closest('[data-chip-save]');
		const reset = e.target.closest('[data-chip-reset]');
		if (!save && !reset) return;
		// Står det noe i feltet uten at «Legg til» er trykket, tas det med når man lagrer (punkt 253)
		if (save) {
			const bad = addTyped();
			if (bad) return draw(bad, true);
			if (!chosen.length && o.emptyMsg) return draw(o.emptyMsg, true);
		}
		(save || reset).disabled = true;
		try {
			await (save ? o.save(chosen) : o.reset());
			box.classList.add('hidden');
		} catch (err) {
			(save || reset).disabled = false;
			const m = box.querySelector('[data-chip-msg]');
			m.textContent = err.message;
			m.className = 'mt-2 text-xs text-red-400';
		}
	};
	box.onsubmit = (e) => {
		if (!e.target.closest('[data-chip-new]')) return;
		e.preventDefault(); // Enter i feltet = «Legg til»
		const bad = addTyped();
		draw(bad, !!bad);
	};
}

function openGenreEditor(movie, mt) {
	const btn = $('#genre-edit');
	if (!btn) return;
	const by = btn.dataset.by;
	openChipEditor($('#genre-editor'), {
		title: 'Sjangre',
		note: `Gjelder for alle${by ? ` · sist rettet av ${by}` : ''}`,
		loading: 'Henter sjangre…',
		// Felles sjangre (punkt 327): de 14 sjangrene, med antall fra appen; ukjente navn på filmen vises i tillegg
		all: async () => {
			const n = new Map((allGenresCache ??= (await api('/api/genres')).genres).map((g) => [g.name, g.n]));
			return GENRE_LABELS.map((name) => ({ name, n: n.get(name) ?? 0 }));
		},
		chosen: genreGroups(JSON.parse(btn.dataset.genres || '[]')),
		label: genreName,
		key: genreKey,
		placeholder: 'Ny sjanger…',
		emptyMsg: 'Velg minst én sjanger.',
		save: async (list) => {
			const r = await api(`/api/genres/${mt}/${movie.id}`, { method: 'PUT', body: JSON.stringify({ username: me, genres: list }) });
			allGenresCache = null; // nye sjangre kommer med neste gang
			showModalGenres(movie, r.genres, r.genres_by);
		},
		reset: by
			? async () => {
					const r = await api(`/api/genres/${mt}/${movie.id}?username=${encodeURIComponent(me)}`, { method: 'DELETE' });
					allGenresCache = null;
					showModalGenres(movie, r.genres, r.genres_by);
				}
			: null,
		resetLabel: 'Tilbake til TMDB',
	});
}

function openTagEditor(movie, mt) {
	const el = $('#modal-tags');
	if (!el) return;
	openChipEditor($('#tag-editor'), {
		title: 'Tagger',
		note: 'Gjelder for alle · labelene (Criterion, Arrow …) er tagger av seg selv',
		loading: 'Henter tagger…',
		all: async () => (allTagsCache ??= (await api('/api/tags')).tags),
		chosen: JSON.parse(el.dataset.tags || '[]'),
		label: (t) => t,
		key: tagKey,
		placeholder: 'Ny tagg, f.eks. Director\'s cut…',
		emptyMsg: null,
		save: async (list) => {
			const r = await api(`/api/tags/${mt}/${movie.id}`, { method: 'PUT', body: JSON.stringify({ username: me, tags: list }) });
			allTagsCache = null;
			showModalTags(r.tags);
		},
	});
}

// Taggene i filmvinduet hentes for seg (punkt 254)
function initModalTags(movie, mt) {
	showModalTags([]);
	api(`/api/tags/${mt}/${movie.id}`)
		.then((r) => {
			if (currentModalMovie === movie) showModalTags(r.tags);
		})
		.catch(() => {});
	$('#modal-tags').addEventListener('click', (e) => {
		if (e.target.closest('#tag-edit')) openTagEditor(movie, mt);
	});
}
