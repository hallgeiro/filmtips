// IMDb-import (punkt 234): én CSV-fil eksportert fra IMDb (en liste, watchlist eller ratings).
// Del av appen (punkt 210): bruker parseCsv, lb-tilstanden, modalvinduet, søket og lagringen fra letterboxd.js.
// Kolonner i IMDb-eksporten (navnene leses fra overskriftsraden, rekkefølgen kan variere):
//   liste/watchlist: Position, Const, Created, Modified, Description, Title, Original Title, URL, Title Type, … Year, … Your Rating, Date Rated
//   ratings:         Const, Your Rating, Date Rated, Title, Original Title, URL, Title Type, … Year, …
// Const (tt1234567) slås opp direkte i TMDB i Workeren (/api/import/imdb/match), så nesten alle treff blir sikre.

// IMDb-datoer er vanligvis 2023-05-12, men eldre eksporter kan ha andre formater
function imdbDay(s) {
	s = String(s || '').trim();
	if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
	const t = Date.parse(s);
	return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}
function parseImdb(text, fileName) {
	const rows = parseCsv(text.replace(/^﻿/, ''));
	const head = rows.findIndex((r) => r.includes('Const') && r.includes('Title'));
	if (head < 0) return null;
	const h = rows[head];
	const col = (r, n) => (h.indexOf(n) >= 0 ? String(r[h.indexOf(n)] ?? '').trim() : '');
	const hasPos = h.includes('Position');
	const base = String(fileName || 'IMDb').replace(/\.csv$/i, '').replace(/[-_]+/g, ' ').trim();
	const kind = !hasPos && h.includes('Your Rating') ? 'seen' : /watchlist/i.test(base) ? 'want' : 'list';
	let skipped = 0;
	const films = [];
	rows.slice(head + 1).forEach((r, i) => {
		const name = col(r, 'Title');
		if (!name) return;
		const type = col(r, 'Title Type').toLowerCase().replace(/[\s-]+/g, '');
		if (/videogame|podcast/.test(type)) return skipped++; // ikke film eller serie
		const rating = Math.trunc(Number(col(r, 'Your Rating')));
		films.push({
			name,
			year: Number(col(r, 'Year')) || 0,
			imdb: (col(r, 'Const').match(/tt\d{6,10}/) || [''])[0],
			tv: /^tv(mini)?series$/.test(type),
			episode: type === 'tvepisode',
			pos: Number(col(r, 'Position')) || i + 1,
			rating: rating >= 1 && rating <= 10 ? rating : null,
			seen_at: imdbDay(col(r, 'Date Rated')),
			added: imdbDay(col(r, 'Created')),
			dates: [],
		});
	});
	films.sort((a, b) => a.pos - b.pos);
	const title = kind === 'want' ? 'IMDb watchlist' : kind === 'seen' ? 'IMDb-karakterer' : base;
	return { title: title.slice(0, 100), description: '', films, kind, skipped };
}
function renderImdbStart() {
	const d = lb.data;
	const rated = d.films.filter((f) => f.rating).length;
	const opt = (v, label) => `<label class="flex items-center gap-2"><input type="radio" name="imdb-kind" value="${v}"${d.kind === v ? ' checked' : ''} /> ${label}</label>`;
	openLbModal(
		`<p class="mt-1 text-sm text-slate-400">${d.films.length} ${d.films.length === 1 ? 'tittel' : 'titler'} i filen${d.skipped ? ` (${d.skipped} spill/podkaster hoppes over)` : ''}. Lagres for ${esc(me)}.</p>
		<div class="mt-3 space-y-1 text-sm text-slate-300">
			${opt('list', 'Ny liste')}
			${opt('want', 'Legg på «Vil se»')}
			${opt('seen', `Merk som sett, med karakterene fra IMDb (${rated} har karakter)`)}
		</div>
		<div id="imdb-list-fields"${d.kind === 'list' ? '' : ' class="hidden"'}>
			${d.films.length > LB_MAX_LIST ? `<p class="mt-3 text-sm text-amber-300">Bare de ${LB_MAX_LIST} første tas med i listen (største liste i appen).</p>` : ''}
			<label class="mt-4 block text-sm text-slate-300">Navn<input id="lb-title" maxlength="100" value="${esc(d.title)}" class="mt-1 w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2" /></label>
			<label class="mt-3 block text-sm text-slate-300">Beskrivelse<textarea id="lb-desc" maxlength="500" rows="2" class="mt-1 w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2"></textarea></label>
			<label class="mt-3 flex items-center gap-2 text-sm text-slate-300"><input id="lb-ranked" type="checkbox" checked /> Nummerert liste (1, 2, 3 … i IMDb-rekkefølgen)</label>
		</div>
		<p class="mt-3 text-xs text-slate-400">Filmene slås opp på IMDb-koden hos TMDB. Karakterer du alt har gitt i Filmtip, endres ikke, og filmer som står på «Vil se» fra før, hoppes over. Det som ikke blir funnet, kan du rette før lagring eller senere under «Å rette».</p>
		<div class="mt-3 max-h-40 overflow-auto rounded-lg border border-slate-700 p-2 text-xs text-slate-400">${d.films
			.slice(0, 2000)
			.map((f, i) => `${i + 1}. ${esc(f.name)}${f.year ? ` (${f.year})` : ''}${f.rating ? ` · ${f.rating}/10` : ''}`)
			.join('<br>')}${d.films.length > 2000 ? '<br>…' : ''}</div>
		<p id="lb-msg" class="mt-3 text-sm text-amber-300"></p>
		<button id="lb-find" class="mt-3 rounded-lg bg-amber-400 px-4 text-sm font-semibold text-slate-900 min-h-[44px]">Finn filmene</button>`,
		'Fra IMDb',
	);
}
$('#modal-body').addEventListener('change', (e) => {
	if (e.target.name !== 'imdb-kind') return;
	lb.mode = e.target.value;
	$('#imdb-list-fields')?.classList.toggle('hidden', lb.mode !== 'list');
});
const pickImdbFile = () => $('#imdb-file').click();
$('#list-import-imdb').addEventListener('click', pickImdbFile); // i Lister-fanen, for alle
$('#import-imdb').addEventListener('click', pickImdbFile); // «Importer ▾» nederst
$('#imdb-file').addEventListener('change', async (e) => {
	const file = e.target.files[0];
	e.target.value = '';
	if (!file) return;
	if (!me) return alert('Velg navnet ditt øverst først.');
	const d = parseImdb(await file.text(), file.name);
	if (!d || !d.films.length) return alert('Fant ingen filmer. Velg en CSV-fil eksportert fra IMDb (en liste, watchlist eller ratings).');
	lb.src = 'imdb';
	lb.mode = d.kind;
	lb.data = d;
	lb.found = null;
	renderImdbStart();
});
