// Letterboxd-import: én liste, og sett, karakterer og dagbok.
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.

/* ---------- Letterboxd-import av én liste ---------- */
// Letterboxd → Settings → Data → Export gir en ZIP; hver liste ligger som lists/<navn>.csv:
//   Letterboxd list export v7 / Date,Name,Tags,URL,Description / <listen> / (tom linje) / Position,Name,Year,URL,Description / <filmene>
// watchlist.csv og watched.csv (Date,Name,Year,Letterboxd URI) godtas også; da brukes filnavnet som navn.
function parseCsv(text) {
	const rows = [];
	let row = [], cell = '', q = false;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (q) {
			if (ch === '"' && text[i + 1] === '"') (cell += '"'), i++;
			else if (ch === '"') q = false;
			else cell += ch;
		} else if (ch === '"') q = true;
		else if (ch === ',') row.push(cell), (cell = '');
		else if (ch === '\n' || ch === '\r') {
			if (ch === '\r' && text[i + 1] === '\n') i++;
			row.push(cell), rows.push(row), (row = []), (cell = '');
		} else cell += ch;
	}
	if (cell || row.length) row.push(cell), rows.push(row);
	return rows;
}
function parseLetterboxd(text, fileName) {
	const rows = parseCsv(text.replace(/^﻿/, ''));
	let title = String(fileName || 'Letterboxd').replace(/\.csv$/i, '').replace(/[-_]+/g, ' ').trim();
	let description = '';
	const meta = rows.findIndex((r) => r[0] === 'Date' && r.includes('Name') && r.includes('URL') && !r.includes('Year'));
	if (meta >= 0 && rows[meta + 1]) {
		const h = rows[meta];
		title = rows[meta + 1][h.indexOf('Name')]?.trim() || title;
		if (h.includes('Description')) description = rows[meta + 1][h.indexOf('Description')]?.trim() || '';
	}
	const head = rows.findIndex((r) => r.includes('Name') && r.includes('Year'));
	if (head < 0) return null;
	const h = rows[head];
	const iName = h.indexOf('Name'), iYear = h.indexOf('Year'), iPos = h.indexOf('Position');
	const films = rows
		.slice(head + 1)
		.filter((r) => r[iName]?.trim())
		.map((r, i) => ({ name: r[iName].trim(), year: Number(r[iYear]) || 0, pos: Number(r[iPos]) || i + 1 }))
		.sort((a, b) => a.pos - b.pos);
	return { title: title.slice(0, 100), description: description.slice(0, 500), films };
}
const lb = { data: null, found: null, src: 'lb' };
const lbSource = () => (lb.src === 'imdb' ? 'IMDb' : 'Letterboxd');
// Filmer som ikke ble funnet, legges i «Å rette» (200 per kall). Gir antallet som ble lagt til.
async function saveLbUnmatched(kind, items, extra = {}) {
	let added = 0;
	for (let i = 0; i < items.length; i += 200) {
		const r = await api('/api/import/fix', { method: 'POST', body: JSON.stringify({ username: me, kind, items: items.slice(i, i + 200), ...extra }) });
		added += r.added || 0;
	}
	return added;
}
function openLbModal(html, title = 'Letterboxd-liste') {
	filmFromDirector = false;
	currentModalMovie = null;
	$('#modal').classList.remove('hidden');
	document.body.classList.add('overflow-hidden');
	$('#modal-body').innerHTML = `<div class="pr-10"><h2 class="text-xl font-bold">${title}</h2>${html}</div>`;
}
const LB_MAX_LIST = 10000; // samme som MAX_LIST_ITEMS i Workeren
function renderLbStart() {
	const d = lb.data;
	const over = d.films.length > LB_MAX_LIST;
	openLbModal(`
		<p class="mt-1 text-sm text-slate-400">${d.films.length} ${d.films.length === 1 ? 'film' : 'filmer'} i filen${over ? ` · bare de ${LB_MAX_LIST} første tas med (største liste i appen)` : ''}. Listen blir din (${esc(me)}).</p>
		<label class="mt-4 block text-sm text-slate-300">Navn<input id="lb-title" maxlength="100" value="${esc(d.title)}" class="mt-1 w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2" /></label>
		<label class="mt-3 block text-sm text-slate-300">Beskrivelse<textarea id="lb-desc" maxlength="500" rows="3" class="mt-1 w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2">${esc(d.description)}</textarea></label>
		<label class="mt-3 flex items-center gap-2 text-sm text-slate-300"><input id="lb-ranked" type="checkbox" checked /> Nummerert liste (1, 2, 3 … i Letterboxd-rekkefølgen)</label>
		<div class="mt-3 max-h-40 overflow-auto rounded-lg border border-slate-700 p-2 text-xs text-slate-400">${d.films
			.slice(0, LB_MAX_LIST)
			.map((f, i) => `${i + 1}. ${esc(f.name)}${f.year ? ` (${f.year})` : ''}`)
			.join('<br>')}</div>
		<p id="lb-msg" class="mt-3 text-sm text-amber-300"></p>
		<button id="lb-find" class="mt-3 rounded-lg bg-amber-400 px-4 text-sm font-semibold text-slate-900 min-h-[44px]">Finn filmene</button>`);
}
// Filmer som ikke ble funnet, og usikre treff, kan rettes her før lagring, så de havner på sin plass i listen
function renderLbResult() {
	const { found } = lb;
	const ok = found.filter((f) => f.hit);
	const missing = found.filter((f) => !f.hit);
	const fuzzy = ok.filter((f) => f.hit.match === 'fuzzy');
	const line = (f) => `${f.pos ? `${f.pos}. ` : ''}${esc(f.name)}${f.year ? ` (${f.year})` : ''}`;
	const fixRow = (f) => {
		const i = found.indexOf(f);
		return `<div class="mt-2 rounded-lg border border-slate-700 p-2" data-lb-row="${i}">
			<div class="text-sm">${line(f)}${f.hit ? ` <span class="text-slate-400">→ ${esc(f.hit.title)}${f.hit.year ? ` (${esc(f.hit.year)})` : ''}</span>` : ' <span class="text-rose-400">ikke funnet</span>'}</div>
			<div class="mt-1 flex gap-2"><input data-lb-q value="${esc(f.name)}" class="min-w-0 flex-1 rounded-lg bg-slate-800 border border-slate-700 px-2 py-1 text-sm" /><button data-lb-search class="rounded-lg border border-slate-700 px-3 text-sm text-slate-300 min-h-[44px]">Søk</button></div>
			<div data-lb-hits class="mt-1 space-y-1"></div>
		</div>`;
	};
	$('#lb-result').innerHTML = `
		<p class="text-sm font-semibold">${ok.length} av ${found.length} funnet</p>
		${missing.length ? `<p class="mt-3 text-sm text-slate-300">Ikke funnet (${missing.length}). Søk og velg riktig film nå, eller la den stå: de som står igjen, legges i «Å rette» i Lister, så du kan rette dem senere.</p>${missing.map(fixRow).join('')}` : ''}
		${fuzzy.length ? `<details class="mt-3 text-sm"${missing.length ? '' : ' open'}><summary class="cursor-pointer text-slate-300">Usikre treff (${fuzzy.length}) – tas med, kan endres</summary>${fuzzy.map(fixRow).join('')}</details>` : ''}
		${ok.length ? `<button id="lb-save" class="mt-4 rounded-lg bg-amber-400 px-4 text-sm font-semibold text-slate-900 min-h-[44px]">${lb.mode === 'seen' ? `Lagre som sett (${ok.length} filmer)` : lb.mode === 'want' ? `Lagre på «Vil se» (${ok.length} filmer)` : `Lagre liste (${ok.length} filmer)`}</button>` : ''}`;
}
async function lbSearch(row) {
	const box = row.querySelector('[data-lb-hits]');
	const q = row.querySelector('[data-lb-q]').value.trim();
	if (q.length < 2) return;
	box.innerHTML = '<p class="text-xs text-slate-400">Søker…</p>';
	try {
		const { results } = await api('/api/search?type=multi&q=' + encodeURIComponent(q));
		lb.hits = lb.hits || {};
		lb.hits[row.dataset.lbRow] = results.slice(0, 6);
		box.innerHTML = results.length
			? results
					.slice(0, 6)
					.map(
						(h, j) => `<button data-lb-pick="${j}" class="flex w-full items-center gap-2 rounded-lg p-1 text-left text-sm hover:bg-slate-700">
					<div class="h-12 w-8 shrink-0 overflow-hidden bg-slate-700">${h.poster_path ? `<img src="${posterSrc(h.poster_path, 'w92')}" alt="" loading="lazy" class="h-full w-full object-cover" />` : ''}</div>
					<span>${esc(h.title)}${h.year ? ` <span class="text-slate-400">(${esc(h.year)}${h.media_type === 'tv' ? ' · TV' : ''})</span>` : h.media_type === 'tv' ? ' <span class="text-slate-400">(TV)</span>' : ''}${h.director ? `<br><span class="text-xs text-slate-400">${esc(h.director.split('|')[0])}</span>` : ''}</span></button>`,
					)
					.join('')
			: '<p class="text-xs text-slate-400">Ingen treff. Prøv en annen tittel (f.eks. originaltittelen).</p>';
	} catch (err) {
		box.innerHTML = `<p class="text-xs text-rose-400">${esc(err.message)}</p>`;
	}
}
/* ---------- Letterboxd: sett, karakterer og dagbok ---------- */
// watched.csv (Date, Name, Year, Letterboxd URI), ratings.csv (… Rating 0,5–5) og diary.csv (… Rating, Rewatch, Tags, Watched Date).
// Filmene slås sammen på tittel + år. Stjerner × 2 = karakter 1–10. Hver dagbokdato blir en visning.
async function parseLbSeenFiles(files) {
	const films = new Map();
	const kinds = [];
	for (const file of files) {
		const rows = parseCsv((await file.text()).replace(/^﻿/, ''));
		const head = rows.findIndex((r) => r.includes('Name') && r.includes('Year'));
		if (head < 0) continue;
		const h = rows[head];
		const col = (r, n) => (h.indexOf(n) >= 0 ? (r[h.indexOf(n)] ?? '').trim() : '');
		const isDiary = h.includes('Watched Date');
		const isRatings = !isDiary && h.includes('Rating');
		if (/watchlist/i.test(file.name) || (!isDiary && !isRatings && !/watched/i.test(file.name))) continue; // watchlist og lister hører til listeimporten
		kinds.push(isDiary ? 'dagbok' : isRatings ? 'karakterer' : 'sett');
		for (const r of rows.slice(head + 1)) {
			const name = col(r, 'Name');
			if (!name) continue;
			const year = Number(col(r, 'Year')) || 0;
			const key = `${name.toLowerCase()}|${year}`;
			const f = films.get(key) || { name, year, rating: null, diaryRating: null, dates: [], seen_at: null };
			const stars = Number(col(r, 'Rating'));
			if (isRatings && stars) f.rating = Math.max(1, Math.min(10, Math.round(stars * 2)));
			if (isDiary) {
				const d = col(r, 'Watched Date') || col(r, 'Date');
				if (/^\d{4}-\d{2}-\d{2}$/.test(d)) f.dates.push(d);
				if (stars) f.diaryRating = Math.max(1, Math.min(10, Math.round(stars * 2)));
			}
			if (!isDiary && !isRatings && /^\d{4}-\d{2}-\d{2}$/.test(col(r, 'Date'))) f.seen_at = col(r, 'Date');
			films.set(key, f);
		}
	}
	const list = [...films.values()].map((f) => ({ ...f, rating: f.rating ?? f.diaryRating }));
	return { films: list, kinds: [...new Set(kinds)] };
}
function renderLbSeenStart() {
	const d = lb.data;
	const rated = d.films.filter((f) => f.rating).length;
	const views = d.films.reduce((a, f) => a + f.dates.length, 0);
	const mins = Math.max(1, Math.round(d.films.length / 250));
	openLbModal(`
		<p class="mt-1 text-sm text-slate-400">Fra ${esc(d.kinds.join(', '))}. Lagres for ${esc(me)}.</p>
		<ul class="mt-3 space-y-1 text-sm text-slate-300">
			<li>${ik('eye')} ${d.films.length} filmer blir merket som sett</li>
			<li>${ik('star')} ${rated} med karakter (stjerner × 2 = 1–10)</li>
			<li>${ik('calendar')} ${views} visninger med dato fra dagboken</li>
		</ul>
		<p class="mt-3 text-xs text-slate-400">Karakterer du alt har gitt i Filmtip, endres ikke. Filmer du alt har merket som sett, får bare nye visninger, og samme dato legges ikke inn to ganger. Å finne filmene tar omtrent ${mins} min; la siden stå åpen.</p>
		<p id="lb-msg" class="mt-3 text-sm text-amber-300"></p>
		<button id="lb-find" class="mt-3 rounded-lg bg-amber-400 px-4 text-sm font-semibold text-slate-900 min-h-[44px]">Finn filmene</button>`, 'Letterboxd: sett, karakterer og dagbok');
}
async function saveLbSeen(btn) {
	btn.disabled = true;
	const items = lb.found
		.filter((f) => f.hit)
		.map((f) => ({ ...f.hit, rating: f.rating, dates: f.dates, seen_at: f.seen_at }));
	const status = $('#import-status');
	const sum = { new_seen: 0, new_ratings: 0, new_viewings: 0 };
	try {
		for (let i = 0; i < items.length; i += 25) {
			status.textContent = `Lagrer… ${i} av ${items.length}`;
			const r = await api('/api/import/letterboxd/seen', { method: 'POST', body: JSON.stringify({ username: me, items: items.slice(i, i + 25) }) });
			for (const k in sum) sum[k] += r[k] || 0;
		}
		const missing = lb.found.filter((f) => !f.hit).map((f) => ({ name: f.name, year: f.year, rating: f.rating, dates: f.dates, seen_at: f.seen_at }));
		const fixed = missing.length ? await saveLbUnmatched('seen', missing, { source: lbSource() }).catch(() => 0) : 0;
		status.textContent = '';
		closeModal(true);
		alert(`Ferdig.\n${sum.new_seen} filmer nye som sett, ${sum.new_ratings} nye karakterer og ${sum.new_viewings} nye visninger.\n(Det som fantes fra før, er ikke endret.)${fixed ? `\n${fixed} som ikke ble funnet, er lagt i «Å rette».` : ''}`);
		setTab('lists');
		seenState.user = me;
		listsSub = 'seen';
		applyListsSub();
	} catch (err) {
		status.textContent = '';
		btn.disabled = false;
		alert('Stoppet: ' + err.message + '\nTrykk «Lagre som sett» igjen; det som alt er lagret, legges ikke inn på nytt.');
	}
}
$('#seen-import-lb').addEventListener('click', () => $('#lbs-file').click());
// Letterboxd watchlist.csv → «Vil se». Samme søk og retting som listeimporten; ingen grense.
$('#want-import-lb').addEventListener('click', () => $('#lbw-file').click());
$('#lbw-file').addEventListener('change', async (e) => {
	const file = e.target.files[0];
	e.target.value = '';
	if (!file) return;
	if (!me) return alert('Velg navnet ditt øverst først.');
	const d = parseLetterboxd(await file.text(), file.name);
	if (!d || !d.films.length) return alert('Fant ingen filmer. Velg watchlist.csv fra Letterboxd-eksporten.');
	// Datoen i watchlist.csv (kolonnen Date) er når filmen ble lagt til
	const rows = parseCsv((await file.text()).replace(/^﻿/, ''));
	const h = rows.find((r) => r.includes('Name') && r.includes('Year')) || [];
	const iD = h.indexOf('Date'), iN = h.indexOf('Name'), iY = h.indexOf('Year');
	const added = new Map(rows.filter((r) => r !== h && r[iN]).map((r) => [`${r[iN].trim().toLowerCase()}|${Number(r[iY]) || 0}`, r[iD]]));
	d.films.forEach((f) => (f.added = added.get(`${f.name.toLowerCase()}|${f.year}`) || null));
	lb.src = 'lb';
	lb.mode = 'want';
	lb.data = d;
	lb.found = null;
	openLbModal(
		`<p class="mt-1 text-sm text-slate-400">${d.films.length} filmer i filen. Legges på «Vil se» for ${esc(me)}. Filmer som står der fra før, hoppes over. Filmer du har sett, tas med og fjernes når du legger inn en ny visning.</p>
		<p id="lb-msg" class="mt-3 text-sm text-amber-300"></p>
		<button id="lb-find" class="mt-3 rounded-lg bg-amber-400 px-4 text-sm font-semibold text-slate-900 min-h-[44px]">Finn filmene</button>`,
		'Letterboxd: Vil se (watchlist)',
	);
});
async function saveLbWant(btn) {
	btn.disabled = true;
	const items = lb.found.filter((f) => f.hit).map((f) => ({ ...f.hit, added: f.added }));
	const status = $('#import-status');
	let added = 0;
	try {
		for (let i = 0; i < items.length; i += 50) {
			status.textContent = `Lagrer… ${i} av ${items.length}`;
			const r = await api('/api/import/letterboxd/watchlist', { method: 'POST', body: JSON.stringify({ username: me, items: items.slice(i, i + 50) }) });
			added += r.added || 0;
		}
		const missing = lb.found.filter((f) => !f.hit).map((f) => ({ name: f.name, year: f.year, added: f.added }));
		const fixed = missing.length ? await saveLbUnmatched('want', missing, { source: lbSource() }).catch(() => 0) : 0;
		status.textContent = '';
		closeModal(true);
		alert(`Ferdig. ${added} filmer lagt på «Vil se».${items.length - added ? `\n${items.length - added} sto der fra før.` : ''}${fixed ? `\n${fixed} som ikke ble funnet, er lagt i «Å rette».` : ''}`);
		setTab('lists');
		wantState.user = me;
		listsSub = 'want';
		applyListsSub();
	} catch (err) {
		status.textContent = '';
		btn.disabled = false;
		alert('Stoppet: ' + err.message + '\nTrykk «Lagre» igjen; det som alt er lagret, legges ikke inn på nytt.');
	}
}
$('#lbs-file').addEventListener('change', async (e) => {
	const files = [...e.target.files];
	e.target.value = '';
	if (!files.length) return;
	if (!me) return alert('Velg navnet ditt øverst først.');
	const d = await parseLbSeenFiles(files);
	if (!d.films.length) return alert('Fant ingen filmer. Velg watched.csv, ratings.csv og/eller diary.csv fra Letterboxd-eksporten (hold Ctrl/Cmd for å velge flere).');
	lb.src = 'lb';
	lb.mode = 'seen';
	lb.data = d;
	lb.found = null;
	renderLbSeenStart();
});

