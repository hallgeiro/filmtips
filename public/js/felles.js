// Felles hjelpere og tilstand: $, esc, ik, api, brukere, valgt bibliotek. Lastes først.
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.

const IMG = 'https://image.tmdb.org/t/p/';
// Plakatadresse: TMDB-sti («/abc.jpg») eller eget opplastet cover («/api/cover/<id>?v=…», se «Eget cover» i src/index.ts)
const posterSrc = (path, size = 'w342') => (String(path).startsWith('/api/') ? esc(path) : `${IMG}${size}${esc(path)}`);
const $ = (s) => document.querySelector(s);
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

// Sjanger og «Ikke vis» (punkt 321, erstatter 1-2-3-trykkene fra punkt 301): to runde knapper ved siden av hverandre, brukt i
// Søk og Stream. «Sjanger» = vis bare titler med de avkryssede sjangrene (alle må finnes), «Ikke vis» = skjul titler med noen av
// de avkryssede. Trykk på en knapp åpner en liste med vanlige avkrysninger under raden; en sjanger kan bare være i én av listene.
// key = hvilken side (f.eks. «search»), list = [[verdi, norsk navn]], sel/no = valgte verdier, open = 'with' | 'without' | ''.
function genreButtonsHtml(key, list, sel, no, open) {
	const name = new Map(list.map(([v, l]) => [String(v), l]));
	const names = (vals) => vals.map((v) => name.get(String(v))).filter(Boolean);
	const short = (arr) => (arr.length > 2 ? `${arr.slice(0, 2).join(', ')} +${arr.length - 2}` : arr.join(', '));
	const btn = (mode, label, vals, onCls, mark) => {
		const on = vals.length > 0;
		const cls = on ? onCls : 'bg-slate-800 text-slate-200 hover:ring-2 hover:ring-amber-400';
		const arrow = open === mode ? '▴' : '▾';
		return `<button type="button" data-genre-btn="${key}:${mode}" aria-expanded="${open === mode}" title="${esc(on ? `${label}: ${names(vals).join(', ')}` : label)}" class="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-sm ${cls}">${on ? `${mark} ${esc(short(names(vals)))}` : esc(label)} <span aria-hidden="true">${arrow}</span></button>`;
	};
	return btn('with', 'Sjanger', sel, 'bg-amber-400 text-slate-900 font-semibold', '✓') + btn('without', 'Ikke vis', no, 'bg-red-700 text-white font-semibold', '✕');
}
function genrePanelHtml(key, list, sel, no, open) {
	if (!open) return '';
	const vals = (open === 'with' ? sel : no).map(String);
	const other = (open === 'with' ? no : sel).map(String);
	const head = open === 'with' ? 'Vis bare titler med disse sjangrene' : 'Ikke vis titler med disse sjangrene';
	const boxes = list
		.map(([v, l]) => {
			const taken = other.includes(String(v));
			return `<label class="flex items-center gap-2 py-1 text-sm ${taken ? 'text-slate-500' : 'text-slate-200'}"${taken ? ` title="Valgt under ${open === 'with' ? '«Ikke vis»' : '«Sjanger»'}"` : ''}><input type="checkbox" data-genre-box="${key}:${open}" value="${esc(v)}"${vals.includes(String(v)) ? ' checked' : ''}${taken ? ' disabled' : ''} /> ${esc(l)}</label>`;
		})
		.join('');
	return `<div class="mt-2 rounded-lg border border-slate-700 bg-slate-800 p-3">
		<div class="flex items-center justify-between gap-2 text-sm"><b>${head}</b><span class="flex shrink-0 gap-3 text-xs text-slate-400"><button type="button" data-genre-clear="${key}:${open}" class="underline hover:text-white">Nullstill</button><button type="button" data-genre-close="${key}" class="underline hover:text-white">Lukk</button></span></div>
		<div class="mt-1 grid grid-cols-2 gap-x-3 sm:grid-cols-3">${boxes}</div>
	</div>`;
}
// Felles klikk og avkrysninger for knappene og listen. state har sel, no og open; onChange(filterEndret) kalles etterpå.
function handleGenreEvent(e, key, state, onChange) {
	const b = e.target.closest('[data-genre-btn], [data-genre-clear], [data-genre-close], [data-genre-box]');
	if (!b) return;
	const [k, mode] = (b.dataset.genreBtn || b.dataset.genreClear || b.dataset.genreClose || b.dataset.genreBox).split(':');
	if (k !== key) return;
	if (b.dataset.genreBtn != null) {
		if (e.type !== 'click') return;
		state.open = state.open === mode ? '' : mode;
		return onChange(false);
	}
	if (b.dataset.genreClose != null) {
		if (e.type !== 'click') return;
		state.open = '';
		return onChange(false);
	}
	const field = mode === 'with' ? 'sel' : 'no';
	if (b.dataset.genreClear != null) {
		if (e.type !== 'click' || !state[field].length) return;
		state[field] = [];
		return onChange(true);
	}
	if (e.type !== 'change') return;
	const v = b.value;
	const same = (x) => String(x) === v;
	const typed = state.numeric ? Number(v) : v;
	state[field] = b.checked ? [...state[field].filter((x) => !same(x)), typed] : state[field].filter((x) => !same(x));
	onChange(true);
}
