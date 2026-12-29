/*
 * Statistikk-dashboardet (punkt 189, 192, 195, 199 og 201, skisse D «Alt samlet, ryddig», valgt av eieren 2026-12-12).
 * Fanen «Statistikk»: nedtrekk for personer og periode, underfaner og kort som kan legges sammen.
 * Tallene kommer fra GET /api/stats (src/statistikk.ts). Lastes etter public/js/*.js og bruker hjelperne derfra
 * ($, esc, ik, api, users, me, initials, openMovie, posterSrc, SEEN_HOW).
 * Valgene (personer, periode, underfane, lukkede kort) huskes i nettleseren under «filmtips_statistikk».
 */
const ST_KEY = 'filmtips_statistikk';
const ST_THIS_YEAR = new Date().getFullYear();
const ST_COLORS = {
	dark: ['#fbbf24', '#60a5fa', '#2dd4bf', '#a78bfa', '#f472b6', '#a3e635', '#fb7185', '#38bdf8'],
	light: ['#4a5a3a', '#2563eb', '#0d9488', '#7c3aed', '#be185d', '#4d7c0f', '#e11d48', '#0369a1'],
};
const ST_SUBS = [
	['oversikt', 'Oversikt'],
	['vaner', 'Tid og vaner'],
	['smak', 'Smak'],
	['verden', 'Verden'],
	['oppdag', 'Oppdag'],
	['samling', 'Bibliotek og lister'],
];
const ST_WEEKDAYS = ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag'];
const ST_MONTHS = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];

const stState = { users: [], period: `year:${ST_THIS_YEAR}`, sub: 'oversikt', closed: {}, calUser: '', yearUser: '' };
try {
	Object.assign(stState, JSON.parse(localStorage.getItem(ST_KEY) || '{}'));
} catch {}
let stData = null;
let stSeq = 0;
let stMenuOpen = false;
let stYearOpen = false;

const stSave = () =>
	localStorage.setItem(ST_KEY, JSON.stringify({ users: stState.users, period: stState.period, sub: stState.sub, closed: stState.closed, listId: stState.listId || null }));
const stNum = (n) => (n == null ? '–' : Number(n).toLocaleString('nb-NO', { maximumFractionDigits: 1 }));
const stIni = (name) => initials[name] || name;
const stColor = (name) => {
	const set = document.documentElement.classList.contains('lys') ? ST_COLORS.light : ST_COLORS.dark;
	const i = users.indexOf(name);
	return set[(i < 0 ? 0 : i) % set.length];
};
const stIso = (d) => d.toISOString().slice(0, 10);
const stDay = (s) => new Date(s + 'T00:00:00Z');

// Perioden som datoer (null = alle år)
function stRange(p = stState.period) {
	const today = stIso(new Date());
	if (p === '12m') {
		const d = stDay(today);
		d.setUTCDate(d.getUTCDate() - 364);
		return { from: stIso(d), to: today };
	}
	const y = String(p).match(/^year:(\d{4})$/);
	return y ? { from: `${y[1]}-01-01`, to: `${y[1]}-12-31` } : null;
}
const stPeriodLabel = (p = stState.period) => (p === 'all' ? 'alle år' : p === '12m' ? 'siste 12 måneder' : p.slice(5));

async function loadStats() {
	const known = stState.users.filter((u) => users.includes(u));
	stState.users = known.length ? known : [me].filter(Boolean);
	if (!stState.calUser || !stState.users.includes(stState.calUser)) stState.calUser = stState.users[0] || '';
	const seq = ++stSeq;
	if (!stData) $('#stats-root').innerHTML = `<p class="st-loading">Henter statistikk …</p>`;
	const r = stRange();
	const qs = new URLSearchParams({ users: stState.users.join(',') });
	if (r) (qs.set('from', r.from), qs.set('to', r.to));
	try {
		const data = await api(`/api/stats?${qs}`);
		if (seq !== stSeq) return;
		stData = data;
		renderStats();
	} catch (e) {
		if (seq === stSeq) $('#stats-root').innerHTML = `<p class="st-loading">Kunne ikke hente statistikk: ${esc(e.message)}</p>`;
	}
}

/* ---------- Byggeklosser ---------- */
const stChev = `<svg class="st-chev" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M5 3l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>`;

function stCard(key, title, sub, body) {
	const open = !stState.closed[key];
	return `<section class="st-card">
		<button type="button" class="st-head" data-st-card="${key}" aria-expanded="${open}">${stChev}<span class="st-title">${esc(title)}</span>${sub ? `<span class="st-subtitle">${esc(sub)}</span>` : ''}</button>
		${open ? `<div class="st-body">${body}</div>` : ''}
	</section>`;
}

// Nøkkeltall: én rute per tall, én linje per person
const stTiles = (tiles, people) =>
	`<div class="st-tiles">${tiles
		.map(
			([label, fn]) => `<div class="st-tile"><span class="st-tile-label">${esc(label)}</span>${people
				.map((u) => `<span class="st-tile-row"><span class="st-ini" style="color:${stColor(u.name)}">${esc(stIni(u.name))}</span>${fn(u)}</span>`)
				.join('')}</div>`,
		)
		.join('')}</div>`;

// Liggende søyler: rows = [{ label, values: [{ name, v, txt }] }], skala = største verdi
function stHBars(rows) {
	const max = Math.max(1, ...rows.flatMap((r) => r.values.map((x) => x.v)));
	return rows
		.map(
			(r) => `<div class="st-hrow"><span class="st-hlabel">${esc(r.label)}</span><div class="st-hbars">${r.values
				.map((x) => `<div class="st-hbar"><div style="width:${Math.max(0.5, (x.v / max) * 82)}%;background:${stColor(x.name)}"></div><span>${esc(x.txt)}</span></div>`)
				.join('')}</div></div>`,
		)
		.join('');
}

// Stående søyler: cols = [{ label, values: [{ name, v, txt }] }]
function stVBars(cols) {
	const max = Math.max(1, ...cols.flatMap((c) => c.values.map((x) => x.v)));
	return `<div class="st-vchart">${cols
		.map(
			(c) => `<div class="st-vcol"><div class="st-vbars">${c.values
				.map((x) => `<div title="${esc(`${x.name}: ${x.txt}`)}" style="height:${(x.v / max) * 100}%;background:${stColor(x.name)}"></div>`)
				.join('')}</div><span class="st-vlabel">${esc(c.label)}</span></div>`,
		)
		.join('')}</div>`;
}

const stLegend = (people) =>
	people.length > 1
		? `<div class="st-legend">${people.map((u) => `<span><i class="st-dot" style="background:${stColor(u.name)}"></i>${esc(u.name)}</span>`).join('')}</div>`
		: '';
const stPct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const stFilm = (f, extra = '') =>
	`<button type="button" class="st-film" data-st-movie="${esc(JSON.stringify({ id: f.tmdb_id, media_type: f.media_type, title: f.title, poster_path: f.poster_path ?? null }))}">${esc(f.title)}</button>${extra}`;