$('#import-letterboxd').addEventListener('click', () => $('#lb-file').click());
$('#list-import-lb').addEventListener('click', () => $('#lb-file').click()); // i Lister-fanen, for alle
$('#modal-body').addEventListener('keydown', (e) => {
	if (e.key === 'Enter' && e.target.matches('[data-lb-q]')) lbSearch(e.target.closest('[data-lb-row]'));
});
$('#lb-file').addEventListener('change', async (e) => {
	const file = e.target.files[0];
	e.target.value = '';
	if (!file) return;
	if (!me) return alert('Velg navnet ditt øverst først; listen blir din.');
	const d = parseLetterboxd(await file.text(), file.name);
	if (!d || !d.films.length) return alert('Fant ingen filmer i filen. Velg en liste fra mappen «lists» i Letterboxd-eksporten (f.eks. lists/min-liste.csv).');
	lb.src = 'lb';
	lb.mode = 'list';
	lb.data = d;
	lb.found = null;
	renderLbStart();
});
$('#modal-body').addEventListener('click', async (e) => {
	if (e.target.closest('#lb-find')) {
		const btn = e.target.closest('#lb-find');
		btn.disabled = true;
		btn.classList.add('hidden');
		const films = lb.mode === 'seen' || lb.mode === 'want' ? lb.data.films : lb.data.films.slice(0, LB_MAX_LIST);
		const found = [];
		const status = $('#import-status');
		try {
			for (let i = 0; i < films.length; i += 8) {
				const part = films.slice(i, i + 8);
				const msg = `Finner filmene hos TMDB… ${i} av ${films.length}`;
				const url = lb.src === 'imdb' ? '/api/import/imdb/match' : '/api/import/letterboxd/match'; // IMDb: oppslag på IMDb-koden
				status.textContent = msg;
				$('#lb-msg').textContent = msg;
				let r;
				try {
					r = await api(url, { method: 'POST', body: JSON.stringify({ items: part }) });
				} catch {
					r = await api(url, { method: 'POST', body: JSON.stringify({ items: part }) }); // ett nytt forsøk
				}
				part.forEach((f, j) => found.push({ ...f, hit: r.results[j]?.tmdb_id ? r.results[j] : null }));
			}
			lb.found = found;
			$('#lb-msg').outerHTML = '<div id="lb-result" class="mt-4"></div>';
			renderLbResult();
		} catch (err) {
			$('#lb-msg').textContent = 'Stoppet: ' + err.message;
			btn.disabled = false;
			btn.classList.remove('hidden');
		} finally {
			status.textContent = '';
		}
		return;
	}
	const search = e.target.closest('[data-lb-search]');
	if (search) return lbSearch(search.closest('[data-lb-row]'));
	const pick = e.target.closest('[data-lb-pick]');
	if (pick) {
		const row = pick.closest('[data-lb-row]');
		const h = lb.hits[row.dataset.lbRow][Number(pick.dataset.lbPick)];
		const f = lb.found[Number(row.dataset.lbRow)];
		// Letterboxd-året beholdes når TMDB har et litt annet år (f.eks. senere premiere registrert som hovedår)
		const year = f.year && h.year && Math.abs(Number(h.year) - f.year) <= 3 ? String(f.year) : h.year || null;
		f.hit = { tmdb_id: h.id, media_type: h.media_type || 'movie', title: h.title, year, poster_path: h.poster_path || null, match: 'manual' };
		return renderLbResult();
	}
	const save = e.target.closest('#lb-save');
	if (save && lb.mode === 'seen') return saveLbSeen(save);
	if (save && lb.mode === 'want') return saveLbWant(save);
	if (save) {
		save.disabled = true;
		try {
			const items = lb.found.filter((f) => f.hit).map((f) => f.hit);
			const r = await api('/api/lists/import', {
				method: 'POST',
				body: JSON.stringify({ username: me, title: $('#lb-title').value, description: $('#lb-desc').value, ranked: $('#lb-ranked').checked, items }),
			});
			// Ikke funnet: plassen de skal inn på = antall funne filmer foran + 1
			let before = 0;
			const missing = [];
			for (const f of lb.found) {
				if (f.hit) before++;
				else missing.push({ name: f.name, year: f.year, position: before + 1 });
			}
			const fixed = missing.length ? await saveLbUnmatched('list', missing, { list_id: r.id, source: $('#lb-title').value }).catch(() => 0) : 0;
			closeModal(true);
			if (fixed) alert(`${fixed} ${fixed === 1 ? 'film' : 'filmer'} som ikke ble funnet, er lagt i «Å rette» i Lister.`);
			setTab('lists');
			openList(r.id);
		} catch (err) {
			save.disabled = false;
			alert(err.message);
		}
	}
});

