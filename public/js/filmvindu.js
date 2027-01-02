// Filmvinduet (detaljark) og stjernevelgeren.
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.

/* ---------- Detaljark ---------- */
// Filmvinduet åpnet fra en regissørside: × (og Esc/bakgrunn) går tilbake til regissørlisten i stedet for å lukke alt.
// Kall closeModal(true) når vinduet skal lukkes uansett (f.eks. når man går til en annen fane).
let filmFromDirector = false;
let dirScroll = 0;
function closeModal(force = false) {
	if (force !== true && filmFromDirector && currentModalMovie && dirState.data) return returnToDirector();
	// Filmen åpnet fra et box set (punkt 370, boxset.js): × går tilbake til box setet
	if (force !== true && boxReturn && currentModalMovie) return openBoxSet(boxReturn);
	boxReturn = 0;
	filmFromDirector = false;
	$('#trailer iframe')?.remove(); // stopp traileren (punkt 260)
	$('#modal').classList.add('hidden');
	document.body.classList.remove('overflow-hidden');
	if (!$('#tab-stream').classList.contains('hidden')) refreshStreamMarks(); // Sett / Vil se kan være endret i vinduet
}
$('#modal-close').addEventListener('click', closeModal);
$('#modal').addEventListener('click', (e) => e.target.id === 'modal' && closeModal());
document.addEventListener('keydown', (e) => e.key === 'Escape' && closeModal());

// «Hvor kan du se den i Norge?» (punkt 576, eieren 2026-12-29: «Skriv Leie/Kjøp og list opp de tjenester som tilbyr
// leie og/eller kjøp»): leie og kjøp er én rad der hver tjeneste står én gang. Strøm, Gratis og Med reklame har egne rader.
// Etiketten står over logoene, som er 36 px med samme rute og tynn kant, så mørke logoer ikke ser mindre ut
// (punkt 577, eieren valgte forslag A 2026-12-29).
function providerRows(p) {
	const unique = (list) => [...new Map(list.map((s) => [s.id, s])).values()];
	return [
		['Strøm', p.flatrate ?? []],
		['Gratis', p.free ?? []],
		['Med reklame', p.ads ?? []],
		['Leie/Kjøp', unique([...(p.rent ?? []), ...(p.buy ?? [])])],
	]
		.filter(([, list]) => list.length)
		.map(
			([label, list]) => `
		<div class="tjeneste-rad">
			<div class="tjeneste-etikett">${label}</div>
			<div class="tjeneste-logoer">
				${list
					.map(
						(s) => `<img src="${IMG}w92${esc(s.logo_path)}" alt="${esc(s.name)}" title="${esc(s.name)}" loading="lazy" class="tjeneste-logo" />`,
					)
					.join('')}
			</div>
		</div>`,
		)
		.join('');
}

// Kilden til en referanseliste («Nettsteder», «Den Norske Filmfestivalen / 1994»). Tom når tittelen alt sier det,
// så festivalnavn og år ikke står to ganger på samme rad (punkt 578).
function listeKilde(l) {
	const kat = l.category || 'Andre';
	const deler = kat.split('/').map((d) => d.trim().toLowerCase()).filter(Boolean);
	const tittel = String(l.title ?? '').toLowerCase();
	return deler.every((d) => tittel.includes(d)) ? '' : esc(kat);
}

// «Mine lister» i filmvinduet: nedtrekksmeny med alle egne lister. Kryss av for å legge filmen til, fjern krysset for å ta den bort.
async function initModalLists(movie, mt, message = '', keepOpen = false) {
	const box = $('#modal-lists');
	if (!box) return;
	if (!me) {
		box.textContent = 'Velg navnet ditt først for å bruke lister.';
		return;
	}
	let mine = [];
	let allLists = [];
	try {
		const { results } = await api(`/api/lists?tmdb_id=${movie.id}&media_type=${mt}`);
		allLists = results;
		// Låste referanselister (punkt 279) kan ikke endres her; de vises med de andre listene filmen står i
		mine = results.filter((l) => !l.locked && (l.username === me || (l.members ?? []).includes(me)));
	} catch (err) {
		box.textContent = err.message;
		return;
	}
	const others = allLists.filter((l) => l.has_item && !mine.includes(l));
	// «På andres lister og referanselister» er et nedtrekk (punkt 578); husk om det var åpent når listene tegnes på nytt
	const andreOpen = Boolean($('#ml-andre')?.open);
	const picked = mine.filter((l) => l.has_item);
	const summary = mine.length ? (picked.length ? picked.map((l) => esc(l.title)).join(', ') : 'Ingen valgt') : 'Du har ingen lister ennå';
	box.innerHTML = `
		${
			mine.length
				? `<details id="ml-details" ${keepOpen ? 'open' : ''} class="rounded-lg bg-slate-900 border border-slate-700">
			<summary class="flex items-center justify-between gap-3 px-3 py-2 text-sm cursor-pointer select-none">
				<span class="min-w-0 truncate"><span class="text-slate-400">Velg lister:</span> <span class="text-slate-100">${summary}</span></span>
				<span class="shrink-0 text-xs text-slate-400">${picked.length} av ${mine.length}</span>
			</summary>
			<div class="border-t border-slate-700 divide-y divide-slate-800">
				${mine
					.map(
						(l) => `<div class="flex items-center">
					<label class="flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-sm cursor-pointer">
						<input type="checkbox" data-ml="${l.id}" data-item="${l.item_id ?? ''}" ${l.has_item ? 'checked' : ''} class="h-5 w-5 shrink-0 accent-amber-400" />
						<span class="min-w-0 flex-1 break-words text-slate-100">${esc(l.title)}</span>
						<span class="shrink-0 text-xs text-slate-500">${l.item_count}</span>
					</label>
					<button type="button" data-ml-open="${l.id}" class="shrink-0 px-3 py-3 text-sm font-semibold text-amber-300 hover:text-amber-200" aria-label="Åpne listen ${esc(l.title)}">Åpne →</button>
				</div>`,
					)
					.join('')}
			</div>
		</details>`
				: '<p class="text-slate-400">Du har ingen lister ennå.</p>'
		}
		<button id="ml-new-toggle" class="mt-2 w-full rounded-lg bg-slate-900 border border-slate-700 hover:border-amber-400 min-h-[44px] text-sm font-semibold">${ik('plus')} Opprett ny liste med denne filmen</button>
		<div id="ml-new" class="hidden mt-2 space-y-2">
			<input id="ml-title" maxlength="100" autocomplete="off" placeholder="Navn på ny liste, f.eks. Film noir" class="${INPUT_CLS}" />
			<label class="flex items-center gap-2 text-sm text-slate-300"><input id="ml-ranked" type="checkbox" /> Rangert liste (nummerert)</label>
			<button id="ml-create" class="w-full rounded-lg bg-amber-400 text-slate-900 font-semibold min-h-[44px] text-sm">Opprett og legg til</button>
		</div>
		<p id="ml-msg" class="text-sm mt-2 ${message ? 'text-emerald-300' : 'hidden'}">${esc(message)}</p>
		${
			others.length
				? `<details id="ml-andre" ${andreOpen ? 'open' : ''} class="mt-3 rounded-lg bg-slate-900 border border-slate-700">
			<summary class="flex items-center justify-between gap-3 px-3 py-2 text-sm cursor-pointer select-none">
				<span class="min-w-0 truncate text-slate-400">${others.some((l) => l.locked) ? 'På andres lister og referanselister' : 'På andres lister'}</span>
				<span class="shrink-0 text-xs text-slate-400">${others.length} ${others.length === 1 ? 'liste' : 'lister'}</span>
			</summary>
			<div class="border-t border-slate-700 divide-y divide-slate-800">${others
				.map((l) => {
					const hvem = l.locked ? listeKilde(l) : esc(l.username);
					const info = [hvem, l.ranked ? `nr. ${l.item_rank}` : ''].filter(Boolean).join(' · ');
					return `<button type="button" data-ml-open="${l.id}" class="flex w-full items-center justify-between gap-3 px-3 py-3 text-left text-sm hover:bg-slate-800">
				<span class="min-w-0 break-words"><span class="text-slate-100">${l.locked ? `${ik('book-open')} ` : ''}${esc(l.title)}</span>${info ? ` <span class="text-slate-400">· ${info}</span>` : ''}</span>
				<span class="shrink-0 font-semibold text-amber-300">Åpne →</span>
			</button>`;
				})
				.join('')}</div>
		</details>`
				: ''
		}`;

	const item = { tmdb_id: movie.id, media_type: mt, title: movie.title, year: movie.year || null, poster_path: movie.poster_path || null };
	const fail = (t) => {
		const msg = $('#ml-msg');
		msg.textContent = t;
		msg.className = 'text-sm mt-2 text-red-400';
	};
	const refresh = (text) => {
		initModalLists(movie, mt, text, true);
		if (!$('#tab-lists').classList.contains('hidden')) loadLists();
	};

	// «Åpne →»: gå rett til listen i Lister-fanen
	box.onclick = (e) => {
		const open = e.target.closest('[data-ml-open]');
		if (!open) return;
		listId = Number(open.dataset.mlOpen);
		listsSub = 'lists';
		closeModal(true);
		setTab('lists');
	};

	// Kryss av/på: legg til eller fjern filmen med en gang
	$('#ml-details')?.addEventListener('change', async (e) => {
		const cb = e.target.closest('[data-ml]');
		if (!cb) return;
		const id = Number(cb.dataset.ml);
		const name = mine.find((l) => l.id === id)?.title ?? '';
		cb.disabled = true;
		try {
			if (cb.checked) {
				await api(`/api/lists/${id}/items`, { method: 'POST', body: JSON.stringify(item) });
				refresh(`✓ Lagt til i «${name}»`);
			} else {
				await api(`/api/lists/${id}/items/${cb.dataset.item}`, { method: 'DELETE' });
				refresh(`Fjernet fra «${name}»`);
			}
		} catch (err) {
			cb.checked = !cb.checked;
			cb.disabled = false;
			fail(err.message);
		}
	});

	$('#ml-new-toggle').addEventListener('click', () => {
		$('#ml-new').classList.toggle('hidden');
		if (!$('#ml-new').classList.contains('hidden')) $('#ml-title').focus();
	});

	$('#ml-create').addEventListener('click', async () => {
		const name = $('#ml-title').value.trim();
		if (!name) return fail('Gi den nye listen et navn.');
		$('#ml-create').disabled = true;
		try {
			const r = await api('/api/lists', { method: 'POST', body: JSON.stringify({ username: me, title: name, ranked: $('#ml-ranked').checked }) });
			await api(`/api/lists/${r.id}/items`, { method: 'POST', body: JSON.stringify(item) });
			refresh(`✓ Lagt til i «${name}»`);
		} catch (err) {
			$('#ml-create').disabled = false;
			fail(err.message);
		}
	});
}