const stPoster = (p) => (p ? `<img class="st-poster" src="${posterSrc(p, 'w92')}" alt="" loading="lazy">` : `<span class="st-poster"></span>`);

// Hvor stor del av filmene som har kjent spilletid (timer, lengde, sjangre og regissører bygger på dette)
function stCoverage(people) {
	const parts = people.filter((u) => u.time.films).map((u) => `${esc(u.name)} ${stPct(u.time.known, u.time.films)} %`);
	if (!parts.length) return '';
	const low = people.some((u) => u.time.films && u.time.known / u.time.films < 0.9);
	return `Spilletid er kjent for ${parts.join(', ')} av filmene.${low ? ' Resten hentes fra TMDB når filmene vises i listene, eller alt på én gang med «Hent filminfo» i admin-linjen.' : ''}`;
}

// Forklaring av «Filmer sett» i en periode (punkt 197): visninger med dato, og filmer som bare er krysset av som sett
function stMarkedNote(people) {
	if (stState.period === 'all') return '«Filmer sett» er alle filmer i «Sett».';
	const m = people.filter((u) => u.marked).map((u) => `${esc(u.name)} ${stNum(u.marked)}`);
	const b = people.filter((u) => u.bulk_skipped).map((u) => `${esc(u.name)} ${stNum(u.bulk_skipped)}`);
	return (
		'«Filmer sett» i en periode er filmer med en visning med dato i perioden, og filmer som bare er krysset av som sett, på datoen de ble krysset av' +
		(m.length ? ` (${m.join(', ')})` : '') +
		'. Avkrysninger er ikke visninger, så de står ikke i kalenderen, rekkene eller ukedagene.' +
		(b.length ? ` Dager med mer enn 20 avkrysninger regnes som etterregistrering og telles bare under «Alle år» (${b.join(', ')}).` : '')
	);
}

/* ---------- Visning ---------- */
function renderStats() {
	const root = $('#stats-root');
	if (!root || !stData) return;
	const people = stData.users;
	const year = stState.period.startsWith('year:') ? stState.period.slice(5) : String(ST_THIS_YEAR);
	const years = [];
	for (let y = ST_THIS_YEAR; y >= ST_THIS_YEAR - 15; y--) years.push(y);
	const label = stState.users.map(stIni).join(', ');
	root.innerHTML = `
		<div class="st-top">
			<div class="st-menu">
				<button type="button" class="st-btn" data-st-menu aria-expanded="${stMenuOpen}" aria-haspopup="true"><span class="st-dim">Personer:</span><b>${esc(label || 'ingen')}</b> <span class="pil" aria-hidden="true"></span></button>
				${
					stMenuOpen
						? `<div class="st-pop" role="group" aria-label="Velg personer">${users
								.map(
									(u) => `<label><input type="checkbox" data-st-user="${esc(u)}" ${stState.users.includes(u) ? 'checked' : ''}><i class="st-dot" style="background:${stColor(u)}"></i><span style="flex:1">${esc(u)}</span><span class="st-subtitle">${esc(stIni(u))}</span></label>`,
								)
								.join('')}</div>`
						: ''
				}
			</div>
			<select id="st-period" class="st-select" aria-label="Periode">
				${[['all', 'Alle år'], ['12m', 'Siste 12 måneder'], ...years.map((y) => [`year:${y}`, String(y)])]
					.map(([v, l]) => `<option value="${v}" ${stState.period === v ? 'selected' : ''}>${l}</option>`)
					.join('')}
			</select>
			<button type="button" class="st-btn st-btn-on" data-st-year>${ik('calendar')} Ditt filmår ${esc(year)}</button>
		</div>
		<div class="st-subs" role="tablist">${ST_SUBS.map(([k, l]) => `<button type="button" role="tab" class="st-sub" data-st-sub="${k}" aria-selected="${stState.sub === k}">${l}</button>`).join('')}</div>
		${people.length ? stSection(stState.sub, people) : `<p class="st-loading">Velg minst én person.</p>`}
		${stYearOpen ? stYearView(people) : ''}`;
}

function stSection(sub, people) {
	const per = stPeriodLabel();
	if (sub === 'vaner') return stHabits(people, per);
	if (sub === 'smak') return stTaste(people, per);
	if (sub === 'samling') return stCollection(people);
	if (sub === 'verden') return stWorld(people, per);
	if (sub === 'oppdag') return stDiscover(people);
	return stOverview(people, per);
}

function stOverview(people, per) {
	const tiles = [
		['Filmer sett', (u) => stNum(u.films)],
		['Visninger', (u) => stNum(u.viewings)],
		['Timer sett', (u) => `${stNum(Math.round(u.time.minutes / 60))} t`],
		['Gjensyn', (u) => stNum(u.rewatches)],
		['Dager med film', (u) => stNum(u.days_with_film)],
		['Snittkarakter', (u) => stNum(u.ratings.avg)],
		['Land', (u) => stNum(Object.keys(u.world.countries).length)],
		['Karakterer gitt', (u) => stNum(u.ratings.count)],
		['Beste rekke', (u) => `${stNum(u.streak_best)} d`],
		['På Vil se nå', (u) => stNum(u.watchlist.count)],
	];
	// Tom side (designrunde 4, designforslag 9): ingen sette filmer ennå gir en oppfordring i stedet for ti ruter med 0
	if (people.every((u) => !u.films && !u.viewings && !u.watchlist.count)) {
		const alle = stState.period === 'all';
		return `<div class="st-tom"><span class="st-tom-ik">${ik('chart-column')}</span><p class="st-tom-tittel">${alle ? 'Ingen sette filmer ennå' : `Ingen sette filmer i perioden (${esc(per)})`}</p>
			<p class="st-note">${alle ? '' : 'Velg «Alle år» for å se alt. '}Statistikken fylles når du markerer filmer som sett i filmvinduet, eller henter det du har sett fra Letterboxd eller IMDb.</p>
			<button type="button" class="st-btn st-btn-on" data-st-goto="lists">${ik('upload')} Importer under Lister</button></div>` + (alle ? '' : stGoals(people)); // målet for året kan settes selv om perioden er tom
	}
	return (
		stCard(
			'kpi',
			'Nøkkeltall',
			per,
			// Forklaringen bak (i) i stedet for et avsnitt under rutene (designforslag 10)
			`${stTiles(tiles, people)}<details class="st-info"><summary>${ik('info')} Slik telles det</summary><p class="st-note">${stMarkedNote(people)} ${stCoverage(people)}</p></details>`,
		) +
		stGoals(people) +
		stMilestones(people) +
		`<p class="st-note" style="margin:4px 2px 12px">Klassikere du ikke har sett og Vil se på strømming står under «Oppdag».</p>`
	);
}

