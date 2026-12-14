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