/* ---------- Stjernevelger: 10 stjerner med halve steg = karakter 1–10 (1, 1,5 … 10) ---------- */
const STAR_PATH = 'M12 2.5l2.94 6.1 6.56.8-4.84 4.6 1.23 6.6L12 17.4l-5.89 3.2 1.23-6.6L2.5 9.4l6.56-.8z';
const STARS = 10;
const fmtRating = (n) => String(n).replace('.', ',');
const starText = (n) => (n ? `${fmtRating(n)} av 10` : 'Ingen karakter');
// Knappen inni datofeltet på en visning: kryss som tømmer datoen, eller «I dag» når feltet er tomt (punkt 573)
const datoKnapp = (har) => (har ? `<span class="sr-only">Tøm dato</span>${ik('circle-x')}` : 'I dag');
function starPicker(value) {
	const star = (i) => `<span class="star-cell" data-i="${i}">
		<svg viewBox="0 0 24 24" class="star-empty" aria-hidden="true"><path d="${STAR_PATH}"/></svg>
		<span class="star-fill"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR_PATH}"/></svg></span>
	</span>`;
	// Verdien («8 av 10») står i overskriften over stjernene (#rate-value, punkt 573)
	return `<div id="rate-stars" class="star-row mt-1" role="slider" tabindex="0" aria-label="Din karakter" aria-valuemin="1" aria-valuemax="10" aria-valuenow="${value || 0}" aria-valuetext="${starText(value)}">${Array.from({ length: STARS }, (_, i) => star(i)).join('')}</div>`;
}
// Tegner verdien og lytter på trykk/dra (pointer), og piltaster. onPick(n) kalles når man slipper.
function initStarPicker(row, value, onPick) {
	if (!row) return;
	const cells = [...row.querySelectorAll('.star-cell')];
	const label = $('#rate-value');
	const paint = (n) => {
		cells.forEach((c, i) => (c.querySelector('.star-fill').style.width = `${Math.max(0, Math.min(1, n - i)) * 100}%`));
		row.setAttribute('aria-valuenow', n || 0);
		row.setAttribute('aria-valuetext', starText(n));
		if (label) {
			label.textContent = starText(n);
			label.classList.toggle('kar-verdi-tom', !n);
		}
	};
	// Fra x-posisjon til 1–10: venstre halvdel av en stjerne = halv, høyre = hel. Laveste er 1 (én stjerne).
	const fromX = (x) => {
		for (let i = 0; i < cells.length; i++) {
			const r = cells[i].getBoundingClientRect();
			if (x < r.right + (i < cells.length - 1 ? (cells[i + 1].getBoundingClientRect().left - r.right) / 2 : Infinity))
				return Math.max(1, i + (x < r.left + r.width / 2 ? 0.5 : 1));
		}
		return STARS;
	};
	let cur = value || 0;
	let drag = null;
	paint(cur);
	row.onpointerdown = (e) => {
		if (e.button > 0) return;
		drag = e.pointerId;
		row.setPointerCapture?.(e.pointerId);
		row.classList.add('star-active');
		paint((cur = fromX(e.clientX)));
		e.preventDefault();
	};
	row.onpointermove = (e) => {
		if (drag !== e.pointerId) return;
		const n = fromX(e.clientX);
		if (n !== cur) paint((cur = n));
	};
	row.onpointerup = (e) => {
		if (drag !== e.pointerId) return;
		drag = null;
		row.classList.remove('star-active');
		onPick(cur);
	};
	row.onpointercancel = () => {
		drag = null;
		row.classList.remove('star-active');
		paint((cur = value || 0));
	};
	let keyTimer;
	row.onkeydown = (e) => {
		const step = { ArrowRight: 0.5, ArrowUp: 0.5, ArrowLeft: -0.5, ArrowDown: -0.5 }[e.key];
		const to = e.key === 'Home' ? 1 : e.key === 'End' ? 10 : step ? Math.max(1, Math.min(10, (cur || 0) + step)) : null;
		if (to == null) return;
		e.preventDefault();
		paint((cur = to));
		clearTimeout(keyTimer);
		keyTimer = setTimeout(() => onPick(cur), 700);
	};
}