function stHabits(all, per) {
	const range = stRange();
	// Personer uten visninger med dato i perioden tas ikke med i diagrammene (de ville bare gitt tomme søyler)
	const people = all.filter((u) => u.viewings);
	const none = all.filter((u) => !u.viewings);
	const noneNote = none.length
		? `<p class="st-note" style="margin:0 2px 10px">Ingen visninger med dato ${per === 'alle år' ? '' : `i ${per} `}for ${none.map((u) => esc(u.name)).join(', ')}.${none.some((u) => u.marked) ? ' Filmer som bare er krysset av som sett, telles under Oversikt og Smak, men ikke her. Legg til en visning i filmvinduet for å få dem med i kalenderen.' : ''}</p>`
		: '';
	if (!people.length) return noneNote + stLengths(all, per);
	// Kalender for én person (velges med knappene når flere er med)
	const cu = people.find((u) => u.name === stState.calUser) || people[0];
	let end = range ? stDay(range.to) : stDay(stIso(new Date()));
	const todayD = stDay(stIso(new Date()));
	if (end > todayD && (!range || range.from <= stIso(todayD))) end = todayD;
	if (range && stState.period.startsWith('year:')) end = stDay(range.to);
	const start = range && stState.period.startsWith('year:') ? stDay(range.from) : new Date(end.getTime() - 364 * 86400000);
	const first = new Date(start.getTime() - ((start.getUTCDay() + 6) % 7) * 86400000); // mandagen før
	const cells = [];
	// «Dager med film» og «Beste rekke» telles for dagene kalenderen viser (punkt 211). Før ble de tatt fra hele
	// perioden, så «alle år» ga f.eks. 1 093 dager under en kalender for de siste 12 månedene.
	let calDays = 0;
	let calBest = 0;
	let calRun = 0;
	for (let d = first; ; d = new Date(d.getTime() + 86400000)) {
		if (d > end && (d.getUTCDay() + 6) % 7 === 0) break; // ferdig når uken etter siste dag begynner
		const iso = stIso(d);
		const n = cu.days[iso] || 0;
		if (d >= start && d <= end) {
			calRun = n ? calRun + 1 : 0;
			if (n) calDays++;
			calBest = Math.max(calBest, calRun);
		}
		cells.push(d < start || d > end ? `<i class="st-out"></i>` : `<i title="${iso}: ${n} ${n === 1 ? 'visning' : 'visninger'}" style="background:var(--st-h${Math.min(n, 4)})"></i>`);
	}
	// Forklaring på fargene: antall visninger per dag (punkt 211)
	const calKey = `<div class="st-cal-key">Visninger per dag:${[0, 1, 2, 3, 4].map((n) => `<span><i style="background:var(--st-h${n})"></i>${n === 4 ? '4+' : n}</span>`).join('')}</div>`;
	const favIdx = cu.weekday.indexOf(Math.max(...cu.weekday));
	const calPick =
		people.length > 1
			? `<div class="st-top" style="margin:0">${people.map((u) => `<button type="button" class="st-btn ${u.name === cu.name ? 'st-btn-on' : ''}" data-st-cal="${esc(u.name)}">${esc(u.name)}</button>`).join('')}</div>`
			: '';
	const cal = stCard(
		'kalender',
		'Kalender',
		`${cu.name} · ${per === 'alle år' ? 'siste 12 måneder' : per}`,
		`${calPick}<div class="st-cal-wrap"><div class="st-cal">${cells.join('')}</div></div>${calKey}
		<div class="st-facts"><span>Dager med film: <b>${stNum(calDays)}</b></span><span>Beste rekke: <b>${stNum(calBest)} dager</b></span><span>Rekke nå: <b>${stNum(cu.streak_now)} dager</b></span>${cu.viewings ? `<span>Favorittdag: <b>${ST_WEEKDAYS[favIdx].toLowerCase()}</b></span>` : ''}</div>
		<p class="st-note">Fra visninger med dato (dagboken fra Letterboxd og «Legg til visning»).</p>`,
	);

	// Visninger per måned (ett år eller 12 måneder) eller per år (alle år)
	let cols;
	if (stState.period === 'all') {
		const ys = [...new Set(people.flatMap((u) => Object.keys(u.months).map((m) => m.slice(0, 4))))].sort();
		cols = ys.map((y) => ({
			label: y,
			values: people.map((u) => {
				const v = Object.entries(u.months).filter(([m]) => m.startsWith(y)).reduce((s, [, n]) => s + n, 0);
				return { name: u.name, v, txt: `${v} ${y}` };
			}),
		}));
	} else {
		const s = stDay(range.from);
		cols = [];
		for (let i = 0; i < 12; i++) {
			const d = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + i, 1));
			const key = stIso(d).slice(0, 7);
			cols.push({ label: ST_MONTHS[d.getUTCMonth()], values: people.map((u) => ({ name: u.name, v: u.months[key] || 0, txt: `${u.months[key] || 0} i ${ST_MONTHS[d.getUTCMonth()]}` })) });
		}
	}
	const perMonth = stCard('maaned', stState.period === 'all' ? 'Visninger per år' : 'Visninger per måned', per, stVBars(cols) + stLegend(people));

	const weekday = stCard(
		'ukedag',
		'Ukedag',
		'andel av visningene',
		stHBars(ST_WEEKDAYS.map((l, i) => ({ label: l, values: people.map((u) => { const tot = u.weekday.reduce((a, b) => a + b, 0); const p = stPct(u.weekday[i], tot); return { name: u.name, v: p, txt: `${p} %` }; }) }))),
	);

	const decKeys = [...new Set(people.flatMap((u) => Object.keys(u.decades)))].sort();
	const age = stCard(
		'alder',
		'Hvor gamle er filmene?',
		per,
		`<div class="st-facts">${people.map((u) => `<span><i class="st-dot" style="background:${stColor(u.name)}"></i> ${esc(u.name)}: <b>${u.age_avg == null ? '–' : `${stNum(u.age_avg)} år`}</b> i snitt ved visning</span>`).join('')}</div>
		${decKeys.length ? stHBars(decKeys.map((k) => ({ label: `${k}-tallet`, values: people.map((u) => { const tot = Object.values(u.decades).reduce((a, b) => a + b, 0); const p = stPct(u.decades[k] || 0, tot); return { name: u.name, v: p, txt: `${p} %` }; }) }))) : ''}
		<p class="st-note">Tiår: andel av filmene ${stState.period === 'all' ? 'i «Sett»' : 'med visning i perioden'}.</p>`,
	);

	const howKeys = [...new Set(people.flatMap((u) => Object.keys(u.how)))];
	const howTot = (u) => Object.values(u.how).reduce((a, b) => a + b, 0);
	const howName = (k) => (typeof SEEN_HOW !== 'undefined' && SEEN_HOW.find(([x]) => x === k)?.[1]) || k;
	const how = stCard(
		'hvordan',
		'Hvordan filmene ses',
		'kino, strømming, plate …',
		howKeys.length
			? stHBars(howKeys.map((k) => ({ label: howName(k), values: people.map((u) => ({ name: u.name, v: u.how[k] || 0, txt: `${u.how[k] || 0}` })) }))) +
				`<p class="st-note">Bare visninger der «Hvordan?» er fylt inn: ${people.map((u) => `${esc(u.name)} ${howTot(u)} av ${u.viewings}`).join(', ')}.</p>`
			: `<p class="st-note">Ingen visninger i perioden har «Hvordan?» fylt inn. Velg det når du legger til en visning i filmvinduet.</p>`,
	);
	const lengths = stLengths(all, per);
	return noneNote + cal + perMonth + weekday + lengths + age + how;
}

