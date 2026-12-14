/* ---------- Rette sjangre i filmvinduet (punkt 246) ---------- */
// «✎» ved sjangrene åpner en redigering: kryss av blant sjangrene som finnes i appen, eller lag en ny.
// Rettelsen gjelder for alle brukere og overstyrer TMDB og CLZ (se src/ruter/sjangre.ts).
let allGenresCache = null; // [{ name, n }] fra /api/genres, hentes én gang per innlasting

// Norsk navn skrevet inn («Skrekk») → lagret navn («Horror»), så samme sjanger ikke får to navn
function genreKey(typed, known) {
	const t = typed.replace(/[|\s]+/g, ' ').trim();
	const lc = t.toLowerCase();
	const hit = known.find((g) => g.toLowerCase() === lc || genreName(g).toLowerCase() === lc);
	if (hit) return hit;
	const en = Object.keys(GENRE_NO).find((k) => k.toLowerCase() === lc || GENRE_NO[k].toLowerCase() === lc);
	return en || t;
}

function showModalGenres(movie, genres, by) {
	const el = $('#modal-genres');
	if (!el) return;
	const gs = genres.map(genreName).join(', ');
	el.textContent = gs ? `${movie.year ? ' · ' : ''}${gs}` : '';
	const btn = $('#genre-edit');
	if (btn) {
		btn.classList.toggle('hidden', !me);
		btn.title = by ? `Rett sjangrene (sist rettet av ${by})` : 'Rett sjangrene';
		btn.dataset.genres = JSON.stringify(genres);
		btn.dataset.by = by || '';
	}
}

async function openGenreEditor(movie, mt) {
	const box = $('#genre-editor');
	const btn = $('#genre-edit');
	if (!box || !btn) return;
	if (!box.classList.contains('hidden')) return box.classList.add('hidden');
	const by = btn.dataset.by;
	let chosen = JSON.parse(btn.dataset.genres || '[]');
	box.classList.remove('hidden');
	box.innerHTML = '<p class="text-sm text-slate-400">Henter sjangre…</p>';
	try {
		allGenresCache ??= (await api('/api/genres')).genres;
	} catch (err) {
		box.innerHTML = `<p class="text-sm text-red-400">${esc(err.message)}</p>`;
		return;
	}
	const known = () => [...new Set([...allGenresCache.map((g) => g.name), ...chosen])];
	const draw = (msg = '', bad = false) => {
		const list = known().sort((a, b) => genreName(a).localeCompare(genreName(b), 'nb'));
		box.innerHTML = `
			<div class="mt-3 rounded-lg border border-slate-700 p-3 text-sm">
				<div class="mb-2 flex items-baseline justify-between gap-2">
					<span class="font-semibold">Sjangre</span>
					<span class="text-xs text-slate-500">Gjelder for alle${by ? ` · sist rettet av ${esc(by)}` : ''}</span>
				</div>
				<div class="flex flex-wrap gap-1.5">
					${list
						.map((g) => {
							const on = chosen.includes(g);
							return `<button type="button" data-genre="${esc(g)}" aria-pressed="${on}" class="rounded-full px-3 py-1 text-sm ${on ? 'bg-amber-400 text-slate-900 font-semibold' : 'border border-slate-700 text-slate-200 hover:ring-2 hover:ring-amber-400'}">${on ? '✓ ' : ''}${esc(genreName(g))}</button>`;
						})
						.join('')}
				</div>
				<form data-genre-new class="mt-3 flex gap-2">
					<input name="g" maxlength="40" placeholder="Ny sjanger…" class="min-w-0 flex-1 rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-400" />
					<button type="button" data-genre-add class="rounded-lg border border-slate-700 px-3 py-2 text-slate-200 hover:text-white">Legg til</button>
				</form>
				<p data-genre-msg class="mt-2 text-xs ${bad ? 'text-red-400' : 'text-slate-500'}">${esc(msg || `${chosen.length} valgt. Trykk på en sjanger for å velge eller fjerne den.`)}</p>
				<div class="mt-3 flex flex-wrap gap-2">
					<button type="button" data-genre-save class="rounded-lg bg-amber-400 px-4 py-2 font-semibold text-slate-900 hover:bg-amber-300">Lagre</button>
					<button type="button" data-genre-cancel class="rounded-lg border border-slate-700 px-4 py-2 text-slate-300 hover:text-white">Avbryt</button>
					${by ? '<button type="button" data-genre-reset class="rounded-lg border border-slate-700 px-4 py-2 text-slate-300 hover:text-white">Tilbake til TMDB</button>' : ''}
				</div>
			</div>`;
	};
	draw();
	// Teksten i «Ny sjanger…» legges til de valgte. Gir en feilmelding (tekst) hvis navnet ikke kan brukes, ellers ''.
	const addTyped = () => {
		const input = box.querySelector('[data-genre-new] input');
		const typed = input?.value ?? '';
		if (!typed.trim()) return '';
		const g = genreKey(typed, known());
		if (g.length > 40) return 'Sjangernavnet er for langt (maks 40 tegn).';
		if (!chosen.includes(g)) chosen = [...chosen, g];
		if (!allGenresCache.some((x) => x.name === g)) allGenresCache = [...allGenresCache, { name: g, n: 0 }];
		input.value = '';
		return '';
	};
	box.onclick = async (e) => {
		if (e.target.closest('[data-genre-add]')) {
			const bad = addTyped();
			return draw(bad, !!bad);
		}
		const chip = e.target.closest('[data-genre]');
		if (chip) {
			const g = chip.dataset.genre;
			chosen = chosen.includes(g) ? chosen.filter((x) => x !== g) : [...chosen, g];
			return draw();
		}
		if (e.target.closest('[data-genre-cancel]')) return box.classList.add('hidden');
		const save = e.target.closest('[data-genre-save]');
		const reset = e.target.closest('[data-genre-reset]');
		if (!save && !reset) return;
		// Står det noe i «Ny sjanger…» uten at «Legg til» er trykket, tas det med når man lagrer
		if (save) {
			const bad = addTyped();
			if (bad) return draw(bad, true);
		}
		if (save && !chosen.length) return draw('Velg minst én sjanger.', true);
		(save || reset).disabled = true;
		try {
			const r = save
				? await api(`/api/genres/${mt}/${movie.id}`, { method: 'PUT', body: JSON.stringify({ username: me, genres: chosen }) })
				: await api(`/api/genres/${mt}/${movie.id}?username=${encodeURIComponent(me)}`, { method: 'DELETE' });
			allGenresCache = null; // nye sjangre kommer med neste gang
			box.classList.add('hidden');
			showModalGenres(movie, r.genres, r.genres_by);
		} catch (err) {
			(save || reset).disabled = false;
			box.querySelector('[data-genre-msg]').textContent = err.message;
			box.querySelector('[data-genre-msg]').className = 'mt-2 text-xs text-red-400';
		}
	};
	box.onsubmit = (e) => {
		if (!e.target.closest('[data-genre-new]')) return;
		e.preventDefault(); // Enter i feltet = «Legg til»
		const bad = addTyped();
		draw(bad, !!bad);
	};
}