// «Karakter» i filmvinduet: snitt, hvem som har gitt hva, og din egen karakter (1–10) som lagres med ett trykk
async function initRatings(movie, mt, onMine, askHow = false) {
	const box = $('#ratings');
	if (!box) return;
	let data;
	try {
		data = await api(`/api/ratings?tmdb_id=${movie.id}&media_type=${mt}`);
	} catch (err) {
		box.textContent = err.message;
		return;
	}
	const mine = data.results.find((r) => r.username === me)?.rating ?? 0;
	const iSeen = !!mine || data.seen.includes(me);
	const iWant = (data.want || []).includes(me);
	const myViews = data.viewings.filter((v) => v.username === me);
	// Hvordan en person så filmen, som tekst i brikkens title («, Kino, Blu-ray»)
	const hows = (n) => [...new Set(data.viewings.filter((v) => v.username === n && v.how).map((v) => howLabel(v.how)))].map((h) => `, ${esc(h)}`).join('');
	if (onMine) onMine(mine);
	filmtipFilmvindu(data);
	// Oppstilling valgt av eieren 2026-12-29 (punkt 573): «Sett» og «Vil se» som to like knapper, din karakter med verdien
	// i overskriften, dine visninger i like høye felt, og familien kompakt (snittet og én brikke per person) uten overskrift.
	const others = data.seen.filter((n) => !data.results.some((r) => r.username === n)); // sett, uten karakter
	const want = data.want || [];
	box.innerHTML = `
		${
			me
				? `<div class="kar-knapper">
			<button id="seen-btn" type="button" aria-pressed="${iSeen}" ${mine ? 'disabled title="Du har gitt karakter, så den regnes som sett. Fjern karakteren først."' : ''} class="film-knapp kar-knapp ${iSeen ? 'kar-knapp-pa' : ''}">${ik(iSeen ? 'check' : 'eye')} Sett${mine ? ik('lock', 'kar-las') : ''}</button>
			<button id="want-btn" type="button" aria-pressed="${iWant}" title="${iWant ? `Står på «Vil se». Trykk for å fjerne.${iSeen ? ' Fjernes av seg selv når du legger til en ny visning.' : ''}` : iSeen ? 'Legg på «Vil se» for å se den igjen' : 'Legg på «Vil se»'}" class="film-knapp kar-knapp ${iWant ? 'kar-knapp-pa' : ''}">${ik('target')} Vil se${iSeen ? ' igjen' : ''}</button>
		</div>
		${mine ? '<p class="kar-hint mt-2">Regnes som sett fordi du har gitt karakter.</p>' : ''}
		<div class="kar-linje mt-3"><span class="kar-tittel">Din karakter</span><span id="rate-value" class="kar-verdi ${mine ? '' : 'kar-verdi-tom'}">${starText(mine)}</span></div>
		${starPicker(mine)}
		<div class="kar-linje"><span class="kar-hint">Trykk eller dra. Halve stjerner går an.</span>${mine ? '<button id="rate-clear" type="button" class="kar-fjern">Fjern</button>' : ''}</div>
		<p id="rate-msg" class="text-xs text-red-400 mt-1 hidden"></p>`
				: '<p class="mb-2 text-xs text-slate-500">Velg navnet ditt for å gi karakter.</p>'
		}
		${
			me && iSeen
				? `<div id="viewings" class="mt-3 space-y-2">
			${
				askHow && !myViews.length
					? `<div class="rounded-lg border border-slate-700 bg-slate-900 p-3">
				<div class="text-sm text-slate-200">Hvordan så du den? <span class="text-xs text-slate-500">(valgfritt)</span></div>
				<div class="mt-2 flex flex-wrap gap-2">${SEEN_HOW.map(([k, l]) => `<button type="button" data-ask-how="${k}" class="rounded-full border border-slate-700 px-3 py-1 text-sm hover:border-amber-400">${l}</button>`).join('')}</div>
				<button type="button" data-ask-skip class="mt-2 text-xs text-slate-400 underline">Hopp over</button>
			</div>`
					: ''
			}
			${myViews.length ? '<div class="kar-lbl">Dine visninger</div>' : ''}
			${myViews
				.map(
					(v) => `<div data-view="${v.id}" class="kar-visning">
				<select data-view-how class="kar-felt ${v.how ? '' : 'kar-felt-tom'}" aria-label="Hvordan så du den?">
					<option value="">Hvordan?</option>${SEEN_HOW.map(([k, l]) => `<option value="${k}" ${v.how === k ? 'selected' : ''}>${l}</option>`).join('')}
				</select>
				<span class="kar-dato">
					<input data-view-on type="date" min="1900-01-01" max="${new Date().getFullYear() + 1}-12-31" value="${esc(v.seen_on ?? '')}" class="kar-felt" aria-label="Dato (valgfritt)" />
					<button type="button" data-view-date class="kar-dato-knapp ${v.seen_on ? '' : 'kar-i-dag'}">${datoKnapp(v.seen_on)}</button>
				</span>
				<button type="button" data-view-del class="knapp-ik kar-slett" aria-label="Fjern visningen" title="Fjern visningen">${ik('trash-2')}</button>
			</div>`,
				)
				.join('')}
			<div class="flex items-center gap-3">
				<button id="view-add" type="button" class="kar-legg-til">${ik('plus')} Legg til visning</button>
				<span id="seen-saved" class="text-xs"></span>
			</div>
		</div>`
				: ''
		}
		<div class="kar-familie">
			${data.count ? `<div class="kar-snitt">${ik('star', 'ik-fylt')} <b>${fmtRating(data.avg)}</b> <span>snitt av ${data.count}</span></div>` : '<div class="kar-hint">Ingen har gitt karakter ennå.</div>'}
			${data.count || others.length ? `<div class="kar-brikker">${data.results.map((r) => `<span class="kar-brikke" title="${esc(r.username)}${hows(r.username)}">${esc(r.username)} <b>${fmtRating(r.rating)}</b></span>`).join('')}${others.map((n) => `<span class="kar-brikke" title="${esc(n)} har sett den, uten karakter${hows(n)}">${esc(n)} ${ik('eye')}</span>`).join('')}</div>` : ''}
			${others.length || want.length ? `<p class="kar-hint mt-2">${others.length ? `${ik('eye')} = sett uten karakter` : ''}${others.length && want.length ? ' · ' : ''}${want.length ? `${ik('target')} Vil se: ${want.map(esc).join(', ')}` : ''}</p>` : ''}
		</div>`;
	// Stjernene: trykk eller dra (halve stjerner), lagres når du slipper. «Fjern karakteren min» sletter den.
	const saveRating = async (n) => {
		try {
			await api('/api/ratings', {
				method: 'POST',
				body: JSON.stringify({ tmdb_id: movie.id, media_type: mt, title: movie.title, year: movie.year || null, poster_path: movie.poster_path || null, username: me, rating: n }),
			});
			initRatings(movie, mt, onMine, !!n); // etter første karakter: spør (valgfritt) om hvordan du så den
			if (seenVisible()) loadSeen();
		} catch (err) {
			const m = $('#rate-msg');
			m.textContent = err.message;
			m.classList.remove('hidden');
			initStarPicker($('#rate-stars'), mine, pick); // tilbake til lagret verdi
		}
	};
	const pick = (n) => n !== mine && saveRating(n);
	initStarPicker($('#rate-stars'), mine, pick);
	$('#rate-clear')?.addEventListener('click', () => saveRating(null));

	// «🎯 Vil se»: legg til eller fjern. Filmen fjernes av seg selv når den blir sett første gang, eller ved en ny visning.
	$('#want-btn')?.addEventListener('click', async (e) => {
		e.currentTarget.disabled = true;
		try {
			await api('/api/watchlist', {
				method: 'POST',
				body: JSON.stringify({ tmdb_id: movie.id, media_type: mt, title: movie.title, year: movie.year || null, poster_path: movie.poster_path || null, username: me, want: !iWant }),
			});
			initRatings(movie, mt, onMine);
			if (wantVisible()) loadWant();
		} catch (err) {
			const m = $('#rate-msg');
			m.textContent = err.message;
			m.classList.remove('hidden');
		}
	});

	// «Sett»: lagres med en gang, uten karakter. Låst når du har gitt karakter.
	$('#seen-btn')?.addEventListener('click', async (e) => {
		const cb = e.currentTarget;
		cb.disabled = true;
		try {
			await api('/api/seen', {
				method: 'POST',
				body: JSON.stringify({ tmdb_id: movie.id, media_type: mt, title: movie.title, year: movie.year || null, poster_path: movie.poster_path || null, username: me, seen: !iSeen }),
			});
			initRatings(movie, mt, onMine);
			if (seenVisible()) loadSeen();
		} catch (err) {
			cb.disabled = false;
			const m = $('#rate-msg');
			m.textContent = err.message;
			m.classList.remove('hidden');
		}
	});

	// Visninger: hver med egen måte og dato. Endringer lagres med en gang.
	const viewingBase = { tmdb_id: movie.id, media_type: mt, title: movie.title, year: movie.year || null, poster_path: movie.poster_path || null, username: me };
	const refreshAfter = () => {
		initRatings(movie, mt, onMine);
		if (seenVisible()) loadSeen();
		if (wantVisible()) loadWant(); // en ny visning fjerner filmen fra «Vil se»
	};
	const saved = (text, ok = true) => {
		const el = $('#seen-saved');
		if (!el) return;
		el.className = `text-xs ${ok ? 'text-emerald-300' : 'text-red-400'}`;
		el.textContent = text;
	};
	$('#viewings')?.addEventListener('change', async (e) => {
		const row = e.target.closest('[data-view]');
		if (!row) return;
		// Datofeltet sender «change» for hvert siffer i årstallet (0002, 0020, 0202, 2026). Lagre først når året er helt,
		// og tegn ikke feltet på nytt mens man skriver (det ga år som 0026).
		const dateIn = e.target.matches('[data-view-on]') ? e.target : null;
		if (dateIn && dateIn.value && Number(dateIn.value.slice(0, 4)) < 1900) return;
		try {
			await api(`/api/viewings/${row.dataset.view}`, {
				method: 'PATCH',
				body: JSON.stringify({ how: row.querySelector('[data-view-how]').value || null, seen_on: row.querySelector('[data-view-on]').value || null }),
			});
			saved('✓ Lagret');
			if (seenVisible()) loadSeen();
			if (dateIn) {
				const knapp = row.querySelector('[data-view-date]');
				knapp.innerHTML = datoKnapp(dateIn.value);
				knapp.classList.toggle('kar-i-dag', !dateIn.value);
			}
			const how = row.querySelector('[data-view-how]');
			how.classList.toggle('kar-felt-tom', !how.value);
		} catch (err) {
			saved(err.message, false);
		}
	});
	$('#viewings')?.addEventListener('click', async (e) => {
		const ask = e.target.closest('[data-ask-how]');
		if (ask) {
			try {
				await api('/api/viewings', { method: 'POST', body: JSON.stringify({ ...viewingBase, how: ask.dataset.askHow }) });
				refreshAfter();
			} catch (err) {
				saved(err.message, false);
			}
			return;
		}
		if (e.target.closest('[data-ask-skip]')) return initRatings(movie, mt, onMine);
		const dateBtn = e.target.closest('[data-view-date]');
		if (dateBtn) {
			const row = dateBtn.closest('[data-view]');
			const input = row.querySelector('[data-view-on]');
			input.value = input.value ? '' : new Date().toLocaleDateString('sv-SE'); // i dag (YYYY-MM-DD, lokal tid) eller tom
			try {
				await api(`/api/viewings/${row.dataset.view}`, {
					method: 'PATCH',
					body: JSON.stringify({ how: row.querySelector('[data-view-how]').value || null, seen_on: input.value || null }),
				});
				refreshAfter();
			} catch (err) {
				saved(err.message, false);
			}
			return;
		}
		const del = e.target.closest('[data-view-del]');
		if (del) {
			try {
				await api(`/api/viewings/${del.closest('[data-view]').dataset.view}`, { method: 'DELETE' });
				refreshAfter();
			} catch (err) {
				saved(err.message, false);
			}
			return;
		}
		if (e.target.closest('#view-add')) {
			try {
				await api('/api/viewings', { method: 'POST', body: JSON.stringify(viewingBase) }); // tom visning: måte og dato er valgfrie
				refreshAfter();
			} catch (err) {
				saved(err.message, false);
			}
		}
	});
}