function stLengths(everyone, per) {
	const all = everyone.filter((u) => u.time.known);
	if (!all.length) return stCard('lengde', 'Lange eller korte filmer?', per, `<p class="st-note">Spilletid er ikke kjent for filmene ennå. ${stCoverage(everyone)}</p>`);
	const lengthLabels = ['Under 90 min', '90–120 min', '120–150 min', 'Over 150 min'];
	return stCard(
		'lengde',
		'Lange eller korte filmer?',
		per,
		stHBars(lengthLabels.map((label, i) => ({ label, values: all.map((u) => { const p = stPct(u.time.buckets[i], u.time.known); return { name: u.name, v: p, txt: `${p} %` }; }) }))) +
			`<div class="st-facts">${all
				.filter((u) => u.time.known)
				.map((u) => {
					return `<span><i class="st-dot" style="background:${stColor(u.name)}"></i> ${esc(u.name)}: snitt <b>${stNum(u.time.avg)} min</b>${u.time.longest ? ` · lengst ${stFilm(u.time.longest, ` (${u.time.longest.runtime} min)`)}` : ''}${u.time.shortest ? ` · kortest ${stFilm(u.time.shortest, ` (${u.time.shortest.runtime} min)`)}` : ''}</span>`;
				})
				.join('')}</div><p class="st-note">${stCoverage(all)}</p>`,
	);
}

function stTaste(people, per) {
	// Sjangre: andel av filmene med kjent sjanger. De ti største samlet for de valgte.
	const gp = people.filter((u) => u.genres.known);
	const tot = {};
	for (const u of gp) for (const [g, n] of Object.entries(u.genres.counts)) tot[g] = (tot[g] || 0) + n / Math.max(1, u.genres.known);
	const topG = Object.entries(tot).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([g]) => g);
	const gname = (g) => (typeof genreName === 'function' ? genreName(g) : g);
	const genres = stCard(
		'sjangre',
		'Sjangre',
		per === 'alle år' ? 'andel av filmene, alle år' : `andel av filmene sett ${per}`,
		topG.length
			? stHBars(topG.map((g) => ({ label: gname(g), values: gp.map((u) => { const p = stPct(u.genres.counts[g] || 0, u.genres.known); return { name: u.name, v: p, txt: `${p} %` }; }) }))) +
				`<p class="st-note">En film kan ha flere sjangre. Sjanger er kjent for ${people.filter((u) => u.time.films).map((u) => `${esc(u.name)} ${stPct(u.genres.known, u.time.films)} %`).join(', ')} av filmene.</p>`
			: `<p class="st-note">Ingen sjangre funnet for filmene ennå. De hentes fra TMDB når filmene vises i listene, eller med «Hent filminfo» i admin-linjen.</p>`,
	);
	const dirs = stCard(
		'regissorer',
		'Mest sette regissører',
		per,
		people
			.map(
				(u) => `<div><div class="st-subtitle" style="margin-bottom:2px"><i class="st-dot" style="background:${stColor(u.name)}"></i> ${esc(u.name)}</div><div class="st-list">${
					u.directors.length
						? u.directors.map((d, i) => `<div class="st-li"><span class="st-subtitle" style="min-width:18px">${i + 1}</span><span class="st-grow">${esc(d.name)}</span><b>${stNum(d.n)} filmer</b></div>`).join('')
						: `<p class="st-note">Ingen regissører kjent ennå.</p>`
				}</div></div>`,
			)
			.join(''),
	);
	const dist = stCard(
		'karakterer',
		'Karakterene',
		per === 'alle år' ? 'alle år' : `filmer sett ${per}`,
		stVBars(
			Array.from({ length: 10 }, (_, i) => ({
				label: String(i + 1),
				values: people.map((u) => { const p = stPct(u.ratings.dist[i], u.ratings.count); return { name: u.name, v: p, txt: `${p} % ga ${i + 1}` }; }),
			})),
		) +
			stLegend(people) +
			`<div class="st-facts">${people.map((u) => `<span>${esc(u.name)}: snitt <b>${stNum(u.ratings.avg)}</b> av ${stNum(u.ratings.count)}</span>`).join('')}</div>`,
	);
	const top = stCard(
		'topp',
		'Høyest karakter',
		per,
		people
			.map(
				(u) => `<div><div class="st-subtitle" style="margin-bottom:2px"><i class="st-dot" style="background:${stColor(u.name)}"></i> ${esc(u.name)}</div><div class="st-list">${
					u.top.length
						? u.top.map((f) => `<div class="st-li">${stPoster(f.poster_path)}<span class="st-grow">${stFilm(f)}</span><b>${stNum(f.rating)}</b></div>`).join('')
						: `<p class="st-note">Ingen karakterer ${per === 'alle år' ? '' : 'på filmer sett i perioden'}.</p>`
				}</div></div>`,
			)
			.join(''),
	);
	const need2 = `<p class="st-note">Velg minst to personer i «Personer» for å sammenligne.</p>`;
	const pairs = stData.pairs;
	const likhet = stCard(
		'likhet',
		'Smakslikhet',
		'filmer begge har gitt karakter, alle år',
		people.length < 2
			? need2
			: pairs.length
				? `<div class="st-list">${pairs
						.map((p) => {
							const sim = p.mad == null ? 0 : Math.max(0, Math.round(100 - (p.mad / 9) * 100));
							return `<div class="st-li"><span style="min-width:110px"><b>${esc(stIni(p.a))} + ${esc(stIni(p.b))}</b></span><div class="st-meter"><div style="width:${sim}%"></div></div><b style="min-width:44px;text-align:right">${sim} %</b></div>
							<p class="st-note" style="margin:-4px 0 4px">${stNum(p.common)} felles filmer · i snitt ${stNum(p.mad)} poeng fra hverandre</p>`;
						})
						.join('')}</div>`
				: `<p class="st-note">Ingen filmer som flere av dere har gitt karakter.</p>`,
	);
	const uenig = stCard(
		'uenig',
		'Mest uenige om',
		'alle år',
		people.length < 2
			? need2
			: stData.disagreements.length
				? `<div class="st-list">${stData.disagreements
						.map(
							(f) => `<div class="st-li">${stPoster(f.poster_path)}<span class="st-grow">${stFilm(f)}</span>${people
								.map((u) =>
									f.ratings[u.name] != null
										? `<span class="st-pill" title="${esc(u.name)}" style="border-color:${stColor(u.name)}">${stNum(f.ratings[u.name])}</span>`
										: `<span class="st-pill" title="${esc(u.name)}: ingen karakter" style="border-color:var(--st-line);color:var(--st-muted)">–</span>`,
								)
								.join('')}</div>`,
						)
						.join('')}</div>${stLegend(people)}`
				: `<p class="st-note">Ingen uenighet funnet ennå.</p>`,
	);
	return genres + dist + top + dirs + stVsTmdb(people, per) + likhet + uenig;
}

