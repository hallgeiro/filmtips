// Felles hjelpere og tilstand: $, esc, ik, api, brukere, valgt bibliotek. Lastes først.
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.

const IMG = 'https://image.tmdb.org/t/p/';
// Plakatadresse: TMDB-sti («/abc.jpg») eller eget opplastet cover («/api/cover/<id>?v=…», se «Eget cover» i src/index.ts)
const posterSrc = (path, size = 'w342') => (String(path).startsWith('/api/') ? esc(path) : `${IMG}${size}${esc(path)}`);
const $ = (s) => document.querySelector(s);
// Titler sorteres på ordet etter en ledende «The», «A» eller «An» (eieren 2026-12-28), men vises som de er. Samme regel i Workeren
// (src/felles/tittelsortering.ts).
// Tegn først i tittelen hoppes også over (The 'Burbs under B, & Sons under S), men ikke tall. Samme liste som PUNKT i
// src/felles/tittelsortering.ts (SQL-ens ltrim), så bokstavoverskriftene blir like.
const PUNKT = ` \t'"&‘’“”«»„()[]{}.,-–—!?¡¿*@…/\\:;~_+=\`^|<>%$#`;
const utenPunkt = (s) => {
	let i = 0;
	while (i < s.length && PUNKT.includes(s[i])) i++;
	return s.slice(i);
};
const sortTitle = (t) => utenPunkt(utenPunkt(String(t ?? '')).replace(/^(the|an|a) /i, ''));
const byTitle = (a, b) => sortTitle(a).localeCompare(sortTitle(b), 'nb');
// Ikoner (punkt 184): Lucide-ikoner fra public/ikoner.svg, arver tekstfargen. Størrelse og strek står i ikoner.css.
// ik('eye') gir et linjeikon; ik('star', 'ik-fylt') et fylt.
const ik = (navn, cls = '') => `<svg class="ik${cls ? ` ${cls}` : ''}" aria-hidden="true"><use href="/ikoner.svg#${navn}"></use></svg>`;
const EYE = ik('eye');
const esc = (s) =>
	String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let users = [];
let isAdmin = false;
let me = '';
// Egne biblioteker (punkt 148): biblioteket som vises (menyen i Bibliotek) og ditt eget. Valgt bibliotek sendes i
// headeren x-bibliotek og styrer listen i Bibliotek og 📀-merkene overalt. Du kan bare endre ditt eget (admin kan rette alle).
let libOwner = '';
let myLibrary = null;
let libOwners = [];
let initials = {}; // navn → initialer (vars.INITIALS), til 📀-merket
const LIB_OWNER_KEY = 'filmtips_bibliotek';
const canEditLib = () => !!myLibrary && libOwner === myLibrary;
const canFixLib = () => canEditLib() || isAdmin;
// Varsel om filmkveld (funksjonene står under «Varsel om filmkveld»)
const NIGHT_HIDDEN_KEY = 'filmtips_skjulte_kvelder';
const NIGHT_CHECK_MIN_MS = 60000; // ikke spør serveren oftere enn dette når appen kommer tilbake i fokus
let pendingNights = [];
let newListInvites = []; // lister du nylig er lagt til i (varsel)
const knownListsKey = () => `filmtips_kjente_lister_${me}`;
let lastNightCheck = 0;

let identity = null; // navn bekreftet med PIN av serveren (null = ikke valgt ennå)
let hasPin = [];
// Tilgang per bruker (punkt 263): delene admin har slått av for deg ('stream', 'library', 'lists', 'nights', 'stats', 'chat'),
// og hvem som ikke er med på filmkvelder. Serveren sperrer også; dette skjuler bare knappene.
let blocked = [];
let noNights = [];
const kan = (omrade) => !blocked.includes(omrade);
let searchTimer;

async function api(path, opts = {}) {
	const res = await fetch(path, {
		...opts,
		headers: { 'content-type': 'application/json', ...(libOwner ? { 'x-bibliotek': encodeURIComponent(libOwner) } : {}), ...(opts.headers || {}) },
	});
	if (res.status === 401 && path !== '/api/pin-login' && path !== '/api/admin/login') {
		showLogin();
		throw new Error('Ikke innlogget');
	}
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(data.error || 'Noe gikk galt');
	return data;
}

const fmtDate = (s) =>
	new Date(s.replace(' ', 'T') + 'Z').toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' });
const dice = (n) => `${ik('star', 'ik-fylt')} ${String(n).replace('.', ',')}/10`;