// Admin: legg filmen eller serien i biblioteket direkte fra filmvinduet (samme rute som «Legg til film»).
// Er den allerede i biblioteket, legges formatet til. Søketreffet og bibliotekslista oppdateres etterpå.
// Merket i filmvinduet: radene fra alle bibliotekene, med initialer. «Fjern» gjelder bare ditt eget.
function refreshLibBadge(movie, mt) {
	if (!kan('library')) return Promise.resolve(); // uten Bibliotek (punkt 263)
	return api(`/api/library?tmdb_id=${movie.id}&media_type=${mt}&all=1`)
		.then(({ results }) => {
			const el = $('#lib-badge');
			if (el) el.innerHTML = libBadge(results.map((r) => ownedTag(r.owner, r.formats)).join('|'), true); // formatikoner (2026-12-15)
			initLibRemove(movie, mt, results.filter((r) => r.owner === myLibrary));
			// «Rett match» for raden i biblioteket som vises (punkt 559)
			const fixRad = canFixLib() && results.find((r) => r.owner === (libOwner || myLibrary));
			const fixBox = $('#lib-fix-box');
			if (fixBox) fixBox.innerHTML = fixRad ? fixKnapp({ id: fixRad.id, title: fixRad.title, shown: fixRad.tmdb_title || fixRad.title, year: fixRad.year, director: fixRad.director, poster_path: fixRad.poster_path }) : '';
			initLoanBox(movie, results.filter((r) => r.owner === myLibrary)); // utlån (punkt 420, public/js/utlan.js)
			renderEditions(results); // utgavene (punkt 348, public/js/utgaver.js)
		})
		.catch(() => {});
}

// Fjern filmen (eller ett format) fra ditt eget bibliotek, fra filmvinduet
function initLibRemove(movie, mt, rows) {
	const box = $('#lib-remove-box');
	if (!box || !myLibrary) return;
	let formats = [...new Set(rows.flatMap((r) => String(r.formats ?? '').split('|')).filter(Boolean))];
	let open = false;
	const draw = (message = '') => {
		if (!formats.length) {
			box.innerHTML = message;
			return;
		}
		box.innerHTML = open
			? `<div class="mt-2 space-y-2 rounded-xl bg-slate-900 p-3">
				<div class="text-sm font-semibold">Fjern fra biblioteket</div>
				<div class="flex flex-wrap gap-2">
					${formats.map((f) => `<button type="button" data-lib-rm="${esc(f)}" class="min-h-[44px] rounded-lg border border-red-400/50 bg-slate-800 px-3 text-sm text-red-300">Fjern ${esc(fmtLabel(f))}</button>`).join('')}
					${formats.length > 1 ? '<button type="button" data-lib-rm="" class="min-h-[44px] rounded-lg bg-red-600 px-3 text-sm font-semibold text-white">Fjern hele filmen</button>' : ''}
				</div>
				<button type="button" data-lib-rm-cancel class="min-h-[44px] text-sm text-slate-400 underline">Avbryt</button>
			</div>`
			: `<button type="button" data-lib-rm-open class="film-knapp film-knapp-fjern" title="Fjern fra biblioteket">${ik('trash-2')} Fjern</button>${message}`;
	};
	box.onclick = async (e) => {
		if (e.target.closest('[data-lib-rm-open]')) open = true;
		else if (e.target.closest('[data-lib-rm-cancel]')) open = false;
		else {
			const b = e.target.closest('[data-lib-rm]');
			if (!b) return;
			const fmt = b.dataset.libRm;
			const what = fmt ? `${fmtLabel(fmt)} av «${movie.title}»` : `«${movie.title}»`;
			if (!confirm(`Fjerne ${what} fra biblioteket?`)) return;
			try {
				const r = await api('/api/admin/library/remove', { method: 'POST', body: JSON.stringify({ tmdb_id: movie.id, media_type: mt, format: fmt || undefined }) });
				formats = r.formats ? r.formats.split('|') : [];
				open = false;
				refreshLibBadge(movie, mt);
				const dirFilm = dirState.data?.films.find((f) => f.id === movie.id);
				if (dirFilm && mt === 'movie') dirFilm.library_formats = retagOwn(dirFilm.library_formats, r.formats);
				const hit = lastSearchResults.find((m) => m.id === movie.id && m.media_type === mt);
				if (hit) {
					hit.library_formats = retagOwn(hit.library_formats, r.formats);
					renderSearchResults();
				}
				if (!$('#tab-library').classList.contains('hidden')) loadLibrary(true);
				return draw(`<p class="mt-2 text-sm text-emerald-300">✓ ${r.removed ? (formats.length ? 'Format fjernet' : 'Fjernet fra biblioteket') : 'Fantes ikke i biblioteket'}</p>`);
			} catch (err) {
				return alert(err.message);
			}
		}
		draw();
	};
	draw();
}

function initLibAdd(movie, mt) {
	const box = $('#lib-add-box');
	if (!box || !myLibrary) return; // legger alltid til i ditt eget bibliotek
	let open = false;
	const valgt = new Set();
	// Fra «Legg utgaven i mitt bibliotek» i Lister (punkt 595): formatet er valgt, og utgaven fylles inn når filmen er lagt til
	const forslag = typeof forslagFor === 'function' ? forslagFor(`${mt}:${movie.id}`) : null;
	if (forslag?.format) valgt.add(forslag.format);
	const hint = forslag ? `<p class="mt-1 text-xs text-amber-200/80">Har du ikke filmen ennå? Legg den til her, så fylles utgaven inn under Utgaver.</p>` : '';
	const draw = (message = hint) => {
		box.innerHTML = open
			? `<div class="mt-2 rounded-xl bg-slate-900 p-3 space-y-2">
				<div class="text-sm font-semibold">Velg format</div>
				<div class="flex flex-wrap gap-2">${FORMAT_FILTERS.map(
					(f) => `<button type="button" data-lib-fmt="${esc(f)}" aria-pressed="${valgt.has(f)}" class="rounded-full px-3 min-h-[40px] text-sm ${valgt.has(f) ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-800 border border-slate-700 text-slate-300'}">${f === 'Digital' ? `${ik('hard-drive')} Fil (digital)` : esc(f)}</button>`,
				).join('')}</div>
				<div class="flex items-center gap-4"><button type="button" data-lib-save class="rounded-lg bg-emerald-600 font-semibold px-4 min-h-[44px]">Legg til</button><button type="button" data-lib-cancel class="text-slate-400 underline min-h-[44px]">Avbryt</button></div>
				<p id="lib-add-error" class="text-red-400 text-sm hidden"></p>
			</div>`
			: `<button type="button" data-lib-open class="film-knapp" title="Legg til i mitt bibliotek">${ik('plus')} Mitt bibliotek</button>${message}`;
	};
	box.addEventListener('click', async (e) => {
		const fmt = e.target.closest('[data-lib-fmt]');
		if (e.target.closest('[data-lib-open]')) open = true;
		else if (e.target.closest('[data-lib-cancel]')) open = false;
		else if (fmt) valgt.has(fmt.dataset.libFmt) ? valgt.delete(fmt.dataset.libFmt) : valgt.add(fmt.dataset.libFmt);
		else if (e.target.closest('[data-lib-save]')) {
			if (!valgt.size) {
				$('#lib-add-error').textContent = 'Velg minst ett format.';
				return $('#lib-add-error').classList.remove('hidden');
			}
			try {
				const r = await api('/api/admin/library/add', { method: 'POST', body: JSON.stringify({ tmdb_id: movie.id, media_type: mt, formats: [...valgt] }) });
				open = false;
				valgt.clear();
				refreshLibBadge(movie, mt); // merket med initialer og «Fjern fra biblioteket» med en gang
				const dirFilm = dirState.data?.films.find((f) => f.id === movie.id);
				if (dirFilm && mt === 'movie') dirFilm.library_formats = retagOwn(dirFilm.library_formats, r.formats);
				const hit = lastSearchResults.find((m) => m.id === movie.id && m.media_type === mt);
				if (hit) {
					hit.library_formats = retagOwn(hit.library_formats, r.formats);
					renderSearchResults();
				}
				if (!$('#tab-library').classList.contains('hidden')) loadLibrary(true);
				return draw(`<p class="text-sm text-emerald-300 mt-2">✓ ${r.existed ? 'Oppdatert' : 'Lagt til'} i ${canEditLib() ? 'biblioteket' : 'ditt bibliotek'}: ${esc(r.formats.split('|').map(fmtLabel).join(' · '))}</p>`);
			} catch (err) {
				$('#lib-add-error').textContent = err.message;
				return $('#lib-add-error').classList.remove('hidden');
			}
		} else return;
		draw();
	});
	draw();
}