/* ---------- Mål for året og milepæler (trinn 4a, punkt 199) ---------- */
function stGoals(people) {
	const y = people[0]?.goal?.year || ST_THIS_YEAR;
	const isYear = stState.period === `year:${y}`;
	// Hvor langt i året vi er (1 for tidligere år, 0 for kommende)
	const now = new Date();
	const start = Date.UTC(y, 0, 1), end = Date.UTC(y + 1, 0, 1);
	const part = Math.min(1, Math.max(0, (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) + 86400000 - start) / (end - start)));
	const bar = (have, goal, unit) => {
		const p = Math.min(100, stPct(have, goal));
		const exp = Math.round(goal * part);
		const pace =
			part >= 1
				? have >= goal ? 'nådd' : `${stNum(goal - have)} ${unit} unna`
				: have >= goal ? 'nådd!' : have >= exp ? `i rute (${stNum(have - exp)} foran)` : `${stNum(exp - have)} ${unit} bak skjema`;
		return `<div class="st-li"><span style="min-width:120px">${stNum(have)} av ${stNum(goal)} ${unit}</span><div class="st-meter"><div style="width:${p}%"></div></div><b style="min-width:44px;text-align:right">${p} %</b></div>
			<p class="st-note" style="margin:-4px 0 6px">${pace}${part > 0 && part < 1 && have ? ` · i dette tempoet ${stNum(Math.round(have / part))} ${unit} ved nyttår` : ''}</p>`;
	};
	const mine = people.find((u) => u.name === me);
	const form = mine
		? `<div class="st-facts" style="align-items:center"><span>Ditt mål for ${y}:</span>
			<label><input id="st-goal-films" class="st-select" style="width:90px" type="number" min="0" max="5000" inputmode="numeric" value="${mine.goal?.films ?? ''}" placeholder="filmer"> filmer</label>
			<label><input id="st-goal-hours" class="st-select" style="width:90px" type="number" min="0" max="10000" inputmode="numeric" value="${mine.goal?.hours ?? ''}" placeholder="timer"> timer</label>
			<button type="button" class="st-btn st-btn-on" data-st-goalsave>Lagre</button></div>`
		: '';
	const body = isYear
		? people
				.map((u) => {
					const g = u.goal || {};
					const rows = [g.films ? bar(u.films, g.films, 'filmer') : '', g.hours ? bar(Math.round(u.time.minutes / 60), g.hours, 'timer') : ''].join('');
					return `<div><div class="st-subtitle" style="margin-bottom:2px"><i class="st-dot" style="background:${stColor(u.name)}"></i> ${esc(u.name)}</div>${rows || `<p class="st-note">Ikke satt noe mål for ${y}.</p>`}</div>`;
				})
				.join('')
		: `<p class="st-note">Velg ${y} i nedtrekket for å se hvor langt dere har kommet.</p>`;
	return stCard('maal', `Mål for ${y}`, 'filmer og timer', body + form + `<p class="st-note">Hver person setter sitt eget mål. Tomt felt eller 0 fjerner det.</p>`);
}

function stMilestones(people) {
	const fmt = (d) => stDay(d).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
	return stCard(
		'milepaeler',
		'Milepæler',
		'filmer i «Sett», alle år',
		people
			.map((u) => {
				const m = u.milestones || { reached: [], next: null };
				const next = m.next ? `<p class="st-note" style="margin:0 0 4px">Neste: film nr. ${stNum(m.next)}, ${stNum(m.next - u.seen_total)} igjen.</p>` : '';
				return `<div><div class="st-subtitle" style="margin-bottom:2px"><i class="st-dot" style="background:${stColor(u.name)}"></i> ${esc(u.name)}: <b>${stNum(u.seen_total)}</b> filmer</div>${next}<div class="st-list">${m.reached
					.slice(0, 3)
					.map((r) => `<div class="st-li">${stPoster(r.poster_path)}<span style="min-width:70px"><b>Nr. ${stNum(r.n)}</b></span><span class="st-grow">${stFilm(r)}</span><span class="st-subtitle">${esc(fmt(r.date))}</span></div>`)
					.join('')}</div></div>`;
			})
			.join('') + `<p class="st-note">Datoen er første visning, ellers dagen filmen ble krysset av som sett. Filmer som ble lagt inn i etterkant (f.eks. fra Letterboxd), får datoen de ble lagt inn.</p>`,
	);
}

/* ---------- Oppdag (trinn 4b, punkt 201) ---------- */
// Hentes for seg (ikke med resten av statistikken), først når underfanen åpnes. Svarene huskes for samme personer og liste.
const stDisc = { listKey: '', list: null, streamKey: '', stream: null, open: {} };
function stDiscLoad() {
	const who = stState.users.join(',');
	const lk = `${who}|${stState.listId || ''}`;
	if (stDisc.listKey !== lk) {
		stDisc.listKey = lk;
		stDisc.list = null;
		api(`/api/stats/list?${new URLSearchParams({ users: who, ...(stState.listId ? { id: stState.listId } : {}) })}`)
			.then((d) => { if (stDisc.listKey === lk) (stDisc.list = d), renderStats(); })
			.catch((e) => { if (stDisc.listKey === lk) (stDisc.list = { error: e.message }), renderStats(); });
	}
	if (stDisc.streamKey !== who) {
		stDisc.streamKey = who;
		stDisc.stream = null;
		api(`/api/stats/streaming?${new URLSearchParams({ users: who })}`)
			.then((d) => { if (stDisc.streamKey === who) (stDisc.stream = d), renderStats(); })
			.catch((e) => { if (stDisc.streamKey === who) (stDisc.stream = { error: e.message }), renderStats(); });
	}
}