// Tekst til sammenligning i søk (punkt 245 og 252): små bokstaver, uten aksenter og tegn, som norm() i Workeren.
// «Tarzan’s», «Tarzan's» og «tarzan s» blir like, og «Amélie» finnes med «amelie».
const textKey = (s) =>
	String(s ?? '')
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/&/g, ' and ')
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();
// Søk i en liste i appen: hvert ord i søket må stå i teksten (uten tegn, så «tarzans» også finner «Tarzan's»)
function textMatch(text, q) {
	const t = textKey(text);
	const tt = t.replace(/ /g, '');
	// Apostrof i søket fjernes i stedet for å bli mellomrom, ellers ble «tarzan’s» til ordene «tarzan» og «s»
	return textKey(String(q ?? '').replace(/['\u2018\u2019\u02bc\u00b4`]/g, ''))
		.split(' ')
		.filter(Boolean)
		.every((w) => t.includes(w) || tt.includes(w));
}

// Felles sjangre for film og TV (punkt 327): 14 sjangre i stedet for rundt 60 navn fra TMDB, CLZ og egne rettelser.
// Sjangrene lagres som før; tabellen oversetter dem når de vises og filtreres. SAMME TABELL står i
// src/felles/sjangergrupper.ts (GENRE_GROUPS) – endre begge. [norsk navn, engelske navn, TMDB-id film, TMDB-id TV]
const GENRE_GROUPS = [
	['Action og eventyr', ['Action', 'Adventure', 'Action & Adventure', 'Martial Arts', 'Samurai'], [28, 12], [10759]],
	['Animasjon', ['Animation', 'Anime'], [16], [16]],
	['Barn og familie', ['Family', 'Kids', 'Children'], [10751], [10751, 10762]],
	['Dokumentar', ['Documentary', 'Exercise'], [99], [99]],
	['Drama', ['Drama', 'Biography', 'Soap', 'Historical Drama', 'Play', 'Religious'], [18], [18, 10766]],
	['Historie og krig', ['History', 'War', 'Politics', 'War & Politics'], [36, 10752], [10768]],
	['Komedie', ['Comedy', 'Satire', 'Comic'], [35], [35]],
	['Krim og thriller', ['Crime', 'Thriller', 'Mystery', 'Suspense', 'Film Noir', 'British Noir', 'French Noir', 'Neo Noir', 'Gangster', 'Police'], [80, 53, 9648], [80, 9648]],
	['Musikk', ['Music', 'Musical', 'Opera', 'Concert', 'Ballet'], [10402], []],
	['Reality og underholdning', ['Reality', 'Sports', 'Talk', 'Talk-Show', 'News'], [], [10764, 10767, 10763]],
	['Romantikk', ['Romance'], [10749], [10749]],
	['Science fiction og fantasy', ['Science Fiction', 'Fantasy', 'Sci-Fi & Fantasy'], [878, 14], [10765]],
	['Skrekk', ['Horror', 'Giallo'], [27], []],
	['Western', ['Western', 'Western Noir', 'Euro Western'], [37], [37]],
].map(([label, names, movie, tv]) => ({ label, names, movie, tv }));
const GENRE_LABELS = GENRE_GROUPS.map((g) => g.label);
const genreGroupMap = new Map(GENRE_GROUPS.flatMap((g) => [g.label, ...g.names].map((n) => [n.toLowerCase(), g])));
// Gruppen til et sjangernavn («Thriller» → «Krim og thriller»); ukjente navn gir null
const genreGroupOf = (name) => genreGroupMap.get(String(name ?? '').trim().toLowerCase())?.label ?? null;
// «Action|Adventure|Egen» eller ['Action', …] → ['Action og eventyr', 'Egen'] (ukjente navn beholdes, hver bare én gang)
const genreGroups = (genres) => [...new Set((Array.isArray(genres) ? genres : String(genres ?? '').split('|')).map((x) => String(x).trim()).filter(Boolean).map((x) => genreGroupOf(x) ?? x))];

// Sjangerlisten (punkt 322; før «Sjanger» + «Ikke vis» i punkt 321 og 1-2-3-trykk i punkt 301), brukt i Søk og Stream: én rund
// knapp «Sjanger» som åpner en liste med avkrysninger under raden. To deler (punkt 332): «Vis titler med» = minst én av disse
// (punkt 331; tom = alle) og «Skjul titler med» = ingen av disse.
// key = hvilken side (f.eks. «search»), list = [[verdi, norsk navn]], sel = «Vis», hide = «Skjul», open = om listen er åpen.
function genreButtonsHtml(key, list, sel, open, hide = []) {
	const name = new Map(list.map(([v, l]) => [String(v), l]));
	const names = sel.map((v) => name.get(String(v))).filter(Boolean);
	const hidden = hide.map((v) => name.get(String(v))).filter(Boolean);
	const on = names.length > 0 || hidden.length > 0;
	const short = (a) => (a.length > 2 ? `${a.slice(0, 2).join(', ')} +${a.length - 2}` : a.join(', '));
	const shown = [names.length ? short(names) : '', hidden.length ? `uten ${short(hidden)}` : ''].filter(Boolean).join(', ');
	const title = [names.length ? `Bare: ${names.join(', ')}` : '', hidden.length ? `Skjul: ${hidden.join(', ')}` : ''].filter(Boolean).join('. ');
	const cls = on ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-800 text-slate-200 hover:ring-2 hover:ring-amber-400';
	return `<button type="button" data-genre-btn="${key}" aria-expanded="${!!open}" title="${esc(title || 'Velg sjangrene du vil se')}" class="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-sm ${cls}">${on ? `${ik('check')} ${esc(shown)}` : 'Sjanger'} <span class="pil${open ? ' pil-opp' : ''}" aria-hidden="true"></span></button>`;
}
function genrePanelHtml(key, list, sel, open, hide = []) {
	if (!open) return '';
	const boxes = (vals, part) =>
		list
			.map(([v, l]) => `<label class="flex items-center gap-2 py-1 text-sm text-slate-200"><input type="checkbox" data-genre-box="${key}" data-genre-part="${part}" value="${esc(v)}"${vals.map(String).includes(String(v)) ? ' checked' : ''} /> ${esc(l)}</label>`)
			.join('');
	return `<div class="mt-2 rounded-lg border border-slate-700 bg-slate-800 p-3">
		<div class="flex items-start justify-between gap-2 text-sm"><span><b>Vis titler med</b><br /><span class="text-xs text-slate-400">Minst én av sjangrene du krysser av. Ingen avkrysning = alle.</span></span><span class="flex shrink-0 gap-3 text-xs text-slate-400"><button type="button" data-genre-clear="${key}" class="underline hover:text-white">Nullstill</button><button type="button" data-genre-close="${key}" class="underline hover:text-white">Lukk</button></span></div>
		<div class="mt-1 grid grid-cols-2 gap-x-3 sm:grid-cols-3">${boxes(sel, 'show')}</div>
		<div class="mt-3 border-t border-slate-700 pt-2 text-sm"><b>Skjul titler med</b><br /><span class="text-xs text-slate-400">Titler med en av disse sjangrene vises ikke, f.eks. Animasjon og Barn og familie.</span></div>
		<div class="mt-1 grid grid-cols-2 gap-x-3 sm:grid-cols-3">${boxes(hide, 'hide')}</div>
	</div>`;
}
// Felles klikk og avkrysninger for knappen og listen. state har sel, hide og open (og numeric for tall-id-er). En sjanger
// kan bare stå i én av delene: krysses den av i «Vis», tas den bort fra «Skjul», og omvendt.
// onChange(filterEndret) kalles etterpå.
function handleGenreEvent(e, key, state, onChange) {
	const b = e.target.closest('[data-genre-btn], [data-genre-clear], [data-genre-close], [data-genre-box]');
	if (!b) return;
	const k = b.dataset.genreBtn ?? b.dataset.genreClear ?? b.dataset.genreClose ?? b.dataset.genreBox;
	if (k !== key) return;
	if (b.dataset.genreBox != null) {
		if (e.type !== 'change') return;
		const v = b.value;
		const val = state.numeric ? Number(v) : v;
		const hidePart = b.dataset.genrePart === 'hide';
		const sel = state.sel.filter((x) => String(x) !== v);
		const hide = (state.hide ?? []).filter((x) => String(x) !== v);
		state.sel = b.checked && !hidePart ? [...sel, val] : sel;
		state.hide = b.checked && hidePart ? [...hide, val] : hide;
		return onChange(true);
	}
	if (e.type !== 'click') return;
	if (b.dataset.genreBtn != null) state.open = !state.open;
	else if (b.dataset.genreClose != null) state.open = false;
	else {
		if (!state.sel.length && !(state.hide ?? []).length) return;
		state.sel = [];
		state.hide = [];
		return onChange(true);
	}
	onChange(false);
}