let currentModalMovie = null; // filmen i det åpne filmvinduet (for «Tilbake» fra regissørsiden)

// Film som hos TMDB bare finnes som en episode i en serie (f.eks. Small Axe): tittel, år, regissør og cover fra
// biblioteket, beskrivelse og medvirkende fra episoden. Karakter, lister og anbefalinger krever en TMDB-film og vises ikke.
async function openEpisode(m) {
	currentModalMovie = null;
	filmFromDirector = false;
	$('#modal').classList.remove('hidden');
	document.body.classList.add('overflow-hidden');
	$('#modal-body').parentElement.scrollTop = 0;
	const [tv, se, ep] = String(m.episode).split('/');
	const meta = [m.year || '', m.runtime ? `${esc(m.runtime)} min` : '', esc(String(m.formats || '').split('|').filter(Boolean).map(fmtLabel).join(' · '))].filter(Boolean).join(' · ');
	$('#modal-body').innerHTML = `
		<div class="flex gap-4 pr-6">
			<div class="w-28 shrink-0 self-start aspect-[2/3] bg-slate-700 overflow-hidden">${posterTag(m.poster_path, m.title, 'w342')}</div>
			<div class="min-w-0">
				<h2 class="text-xl font-bold leading-tight pr-10">${esc(m.title)}</h2>
				<div class="text-slate-400 text-sm">${meta}</div>
				${m.director ? dirNames(m.director) : ''}
				<div id="ep-info" class="text-xs text-slate-500 mt-1"></div>
				<p id="ep-overview" class="text-sm text-slate-300 mt-2"></p>
				${canFixLib() && m.id ? `<div class="mt-3">${fixKnapp({ id: m.id, title: m.title, shown: m.title, year: m.year, director: m.director, poster_path: m.poster_path })}</div>` : ''}
			</div>
		</div>
		<div id="credits" data-for="episode:${esc(m.episode)}" class="mt-4 text-sm text-slate-400">Henter medvirkende…</div>
		<p class="text-xs text-slate-500 mt-5">Finnes hos TMDB bare som episode ${esc(ep)} i sesong ${esc(se)} av en serie (<a class="underline" target="_blank" rel="noopener" href="https://www.themoviedb.org/tv/${encodeURIComponent(tv)}/season/${encodeURIComponent(se)}/episode/${encodeURIComponent(ep)}">TMDB</a>). Karakter, lister og anbefalinger gjelder bare filmer hos TMDB.</p>`;
	try {
		const d = await api(`/api/episode/${encodeURIComponent(tv)}/${encodeURIComponent(se)}/${encodeURIComponent(ep)}`);
		const el = $('#credits');
		if (!el || el.dataset.for !== `episode:${m.episode}`) return;
		$('#ep-info').textContent = d.name ? `Episode hos TMDB: «${d.name}»${d.air_date ? `, ${d.air_date}` : ''}` : '';
		$('#ep-overview').textContent = d.overview || '';
		const LBL = 'text-xs uppercase tracking-wide text-slate-500 sm:w-24 sm:shrink-0 sm:pt-0.5';
		const row = (label, names, role) => (names.length ? `<div class="flex flex-col gap-0.5 sm:flex-row sm:gap-3"><div class="${LBL}">${label}</div><div class="min-w-0 text-slate-200">${names.map((n) => personSpan(n, role)).join(', ')}</div></div>` : '');
		const cast = d.cast.length
			? `<div class="flex flex-col gap-0.5 sm:flex-row sm:gap-3"><div class="${LBL}">Skuespillere</div><div class="min-w-0 text-slate-200">${d.cast.map((p) => `<div>${personSpan(p.name, 'actor')}${p.character ? ` <span class="text-slate-500">som ${esc(p.character)}</span>` : ''}</div>`).join('')}</div></div>`
			: '';
		el.className = 'mt-4 space-y-2 text-sm';
		el.innerHTML = [row('Regi', d.directors, 'director'), row('Foto', d.photo, 'photo'), row('Manus', d.writers, 'writer'), cast].filter(Boolean).join('') || '<span class="text-slate-500">Ingen medvirkende hos TMDB.</span>';
	} catch (err) {
		const el = $('#credits');
		if (el) el.textContent = err.message;
	}
}

// Trailer (punkt 260): et lite bilde med ▶ under beskrivelsen. Trykk utvider det til full bredde og spiller
// traileren der (youtube-nocookie), som hos Letterboxd. «YouTube ↗» åpner videoen på YouTube.
// Vises bare når TMDB har en trailer eller teaser på YouTube.
function initTrailer(movie, mt) {
	api(`/api/${mt}/${movie.id}/trailer`)
		.then(({ trailer: t }) => {
			const el = $('#trailer');
			if (!t || !el || el.dataset.for !== `${mt}:${movie.id}`) return;
			const key = encodeURIComponent(t.key);
			const yt = `https://www.youtube.com/watch?v=${key}`;
			const lenke = `<a href="${yt}" target="_blank" rel="noopener" class="text-sm text-slate-400 underline hover:text-white">YouTube ↗</a>`;
			const lite = () => {
				el.className = 'mt-3 flex items-center gap-3';
				el.innerHTML = `<button type="button" data-trailer-play class="relative w-40 shrink-0 aspect-video overflow-hidden bg-slate-900" aria-label="Spill av traileren">
						<img src="https://i.ytimg.com/vi/${key}/mqdefault.jpg" alt="" loading="lazy" class="h-full w-full object-cover">
						<span class="absolute inset-0 flex items-center justify-center bg-black/25 hover:bg-black/10">
							<svg viewBox="0 0 24 24" class="h-10 w-10 drop-shadow" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="rgba(0,0,0,.6)"/><path d="M10 8l6 4-6 4z" fill="#fff"/></svg>
						</span>
					</button>
					<div class="min-w-0 text-sm"><div class="font-semibold text-slate-200">Trailer</div><div class="truncate text-slate-500">${esc(t.name)}</div>${lenke}</div>`;
				el.querySelector('[data-trailer-play]').addEventListener('click', stor);
			};
			const stor = () => {
				el.className = 'mt-3';
				el.innerHTML = `<div class="relative w-full aspect-video bg-black">
						<iframe src="https://www.youtube-nocookie.com/embed/${key}?autoplay=1&rel=0&playsinline=1" title="${esc(t.name)}" class="absolute inset-0 h-full w-full" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
					</div>
					<div class="mt-1 flex items-center gap-4"><button type="button" data-trailer-close class="text-sm text-amber-300 hover:underline">Lukk trailer <span class="pil pil-opp" aria-hidden="true"></span></button>${lenke}</div>`;
				el.querySelector('[data-trailer-close]').addEventListener('click', lite);
			};
			lite();
		})
		.catch(() => {}); // ingen trailer er ikke en feil som trenger melding
}

// Bildestripen i filmvinduet (public/js/bildevisning.js) og bildene av utgavene som vises i den
let filmStripe = null;
let filmPoster = null;
const FILM_IMG_LABEL = { front: 'Forside', back: 'Bakside', other: 'Bilde' };
// lists: [{ row, editions }] fra renderEditions. Plakaten først, så forsider, baksider og andre bilder fra alle utgavene.
// Eieren av en utgave får «＋ Bilde» under stripen, så flere bilder kan lastes opp rett fra filmvinduet.
function setFilmImages(lists) {
	if (!filmStripe || !document.getElementById('film-bilder')?.contains(filmStripe.node)) return;
	const order = { front: 0, back: 1, other: 2 };
	const imgs = lists
		.flatMap((l) => l.editions.flatMap((e) => (e.images || []).map((i) => ({ ...i, ed: e }))))
		.filter((i, j, all) => all.findIndex((x) => x.url === i.url) === j) // et box set står under flere filmer
		.sort((a, b) => order[a.kind] - order[b.kind]);
	filmStripe.set([filmPoster, ...imgs.map((i) => ({ src: i.url, label: `${FILM_IMG_LABEL[i.kind] || 'Bilde'}${i.ed.label ? ` · ${i.ed.label}` : ''}` }))]);
	const mine = lists.filter((l) => l.row.owner === myLibrary || isAdmin).flatMap((l) => l.editions);
	const opp = $('#film-bilde-opp');
	if (!opp) return;
	opp.innerHTML = mine.length
		? `<details class="film-bilde-meny mt-1"><summary class="cursor-pointer select-none text-center text-xs text-slate-400 hover:text-white">${ik('camera')} Bilde</summary>
			<div class="mt-1 flex flex-col gap-1">
				${mine.length > 1 ? `<select data-film-ed class="w-full rounded bg-slate-800 border border-slate-700 px-1 py-1 text-xs" aria-label="Utgave">${mine.map((e, i) => `<option value="${i}">${esc([edFmt(e.format), e.label, e.edition].filter(Boolean).join(' · '))}</option>`).join('')}</select>` : ''}
				${[['front', 'Forside'], ['back', 'Bakside'], ['other', 'Annet']].map(([k, l]) => `<button type="button" data-film-img="${k}" class="rounded-lg border border-slate-700 px-2 min-h-[44px] text-sm text-slate-300 hover:text-white">${l}</button>`).join('')}
			</div></details>`
		: '';
	opp.onclick = (ev) => {
		const b = ev.target.closest('[data-film-img]');
		if (!b) return;
		// Valget er nummeret i listen; en virtuell utgave (punkt 433) får en rad først (utgaveId i utgaver.js)
		const ed = mine[Number(opp.querySelector('[data-film-ed]')?.value || 0)];
		utgaveId(ed)
			.then((eid) =>
				lastOppUtgaveBilde(eid, b.dataset.filmImg, b, () => {
					const box = document.getElementById('editions');
					if (box) box.dataset.open = '1';
					refreshLibBadge(currentModalMovie, currentModalMovie.media_type === 'tv' ? 'tv' : 'movie');
				}),
			)
			.catch((err) => (b.textContent = err.message));
	};
}