function stDiscover(people) {
	stDiscLoad();
	const L = stDisc.list;
	let classics;
	if (!L) classics = `<p class="st-note">Henter …</p>`;
	else if (L.error) classics = `<p class="st-note">Kunne ikke hente: ${esc(L.error)}</p>`;
	else if (!L.list)
		classics = `<p class="st-note">Ingen lister med minst 10 filmer ennå. Importer f.eks. IMDb Top 250 eller Sight and Sound fra Letterboxd under Lister → «Fra Letterboxd» → «Én liste…» (kopier listen til din egen Letterboxd-konto først, så den kommer med i eksporten).</p>`;
	else {
		const sel = `<select id="st-list" class="st-select" aria-label="Liste">${L.lists
			.map((l) => `<option value="${l.id}" ${l.id === L.list.id ? 'selected' : ''}>${esc(l.title)} (${stNum(l.count)}, ${esc(l.username)})</option>`)
			.join('')}</select>`;
		const meters = L.users
			.map((u) => {
				const p = stPct(u.seen, L.list.count);
				return `<div class="st-li"><span style="min-width:120px"><i class="st-dot" style="background:${stColor(u.name)}"></i> ${esc(u.name)}</span><div class="st-meter"><div style="width:${p}%;background:${stColor(u.name)}"></div></div><b style="min-width:110px;text-align:right">${stNum(u.seen)} av ${stNum(L.list.count)}</b></div>`;
			})
			.join('');
		const many = L.users.length > 1;
		const rows = L.unseen
			.slice(0, 15)
			.map(
				(f) => `<div class="st-li"><span class="st-subtitle" style="min-width:26px">${f.place}</span>${stPoster(f.poster_path)}<span class="st-grow">${stFilm(f)}${f.year ? ` <span class="st-subtitle">${esc(f.year)}</span>` : ''}${
					many ? `<br><span class="st-subtitle">${f.seen_by.length ? `Sett av ${f.seen_by.map(esc).join(', ')}` : 'Ingen av dere har sett den'}</span>` : ''
				}</span>${many ? f.missing.map((u) => `<i class="st-dot" title="${esc(u)} har ikke sett den" style="background:${stColor(u)}"></i>`).join('') : ''}</div>`,
			)
			.join('');
		classics =
			`<div class="st-top" style="margin:0 0 8px">${sel}</div>${meters}` +
			(rows ? `<div class="st-subtitle" style="margin:10px 0 2px">Neste å se, i listens rekkefølge${many ? ' (prikkene viser hvem som mangler den)' : ''}</div><div class="st-list">${rows}</div>` : `<p class="st-note">Alle har sett alt på listen!</p>`) +
			`<p class="st-note">Bruker alle lister i appen med minst 10 filmer. Flere klassikerlister (IMDb Top 250, Sight and Sound) importeres fra Letterboxd under Lister.</p>`;
	}
	const S = stDisc.stream;
	let stream;
	if (!S) stream = `<p class="st-note">Sjekker strømmetjenestene for filmene på Vil se … (kan ta noen sekunder første gang)</p>`;
	else if (S.error) stream = `<p class="st-note">Kunne ikke hente: ${esc(S.error)}</p>`;
	else if (!S.total) stream = `<p class="st-note">Ingen filmer på Vil se for de valgte.</p>`;
	else {
		const svc = S.services
			.map((sv) => {
				const open = stDisc.open[sv.id];
				const logo = sv.logo_path ? `<img class="st-poster" style="border-radius:8px;height:32px;width:32px" src="https://image.tmdb.org/t/p/w92${esc(sv.logo_path)}" alt="" loading="lazy">` : `<span class="st-poster"></span>`;
				const by = Object.entries(sv.by).map(([u, n]) => `${esc(u)} ${stNum(n)}`).join(', ');
				return `<div class="st-li" style="cursor:pointer" data-st-svc="${sv.id}">${logo}<span class="st-grow"><b>${esc(sv.name)}</b>${people.length > 1 ? `<br><span class="st-subtitle">${by}</span>` : ''}</span><b>${stNum(sv.films.length)} filmer</b> <span class="pil${open ? ' pil-opp' : ''}" aria-hidden="true"></span></div>${
					open ? `<div class="st-list" style="margin:0 0 8px 40px">${sv.films.map((f) => `<div class="st-li">${stPoster(f.poster_path)}<span class="st-grow">${stFilm(f)}${f.year ? ` <span class="st-subtitle">${esc(f.year)}</span>` : ''}</span></div>`).join('')}</div>` : ''
				}`;
			})
			.join('');
		stream =
			S.failed === S.checked
				? `<p class="st-note">Fikk ikke kontakt med TMDB nå. Prøv igjen senere.</p>`
				: (svc ? `<div class="st-list">${svc}</div>` : `<p class="st-note">Ingen av filmene er inkludert i en strømmetjeneste i Norge nå.</p>`) +
					`<p class="st-note">Bare tjenester der filmen er inkludert i abonnementet (ikke leie eller kjøp), i Norge. Sjekket ${stNum(S.checked)} av ${stNum(S.total)} filmer${S.failed ? `, ${stNum(S.failed)} kunne ikke sjekkes` : ''}. Data fra JustWatch via TMDB, oppdateres hvert døgn. Trykk på en tjeneste for å se filmene.</p>`;
	}
	return stCard('klassikere', 'Klassikere du ikke har sett', L?.list ? L.list.title : '', classics) + stCard('stromming', 'Vil se på strømming', 'Norge, nå', stream);
}

/* ---------- Verden og TMDB (trinn 3, punkt 195) ---------- */
// Norske navn på land og språk fra nettleseren (Intl.DisplayNames); ukjente koder vises som de er
const stNames = {};
function stIntl(type, code) {
	if (type === 'language' && (code === 'zh' || code === 'cn')) return 'Kantonesisk og Mandarin'; // punkt 587
	try {
		stNames[type] ||= new Intl.DisplayNames(['nb', 'no', 'en'], { type });
		const n = stNames[type].of(code);
		return n ? n.charAt(0).toUpperCase() + n.slice(1) : code;
	} catch {
		return code;
	}
}
const stTmdbNote = (people, field, what) => {
	const parts = people.filter((u) => u.time.films).map((u) => `${esc(u.name)} ${stPct(field(u), u.time.films)} %`);
	const low = people.some((u) => u.time.films && field(u) / u.time.films < 0.9);
	return parts.length ? `${what} er kjent for ${parts.join(', ')} av filmene.${low ? ' Kjør «Hent filminfo» i admin-linjen for å hente resten fra TMDB.' : ''}` : '';
};
// Andel per nøkkel (land/språk), de største samlet for de valgte
function stShares(people, get, known, n) {
	const tot = {};
	for (const u of people) for (const [k, v] of Object.entries(get(u))) tot[k] = (tot[k] || 0) + v / Math.max(1, known(u));
	return Object.entries(tot).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
}