$('#import-plex').addEventListener('click', () => $('#plex-file').click());
$('#plex-file').addEventListener('change', async (e) => {
	const file = e.target.files[0];
	e.target.value = '';
	if (!file) return;
	const status = $('#import-status');
	try {
		status.textContent = 'Leser Plex-filen…';
		const { items, videos } = parsePlex(await file.text());
		const { results: lib } = await api('/api/admin/library/plex-index');
		const p = plexPreview(items, lib);
		status.textContent = '';
		const noId = p.newNoId.slice(0, 10).map((i) => `  · ${i.title}${i.year ? ` (${i.year})` : ''}`).join('\n');
		const todo = [...p.addFile, ...p.newWithId, ...p.newNoId];
		const msg =
			`${file.name}: ${videos} filmer i Plex (${items.length} etter at like er slått sammen).\n\n` +
			`Finnes i biblioteket og har Fil fra før: ${p.hasFile.length} (endres ikke)\n` +
			`Finnes i biblioteket, får Fil lagt til: ${p.addFile.length}\n` +
			`Nye filmer med TMDB-id fra Plex: ${p.newWithId.length}\n` +
			`Nye filmer uten TMDB-id (slås opp på IMDb-id eller tittel, kan bli usikre): ${p.newNoId.length}` +
			(noId ? `\n${noId}${p.newNoId.length > 10 ? '\n  · …' : ''}` : '') +
			(todo.length ? `\n\nImportere ${todo.length} filmer nå? Det tar noen minutter. Ikke lukk siden underveis.` : '\n\nIngenting å importere.');
		if (!todo.length) return alert(msg);
		if (!confirm(msg)) return;
		const tot = { added: 0, updated: 0, already: 0, fuzzy: 0, none: 0 };
		const failed = [];
		for (let i = 0; i < todo.length; i += 8) {
			status.textContent = `Importerer fra Plex ${Math.min(i + 8, todo.length)} / ${todo.length}…`;
			const batch = todo.slice(i, i + 8);
			let res;
			try {
				res = await api('/api/admin/library/plex', { method: 'POST', body: JSON.stringify({ items: batch }) });
			} catch {
				try {
					res = await api('/api/admin/library/plex', { method: 'POST', body: JSON.stringify({ items: batch }) }); // ett nytt forsøk
				} catch {
					failed.push(...batch.map((b) => `${b.title} (${b.year})`));
					continue;
				}
			}
			for (const k of Object.keys(tot)) tot[k] += res[k];
			failed.push(...res.failed);
		}
		status.textContent = '';
		alert(
			`Plex-import ferdig.\nNye filmer: ${tot.added} (usikre treff: ${tot.fuzzy}, ikke funnet i TMDB: ${tot.none})\nFil lagt til på eksisterende: ${tot.updated}\nHadde Fil fra før: ${tot.already + p.hasFile.length}` +
				(failed.length ? `\n\nFeilet (${failed.length}), prøv å importere filen igjen:\n${failed.slice(0, 15).join('\n')}${failed.length > 15 ? '\n…' : ''}` : '') +
				(tot.fuzzy || tot.none ? '\n\nUsikre treff og titler uten treff finner du under «Å sjekke» i Bibliotek.' : ''),
		);
		if (!$('#tab-library').classList.contains('hidden')) loadLibrary(true);
	} catch (err) {
		status.textContent = '';
		alert('Plex-import feilet: ' + err.message);
	}
});