// Omtale fra Wikipedia (punkt 472): hentes første gang nedtrekket åpnes. Svensk/dansk for svenske og danske filmer, ellers
// norsk, og engelsk til slutt; finnes flere, kan man bytte. En tekst som står under en utgave, tas ikke med. Teksten er CC BY-SA, så kilden og lenken vises under.
function initWikiOmtale(mt, id) {
	const box = $('#wiki-omtale');
	if (!box) return;
	let hentet = false;
	box.addEventListener('toggle', async () => {
		if (!box.open || hentet) return;
		hentet = true;
		const el = box.querySelector('.wiki-tekst');
		const sprak = { no: 'norsk', en: 'engelsk', sv: 'svensk', da: 'dansk' };
		const vis = (omtaler, i, likUtgave) => {
			const o = omtaler[i];
			const andre = omtaler.map((x, j) => j).filter((j) => j !== i);
			el.className = 'wiki-tekst px-3 pb-3 text-sm';
			el.innerHTML = `<p class="text-slate-300" style="white-space:pre-line">${esc(o.text)}</p>
				<p class="mt-2 text-xs text-slate-500">Fra <a href="${esc(o.url)}" target="_blank" rel="noopener" class="underline hover:text-white">${esc(o.title)}</a> på ${sprak[o.lang] || ''} Wikipedia (CC BY-SA 4.0).
				${andre.map((j) => `<button type="button" data-wiki-bytt="${j}" class="ml-1 text-amber-300 hover:underline">Les på ${sprak[omtaler[j].lang] || omtaler[j].lang}</button>`).join('')}</p>
				${likUtgave ? '<p class="mt-1 text-xs text-slate-500">En tekst som står under Utgaver, er ikke tatt med her.</p>' : ''}`;
			el.querySelectorAll('[data-wiki-bytt]').forEach((b) => b.addEventListener('click', () => vis(omtaler, Number(b.dataset.wikiBytt), likUtgave)));
		};
		try {
			const r = await api(`/api/${mt}/${id}/wikipedia`);
			if (box.dataset.for !== `${mt}:${id}` || !box.isConnected) return;
			if (r.omtaler?.length) vis(r.omtaler, 0, r.lik_utgave);
			else el.textContent = r.lik_utgave ? 'Omtalen fra Wikipedia står alt under Utgaver.' : 'Fant ingen artikkel om denne på Wikipedia.';
		} catch (e) {
			hentet = false; // prøv igjen neste gang nedtrekket åpnes
			el.textContent = e?.message || 'Kunne ikke hente fra Wikipedia. Prøv igjen.';
		}
	});
}

// Film uten TMDB i en liste (punkt 502, tmdb_id under 0): et enkelt vindu med omslaget i 40-tallsstil, år, regissør og sjanger.
// Ingenting hentes fra TMDB, og Sett, Vil se og bibliotek gjelder ikke.
// Plakat for filmer uten plakat (punkt 583): admin får «Last opp plakat» under omslaget. En opplastet plakat kan byttes
// eller fjernes. Bildet lagres i R2 og settes inn der filmen står uten plakat (lister, karakterer, sett, vil se, kjøpeønsker).
// En plakat fra TMDB byttes aldri ut. Se src/ruter/plakater.ts.
function visPlakatOpp(movie) {
	const box = $('#film-plakat-opp');
	if (!box) return;
	const egen = String(movie.poster_path ?? '').startsWith('/api/plakat/');
	if (!isAdmin || (movie.poster_path && !egen)) return (box.innerHTML = '');
	const mt = movie.media_type === 'tv' ? 'tv' : 'movie';
	const id = Number(movie.id ?? movie.tmdb_id);
	box.innerHTML = `<div class="mt-1 flex flex-col gap-1">
		<button type="button" data-plakat-opp class="rounded-lg border border-slate-700 px-2 min-h-[44px] text-sm text-slate-300 hover:text-white">${ik('camera')} ${egen ? 'Ny plakat' : 'Last opp plakat'}</button>
		<button type="button" data-plakat-lenke class="rounded-lg border border-slate-700 px-2 min-h-[44px] text-sm text-slate-300 hover:text-white">${ik('globe')} Plakat fra lenke</button>
		${egen ? `<button type="button" data-plakat-fjern class="rounded-lg border border-slate-700 px-2 min-h-[44px] text-sm text-red-400 hover:text-red-300">Fjern plakat</button>` : ''}
	</div>`;
	const ferdig = (poster) => {
		movie.poster_path = poster;
		// Listen som er åpen, får den nye plakaten med en gang
		if (typeof listShown !== 'undefined' && listShown) {
			for (const it of listShown.items) if (Number(it.tmdb_id) === id && (it.media_type === 'tv' ? 'tv' : 'movie') === mt) it.poster_path = poster;
			renderListItems();
		}
		openMovie(movie);
	};
	box.querySelector('[data-plakat-opp]').onclick = (ev) => {
		const btn = ev.currentTarget;
		const inp = document.createElement('input');
		inp.type = 'file';
		inp.accept = 'image/*';
		inp.onchange = async () => {
			const file = inp.files?.[0];
			if (!file) return;
			btn.textContent = 'Laster opp…';
			try {
				const blob = await shrinkForEdition(file);
				const res = await fetch(`/api/admin/plakat/${mt}/${id}`, { method: 'POST', headers: { 'content-type': blob.type }, body: blob });
				const data = await res.json().catch(() => ({}));
				if (!res.ok) throw new Error(data.error || 'Noe gikk galt');
				ferdig(data.poster_path);
			} catch (err) {
				btn.textContent = err.message;
			}
		};
		inp.click();
	};
	// Plakat fra lenke (punkt 611): lim inn adressen til et bilde, f.eks. fra DVDBeaver, eller en Letterboxd-side
	box.querySelector('[data-plakat-lenke]').onclick = async (ev) => {
		const btn = ev.currentTarget;
		const url = prompt('Lim inn lenken til bildet (f.eks. fra DVDBeaver) eller en Letterboxd-side:');
		if (!url?.trim()) return;
		btn.textContent = 'Henter…';
		try {
			const r = await api(`/api/admin/plakat/${mt}/${id}/lenke`, { method: 'POST', body: JSON.stringify({ url: url.trim() }) });
			ferdig(r.poster_path);
		} catch (err) {
			btn.textContent = err.message;
		}
	};
	const fjern = box.querySelector('[data-plakat-fjern]');
	if (fjern)
		fjern.onclick = async () => {
			if (!confirm('Fjerne den opplastede plakaten?')) return;
			try {
				const r = await api(`/api/admin/plakat/${mt}/${id}`, { method: 'DELETE' });
				ferdig(r.poster_path);
			} catch (err) {
				fjern.textContent = err.message;
			}
		};
}

function openEgenFilm(movie) {
	currentModalMovie = null;
	$('#modal').classList.remove('hidden');
	document.body.classList.add('overflow-hidden');
	$('#modal-body').parentElement.scrollTop = 0;
	const genres = genreGroups(movie.genres);
	$('#modal-body').innerHTML = `
		<div class="flex gap-4 pr-6">
			<div class="w-28 shrink-0 self-start"><div class="aspect-[2/3] overflow-hidden rounded">${posterTag(movie.poster_path, movie.title, 'w342', { genres: movie.genres, year: movie.year, tv: movie.media_type === 'tv' })}</div><div id="film-plakat-opp"></div></div>
			<div class="min-w-0">
				<h2 class="text-xl font-bold leading-tight pr-10">${esc(movie.title)}</h2>
				<div class="text-slate-400 text-sm">${esc(movie.year ?? '')}${genres.length ? ` · ${esc(genres.join(', '))}` : ''}</div>
				${movie.director ? `<div class="text-sm text-slate-300 mt-1">Regi: ${esc(String(movie.director).split('|').join(', '))}</div>` : ''}
				<p class="text-sm text-slate-400 mt-3">Filmen finnes ikke på TMDB, så den står i listen med tittel, år, regissør og sjanger, men uten plakat, omtale og knappene for Sett og Vil se.</p>
			</div>
		</div>`;
	visPlakatOpp(movie);
}