function stWorld(everyone, per) {
	const lp = everyone.filter((u) => u.world.known);
	const sp = everyone.filter((u) => u.world.lang_known);
	const tp = everyone.filter((u) => u.tmdb.known);
	const topC = stShares(lp, (u) => u.world.countries, (u) => u.world.known, 15);
	const land = stCard(
		'land',
		'Land',
		per === 'alle år' ? 'andel av filmene, alle år' : `andel av filmene sett ${per}`,
		topC.length
			? `<div class="st-facts">${lp.map((u) => `<span><i class="st-dot" style="background:${stColor(u.name)}"></i> ${esc(u.name)}: <b>${stNum(Object.keys(u.world.countries).length)} land</b></span>`).join('')}</div>` +
				stHBars(topC.map((k) => ({ label: stIntl('region', k), values: lp.map((u) => { const p = stPct(u.world.countries[k] || 0, u.world.known); return { name: u.name, v: p, txt: `${p} %` }; }) }))) +
				`<p class="st-note">Produksjonsland fra TMDB; en film kan ha flere land. ${stTmdbNote(everyone, (u) => u.world.known, 'Land')}</p>`
			: `<p class="st-note">Ingen land kjent ennå. Kjør «Hent filminfo» i admin-linjen for å hente land, språk og TMDB-snitt.</p>`,
	);
	const topL = stShares(sp, (u) => u.world.languages, (u) => u.world.lang_known, 10);
	const sprak = stCard(
		'sprak',
		'Originalspråk',
		per,
		topL.length
			? stHBars(topL.map((k) => ({ label: stIntl('language', k), values: sp.map((u) => { const p = stPct(u.world.languages[k] || 0, u.world.lang_known); return { name: u.name, v: p, txt: `${p} %` }; }) }))) +
				`<p class="st-note">${stTmdbNote(everyone, (u) => u.world.lang_known, 'Språk')}</p>`
			: `<p class="st-note">Ingen språk kjent ennå.</p>`,
	);
	const fameLabels = ['Under 100 stemmer', '100–999', '1 000–9 999', '10 000 eller flere'];
	const kjent = stCard(
		'kjent',
		'Hvor kjente er filmene?',
		'antall stemmer på TMDB',
		tp.length
			? stHBars(fameLabels.map((label, i) => ({ label, values: tp.map((u) => { const p = stPct(u.tmdb.fame[i], u.tmdb.known); return { name: u.name, v: p, txt: `${p} %` }; }) }))) +
				`<div class="st-facts">${tp.map((u) => `<span><i class="st-dot" style="background:${stColor(u.name)}"></i> ${esc(u.name)}: TMDB-snitt <b>${stNum(u.tmdb.avg)}</b> på filmene du har sett</span>`).join('')}</div>
				<p class="st-note">Få stemmer betyr smalere filmer. ${stTmdbNote(everyone, (u) => u.tmdb.known, 'TMDB-snitt')}</p>`
			: `<p class="st-note">Ingen TMDB-tall ennå.</p>`,
	);
	return land + sprak + kjent;
}

// Egen karakter mot TMDB-snittet (begge 1–10), på filmer med nok stemmer
function stVsTmdb(everyone, per) {
	const people = everyone.filter((u) => u.tmdb.rated);
	const row = (f) =>
		`<div class="st-li">${stPoster(f.poster_path)}<span class="st-grow">${stFilm(f)}</span><span class="st-pill">${stNum(f.mine)}</span><span class="st-subtitle" style="min-width:64px;text-align:right">TMDB ${stNum(f.vote)}</span></div>`;
	// Tre filmer per liste, listene side om side på PC (under hverandre på mobil), så kortet ikke blir for langt
	const block = (title, list) => (list.length ? `<div><div class="st-subtitle" style="margin:6px 0 2px">${title}</div><div class="st-list">${list.slice(0, 3).map(row).join('')}</div></div>` : '');
	return stCard(
		'tmdb',
		'Smak mot TMDB',
		per,
		people.length
			? people
					.map((u) => {
						const d = u.tmdb.mine - u.tmdb.theirs;
						const word = Math.abs(d) < 0.3 ? 'omtrent som TMDB' : d > 0 ? `${stNum(Math.abs(Math.round(d * 10) / 10))} over TMDB` : `${stNum(Math.abs(Math.round(d * 10) / 10))} under TMDB`;
						return `<div style="margin-bottom:10px"><div class="st-subtitle" style="margin-bottom:2px"><i class="st-dot" style="background:${stColor(u.name)}"></i> ${esc(u.name)}: snitt <b>${stNum(u.tmdb.mine)}</b> mot TMDB <b>${stNum(u.tmdb.theirs)}</b> (${word}) på ${stNum(u.tmdb.rated)} filmer</div>
						<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:4px 16px">${block('Liker bedre enn TMDB', u.tmdb.above)}${block('Liker dårligere enn TMDB', u.tmdb.below)}${block('Skjulte perler (8+, under 1 000 stemmer)', u.tmdb.gems)}</div></div>`;
					})
					.join('')
			: `<p class="st-note">Trenger filmer med både egen karakter og TMDB-snitt. Kjør «Hent filminfo» i admin-linjen.</p>`,
	);
}

function stCollection(people) {
	const withLib = people.filter((u) => u.library.count);
	const lib = stCard(
		'bibliotek',
		'Bibliotek',
		'alle år',
		withLib.length
			? stTiles(
					[
						['Filmer i biblioteket', (u) => stNum(u.library.count)],
						['Sett av dem', (u) => `${stPct(u.library.seen, u.library.count)} %`],
						['Aldri sett', (u) => stNum(u.library.count - u.library.seen)],
						['Samlet spilletid', (u) => `${stNum(Math.round(u.library.minutes / 1440))} døgn`],
					],
					withLib,
				) +
					stHBars(['4K UHD', 'Blu-ray', 'DVD', 'Digital'].map((f) => ({ label: f, values: withLib.map((u) => ({ name: u.name, v: u.library.formats[f] || 0, txt: stNum(u.library.formats[f] || 0) })) }))) +
					`<p class="st-note">En film kan ha flere formater. Spilletid er kjent for ${withLib.map((u) => `${stPct(u.library.with_runtime, u.library.count)} % av ${esc(u.name)}s`).join(', ')} filmer.${
						stState.period.startsWith('year:') ? ` Lagt til i ${stState.period.slice(5)}: ${withLib.map((u) => `${esc(u.name)} ${stNum(u.library.added[stState.period.slice(5)] || 0)}`).join(', ')}.` : ''
					}</p>`
			: `<p class="st-note">Ingen av de valgte har filmer i biblioteket.</p>`,
	);
	const vil = stCard(
		'vilse',
		'Vil se',
		'nå',
		`<div class="st-list">${people
			.map(
				(u) => `<div class="st-li"><i class="st-dot" style="background:${stColor(u.name)}"></i><span class="st-grow">${esc(u.name)}: <b>${stNum(u.watchlist.count)}</b> filmer${
					u.watchlist.oldest ? `<br><span class="st-subtitle">Lengst på listen: ${stFilm(u.watchlist.oldest)} (siden ${esc(fmtDate(u.watchlist.oldest.added_at))})</span>` : ''
				}</span></div>`,
			)
			.join('')}</div>`,
	);
	const andre = stCard(
		'lister',
		'Lister, anbefalinger og filmkveld',
		'alle år',
		stTiles(
			[
				['Lister laget', (u) => stNum(u.lists.lists)],
				['Filmer i listene', (u) => stNum(u.lists.items)],
				['Anbefalinger', (u) => stNum(u.recommendations)],
				['Filmkvelder (ja)', (u) => stNum(u.nights.attended)],
				['Egne ønsker som vant', (u) => stNum(u.nights.wins)],
			],
			people,
		),
	);
	return lib + vil + andre;
}