async function openMovie(movie) {
	if (Number(movie.id ?? movie.tmdb_id) < 0) return openEgenFilm(movie);
	currentModalMovie = movie;
	const mt = movie.media_type === 'tv' ? 'tv' : 'movie';
	const isTv = mt === 'tv';
	$('#modal').classList.remove('hidden');
	document.body.classList.add('overflow-hidden');
	$('#modal-body').parentElement.scrollTop = 0; // alltid start øverst, ikke der forrige film ble scrollet til
	// Plakaten som uskarp bakgrunn bak toppen av filmvinduet, som blekner ut nedover (som CLZ og Samler, 2026-12-15)
	const bgPoster = movie.poster_path ? posterSrc(movie.poster_path, 'w342') : '';
	$('#modal-body').innerHTML = `
		${bgPoster ? `<div class="film-bakgrunn" aria-hidden="true" style="background-image:url('${esc(bgPoster)}')"></div>` : ''}
		${filmFromDirector && dirState.data ? `<button data-film-back class="mb-3 text-sm text-slate-400 hover:text-white">← ${esc(dirState.data.person.name)}</button>` : ''}
		<div class="flex gap-4 pr-6">
			<div class="w-28 shrink-0 self-start"><div id="film-bilder"></div><div id="film-bilde-opp"></div><div id="film-plakat-opp"></div></div>
			<div class="min-w-0">
				<h2 class="text-xl font-bold leading-tight pr-10">${esc(movie.title)}</h2>
				<div class="text-slate-400 text-sm">${esc(movie.year ?? '')}<span id="modal-genres"></span><button type="button" id="genre-edit" class="hidden -my-3 ml-0.5 px-2 py-3 text-slate-500 hover:text-amber-300" aria-label="Rett sjangrene">✎</button></div>
				<div class="kar-vindu"><div id="modal-filmtip"></div><div id="modal-imdb"></div></div>
				<div id="modal-tags"></div>
				<div id="lib-badge"></div>
				${movie.overview ? `<p id="overview" class="text-sm text-slate-300 mt-2" style="display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:5;overflow:hidden">${esc(movie.overview)}</p><button type="button" id="overview-more" class="hidden mt-1 text-sm text-amber-300 hover:underline">Mer <span class="pil" aria-hidden="true"></span></button>` : ''}
			</div>
		</div>

		<!-- Handlingene som like knapper i to kolonner under plakaten, i full bredde (punkt 396, skisse A) -->
		<div class="film-handlinger">
			<div id="lib-add-box"></div>
			<div id="buy-box"></div>
			<div id="loan-box"></div>
			<div><button type="button" id="share-chat" class="film-knapp">${ik('message-circle')} Del i chat</button></div>
			<div id="lib-remove-box"></div>
			<div id="lib-fix-box"></div>
		</div>

		<!-- Medvirkende rett under plakaten (eieren 2026-12-17, punkt 395) -->
		<div id="credits" data-for="${mt}:${movie.id}" class="mt-4 text-sm text-slate-400">Henter medvirkende…</div>

		<!-- Omtale fra Wikipedia (punkt 472): lukket nedtrekk, teksten hentes først når det åpnes -->
		<details id="wiki-omtale" data-for="${mt}:${movie.id}" class="mt-4 rounded-lg bg-slate-900 border border-slate-700">
			<summary class="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer select-none">
				<span class="text-slate-400">${ik('book-open')}</span>
				<span class="font-semibold">Omtale fra Wikipedia</span>
				<span class="ml-auto text-slate-400">${ik('chevron-down')}</span>
			</summary>
			<div class="wiki-tekst px-3 pb-3 text-sm text-slate-400">Henter…</div>
		</details>

		<div id="genre-editor" class="hidden"></div>
		<div id="tag-editor" class="hidden"></div>
		<div id="editions" data-for="${mt}:${movie.id}"></div>

		<!-- Det man gjør oftest (sett, vil se, karakter, lister) står rett under medvirkende (punkt 346, designforslag F3,
		     og punkt 395); trailer kommer etter. -->
		<h3 class="font-semibold mt-5 mb-2">Karakter</h3>
		<div id="ratings" class="text-sm text-slate-400">Henter…</div>

		${kan('lists') ? '<h3 class="font-semibold mt-5 mb-2">Mine lister</h3><div id="modal-lists" class="text-sm text-slate-400">Henter…</div>' : ''}

		<h3 class="font-semibold mt-5 mb-2">Hvor kan du se den i Norge?</h3>
		<div id="providers" class="text-sm text-slate-400">Henter…</div>

		<div id="trailer" class="mt-4" data-for="${mt}:${movie.id}"></div>

		<!-- Anbefalinger og kommentarer som to faner (punkt 574, eieren 2026-12-29 valgte forslag D): én liste og ett skrivefelt
		     om gangen, og feltet passer til fanen. TV-serier har bare kommentarer (anbefalinger gjelder filmer). -->
		${
			isTv
				? '<h3 class="font-semibold mt-5 mb-2">Kommentarer</h3>'
				: `<div class="st-subs ak-faner mt-5" role="tablist" aria-label="Anbefalinger og kommentarer">
			<button type="button" class="st-sub" role="tab" data-ak="recs" aria-selected="true">${ik('thumbs-up')} Anbefalinger <span class="ak-antall" data-ak-antall="recs"></span></button>
			<button type="button" class="st-sub" role="tab" data-ak="comments" aria-selected="false">${ik('message-circle')} Kommentarer <span class="ak-antall" data-ak-antall="comments"></span></button>
		</div>`
		}
		${isTv ? '' : `<div data-ak-panel="recs">
			<div id="recs" class="text-sm text-slate-400">Henter…</div>
			<form id="rec-form" class="ak-kort mt-3">
				<p id="rec-title" class="ak-hint mb-2">Karakteren din følger med anbefalingen.</p>
				<textarea id="comment" rows="2" maxlength="1000" placeholder="Hvorfor bør de se den? (valgfritt)" class="ak-felt"></textarea>
				<p id="rec-error" class="text-red-400 text-sm mt-2 hidden"></p>
				<button id="rec-btn" class="ak-hoved mt-3" disabled>Gi karakter først</button>
			</form>
		</div>`}
		<div data-ak-panel="comments" ${isTv ? '' : 'hidden'}>
			<div id="film-comments" data-for="${mt}:${movie.id}" class="text-sm text-slate-400">Henter…</div>
		</div>
		${isTv ? '<p class="text-xs text-slate-500 mt-3">TV-serie: anbefalinger gjelder bare filmer.</p>' : ''}`;
	// Fanene: byttes uten ny henting. Brukeren har valgt selv når valgtAk er satt, så velgAkStart ikke overstyrer.
	let valgtAk = '';
	const visAk = (hva) => {
		document.querySelectorAll('#modal-body [data-ak]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.ak === hva)));
		document.querySelectorAll('#modal-body [data-ak-panel]').forEach((p) => (p.hidden = p.dataset.akPanel !== hva));
	};
	document.querySelectorAll('#modal-body [data-ak]').forEach((b) =>
		b.addEventListener('click', () => {
			valgtAk = b.dataset.ak;
			visAk(valgtAk);
		}),
	);
	// Når begge er hentet: står det ingen anbefalinger, men kommentarer, åpnes Kommentarer
	const antallAk = {};
	window.settAkAntall = (hva, n) => {
		const el = document.querySelector(`#modal-body [data-ak-antall="${hva}"]`);
		if (!el) return;
		el.textContent = n ? String(n) : '';
		antallAk[hva] = n;
		if (!valgtAk && 'recs' in antallAk && 'comments' in antallAk && !antallAk.recs && antallAk.comments) visAk('comments');
	};
	// Plakaten og bildene av utgavene som en stripe med prikker, trykk = stort bilde (som Samler, 2026-12-15).
	// Bildene fra Utgaver kommer når de er hentet (setFilmImages, kalt fra renderEditions).
	filmStripe = bildeStripe(movie.title, movie.poster_path ? '' : vintagePoster(movie.title, { genres: movie.genres, year: movie.year, tv: movie.media_type === 'tv' }));
	filmPoster = movie.poster_path ? { src: posterSrc(movie.poster_path, 'w342'), big: posterSrc(movie.poster_path, 'w780'), label: 'Plakat' } : null;
	filmStripe.set([filmPoster]);
	$('#film-bilder').append(filmStripe.node);
	visPlakatOpp(movie);
	// Beskrivelsen: ti linjer, med «Mer ▾» når teksten er lengre
	const ov = $('#overview');
	if (ov && ov.scrollHeight > ov.clientHeight + 2) {
		const more = $('#overview-more');
		more.classList.remove('hidden');
		more.addEventListener('click', () => {
			const open = ov.style.webkitLineClamp !== 'unset';
			ov.style.webkitLineClamp = open ? 'unset' : '10';
			more.innerHTML = open ? 'Færre <span class="pil pil-opp" aria-hidden="true"></span>' : 'Mer <span class="pil" aria-hidden="true"></span>';
		});
	}

	$('#genre-edit').addEventListener('click', () => openGenreEditor(movie, mt));
	initModalTags(movie, mt);
	initModalLists(movie, mt);
	initLibAdd(movie, mt);
	initBuyBox(movie, mt); // kjøpeønsker (punkt 378, public/js/kjopeonsker.js)
	initFilmComments(movie, mt);
	initTrailer(movie, mt);
	imdbFilmvindu(mt, movie.id);
	initWikiOmtale(mt, movie.id);

	// Karakteren settes i «Karakter» over. Anbefalingen bruker den samme karakteren.
	let rating = 0;
	let harAnbefalt = false;
	const showRecRating = () => {
		const btn = $('#rec-btn');
		if (!btn) return;
		btn.disabled = !rating;
		btn.innerHTML = !rating
			? 'Gi karakter først'
			: `${ik('thumbs-up')} ${harAnbefalt ? 'Oppdater anbefalingen' : 'Anbefal'} med ${ik('star', 'ik-fylt')} ${String(rating).replace('.', ',')}`;
		const t = $('#rec-title');
		if (t) t.textContent = harAnbefalt ? 'Du har anbefalt den. Endre teksten og trykk Oppdater.' : rating ? 'Karakteren din følger med anbefalingen.' : 'Gi filmen en karakter under «Karakter» over for å anbefale den.';
	};
	showRecRating();
	initRatings(movie, mt, (r) => {
		rating = r;
		showRecRating();
	});

	// Medvirkende (regissør, foto, manus, skuespillere)
	api(`/api/${mt}/${movie.id}/credits`)
		.then((cr) => {
			const el = $('#credits');
			if (!el || el.dataset.for !== `${mt}:${movie.id}`) return;
			// Sjangrene på norsk etter året (punkt 180)
			// «✎» retter sjangrene for alle (punkt 245, public/js/sjangre.js)
			showModalGenres(movie, cr.genres ?? [], cr.genres_by);
			// Uten plakat: omslaget får sjangeren når den er kjent (punkt 494)
			if (!movie.poster_path && cr.genres?.length) filmStripe?.setTom(vintagePoster(movie.title, { genres: cr.genres.join('|'), year: movie.year, tv: movie.media_type === 'tv' }));
			// TV-serier (punkt 248): antall sesonger og episoder etter året, foran sjangrene
			// Bare sesonger som er sendt, og neste sesong med dato når den er kjent (punkt 487)
			const neste = mt === 'tv' && cr.next_season ? ` · sesong ${cr.next_season.nr} kommer${cr.next_season.dato ? ` ${datoTekst(cr.next_season.dato)}` : ''}` : '';
			// Filmer (punkt 589): spilletiden som i søket, flere ulike lengder på utgavene med skråstrek («102 / 117 min»)
			const len =
				mt === 'tv'
					? ((rtOf({ media_type: 'tv', seasons: cr.seasons, episodes: cr.episodes }) || '') + neste).replace(/^ · /, '')
					: cr.runtimes?.length
						? `${cr.runtimes.join(' / ')} min`
						: '';
			if (len && $('#modal-genres')) $('#modal-genres').insertAdjacentHTML('beforebegin', `<span>${movie.year ? ' · ' : ''}${esc(len)}</span>`);
			// På mobil står etiketten over navnene (smal skjerm), fra sm og oppover ved siden av
			const LBL = 'text-xs uppercase tracking-wide text-slate-500 sm:w-24 sm:shrink-0 sm:pt-0.5';
			const row = (label, names, role) => (names.length ? `<div class="flex flex-col gap-0.5 sm:flex-row sm:gap-3"><div class="${LBL}">${label}</div><div class="min-w-0 text-slate-200">${names.map((n) => personSpan(n, role)).join(', ')}</div></div>` : '');
			const actor = (p, hidden) => `<div${hidden ? ' data-more-cast class="hidden"' : ''}>${personSpan(p.name, 'actor')}${p.character ? ` <span class="text-slate-500">som ${esc(p.character)}</span>` : ''}</div>`;
			const cast = cr.cast.length
				? `<div class="flex flex-col gap-0.5 sm:flex-row sm:gap-3"><div class="${LBL}">Skuespillere</div><div class="min-w-0 text-slate-200">${cr.cast.map((p, i) => actor(p, i >= 5)).join('')}${cr.cast.length > 5 ? '<button type="button" data-cast-more class="mt-1 text-sm text-amber-300 hover:underline">Mer <span class="pil" aria-hidden="true"></span></button>' : ''}</div></div>`
				: '';
			const html = [row('Regi', cr.directors, 'director'), row('Foto', cr.photo, 'photo'), row('Manus', cr.writers, 'writer'), cast].filter(Boolean).join('');
			el.className = 'mt-4 space-y-2 text-sm';
			el.innerHTML = html || '';
			el.querySelector('[data-cast-more]')?.addEventListener('click', (e) => {
				const open = e.currentTarget.dataset.open !== '1';
				el.querySelectorAll('[data-more-cast]').forEach((n) => n.classList.toggle('hidden', !open));
				e.currentTarget.dataset.open = open ? '1' : '0';
				e.currentTarget.innerHTML = open ? 'Færre <span class="pil pil-opp" aria-hidden="true"></span>' : 'Mer <span class="pil" aria-hidden="true"></span>';
			});
		})
		.catch(() => {
			const el = $('#credits');
			if (el && el.dataset.for === `${mt}:${movie.id}`) el.textContent = '';
		});
	// Strømmetjenester + eksisterende anbefalinger + bibliotek parallelt
	refreshLibBadge(movie, mt);
	const [prov, recs] = await Promise.allSettled([
		api(`/api/${mt}/${movie.id}/providers`),
		isTv ? Promise.resolve({ results: [] }) : api(`/api/recommendations?tmdb_id=${movie.id}`),
	]);

	if (prov.status === 'fulfilled') {
		const p = prov.value;
		const html = providerRows(p);
		$('#providers').innerHTML = html
			? html + (p.link ? `<a href="${esc(p.link)}" target="_blank" rel="noopener" class="text-xs underline text-slate-400">Se på JustWatch</a>` : '')
			: 'Ikke tilgjengelig hos norske tjenester akkurat nå.';
	} else {
		$('#providers').textContent = 'Kunne ikke hente strømmetjenester.';
	}

	if (!isTv && recs.status === 'fulfilled') {
		const list = recs.value.results;
		$('#recs').innerHTML = list.length
			? list
					.map(
						(r) => `<div class="ak-innlegg">
							<div class="ak-topp"><b>${esc(r.username)}</b><span class="ak-kar">${ik('star', 'ik-fylt')} ${String(r.rating).replace('.', ',')}</span><span class="ak-dato">${fmtDate(r.created_at)}</span>
								${r.username === me || isAdmin ? `<button type="button" data-del="${r.id}" class="knapp-ik knapp-lav ak-slett" aria-label="Slett anbefalingen" title="Slett anbefalingen">${ik('trash-2')}</button>` : ''}</div>
							${r.comment ? `<p class="ak-tekst">${esc(r.comment)}</p>` : ''}
							${commentStrip(r)}
						</div>`,
					)
					.join('')
			: '<p class="ak-hint">Ingen har anbefalt denne ennå.</p>';
		window.settAkAntall?.('recs', list.length);
		const mine = list.find((r) => r.username === me);
		if (mine) {
			rating = mine.rating;
			harAnbefalt = true;
			$('#comment').value = mine.comment ?? '';
			showRecRating();
		}
	} else if (!isTv) {
		$('#recs').textContent = 'Kunne ikke hente anbefalinger.';
	}

	$('#recs')?.addEventListener('submit', threadSubmit);
	$('#recs')?.addEventListener('click', async (e) => {
		if (await threadClick(e)) return;
		const id = e.target.closest('[data-del]')?.dataset.del;
		if (!id || !confirm('Slette denne anbefalingen?')) return;
		await api(`/api/recommendations/${id}?username=${encodeURIComponent(me)}`, { method: 'DELETE' });
		openMovie(movie);
		if (feedVisible()) loadFeed();
		if (!$('#tab-nights').classList.contains('hidden')) loadNights();
	});

	$('#rec-form')?.addEventListener('submit', async (e) => {
		e.preventDefault();
		const err = $('#rec-error');
		err.classList.add('hidden');
		if (!me) return showErr('Velg navnet ditt øverst først.');
		if (!rating) return showErr('Gi filmen en karakter først, under «Karakter» lenger opp.');
		try {
			await api('/api/recommendations', {
				method: 'POST',
				body: JSON.stringify({
					tmdb_id: movie.id,
					title: movie.title,
					poster_path: movie.poster_path,
					username: me,
					rating,
					comment: $('#comment').value,
				}),
			});
			closeModal(true);
			setTab('feed');
		} catch (ex) {
			showErr(ex.message);
		}
		function showErr(msg) {
			err.textContent = msg;
			err.classList.remove('hidden');
		}
	});
}