// «Ditt filmår»: oppsummering for én person og ett år
function stYearView(people) {
	const u = people.find((p) => p.name === stState.yearUser) || people[0];
	const y = stState.period.slice(5);
	const fav = u.viewings ? ST_WEEKDAYS[u.weekday.indexOf(Math.max(...u.weekday))].toLowerCase() : '–';
	const decs = Object.entries(u.decades).sort((a, b) => b[1] - a[1]);
	const pick =
		people.length > 1
			? `<div class="st-facts">${people.map((p) => `<button type="button" class="st-btn ${p.name === u.name ? 'st-btn-on' : ''}" data-st-yearuser="${esc(p.name)}">${esc(p.name)}</button>`).join('')}</div>`
			: '';
	return `<div class="st-year-bg" data-st-yearbg><div class="st-year" role="dialog" aria-modal="true" aria-label="Ditt filmår ${esc(y)}">
		<div style="display:flex;align-items:center"><span class="st-year-k">${esc(u.name)} · Ditt filmår ${esc(y)}</span><button type="button" class="st-x" data-st-yearclose aria-label="Lukk">×</button></div>
		${pick}
		<span class="st-year-big">${stNum(u.films)} filmer</span>
		${u.time.minutes ? `<span class="st-year-v">${stNum(Math.round(u.time.minutes / 60))} timer, eller ${stNum(Math.round((u.time.minutes / 1440) * 10) / 10)} døgn${u.time.known < u.time.films ? ` (spilletid kjent for ${stPct(u.time.known, u.time.films)} %)` : ''}</span>` : ''}
		<span class="st-year-v">${stNum(u.viewings)} visninger på ${stNum(u.days_with_film)} dager · ${stNum(u.rewatches)} gjensyn</span>
		<hr>
		<span class="st-year-k">Beste rekke</span><span class="st-year-v">${stNum(u.streak_best)} dager på rad</span>
		<span class="st-year-k">Favorittdag</span><span class="st-year-v">${fav}</span>
		${u.how.kino ? `<span class="st-year-k">Kinobesøk</span><span class="st-year-v">${stNum(u.how.kino)}</span>` : ''}
		${u.age_avg != null ? `<span class="st-year-k">Filmene var i snitt</span><span class="st-year-v">${stNum(u.age_avg)} år gamle${decs.length ? `, flest fra ${decs[0][0]}-tallet` : ''}</span>` : ''}
		${u.top.length ? `<span class="st-year-k">Årets beste (din karakter)</span><span class="st-year-v">${u.top.slice(0, 3).map((f, i) => `${i + 1}. ${stFilm(f, ` (${stNum(f.rating)})`)}`).join('<br>')}</span>` : ''}
		${u.directors.length ? `<span class="st-year-k">Mest sette regissør</span><span class="st-year-v">${esc(u.directors[0].name)} (${stNum(u.directors[0].n)} filmer)</span>` : ''}
		${u.time.longest ? `<span class="st-year-k">Lengst og kortest</span><span class="st-year-v">${stFilm(u.time.longest, `, ${u.time.longest.runtime} min`)}${u.time.shortest && u.time.shortest.tmdb_id !== u.time.longest.tmdb_id ? `<br>${stFilm(u.time.shortest, `, ${u.time.shortest.runtime} min`)}` : ''}</span>` : ''}
	</div></div>`;
}

/* ---------- Hendelser ---------- */
document.addEventListener('click', (e) => {
	const root = $('#stats-root');
	if (!root) return;
	if (stMenuOpen && !e.target.closest('.st-menu')) {
		stMenuOpen = false;
		renderStats();
		return;
	}
	if (!root.contains(e.target)) return;
	const t = e.target;
	const film = t.closest('[data-st-movie]');
	if (film) {
		stYearOpen = false;
		renderStats();
		return openMovie(JSON.parse(film.dataset.stMovie));
	}
	if (t.closest('[data-st-goto]')) return setTab(t.closest('[data-st-goto]').dataset.stGoto);
	if (t.closest('[data-st-menu]')) return ((stMenuOpen = !stMenuOpen), renderStats());
	if (t.closest('[data-st-goalsave]')) {
		const y = stData?.users?.[0]?.goal?.year || ST_THIS_YEAR;
		const body = JSON.stringify({ year: y, films: Number($('#st-goal-films')?.value) || 0, hours: Number($('#st-goal-hours')?.value) || 0 });
		api('/api/stats/goal', { method: 'PUT', body })
			.then(() => loadStats())
			.catch((err) => alert('Kunne ikke lagre målet: ' + err.message));
		return;
	}
	const card = t.closest('[data-st-card]');
	if (card) {
		const k = card.dataset.stCard;
		stState.closed[k] = !stState.closed[k];
		if (!stState.closed[k]) delete stState.closed[k];
		stSave();
		return renderStats();
	}
	const sub = t.closest('[data-st-sub]');
	if (sub) return ((stState.sub = sub.dataset.stSub), stSave(), renderStats());
	const svc = t.closest('[data-st-svc]');
	if (svc && !t.closest('[data-st-movie]')) return ((stDisc.open[svc.dataset.stSvc] = !stDisc.open[svc.dataset.stSvc]), renderStats());
	const cal = t.closest('[data-st-cal]');
	if (cal) return ((stState.calUser = cal.dataset.stCal), renderStats());
	const yu = t.closest('[data-st-yearuser]');
	if (yu) return ((stState.yearUser = yu.dataset.stYearuser), renderStats());
	if (t.closest('[data-st-yearclose]') || t.matches('[data-st-yearbg]')) return ((stYearOpen = false), renderStats());
	if (t.closest('[data-st-year]')) {
		stYearOpen = true;
		if (!stState.period.startsWith('year:')) {
			stState.period = `year:${ST_THIS_YEAR}`;
			stSave();
			return loadStats();
		}
		return renderStats();
	}
});

document.addEventListener('change', (e) => {
	const t = e.target;
	if (!$('#stats-root')?.contains(t)) return;
	if (t.matches('[data-st-user]')) {
		const name = t.dataset.stUser;
		const set = new Set(stState.users);
		if (t.checked) set.add(name);
		else if (set.size > 1) set.delete(name);
		stState.users = users.filter((u) => set.has(u)); // samme rekkefølge som i USERS
		stSave();
		loadStats();
	}
	if (t.id === 'st-list') {
		stState.listId = Number(t.value) || null;
		stSave();
		renderStats();
	}
	if (t.id === 'st-period') {
		stState.period = t.value;
		stSave();
		loadStats();
	}
});

document.addEventListener('keydown', (e) => {
	if (e.key === 'Escape' && (stYearOpen || stMenuOpen)) {
		stYearOpen = false;
		stMenuOpen = false;
		renderStats();
	}
});
