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

/* ---------- Innlogging ---------- */
let pinUsers = [];
const selectedLoginUser = () => $('#login-user').value;

function updateLoginMode() {
	const creating = !pinUsers.includes(selectedLoginUser());
	$('#login-pin2').classList.toggle('hidden', !creating);
	$('#login-btn').textContent = creating ? 'Lag PIN og logg inn' : 'Logg inn';
	$('#login-help').textContent = creating
		? 'Dette navnet har ingen PIN ennå. Velg 6 siffer og skriv dem to ganger. Glemmer du den, kan admin nullstille den.'
		: 'Skriv inn PIN-en din (6 siffer).';
	$('#login-pin').value = '';
	$('#login-pin2').value = '';
	$('#pin-login-error').classList.add('hidden');
	$('#login-pin').focus();
}

async function showLogin() {
	$('#app').classList.add('hidden');
	$('#login').classList.remove('hidden');
	let loginUsers = [];
	try {
		({ users: loginUsers, pinUsers } = await (await fetch('/api/login-info')).json());
	} catch {
		pinUsers = [];
	}
	let last = '';
	try {
		last = localStorage.getItem('filmtips_login_user') || '';
	} catch {}
	$('#login-user').innerHTML = loginUsers.map((u) => `<option ${u === last ? 'selected' : ''}>${esc(u)}</option>`).join('');
	updateLoginMode();
}

$('#login-user').addEventListener('change', () => {
	try {
		localStorage.setItem('filmtips_login_user', selectedLoginUser());
	} catch {}
	updateLoginMode();
});

$('#pin-login-form').addEventListener('submit', async (e) => {
	e.preventDefault();
	const showErr = (msg) => {
		$('#pin-login-error').textContent = msg;
		$('#pin-login-error').classList.remove('hidden');
	};
	$('#pin-login-error').classList.add('hidden');
	const name = selectedLoginUser();
	const pin = $('#login-pin').value.trim();
	const creating = !pinUsers.includes(name);
	if (!/^\d{6}$/.test(pin)) return showErr('PIN må være 6 siffer.');
	if (creating && pin !== $('#login-pin2').value.trim()) return showErr('PIN-ene er ikke like.');
	try {
		await api('/api/pin-login', { method: 'POST', body: JSON.stringify({ username: name, pin, create: creating }) });
		$('#login-pin').value = '';
		$('#login-pin2').value = '';
		await start();
	} catch (err) {
		showErr(err.message);
	}
});

$('#logout').addEventListener('click', async () => {
	await fetch('/api/logout', { method: 'POST' });
	showLogin();
});

/* ---------- Admin ---------- */
function renderAdmin() {
	$('#admin').textContent = isAdmin ? 'Admin ✓' : 'Admin';
	$('#admin').title = isAdmin ? 'Logg ut som admin' : 'Logg inn som admin';
}

$('#admin').addEventListener('click', async () => {
	try {
		if (isAdmin) {
			await api('/api/admin/logout', { method: 'POST' });
		} else {
			const password = prompt('Admin-passord:');
			if (!password) return;
			await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ password }) });
		}
		await refreshConfig();
		if (feedVisible()) loadFeed();
		if (!$('#tab-nights').classList.contains('hidden')) loadNights();
		if (!$('#tab-library').classList.contains('hidden')) loadLibrary(true);
	} catch (err) {
		alert(err.message);
	}
});

/* ---------- Navn og PIN ---------- */
function renderUser() {
	$('#user').innerHTML =
		`<option value="">Velg navn…</option>` + users.map((u) => `<option ${u === me ? 'selected' : ''}>${esc(u)}</option>`).join('');
	$('#admin-bar').classList.toggle('hidden', !isAdmin);
	document.querySelectorAll('.admin-only').forEach((el) => el.classList.toggle('hidden', !isAdmin));
}

// Menyene nederst (sikkerhetskopi, import): lukkes når et valg er gjort, når den andre åpnes, eller ved klikk utenfor
document.addEventListener('click', (e) => {
	const menu = e.target.closest('.foot-menu');
	document.querySelectorAll('.foot-menu[open]').forEach((d) => {
		if (d !== menu || e.target.closest('.foot-menu button')) d.open = false;
	});
});

async function refreshConfig() {
	let my_library, ini;
	({ users, admin: isAdmin, identity, hasPin, my_library, initials: ini } = await api('/api/config'));
	initials = ini || {};
	myLibrary = my_library ?? null;
	document.querySelectorAll('.lib-owner-only').forEach((el) => el.classList.toggle('hidden', !myLibrary));
	if (isAdmin) {
		if (!users.includes(me)) me = identity || '';
	} else {
		me = identity || '';
	}
	renderAdmin();
	renderUser();
	checkNights();
	checkListInvites();
	if (typeof chatStart === 'function') chatStart(); // chatten (punkt 187), public/chat.js
}

function askPin(name) {
	return new Promise((resolve) => {
		const creating = !hasPin.includes(name);
		$('#pin-title').textContent = creating ? `Lag en PIN for ${name}` : `PIN for ${name}`;
		$('#pin-help').textContent = creating
			? 'Velg 6 siffer. Du bruker den når du velger dette navnet. Glemmer du den, kan admin nullstille den.'
			: 'Skriv inn PIN-en din.';
		$('#pin2-wrap').classList.toggle('hidden', !creating);
		$('#pin').value = '';
		$('#pin2').value = '';
		$('#pin-error').classList.add('hidden');
		$('#pin-modal').classList.remove('hidden');
		$('#pin').focus();

		const showErr = (msg) => {
			$('#pin-error').textContent = msg;
			$('#pin-error').classList.remove('hidden');
		};
		const done = (ok) => {
			$('#pin-modal').classList.add('hidden');
			$('#pin-form').onsubmit = null;
			$('#pin-cancel').onclick = null;
			resolve(ok);
		};
		$('#pin-cancel').onclick = () => done(false);
		$('#pin-form').onsubmit = async (e) => {
			e.preventDefault();
			const pin = $('#pin').value.trim();
			if (!/^\d{6}$/.test(pin)) return showErr('PIN må være 6 siffer.');
			if (creating && pin !== $('#pin2').value.trim()) return showErr('PIN-ene er ikke like.');
			try {
				await api('/api/identity', { method: 'POST', body: JSON.stringify({ username: name, pin }) });
				done(true);
			} catch (err) {
				showErr(err.message);
			}
		};
	});
}

$('#user').addEventListener('change', async (e) => {
	const wanted = e.target.value;
	if (isAdmin) {
		me = wanted; // admin kan velge fritt uten PIN
		// Mangler navnet PIN, kan admin velge å lage den nå (trengs for å logge inn med navn + PIN)
		if (wanted && !hasPin.includes(wanted) && confirm(`${wanted} har ingen PIN. Lage en PIN nå? (Avbryt = fortsett som admin uten PIN)`)) {
			if (await askPin(wanted)) await refreshConfig();
		}
		return;
	}
	if (wanted && (await askPin(wanted))) {
		await refreshConfig();
		return;
	}
	renderUser(); // avbrutt eller feil: tilbake til forrige navn
});

$('#reset-pin').addEventListener('click', async () => {
	if (!me) return alert('Velg et navn først.');
	if (!confirm(`Nullstille PIN for ${me}? Personen må lage en ny PIN og blir logget ut av navnet.`)) return;
	try {
		const name = me;
		await api('/api/admin/reset-pin', { method: 'POST', body: JSON.stringify({ username: name }) });
		me = ''; // velg navnet på nytt for å lage ny PIN
		await refreshConfig();
		alert(`PIN for ${name} er nullstilt. Velg navnet i listen på nytt for å lage en ny PIN (6 siffer).`);
	} catch (err) {
		alert(err.message);
	}
});

/* ---------- Oppstart ---------- */
async function start() {
	try {
		await refreshConfig();
	} catch {
		return; // showLogin() er allerede kalt ved 401
	}
	$('#login').classList.add('hidden');
	$('#app').classList.remove('hidden');
	await loadOwners().catch(() => {});
	setTab('search');
}

// Bibliotekene som finnes. Valget huskes i nettleseren; ellers ditt eget hvis det har filmer, ellers det største.
async function loadOwners() {
	const { owners } = await api('/api/library/owners');
	libOwners = owners;
	let saved = libOwner; // et valg som alt er gjort i økta, beholdes
	if (!saved) {
		try {
			saved = localStorage.getItem(LIB_OWNER_KEY) || '';
		} catch {}
	}
	const has = (n) => libOwners.some((o) => o.owner === n);
	if (!saved || !(has(saved) || saved === myLibrary)) saved = myLibrary && has(myLibrary) ? myLibrary : libOwners[0]?.owner || myLibrary || '';
	libOwner = saved;
	renderOwners();
}

const genitive = (n) => (/[sxz]$/i.test(n) ? `${n}'` : `${n}s`);

function renderOwners() {
	const list = [...libOwners];
	if (myLibrary && !list.some((o) => o.owner === myLibrary)) list.push({ owner: myLibrary, n: 0 });
	list.sort((a, b) => (b.owner === myLibrary) - (a.owner === myLibrary)); // ditt eget øverst
	$('#lib-owner').innerHTML = list
		.map((o) => `<option value="${esc(o.owner)}" ${o.owner === libOwner ? 'selected' : ''}>${o.owner === myLibrary ? `Mitt bibliotek (${esc(o.owner)})` : `${esc(genitive(o.owner))} bibliotek`} · ${o.n.toLocaleString('nb-NO')}</option>`)
		.join('');
}

$('#lib-owner').addEventListener('change', (e) => {
	libOwner = e.target.value;
	try {
		localStorage.setItem(LIB_OWNER_KEY, libOwner);
	} catch {}
	lib.facets = null;
	lib.review = false;
	loadLibrary(true);
});

/* ---------- Bibliotek (CLZ) ---------- */
const FORMAT_FILTERS = ['4K UHD', 'Blu-ray', 'DVD', 'Digital'];
const lib = { view: 'grid', kind: 'physical', q: '', format: '', review: false, tv: false, sort: 'title', decade: 0, director: '', genre: '', rating: '', person: null, facets: null, lastKey: null, offset: 0, total: 0, timer: null };
const firstDirector = (d) => String(d ?? '').split('|')[0].trim();

const fmtLabel = (f) => (f === 'Digital' ? 'Fil' : f);

// 📀-merket viser alle bibliotekene som har filmen (punkt 151). Serveren sender formatene med eieren foran:
// «Hallgeir:Blu-ray|Roy:DVD». Formater uten eier (radene i Bibliotek) hører til biblioteket som vises.
const ownerIni = (o) => initials[o] || String(o).split(/\s+/).map((w) => w[0] || '').join('').toUpperCase();
const ownedTag = (owner, formats) => String(formats ?? '').split('|').filter(Boolean).map((f) => `${owner}:${f}`).join('|');
function byOwner(formats) {
	const m = new Map();
	for (const raw of String(formats ?? '').split('|')) {
		const t = raw.trim();
		if (!t) continue;
		const i = t.indexOf(':');
		const owner = i > 0 ? t.slice(0, i) : '';
		const f = i > 0 ? t.slice(i + 1) : t;
		if (!m.has(owner)) m.set(owner, new Set());
		m.get(owner).add(f);
	}
	// Ditt eget bibliotek først, så de andre i fast rekkefølge
	return [...m.entries()].sort((a, b) => (b[0] === myLibrary) - (a[0] === myLibrary) || a[0].localeCompare(b[0], 'nb')).map(([owner, set]) => ({ owner, formats: [...set] }));
}
// Bytt ut ditt eget biblioteks del av en merket formatliste (etter legg til / fjern i filmvinduet)
const retagOwn = (formats, own) =>
	[...String(formats ?? '').split('|').filter((t) => t && !t.startsWith(`${myLibrary}:`)), ...String(own ?? '').split('|').filter(Boolean).map((f) => `${myLibrary}:${f}`)].join('|') || null;

// Antall filmer per bibliotek, f.eks. «📀 HO 19 · RR 2» (personkort og personside, punkt 165). by: { eier: antall }
const ownersFirst = (a, b) => (b === myLibrary) - (a === myLibrary) || a.localeCompare(b, 'nb');
function ownerCounts(by) {
	const list = Object.entries(by || {}).filter(([, n]) => n > 0).sort((a, b) => ownersFirst(a[0], b[0]));
	if (!list.length) return '';
	// Hardt mellomrom (&nbsp;) holder «📀 HO 19» samlet på smal skjerm; brytes bare mellom bibliotekene
	return `${ik('disc-3')}&nbsp;${list.map(([o, n]) => `<span title="${esc(genitive(o))} bibliotek" class="${o === myLibrary ? 'font-semibold text-amber-300' : ''}">${esc(ownerIni(o))}&nbsp;${n}</span>`).join(' · ')}`;
}
// Filmer per eier ut fra merkede formater (library_formats «Hallgeir:Blu-ray|Roy:DVD»)
function filmsByOwner(films) {
	const by = {};
	for (const f of films) for (const g of byOwner(f.library_formats)) if (g.owner) (by[g.owner] ??= []).push(f);
	return by;
}

function libBadge(formats) {
	const groups = byOwner(formats);
	if (!groups.length) return '';
	const order = (f) => FORMAT_FILTERS.indexOf(f);
	const pills = groups.map(({ owner, formats: fs }) => {
		const mine = !owner || owner === myLibrary;
		const cls = mine ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-emerald-900/60 text-emerald-300';
		const list = fs.sort((a, b) => order(a) - order(b)).map(fmtLabel).map(esc).join(' · ');
		const who = owner ? `${esc(ownerIni(owner))} ` : '';
		return `<span title="${owner ? `${esc(genitive(owner))} bibliotek` : 'Biblioteket'}" class="lib-pill${mine ? ' lib-pill-mine' : ''} inline-block rounded-full ${cls} text-xs px-2 py-1">${ik('disc-3')} ${who}${list}</span>`;
	});
	return `<div class="mt-2 flex flex-wrap gap-1">${pills.join('')}</div>`;
}

/* ---------- Filmrad i listevisning (som CLZ Movies) ---------- */
// Plakaten over hele radhøyden, stor tittel, år og snittkarakter øverst til høyre,
// format og spilletid nederst til venstre, dato nederst til høyre.
const FMT_SHORT = { 'Blu-ray': 'Blu-ray', '4K UHD': '4K', DVD: 'DVD', Digital: 'Fil' };
// Formatbrikker i radene: initialene til eieren først (eget bibliotek i aksentfarge), så formatene
const fmtChips = (formats) =>
	byOwner(formats)
		.map(({ owner, formats: fs }) => {
			const mine = owner === myLibrary;
			const who = owner
				? `<span title="${esc(genitive(owner))} bibliotek" class="owner-chip${mine ? ' owner-chip-mine' : ''} rounded px-1.5 py-0.5 text-[11px] font-bold leading-none ${mine ? 'bg-amber-400 text-slate-900' : 'bg-emerald-800 text-emerald-100'}">${esc(ownerIni(owner))}</span>`
				: '';
			const chips = fs
				.map((f) => `<span class="fmt-chip rounded bg-slate-600 px-1.5 py-0.5 text-[11px] font-bold leading-none text-slate-100">${esc(FMT_SHORT[f] ?? f)}</span>`)
				.join('<span class="text-slate-500">/</span>');
			return `<span class="inline-flex items-center gap-1">${who}${chips}</span>`;
		})
		.join('');
const ratingBadge = (v, title = 'Snittkarakter fra oss') => (v ? `<span title="${title}" class="rating-badge rounded bg-amber-400 px-1.5 py-0.5 text-sm font-bold leading-none text-slate-900">${esc(v)}</span>` : '');
const fmtAddedDate = (v) => {
	const d = new Date(v);
	return Number.isNaN(d.getTime()) ? String(v ?? '') : d.toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' });
};
// Regissør(er) rett under tittelen. Navnene kan trykkes og åpner regissørsiden (filmene hans/hennes etter år).
// Personer kan trykkes og åpner personsiden (filmene etter år) for rollen: regi, skuespill, foto eller manus
const ROLE_LABEL = { director: 'regissør', actor: 'skuespiller', photo: 'foto', writer: 'manus', all: 'alle bidrag' };
const ROLE_ICON = { director: ik('clapperboard'), actor: ik('drama'), photo: ik('camera'), writer: ik('pen-line'), all: ik('film') };
// Rollemerker på personsiden for «alle roller», i fast rekkefølge
const ROLE_ORDER = ['director', 'actor', 'writer', 'photo'];
const ROLE_SHORT = { director: 'Regi', actor: 'Skuespiller', writer: 'Manus', photo: 'Foto' };
function roleBadges(f) {
	return ROLE_ORDER.filter((r) => (f.roles || []).includes(r))
		.map((r) => {
			const text = r === 'actor' && f.character ? `som ${f.character}` : r === 'writer' && f.jobs ? `Manus (${f.jobs})` : ROLE_SHORT[r];
			return `<span class="mr-1 mt-1 inline-block rounded-full bg-slate-700 px-2 py-0.5 text-xs text-slate-200">${ROLE_ICON[r]} ${esc(text)}</span>`;
		})
		.join('');
}
const personSpan = (n, role = 'director') =>
	`<span data-director="${esc(n)}"${role !== 'director' ? ` data-role="${role}"` : ''} class="cursor-pointer hover:text-amber-300 hover:underline">${esc(n)}</span>`;
const dirSpan = (n) => personSpan(n, 'director');
const dirNames = (d) => {
	const names = String(d ?? '').split('|').map((n) => n.trim()).filter(Boolean);
	if (!names.length) return '';
	return `<div class="dir-names mt-0.5 text-sm leading-tight text-slate-400">${names.map(dirSpan).join(', ')}</div>`;
};
const ROW_CLS = 'relative flex items-stretch bg-slate-800 border-b border-slate-700 last:border-b-0';
const ROW_CLS_FLAT = 'relative flex items-stretch bg-slate-800';

// o: { attr, cls, poster, title, directors («A|B»), dirLinks, year, tv, rating, ratingTitle, formats, runtime, right, lead, trail, notes, dim }
function filmRow(o) {
	const left = [fmtChips(o.formats), o.runtime ? `<span>${esc(o.runtime)} min</span>` : ''].filter(Boolean).join('');
	return `<div class="${o.flat ? ROW_CLS_FLAT : ROW_CLS}${o.dim ? ' opacity-70' : ''}">
		${o.lead ?? ''}
		<button ${o.attr} class="${o.cls ?? ''} flex min-w-0 flex-1 items-stretch text-left hover:bg-slate-700/60">
			<div class="relative min-h-[7.5rem] w-20 shrink-0 overflow-hidden bg-slate-700"><div class="absolute inset-0">${posterTag(o.poster, o.title, 'w154')}</div></div>
			<div class="flex min-w-0 flex-1 flex-col justify-between gap-1 px-3 py-2">
				<div class="flex items-start justify-between gap-2">
					<div class="min-w-0">
						<div class="break-words text-base font-bold leading-tight">${esc(o.title)}</div>
						${dirNames(o.directors)}
						${genreLine(o.genres)}
					</div>
					<div class="flex shrink-0 items-center gap-1.5 text-sm text-slate-300">${esc(o.year ?? '')}${o.tv ? ' · TV' : ''} ${ratingBadge(o.rating, o.ratingTitle)}</div>
				</div>
				${o.notes ?? ''}
				<div class="flex items-end justify-between gap-2 text-xs text-slate-400">
					<div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">${left}</div>
					<div class="shrink-0 text-right">${o.right ?? ''}</div>
				</div>
			</div>
		</button>
		${o.trail ?? ''}
	</div>`;
}

/* ---------- Nedtrekk over listene: sjanger, regissør og karakter (punkt 180) ---------- */
// Sjangrene lagres med engelske navn (CLZ og TMDB); her vises de på norsk. Ukjente navn vises som de er.
const GENRE_NO = {
	Action: 'Action', Adventure: 'Eventyr', Animation: 'Animasjon', Anime: 'Anime', Biography: 'Biografi', Children: 'Barn', Kids: 'Barn',
	Comedy: 'Komedie', Concert: 'Konsert', Crime: 'Krim', Documentary: 'Dokumentar', Drama: 'Drama', Family: 'Familie', Fantasy: 'Fantasy',
	'Film Noir': 'Film noir', Foreign: 'Utenlandsk', History: 'Historie', Horror: 'Skrekk', 'Martial Arts': 'Kampsport', Music: 'Musikk',
	Musical: 'Musikal', Mystery: 'Mysterium', News: 'Nyheter', Politics: 'Politikk', Reality: 'Reality', Religious: 'Religion', Romance: 'Romantikk',
	'Science Fiction': 'Science fiction', Silent: 'Stumfilm', Soap: 'Såpe', 'Special Interest': 'Spesialinteresse', Sports: 'Sport',
	Suspense: 'Spenning', Talk: 'Talkshow', Thriller: 'Thriller', 'TV Movie': 'TV-film', Tv: 'TV', War: 'Krig', Western: 'Western',
};
const genreName = (g) => GENRE_NO[g] || g;
// Sjangrene på norsk til visning på filmene, f.eks. «Western · Drama» (de tre første)
const genreText = (g, max = 3) => splitNames(g).slice(0, max).map(genreName).join(' · ');
const genreLine = (g) => (genreText(g) ? `<div class="truncate text-xs text-slate-400">${esc(genreText(g))}</div>` : '');
const splitNames = (s) => [...new Set(String(s ?? '').split('|').map((x) => x.trim()).filter(Boolean))];
// Karakter: grupper og enkeltkarakterer som «fra-til» (til er ikke med), så halve karakterer (7,5) havner riktig
const RATING_GROUPS = [['10-11', '10'], ['9-10', '9'], ['7-9', '7–8'], ['4-7', '4–6'], ['1-4', '1–3']];
const RATING_SINGLE = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => [`${n}-${n + 1}`, String(n)]);
function ratingFits(v, rating) {
	if (!v) return true;
	if (v === 'none') return !rating;
	const [lo, hi] = v.split('-').map(Number);
	return rating >= lo && rating < hi;
}
const facetState = {}; // nøkkel ('seen', 'want', 'list') -> { genre, dir, rating }
const facetsOf = (key) => (facetState[key] ??= { genre: '', dir: '', rating: '' });
const facetsActive = (key) => Object.values(facetsOf(key)).some(Boolean);
function facetFits(r, f, ratingOf, skip = '') {
	return (
		(skip === 'genre' || !f.genre || splitNames(r.genres).includes(f.genre)) &&
		(skip === 'dir' || !f.dir || splitNames(r.director).includes(f.dir)) &&
		(skip === 'rating' || ratingFits(f.rating, ratingOf(r)))
	);
}
// Nedtrekkene som HTML. genres/directors: [{ name, n }]; ratingCount(v) gir antall eller null (Bibliotek teller ikke karakterer).
function facetSelectsHtml(f, genres, directors, ratingCount = () => null, ratingLabel = 'Alle karakterer') {
	const sel = 'min-w-0 w-full rounded-lg bg-slate-800 border border-slate-700 px-2 py-2 text-sm';
	const opt = (v, label, n, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(label)}${n != null ? ` (${n})` : ''}</option>`;
	const keep = (list, v) => (v && !list.some((x) => x.name === v) ? [...list, { name: v, n: 0 }] : list); // valgt verdi vises selv om den gir 0
	const g = keep(genres, f.genre).map((x) => ({ ...x, label: genreName(x.name) })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, 'nb'));
	const d = keep(directors, f.dir);
	const r = (list) => list.map(([v, label]) => opt(v, label, ratingCount(v), f.rating === v)).join('');
	return `<select data-facet="genre" class="${sel}" title="Sjanger">${opt('', 'Alle sjangre', null, !f.genre)}${g.map((x) => opt(x.name, x.label, x.n, f.genre === x.name)).join('')}</select>
		<select data-facet="dir" class="${sel}" title="Regissør (antall filmer)">${opt('', 'Alle regissører', null, !f.dir)}${d.map((x) => opt(x.name, x.name, x.n, f.dir === x.name)).join('')}</select>
		<select data-facet="rating" class="${sel}" title="Karakter">${opt('', ratingLabel, null, !f.rating)}<optgroup label="Grupper">${r(RATING_GROUPS)}</optgroup><optgroup label="Enkeltkarakter">${r(RATING_SINGLE)}</optgroup>${opt('none', 'Uten karakter', ratingCount('none'), f.rating === 'none')}</select>`;
}
// Tegner nedtrekkene for en liste i nettleseren (Sett, Vil se, egne lister) og gir radene som passer.
// Antallene i hvert nedtrekk regnes ut fra de andre to valgene, så de alltid stemmer med det man får.
function renderFacets(el, key, rows, ratingOf, ratingLabel) {
	const f = facetsOf(key);
	const count = (skip, namesOf) => {
		const m = new Map();
		for (const r of rows) if (facetFits(r, f, ratingOf, skip)) for (const n of namesOf(r)) m.set(n, (m.get(n) ?? 0) + 1);
		return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'nb')).map(([name, n]) => ({ name, n }));
	};
	const forRating = rows.filter((r) => facetFits(r, f, ratingOf, 'rating'));
	const ratingCount = (v) => forRating.filter((r) => ratingFits(v, ratingOf(r))).length;
	el.innerHTML = rows.length ? facetSelectsHtml(f, count('genre', (r) => splitNames(r.genres)), count('dir', (r) => splitNames(r.director)), ratingCount, ratingLabel) : '';
	return rows.filter((r) => facetFits(r, f, ratingOf));
}
// Endring i et nedtrekk: lagres i facetState[key] og listen tegnes på nytt
function bindFacets(el, key, onChange) {
	el.addEventListener('change', (e) => {
		const s = e.target.closest('[data-facet]');
		if (!s) return;
		facetsOf(key)[s.dataset.facet] = s.value;
		onChange();
	});
}

function renderKinds() {
	const kinds = [['physical', `${ik('disc-3')} Fysisk bibliotek`], ['files', `${ik('hard-drive')} Filsamling`], ['', 'Alle']];
	$('#lib-kinds').innerHTML = kinds
		.map(([k, label]) => `<button data-k="${k}" class="flex-1 rounded-lg py-2 text-sm ${lib.kind === k ? 'bg-emerald-600 text-white font-semibold' : 'bg-slate-800 text-slate-300'}">${label}</button>`)
		.join('');
}

function renderFormatChips() {
	const chip = (f, label, on) =>
		`<button data-f="${esc(f)}" class="rounded-full px-3 py-1 text-xs ${on ? 'bg-amber-400 text-slate-900' : 'bg-slate-800 text-slate-300'}">${label}</button>`;
	const formats = lib.kind === 'files' ? [] : lib.kind === 'physical' ? FORMAT_FILTERS.filter((f) => f !== 'Digital') : FORMAT_FILTERS;
	$('#lib-formats').innerHTML =
		[...(formats.length ? [''] : []), ...formats].map((f) => chip(f, f ? fmtLabel(f) : 'Alle', !lib.review && !lib.tv && lib.format === f)).join('') +
		chip('__tv', `${ik('tv')} TV`, lib.tv) + // TV-serier og titler som har fått TV-treff (media_type = 'tv')
		(canFixLib() ? chip('__review', `${ik('triangle-alert')} Å sjekke`, lib.review) : '');
}

function loadLibView() {
	try {
		lib.view = localStorage.getItem('filmtips_lib_view') === 'list' ? 'list' : 'grid';
	} catch {}
}

function applyLibView() {
	const list = lib.view === 'list';
	const cls = list ? 'flex flex-col mt-3 rounded-xl overflow-hidden border border-slate-700' : 'grid grid-cols-2 sm:grid-cols-3 gap-3 mt-3';
	$('#lib-list').className = cls;
	$('#results').className = cls;
	$('#list-items').className = list ? 'mt-2 rounded-xl overflow-hidden border border-slate-700' : 'mt-2 grid grid-cols-2 sm:grid-cols-3 gap-3';
	for (const id of ['#seen-list', '#want-list']) $(id).className = list ? 'mt-3 empty:hidden rounded-xl overflow-hidden border border-slate-700' : 'mt-3 grid grid-cols-2 sm:grid-cols-3 gap-3';
	for (const id of ['#lib-view', '#search-view', '#list-view', '#seen-view', '#want-view', '#lists-overview-view']) {
		$(id).innerHTML = ik(list ? 'layout-grid' : 'list');
		$(id).title = list ? 'Vis som bildegalleri' : 'Vis som liste';
	}
}

function toggleView() {
	lib.view = lib.view === 'list' ? 'grid' : 'list';
	try {
		localStorage.setItem('filmtips_lib_view', lib.view);
	} catch {}
	applyLibView();
	// En åpen liste tegnes på nytt i valgt visning
	if (!$('#list-detail').classList.contains('hidden')) {
		if (combinedKey) openCombined(combinedKey);
		else if (listId) openList(listId);
	}
	if (!$('#tab-seen').classList.contains('hidden')) renderSeen();
	if (!$('#tab-want').classList.contains('hidden')) renderWant();
	if (!$('#lists-view').classList.contains('hidden')) renderLists();
}
for (const id of ['#list-view', '#seen-view', '#want-view', '#lists-overview-view']) $(id).addEventListener('click', toggleView);

function renderDecades() {
	const sel = $('#lib-decades');
	sel.classList.toggle('hidden', !lib.facets);
	renderLibFacets();
	if (!lib.facets) return;
	sel.innerHTML =
		`<option value="0">Alle tiår</option>` +
		lib.facets.decades.map((f) => `<option value="${f.decade}">${f.decade}-tallet</option>`).join('');
	sel.value = String(lib.decade);
}

// Sjanger, regissør (med antall filmer i biblioteket) og karakter (snittet vårt) over Bibliotek (punkt 180). Filtreres på serveren.
function renderLibFacets() {
	const el = $('#lib-facets');
	if (!lib.facets) return void (el.innerHTML = '');
	el.innerHTML = facetSelectsHtml({ genre: lib.genre, dir: lib.person ? '' : lib.director, rating: lib.rating }, lib.facets.genres ?? [], lib.facets.directors ?? [], undefined, 'Alle karakterer (snitt)');
}
function renderDirChip() {
	const label = lib.person ? `${(ROLE_LABEL[lib.person.role] || '').replace(/^./, (ch) => ch.toUpperCase())}: ${lib.person.name}` : lib.director ? `Regissør: ${lib.director}` : '';
	$('#lib-dir').innerHTML = label ? `<button id="lib-dir-clear" class="rounded-full bg-amber-400 text-slate-900 text-xs px-3 py-1">${esc(label)} ✕</button>` : '';
	// Personkortene fra søket skjules mens en person er valgt, og kommer tilbake når filteret fjernes (✕)
	$('#lib-people').classList.toggle('hidden', !!label);
}

function groupHeading(m) {
	let key = null;
	const byYear = lib.sort === 'year_desc' || lib.sort === 'year_asc';
	// Plakatvisning sortert på år: ingen årsoverskrifter (med én film per år ble det én plakat per rad);
	// årstallet står i stedet som merke på hver plakat (se libItemHtml)
	if (byYear && lib.view !== 'list') return '';
	if (byYear) key = m.year ? String(m.year) : 'Ukjent år';
	else if (lib.sort === 'director') key = firstDirector(m.director) || 'Ukjent regissør';
	if (key === null || key === lib.lastKey) return '';
	lib.lastKey = key;
	return lib.view === 'list'
		? `<h3 class="bg-slate-900 px-3 py-1 text-sm font-semibold text-amber-300">${esc(key)}</h3>`
		: `<h3 class="col-span-full text-sm font-semibold text-amber-300 mt-3 first:mt-0">${esc(key)}</h3>`;
}

// Rutenett (kort med plakat): tittel med karaktermerket til høyre, og spilletid i linjen under
const gridTitle = (title, rating) =>
	`<div class="flex items-start justify-between gap-2"><div class="min-w-0 text-sm font-medium leading-tight">${esc(title)}</div>${ratingBadge(rating)}</div>`;
const withRuntime = (meta, runtime) => (runtime ? `${meta}${meta ? ' · ' : ''}${esc(runtime)} min` : meta);

function libItemHtml(m) {
	const shown = m.tmdb_title || m.title; // engelsk tittel fra TMDB når filmen er matchet
	const list = lib.view === 'list';
	// Film koblet til en TV-episode (f.eks. Small Axe): åpnes i et eget, enklere filmvindu
	const movieAttr = m.tmdb_id
		? `data-movie='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, title: shown, year: m.year || null, poster_path: m.poster_path }))}'`
		: m.episode
			? `data-episode='${esc(JSON.stringify({ id: m.id, episode: m.episode, title: m.title, year: m.year || null, poster_path: m.poster_path, director: m.director, formats: m.formats, runtime: m.runtime }))}'`
			: 'disabled';
	const hover = m.tmdb_id || m.episode ? 'hover:ring-2 hover:ring-amber-400' : 'opacity-70';
	const dirTag = m.director
		? `<span data-director="${esc(firstDirector(m.director))}" class="inline-block cursor-pointer text-xs text-slate-400 hover:text-amber-300 hover:underline">${esc(firstDirector(m.director))}</span>`
		: '';
	const notes = `${m.match === 'fuzzy' ? '<div class="text-xs text-amber-400">usikker match</div>' : ''}${m.tmdb_id ? '' : m.episode ? '<div class="text-xs text-slate-500">episode hos TMDB</div>' : m.collection ? '<div class="text-xs text-sky-400">Samling</div>' : '<div class="text-xs text-slate-500">ikke funnet i TMDB</div>'}`;
	const meta = [m.year || '', m.media_type === 'tv' ? 'TV' : '', m.runtime ? `${esc(m.runtime)} min` : '', esc(m.formats.split('|').map(fmtLabel).join(' · '))].filter(Boolean).join(' · ');
	const fix = canFixLib()
		? `<button data-fix='${esc(JSON.stringify({ id: m.id, title: m.title, shown: m.tmdb_title || m.title, year: m.year, director: m.director, poster_path: m.poster_path }))}' class="fix-btn absolute ${list ? 'top-1/2 -translate-y-1/2 right-2' : 'top-2 right-2'} rounded bg-slate-900/90 text-xs px-2 py-1 hover:bg-amber-400 hover:text-slate-900">Rett</button>`
		: '';
	if (list) {
		return filmRow({
			attr: movieAttr,
			cls: 'lib-item',
			poster: m.poster_path,
			title: shown,
			year: m.year,
			tv: m.media_type === 'tv',
			rating: m.avg_rating,
			formats: m.formats,
			runtime: m.runtime,
					genres: m.genres,
			right: m.added_date ? `Lagt til: ${esc(fmtAddedDate(m.added_date))}` : '',
			directors: m.director,
			notes,
			trail: canFixLib() ? `<div class="flex items-center pr-2">${fix.replace('absolute top-1/2 -translate-y-1/2 right-2', 'relative')}</div>` : '',
			dim: !m.tmdb_id && !m.episode,
		});
	}
	// Årstallsmerke nederst til venstre på plakaten når biblioteket er sortert på år
	const yearTag =
		(lib.sort === 'year_desc' || lib.sort === 'year_asc') && m.year
			? `<span class="absolute bottom-1 left-1 rounded bg-slate-900/90 px-1.5 py-0.5 text-xs font-semibold text-amber-300">${esc(m.year)}</span>`
			: '';
	return `
			<div class="relative">
			<button ${movieAttr}
				class="lib-item flex h-full w-full flex-col justify-start text-left bg-slate-800 plakatkort overflow-hidden ${hover}">
				<div class="relative aspect-[2/3] bg-slate-700">${posterTag(m.poster_path, shown)}${yearTag}</div>
				<div class="p-2">
					${gridTitle(shown, m.avg_rating)}
					<div class="text-xs text-slate-400">${meta}</div>
					${dirTag}${genreLine(m.genres)}${notes}
				</div>
			</button>
			${fix}
			</div>`;
}

let libLoadSeq = 0; // bare det siste kallet får skrive til listen (to samtidige innlastinger ga dobbel liste)
async function loadLibrary(reset) {
	const seq = ++libLoadSeq;
	$('#lib-add').classList.toggle('hidden', !canEditLib());
	$('#lib-tools').classList.toggle('hidden', !canEditLib()); // kryssjekk og fyll inn gjelder ditt eget bibliotek
	if (reset) loadOwners().catch(() => {}); // oppdaterer antallene i menyen
	if (reset) {
		lib.offset = 0;
		lib.lastKey = null;
		$('#lib-list').innerHTML = '';
		renderKinds();
		renderFormatChips();
		renderDirChip();
		if (!lib.facets) {
			api('/api/library/facets?kind=' + lib.kind)
				.then((f) => {
					lib.facets = f; // { decades, genres, directors }
					renderDecades();
				})
				.catch(() => {});
		}
		renderDecades();
	}
	$('#lib-status').textContent = 'Henter…';
	try {
		const params = new URLSearchParams({ limit: '60', offset: String(lib.offset) });
		if (lib.q) params.set('q', lib.q);
		if (lib.kind) params.set('kind', lib.kind);
		if (lib.format) params.set('format', lib.format);
		if (lib.review && canFixLib()) params.set('review', '1');
		if (lib.tv) params.set('media_type', 'tv');
		if (lib.sort !== 'title') params.set('sort', lib.sort);
		if (lib.decade) params.set('decade', String(lib.decade));
		if (lib.director) params.set('director', lib.director);
		if (lib.genre) params.set('genre', lib.genre);
		if (lib.rating) params.set('rating', lib.rating);
		if (lib.person) {
			params.set('person', String(lib.person.id));
			params.set('role', lib.person.role);
			params.set('ids', lib.person.ids.join(','));
			if (lib.person.dirname) params.set('dirname', lib.person.dirname);
		}
		const { results, total } = await api('/api/library?' + params);
		if (seq !== libLoadSeq) return; // et nyere kall har overtatt
		if (total != null) lib.total = total; // serveren teller bare på første side
		lib.offset += results.length;
		$('#lib-status').textContent = lib.total
			? `${lib.total} filmer`
			: lib.q || lib.person || lib.director || lib.genre || lib.rating || lib.format || lib.decade || lib.review || lib.tv
				? 'Ingen filmer passer søket og filtrene.'
				: canEditLib()
					? 'Ingen filmer i biblioteket ditt ennå. Legg til med «Legg til film» over, eller importer fra CLZ eller Plex under «Importer ▾» nederst. Andres biblioteker kan velges i menyen.'
					: 'Ingen filmer i biblioteket ennå.';
		$('#lib-list').insertAdjacentHTML(
			'beforeend',
			results
				.map((m) => groupHeading(m) + libItemHtml(m))
				.join(''),
		);
		$('#lib-more').classList.toggle('hidden', lib.offset >= lib.total);
	} catch (err) {
		if (seq === libLoadSeq) $('#lib-status').textContent = err.message;
	}
}

let libPeopleSeq = 0;
// Tøm søkefeltet i Bibliotek (når et person- eller regissørfilter velges, skal det ikke kombineres med gammel søketekst)
function clearLibQuery() {
	clearTimeout(lib.timer);
	lib.q = '';
	$('#lib-q').value = '';
	++libPeopleSeq;
	renderSearchPeople([], '#lib-people');
}
$('#lib-q').addEventListener('input', (e) => {
	clearTimeout(lib.timer);
	lib.timer = setTimeout(() => {
		lib.q = e.target.value.trim();
		// Nytt søk fjerner person- og regissørfilteret (ellers må søket også passe personen, f.eks. «Lover» + Kore-eda = ingen treff).
		// Format, type og tiår blir stående.
		if (lib.q && (lib.person || lib.director)) {
			lib.person = null;
			lib.director = '';
		}
		loadLibrary(true);
		// Personer med navnet (regissør, skuespiller, foto, manus) øverst, som i Søk
		const seq = ++libPeopleSeq;
		if (lib.q.length < 3) return renderSearchPeople([], '#lib-people');
		api('/api/search/people?q=' + encodeURIComponent(lib.q))
			.then(({ results }) => seq === libPeopleSeq && renderSearchPeople(results, '#lib-people'))
			.catch(() => {});
	}, 300);
});
$('#lib-kinds').addEventListener('click', (e) => {
	const b = e.target.closest('button');
	if (!b) return;
	lib.kind = b.dataset.k;
	lib.format = '';
	lib.review = false;
	lib.tv = false;
	lib.decade = 0;
	lib.facets = null;
	loadLibrary(true);
});
$('#lib-formats').addEventListener('click', (e) => {
	const b = e.target.closest('button');
	if (!b) return;
	lib.review = b.dataset.f === '__review';
	lib.tv = b.dataset.f === '__tv';
	lib.format = lib.review || lib.tv ? '' : b.dataset.f;
	loadLibrary(true);
});
$('#lib-more').addEventListener('click', () => loadLibrary(false));
$('#lib-view').addEventListener('click', () => {
	toggleView();
	loadLibrary(true);
});
$('#search-view').addEventListener('click', () => {
	toggleView();
	renderSearchResults();
});
loadLibView();
applyLibView();
$('#lib-sort').addEventListener('change', (e) => {
	lib.sort = e.target.value;
	loadLibrary(true);
});
$('#lib-decades').addEventListener('change', (e) => {
	lib.decade = Number(e.target.value);
	loadLibrary(true);
});
$('#lib-facets').addEventListener('change', (e) => {
	const s = e.target.closest('[data-facet]');
	if (!s) return;
	if (s.dataset.facet === 'genre') lib.genre = s.value;
	else if (s.dataset.facet === 'rating') lib.rating = s.value;
	else {
		lib.director = s.value;
		lib.person = null;
		if (s.value) clearLibQuery();
	}
	loadLibrary(true);
});
$('#lib-dir').addEventListener('click', (e) => {
	if (!e.target.closest('#lib-dir-clear')) return;
	lib.director = '';
	lib.person = null;
	loadLibrary(true);
});
$('#lib-list').addEventListener('click', (e) => {
	const fix = e.target.closest('.fix-btn');
	if (fix) return openFix(JSON.parse(fix.dataset.fix));
	const dir = e.target.closest('[data-dir]');
	if (dir) {
		lib.director = dir.dataset.dir;
		lib.person = null;
		clearLibQuery();
		loadLibrary(true);
		return;
	}
	const ep = e.target.closest('.lib-item[data-episode]');
	if (ep) return openEpisode(JSON.parse(ep.dataset.episode));
	const b = e.target.closest('.lib-item[data-movie]');
	if (b) openMovie(JSON.parse(b.dataset.movie));
});

/* ---------- Legg til film med strekkode (admin) ---------- */
let scanner = null;
let addSel = null;
let addFormats = new Set();
let addTimer;

function loadScript(src) {
	return new Promise((resolve, reject) => {
		const el = document.createElement('script');
		el.src = src;
		el.onload = resolve;
		el.onerror = () => reject(new Error('Kunne ikke laste skanneren. Skriv inn strekkoden manuelt.'));
		document.head.appendChild(el);
	});
}

function addError(msg) {
	$('#add-error').textContent = msg || '';
	$('#add-error').classList.toggle('hidden', !msg);
}

async function stopScan() {
	if (scanner) {
		try {
			await scanner.stop();
			scanner.clear();
		} catch {}
		scanner = null;
	}
	$('#scan-box').classList.add('hidden');
}

async function startScan() {
	addError('');
	try {
		if (!window.Html5Qrcode) await loadScript('https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js');
		$('#scan-box').classList.remove('hidden');
		const F = window.Html5QrcodeSupportedFormats;
		scanner = new window.Html5Qrcode('scan-reader', { formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E], verbose: false });
		await scanner.start(
			{ facingMode: 'environment' },
			{ fps: 10, qrbox: { width: 280, height: 120 } },
			(text) => {
				if (!/^\d{8,14}$/.test(text)) return;
				stopScan();
				$('#add-code').value = text;
				lookupBarcode(text);
			},
			() => {},
		);
	} catch (err) {
		await stopScan();
		addError(err.message?.includes('Permission') ? 'Kameratilgang ble avslått. Skriv inn strekkoden manuelt.' : 'Kunne ikke starte kameraet: ' + (err.message || err));
	}
}

function resetAddPick() {
	addSel = null;
	addFormats = new Set();
	$('#add-pick').classList.add('hidden');
}

function renderAddResults(results) {
	$('#add-results').innerHTML = results
		.map(
			(m) => `
		<button data-add='${esc(JSON.stringify({ id: m.id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path }))}'
			class="add-pick w-full flex gap-3 text-left bg-slate-900 rounded-lg p-2 hover:ring-2 hover:ring-amber-400">
			<div class="w-12 shrink-0 self-start aspect-[2/3] bg-slate-700 overflow-hidden">${posterTag(m.poster_path, m.title, 'w92')}</div>
			<div class="min-w-0">
				<div class="text-sm font-medium">${esc(m.title)} <span class="text-slate-400">${esc(m.year ?? '')}${m.media_type === 'tv' ? ' · TV' : ''}</span></div>
				${m.original_title && m.original_title !== m.title ? `<div class="text-xs text-slate-500">${esc(m.original_title)}</div>` : ''}
				<div class="text-xs text-slate-400 line-clamp-2">${esc(m.overview ?? '')}</div>
			</div>
		</button>`,
		)
		.join('');
}

function renderAddFormats() {
	$('#add-formats').innerHTML = FORMAT_FILTERS.map(
		(f) =>
			`<button data-fmt="${esc(f)}" class="rounded-full px-3 py-2 text-sm ${addFormats.has(f) ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-900 border border-slate-700 text-slate-300'}">${f === 'Digital' ? `${ik('hard-drive')} Fil (digital)` : f}</button>`,
	).join('');
}

async function lookupBarcode(code) {
	code = String(code).replace(/\D/g, '');
	addError('');
	resetAddPick();
	$('#add-results').innerHTML = '';
	if (code.length < 8 || code.length > 14) return addError('Strekkoden må være 8–14 siffer.');
	$('#add-status').textContent = 'Slår opp…';
	try {
		const r = await api('/api/admin/barcode/' + code);
		if (r.own) {
			$('#add-status').textContent = `Allerede i biblioteket: ${r.own.title}${r.own.year ? ` (${r.own.year})` : ''} – ${r.own.formats.split('|').join(' · ')}. Søk på tittel for å legge til et annet format.`;
			return;
		}
		if (r.product_title) {
			$('#add-status').textContent = `Strekkoden gir: «${r.product_title}». Velg riktig film:`;
			$('#add-q').value = r.clean_title || '';
			renderAddResults(r.results);
			if (!r.results.length) $('#add-status').textContent += ' (ingen treff i TMDB, prøv å søke selv)';
		} else {
			$('#add-status').textContent = r.note || 'Ingen treff. Søk på tittel i stedet.';
			$('#add-q').focus();
		}
	} catch (err) {
		$('#add-status').textContent = '';
		addError(err.message);
	}
}

async function searchAdd() {
	const q = $('#add-q').value.trim();
	if (q.length < 2) return;
	$('#add-status').textContent = 'Søker…';
	try {
		const { results } = await api('/api/search?type=multi&q=' + encodeURIComponent(q));
		$('#add-status').textContent = results.length ? 'Velg riktig film:' : 'Ingen treff.';
		renderAddResults(results);
	} catch (err) {
		$('#add-status').textContent = '';
		addError(err.message);
	}
}

function openAdd() {
	addError('');
	$('#add-code').value = '';
	$('#add-q').value = '';
	$('#add-status').textContent = '';
	$('#add-results').innerHTML = '';
	resetAddPick();
	$('#add-modal').classList.remove('hidden');
}

async function closeAdd() {
	await stopScan();
	$('#add-modal').classList.add('hidden');
}

$('#lib-add').addEventListener('click', openAdd);
$('#add-close').addEventListener('click', closeAdd);
$('#add-modal').addEventListener('click', (e) => e.target.id === 'add-modal' && closeAdd());
$('#add-scan').addEventListener('click', startScan);
$('#scan-stop').addEventListener('click', stopScan);
$('#add-lookup').addEventListener('click', () => lookupBarcode($('#add-code').value));
$('#add-code').addEventListener('keydown', (e) => e.key === 'Enter' && lookupBarcode($('#add-code').value));
$('#add-q').addEventListener('input', () => {
	clearTimeout(addTimer);
	addTimer = setTimeout(searchAdd, 400);
});
$('#add-results').addEventListener('click', (e) => {
	const b = e.target.closest('.add-pick');
	if (!b) return;
	addSel = JSON.parse(b.dataset.add);
	addFormats = new Set(lib.kind === 'files' ? ['Digital'] : []); // forhåndsvalgt i filsamlingen
	$('#add-picked').textContent = `${addSel.title}${addSel.year ? ` (${addSel.year})` : ''}`;
	renderAddFormats();
	$('#add-pick').classList.remove('hidden');
	$('#add-pick').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
});
$('#add-formats').addEventListener('click', (e) => {
	const b = e.target.closest('button');
	if (!b) return;
	addFormats.has(b.dataset.fmt) ? addFormats.delete(b.dataset.fmt) : addFormats.add(b.dataset.fmt);
	renderAddFormats();
});
$('#add-save').addEventListener('click', async () => {
	if (!addSel) return;
	if (!addFormats.size) return addError('Velg minst ett format.');
	addError('');
	try {
		const r = await api('/api/admin/library/add', {
			method: 'POST',
			body: JSON.stringify({ tmdb_id: addSel.id, media_type: addSel.media_type, formats: [...addFormats], barcode: $('#add-code').value }),
		});
		$('#add-status').textContent = `✓ ${r.existed ? 'Oppdatert' : 'Lagt til'}: ${r.title}${r.year ? ` (${r.year})` : ''} – ${r.formats.split('|').join(' · ')}. Klar for neste film.`;
		$('#add-code').value = '';
		$('#add-q').value = '';
		$('#add-results').innerHTML = '';
		resetAddPick();
		if (!$('#tab-library').classList.contains('hidden')) loadLibrary(true);
	} catch (err) {
		addError(err.message);
	}
});

/* ---------- Rett match (admin) ---------- */
let fixTarget = null;
let fixTimer;

function closeFix() {
	$('#fix-modal').classList.add('hidden');
	fixTarget = null;
}

function openFix(item) {
	fixTarget = item;
	$('#fix-title').textContent = `CLZ: ${item.title}${item.year ? ` (${item.year})` : ''}`;
	$('#fix-q').value = item.title;
	$('#fix-id').value = '';
	$('#fix-error').classList.add('hidden');
	renderFixCover();
	$('#fix-info-title').value = item.shown || item.title || '';
	$('#fix-info-year').value = item.year || '';
	$('#fix-info-director').value = item.director || '';
	$('#fix-info-msg').textContent = '';
	$('#fix-modal').classList.remove('hidden');
	searchFix();
}

// Eget cover: vis nåværende plakat og om den er lastet opp her
function renderFixCover() {
	const pp = fixTarget?.poster_path;
	$('#fix-cover').innerHTML = posterTag(pp, '', 'w92');
	$('#fix-cover-remove').classList.toggle('hidden', !String(pp ?? '').startsWith('/api/cover/'));
}
// Gjør bildet lite i nettleseren (maks 342 px bredt, JPEG) før det sendes
function shrinkImage(file) {
	return new Promise((resolve, reject) => {
		const url = URL.createObjectURL(file);
		const img = new Image();
		img.onload = () => {
			const w = Math.min(342, img.naturalWidth);
			const h = Math.round((img.naturalHeight / img.naturalWidth) * w);
			const cv = document.createElement('canvas');
			cv.width = w;
			cv.height = h;
			cv.getContext('2d').drawImage(img, 0, 0, w, h);
			URL.revokeObjectURL(url);
			resolve(cv.toDataURL('image/jpeg', 0.82));
		};
		img.onerror = () => {
			URL.revokeObjectURL(url);
			reject(new Error('Kunne ikke lese bildet'));
		};
		img.src = url;
	});
}
$('#fix-info').addEventListener('submit', async (e) => {
	e.preventDefault();
	if (!fixTarget) return;
	const msg = $('#fix-info-msg');
	try {
		await api(`/api/admin/library/${fixTarget.id}/info`, {
			method: 'PATCH',
			body: JSON.stringify({ title: $('#fix-info-title').value, year: $('#fix-info-year').value, director: $('#fix-info-director').value }),
		});
		msg.className = 'text-xs text-emerald-300';
		msg.textContent = '✓ Lagret';
		loadLibrary(true);
	} catch (err) {
		msg.className = 'text-xs text-red-400';
		msg.textContent = err.message;
	}
});
$('#fix-cover-upload').addEventListener('click', () => $('#fix-cover-file').click());
$('#fix-cover-file').addEventListener('change', async (e) => {
	const file = e.target.files[0];
	e.target.value = '';
	if (!file || !fixTarget) return;
	try {
		const data = await shrinkImage(file);
		const r = await api(`/api/admin/library/${fixTarget.id}/cover`, { method: 'POST', body: JSON.stringify({ data }) });
		fixTarget.poster_path = r.poster_path;
		renderFixCover();
		loadLibrary(true);
	} catch (err) {
		$('#fix-error').textContent = err.message;
		$('#fix-error').classList.remove('hidden');
	}
});
$('#fix-cover-remove').addEventListener('click', async () => {
	if (!fixTarget || !confirm('Fjerne det opplastede coveret? Plakaten fra TMDB brukes igjen hvis tittelen har treff.')) return;
	try {
		const r = await api(`/api/admin/library/${fixTarget.id}/cover`, { method: 'DELETE' });
		fixTarget.poster_path = r.poster_path;
		renderFixCover();
		loadLibrary(true);
	} catch (err) {
		$('#fix-error').textContent = err.message;
		$('#fix-error').classList.remove('hidden');
	}
});

async function searchFix() {
	const q = $('#fix-q').value.trim();
	if (q.length < 2) {
		$('#fix-results').innerHTML = '';
		return;
	}
	$('#fix-results').innerHTML = '<p class="text-sm text-slate-400">Søker…</p>';
	try {
		const { results } = await api('/api/search?type=multi&q=' + encodeURIComponent(q));
		$('#fix-results').innerHTML = results.length
			? results
					.map(
						(m) => `
			<button data-pick="${m.id}" data-mt="${m.media_type}" class="fix-pick w-full flex gap-3 text-left bg-slate-900 rounded-lg p-2 hover:ring-2 hover:ring-amber-400">
				<div class="w-12 shrink-0 self-start aspect-[2/3] bg-slate-700 overflow-hidden">${posterTag(m.poster_path, m.title, 'w92')}</div>
				<div class="min-w-0">
					<div class="text-sm font-medium">${esc(m.title)} <span class="text-slate-400">${esc(m.year ?? '')}${m.media_type === 'tv' ? ' · TV' : ''}</span></div>
					${m.original_title && m.original_title !== m.title ? `<div class="text-xs text-slate-500">${esc(m.original_title)}</div>` : ''}
					<div class="text-xs text-slate-400 line-clamp-2">${esc(m.overview)}</div>
				</div>
			</button>`,
					)
					.join('')
			: '<p class="text-sm text-slate-400">Ingen treff. Prøv en annen tittel, eller lim inn TMDB-lenken.</p>';
	} catch (err) {
		$('#fix-results').innerHTML = `<p class="text-sm text-red-400">${esc(err.message)}</p>`;
	}
}

async function applyFix(tmdbId, mt = 'movie') {
	if (!fixTarget) return;
	try {
		await api(`/api/admin/library/${fixTarget.id}`, { method: 'PATCH', body: JSON.stringify({ tmdb_id: tmdbId, media_type: mt }) });
		closeFix();
		loadLibrary(true);
	} catch (err) {
		$('#fix-error').textContent = err.message;
		$('#fix-error').classList.remove('hidden');
	}
}

$('#fix-q').addEventListener('input', () => {
	clearTimeout(fixTimer);
	fixTimer = setTimeout(searchFix, 350);
});
$('#fix-results').addEventListener('click', (e) => {
	const b = e.target.closest('.fix-pick');
	if (b) applyFix(Number(b.dataset.pick), b.dataset.mt);
});
$('#fix-use-id').addEventListener('click', () => {
	const v = $('#fix-id').value.trim();
	if (/tt\d{6,10}/i.test(v)) {
		// IMDb-kode eller -lenke: søk den opp og velg fra listen
		$('#fix-q').value = v.match(/tt\d{6,10}/i)[0];
		$('#fix-id').value = '';
		return searchFix();
	}
	// Episodelenke (…/tv/90705-small-axe/season/1/episode/2): filmen kobles til episoden og blir stående som egen film
	if (/tv\/\d+[^/]*\/season\/\d+\/episode\/\d+/.test(v)) return linkEpisode(v);
	const m = v.match(/(movie|tv)\/(\d+)/) || v.match(/^()(\d+)$/);
	if (!m) {
		$('#fix-error').textContent = 'Fant ikke en TMDB-id. Lim inn en lenke som themoviedb.org/movie/123 eller themoviedb.org/tv/123, en IMDb-kode (tt1234567), eller bare tallet.';
		$('#fix-error').classList.remove('hidden');
		return;
	}
	applyFix(Number(m[2]), m[1] || 'movie');
});
async function linkEpisode(v) {
	if (!fixTarget) return;
	try {
		const r = await api(`/api/admin/library/${fixTarget.id}/episode`, { method: 'POST', body: JSON.stringify({ episode: v }) });
		alert(`Koblet til episoden «${r.name || r.episode}». ${r.people} medvirkende hentet.`);
		closeFix();
		loadLibrary(true);
	} catch (err) {
		$('#fix-error').textContent = err.message;
		$('#fix-error').classList.remove('hidden');
	}
}
$('#fix-clear').addEventListener('click', () => {
	if (confirm('Fjerne TMDB-matchen for denne filmen? Den vises da uten TMDB-plakat (eget cover beholdes).')) applyFix(null);
});
$('#fix-delete').addEventListener('click', async () => {
	if (!fixTarget || !confirm(`Slette «${fixTarget.title}» fra biblioteket? Det kan ikke angres (du kan legge den til igjen).`)) return;
	try {
		await api('/api/admin/library/remove', { method: 'POST', body: JSON.stringify({ id: fixTarget.id }) });
		closeFix();
		loadLibrary(true);
	} catch (err) {
		$('#fix-error').textContent = err.message;
		$('#fix-error').classList.remove('hidden');
	}
});
$('#fix-cancel').addEventListener('click', closeFix);
$('#fix-modal').addEventListener('click', (e) => e.target.id === 'fix-modal' && closeFix());

/* ---------- Lagre fil (også i hjemskjerm-appen på iPhone) ---------- */
// I appen lagt til på hjemskjermen åpner iOS en vanlig nedlasting i en forhåndsvisning uten
// lukkeknapp, og brukeren blir sittende fast. Der bruker vi delingsarket (navigator.share) i stedet.
const isStandalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
async function saveFile(blob, name) {
	const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
	if (isStandalone() && navigator.canShare?.({ files: [file] })) {
		try {
			await navigator.share({ files: [file] });
			return;
		} catch (err) {
			if (err.name === 'AbortError') return; // brukeren lukket delingsarket
			// Safari krever et ferskt trykk når hentingen tok tid: vis en knapp som deler ved trykk
			if (err.name === 'NotAllowedError') return shareButton(file);
		}
	}
	const a = document.createElement('a');
	a.href = URL.createObjectURL(blob);
	a.download = name;
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function shareButton(file) {
	document.getElementById('share-file')?.remove();
	const b = document.createElement('button');
	b.id = 'share-file';
	b.className = 'fixed bottom-5 left-4 right-4 z-50 rounded-full bg-amber-400 px-4 py-3 text-base font-semibold text-slate-900 shadow-lg';
	b.innerHTML = `${ik('share')} Lagre eller del ${esc(file.name)}`;
	b.addEventListener('click', () => {
		b.remove();
		navigator.share({ files: [file] }).catch(() => {});
	});
	document.body.append(b);
	setTimeout(() => b.remove(), 60000);
}

// «Last ned mitt bibliotek»: hentes med fetch slik at iPhone-appen kan bruke delingsarket
$('#lib-export').addEventListener('click', async (e) => {
	e.preventDefault();
	const a = e.currentTarget;
	const label = a.textContent;
	try {
		a.textContent = 'Henter …';
		const res = await fetch('/api/library/export');
		if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Noe gikk galt');
		const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] || 'filmtips-bibliotek.csv';
		await saveFile(await res.blob(), name);
	} catch (err) {
		alert(err.message);
	} finally {
		a.textContent = label;
	}
});

/* ---------- Sikkerhetskopi (admin) ---------- */
// Laster ned en fersk kopi (alle tabeller unntatt PIN-er) og viser de nattlige kopiene i skyen (R2)
$('#backup').addEventListener('click', async () => {
	const status = $('#import-status');
	try {
		status.textContent = 'Lager sikkerhetskopi…';
		const res = await fetch('/api/admin/backup');
		if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Noe gikk galt');
		const blob = await res.blob();
		await saveFile(blob, `filmtips-sikkerhetskopi-${new Date().toLocaleDateString('sv-SE')}.json`);
		status.textContent = '';
		const { results } = await api('/api/admin/backups').catch(() => ({ results: [] }));
		alert(
			`Sikkerhetskopien er lastet ned (${Math.round(blob.size / 1024)} kB). Legg den gjerne i Google Drive eller på PC-en.` +
				(results.length ? `\n\nNattlige kopier i skyen: ${results.length}, siste ${results[0].key.replace('natt/', '').replace('.json', '')}.` : '\n\nIngen nattlige kopier i skyen ennå (den første lages i natt).'),
		);
	} catch (err) {
		status.textContent = '';
		alert('Sikkerhetskopi feilet: ' + err.message);
	}
});

/* ---------- Gjenoppretting fra sikkerhetskopi (admin) ---------- */
const RESTORE_LABEL = {
	library: 'Bibliotek', covers: 'Egne cover', recommendations: 'Anbefalinger', rec_comments: 'Kommentarer (anbefalinger)', film_comments: 'Kommentarer (filmer)', ratings: 'Karakterer',
	seen_films: 'Sett', viewings: 'Visninger', film_lists: 'Lister', film_list_items: 'Filmer i lister', film_list_members: 'Samarbeid om lister',
	movie_nights: 'Filmkvelder', wishes: 'Ønsker (filmkveld)', wish_votes: 'Stemmer (filmkveld)', night_rsvps: 'Påmeldinger (filmkveld)', night_invites: 'Inviterte (filmkveld)', watchlist: 'Vil se',
	library_people: 'Medvirkende (bibliotek)',
};
let restoreData = null;
let restoreBusy = false;
function closeRestore() {
	if (restoreBusy) return;
	$('#restore-modal').classList.add('hidden');
	restoreData = null;
}
$('#restore').addEventListener('click', () => $('#restore-file').click());
$('#restore-file').addEventListener('change', async (e) => {
	const file = e.target.files[0];
	e.target.value = '';
	if (!file) return;
	try {
		const data = JSON.parse(await file.text());
		if (data?.app !== 'filmtips' || !data.tables) throw new Error('Dette er ikke en sikkerhetskopi fra Filmtips.');
		restoreData = data;
		const when = data.created ? new Date(data.created).toLocaleString('nb-NO') : 'ukjent tidspunkt';
		$('#restore-info').textContent = `${file.name} · tatt ${when}`;
		// Advarsel (punkt 165): gjenoppretting gjelder alle brukerne. Vis bibliotekene per eier i kopien og nå.
		await loadOwners().catch(() => {});
		const inCopy = {};
		for (const r of data.tables.library || []) inCopy[r.owner || 'Hallgeir'] = (inCopy[r.owner || 'Hallgeir'] || 0) + 1;
		const now = Object.fromEntries(libOwners.map((o) => [o.owner, o.n]));
		const fmtBy = (by) => Object.entries(by).sort((a, b) => ownersFirst(a[0], b[0])).map(([o, n]) => `${esc(ownerIni(o))} ${n.toLocaleString('nb-NO')}`).join(' · ') || 'ingen';
		$('#restore-tables').innerHTML =
			`<div class="mb-2 rounded-lg bg-red-900/40 p-2 text-sm text-red-200">${ik('triangle-alert')} Gjenoppretting legger tilbake tabellene for <b>alle brukerne</b>, ikke bare deg. Det andre har lagt inn etter at kopien ble tatt, forsvinner.<br>Bibliotek i kopien: ${fmtBy(inCopy)}<br>Bibliotek nå: ${fmtBy(now)}</div>` +
			Object.keys(RESTORE_LABEL)
				.filter((t) => Array.isArray(data.tables[t]))
				.map((t) => `<label class="flex items-center gap-2"><input type="checkbox" data-restore-table="${t}" /> ${esc(RESTORE_LABEL[t])} <span class="text-slate-400">(${data.tables[t].length} ${data.tables[t].length === 1 ? 'rad' : 'rader'})</span></label>`)
				.join('');
		$('#restore-confirm').value = '';
		$('#restore-status').textContent = '';
		$('#restore-go').disabled = true;
		$('#restore-modal').classList.remove('hidden');
	} catch (err) {
		alert('Kunne ikke lese filen: ' + err.message);
	}
});
const restoreReady = () => ($('#restore-go').disabled = restoreBusy || $('#restore-confirm').value.trim() !== 'GJENOPPRETT' || !$('#restore-tables input:checked'));
$('#restore-confirm').addEventListener('input', restoreReady);
$('#restore-tables').addEventListener('change', restoreReady);
$('#restore-cancel').addEventListener('click', closeRestore);
$('#restore-go').addEventListener('click', async () => {
	const tables = [...document.querySelectorAll('#restore-tables input:checked')].map((i) => i.dataset.restoreTable);
	if (!restoreData || !tables.length) return;
	const st = $('#restore-status');
	restoreBusy = true;
	restoreReady();
	try {
		st.className = 'text-sm text-slate-300';
		st.textContent = 'Tar en ny sikkerhetskopi først…';
		const { safety } = await api('/api/admin/restore/start', { method: 'POST', body: '{}' });
		for (const t of tables) {
			const rows = restoreData.tables[t];
			const size = t === 'covers' ? 10 : 200; // cover er store (bilder)
			for (let i = 0; i === 0 || i < rows.length; i += size) {
				st.textContent = `${RESTORE_LABEL[t]}: ${Math.min(i + size, rows.length)} / ${rows.length}`;
				const body = JSON.stringify({ table: t, clear: i === 0, rows: rows.slice(i, i + size) });
				try {
					await api('/api/admin/restore/table', { method: 'POST', body });
				} catch {
					await api('/api/admin/restore/table', { method: 'POST', body }); // ett nytt forsøk
				}
			}
		}
		st.className = 'text-sm text-emerald-300';
		st.textContent = `✓ Ferdig. Kopien fra før gjenopprettingen ligger i skyen som ${safety}.`;
		restoreBusy = false;
		$('#restore-confirm').value = '';
		restoreReady();
		if (tables.includes('library') && !tables.includes('library_people'))
			alert('Biblioteket er gjenopprettet. Trykk «Hent medvirkende» for å hente skuespillere og annet på nytt hvis noe mangler.');
	} catch (err) {
		restoreBusy = false;
		restoreReady();
		st.className = 'text-sm text-red-400';
		st.textContent = 'Stoppet: ' + err.message + ' Kjør gjenopprettingen på nytt med samme fil.';
	}
});

/* ---------- Hent medvirkende til biblioteket (admin) ---------- */
// Fyller tabellen library_people (regi, foto, manus, skuespillere) fra TMDB, 8 filmer om gangen. Kan avbrytes og kjøres videre senere.
$('#fill-people').addEventListener('click', async () => {
	if (!confirm('Hente medvirkende (skuespillere, foto, manus og regi) fra TMDB for filmene i biblioteket? Første gang tar det 15–20 minutter. Siden må stå åpen; du kan fortsette senere der den slapp.')) return;
	const status = $('#import-status');
	let films = 0;
	let people = 0;
	let failed = 0;
	try {
		for (;;) {
			let r;
			try {
				r = await api('/api/admin/library/people', { method: 'POST', body: '{}' });
			} catch {
				r = await api('/api/admin/library/people', { method: 'POST', body: '{}' }); // ett nytt forsøk
			}
			films += r.films;
			people += r.people;
			failed += r.failed;
			status.textContent = `Henter medvirkende… ${films} filmer ferdig, ${r.left} igjen`;
			if (!r.films || !r.left) break;
		}
		// Søkenøkler (navn og titler uten aksenter og tegn) for rader som mangler dem; første gang ca. 120 000 rader
		for (let i = 0; i < 200; i++) {
			const k = await api('/api/admin/library/keys', { method: 'POST', body: '{}' });
			status.textContent = `Lager søkenøkler… ${k.left} igjen`;
			if (!k.done || !k.left) break;
		}
		status.textContent = '';
		alert(`Ferdig. ${films} filmer, ${people} medvirkende lagret.${failed ? `\n${failed} filmer kunne ikke hentes fra TMDB.` : ''}`);
	} catch (err) {
		status.textContent = '';
		alert('Stoppet: ' + err.message + '\nTrykk «Hent medvirkende» igjen for å fortsette der den slapp.');
	}
});

/* ---------- Hent filminfo (admin, punkt 180 og 195) ---------- */
// Sjanger, regissør, spilletid, land, språk og TMDB-snitt fra TMDB til tabellen film_info, 40 filmer om gangen, for alle filmer
// i Sett, Vil se og lister. Gjør nedtrekkene over listene og statistikken komplette. Kan avbrytes og kjøres videre senere.
$('#fill-info').addEventListener('click', async () => {
	if (!confirm('Hente sjanger, regissør, spilletid, land, språk og TMDB-snitt fra TMDB for filmene i Sett, Vil se og lister? Første gang tar det 5–15 minutter. Siden må stå åpen; du kan fortsette senere der den slapp.')) return;
	const status = $('#import-status');
	let films = 0;
	let failed = 0;
	try {
		for (;;) {
			let r;
			try {
				r = await api('/api/admin/film-info', { method: 'POST', body: '{}' });
			} catch {
				r = await api('/api/admin/film-info', { method: 'POST', body: '{}' }); // ett nytt forsøk
			}
			films += r.films;
			failed += r.failed;
			status.textContent = `Henter filminfo… ${films} filmer ferdig, ${r.left} igjen`;
			if (!r.films || !r.left) break;
		}
		status.textContent = '';
		alert(`Ferdig. ${films} filmer hentet.${failed ? `\n${failed} filmer kunne ikke hentes fra TMDB.` : ''}`);
	} catch (err) {
		status.textContent = '';
		alert('Stoppet: ' + err.message + '\nTrykk «Hent filminfo» igjen for å fortsette der den slapp.');
	}
});

/* ---------- Fyll inn manglende opplysninger (admin) ---------- */
// Titler med TMDB-treff som mangler år, regissør, spilletid eller plakat (f.eks. Plex-filer som fikk treff senere)
$('#fill-missing').addEventListener('click', async () => {
	if (!confirm('Fylle inn manglende år, regissør, spilletid og plakat fra TMDB for titlene i ditt bibliotek som har treff? Det som allerede står, endres ikke.')) return;
	const status = $('#import-status');
	let after = 0;
	let checked = 0;
	let filled = 0;
	try {
		for (;;) {
			status.textContent = `Fyller inn… (${checked} sjekket, ${filled} oppdatert)`;
			let r;
			try {
				r = await api('/api/admin/library/fill', { method: 'POST', body: JSON.stringify({ after_id: after }) });
			} catch {
				r = await api('/api/admin/library/fill', { method: 'POST', body: JSON.stringify({ after_id: after }) }); // ett nytt forsøk
			}
			checked += r.checked;
			filled += r.filled;
			after = r.last_id;
			if (!r.more) break;
		}
		status.textContent = '';
		alert(`Ferdig. ${checked} titler sjekket, ${filled} fikk nye opplysninger.${checked > filled ? '\nResten mangler opplysningene hos TMDB også (f.eks. TV-serier uten regissør).' : ''}`);
		if (!$('#tab-library').classList.contains('hidden')) loadLibrary(true);
	} catch (err) {
		status.textContent = '';
		alert('Feilet: ' + err.message);
	}
});

/* ---------- Match på nytt (admin) ---------- */
$('#rematch').addEventListener('click', async () => {
	if (!confirm('Kryssjekke titler uten treff og usikre treff i ditt bibliotek (regissør, alternative titler, OMDb og Wikidata)? Det tar flere minutter. Ikke lukk siden underveis.')) return;
	const status = $('#import-status');
	const tot = { exact: 0, fuzzy: 0, tv: 0, collection: 0, none: 0 };
	let after = 0;
	let done = 0;
	try {
		for (;;) {
			let r;
			try {
				r = await api('/api/admin/library/rematch', { method: 'POST', body: JSON.stringify({ after_id: after }) });
			} catch {
				r = await api('/api/admin/library/rematch', { method: 'POST', body: JSON.stringify({ after_id: after }) }); // ett nytt forsøk
			}
			if (!r.processed) break;
			for (const k of Object.keys(tot)) tot[k] += r[k];
			done += r.processed;
			after = r.last_id;
			status.textContent = `Matcher på nytt… ${done} sjekket, ${r.remaining} igjen`;
			if (!r.remaining) break;
		}
		status.textContent = '';
		alert(`Ferdig: ${done} sjekket.\nBekreftet eller nye treff: ${tot.exact}\nNye usikre treff: ${tot.fuzzy}\nMerket som samling: ${tot.collection}\nUendret: ${tot.none}`);
		if (!$('#tab-library').classList.contains('hidden')) loadLibrary(true);
	} catch (err) {
		status.textContent = '';
		alert('Matching feilet: ' + err.message);
	}
});

/* ---------- Import fra CLZ (admin) ---------- */
function parseCSV(text) {
	const rows = [];
	let row = [], field = '', q = false;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (q) {
			if (ch === '"') {
				if (text[i + 1] === '"') (field += '"', i++);
				else q = false;
			} else field += ch;
		} else if (ch === '"') q = true;
		else if (ch === ',') (row.push(field), (field = ''));
		else if (ch === '\n' || ch === '\r') {
			if (ch === '\r' && text[i + 1] === '\n') i++;
			row.push(field);
			field = '';
			if (row.some((x) => x !== '')) rows.push(row);
			row = [];
		} else field += ch;
	}
	if (field !== '' || row.length) (row.push(field), rows.push(row));
	return rows;
}

const FORMAT_MAP = { 'blu-ray disc': 'Blu-ray', '4k uhd': '4K UHD', dvd: 'DVD' };
const normFormat = (f) => FORMAT_MAP[f.trim().toLowerCase()] || (/^files?\b/i.test(f.trim()) ? 'Digital' : f.trim());

function groupClz(rows) {
	const head = rows[0].map((h) => h.trim());
	const col = (n) => head.indexOf(n);
	const c = { t: col('Title'), y: col('Release Date'), g: col('Genres'), r: col('Runtime'), d: col('Director'), f: col('Format'), s: col('Distributor'), a: col('Added Date') };
	if (c.t < 0 || c.f < 0) throw new Error('Fant ikke kolonnene Title og Format. Er dette en CLZ-eksport?');
	const map = new Map();
	for (const r of rows.slice(1)) {
		const title = (r[c.t] ?? '').trim();
		if (!title) continue;
		const year = Number(((r[c.y] ?? '').match(/\d{4}/) || [0])[0]) || 0;
		const key = `${title}\u0000${year}`;
		const item = map.get(key) || { title, year, formats: new Set(), genres: r[c.g], runtime: r[c.r], director: r[c.d], dist: new Set(), added_date: r[c.a] };
		for (const f of (r[c.f] ?? '').split('|')) if (f.trim()) item.formats.add(normFormat(f));
		if ((r[c.s] ?? '').trim()) item.dist.add(r[c.s].trim());
		map.set(key, item);
	}
	return [...map.values()]
		.filter((i) => i.formats.size)
		.map((i) => ({ title: i.title, year: i.year, formats: [...i.formats].sort().join('|'), genres: i.genres, runtime: i.runtime, director: i.director, distributor: [...i.dist].join(' / '), added_date: i.added_date }));
}

$('#import-clz').addEventListener('click', () => $('#clz-file').click());
$('#clz-file').addEventListener('change', async (e) => {
	const file = e.target.files[0];
	e.target.value = '';
	if (!file) return;
	const status = $('#import-status');
	try {
		const items = groupClz(parseCSV((await file.text()).replace(/^﻿/, '')));
		if (!confirm(`Importere ${items.length} filmer fra ${file.name}? Dette tar noen minutter. Ikke lukk siden underveis.`)) return;
		const tot = { exact: 0, fuzzy: 0, none: 0, skipped: 0 };
		for (let i = 0; i < items.length; i += 8) {
			status.textContent = `Importerer ${Math.min(i + 8, items.length)} / ${items.length}…`;
			const batch = items.slice(i, i + 8);
			let res;
			try {
				res = await api('/api/admin/library/import', { method: 'POST', body: JSON.stringify({ items: batch }) });
			} catch {
				res = await api('/api/admin/library/import', { method: 'POST', body: JSON.stringify({ items: batch }) }); // ett nytt forsøk
			}
			for (const k of Object.keys(tot)) tot[k] += res[k];
		}
		status.textContent = '';
		alert(`Ferdig: ${items.length} filmer.\nMatchet: ${tot.exact}\nUsikre treff: ${tot.fuzzy}\nIkke funnet i TMDB: ${tot.none}\nAllerede matchet (hoppet over): ${tot.skipped}`);
		if (!$('#tab-library').classList.contains('hidden')) loadLibrary(true);
	} catch (err) {
		status.textContent = '';
		alert('Import feilet: ' + err.message);
	}
});

/* ---------- Plex-import (admin) ---------- */
// Leser XML fra Plex (`/library/sections/<nr>/all?includeGuids=1`) i nettleseren. Bare titler, år, TMDB-/IMDb-id,
// spilletid, regissør og dato sendes til serveren (aldri noe Plex-token).
function parsePlex(text) {
	const doc = new DOMParser().parseFromString(text, 'application/xml');
	if (doc.querySelector('parsererror')) throw new Error('Filen er ikke gyldig XML. Lagre siden fra Plex som XML (Ctrl+S) og prøv igjen.');
	const videos = [...doc.querySelectorAll('Video')].filter((v) => (v.getAttribute('type') || 'movie') === 'movie');
	if (!videos.length) throw new Error('Fant ingen filmer i filen. Er det filmbiblioteket (type «movie») du har lagret?');
	const seen = new Set();
	const items = [];
	for (const v of videos) {
		const guids = [...v.querySelectorAll('Guid')].map((g) => g.getAttribute('id') || '');
		const tmdb = Number((guids.find((g) => g.startsWith('tmdb://')) || '').slice(7)) || 0;
		const imdb = (guids.find((g) => g.startsWith('imdb://')) || '').slice(7);
		const title = (v.getAttribute('title') || '').trim();
		const year = Number(v.getAttribute('year')) || 0;
		const key = tmdb ? `t${tmdb}` : `${title.toLowerCase()}\u0000${year}`;
		if (!title || seen.has(key)) continue;
		seen.add(key);
		const added = Number(v.getAttribute('addedAt')) || 0;
		items.push({
			title,
			year,
			tmdb_id: tmdb || null,
			imdb: imdb || null,
			runtime: Math.round((Number(v.getAttribute('duration')) || 0) / 60000) || null,
			director: [...v.querySelectorAll('Director')].map((d) => d.getAttribute('tag')).filter(Boolean).join(' | ') || null,
			added_date: added ? new Date(added * 1000).toISOString().slice(0, 10) : null,
		});
	}
	return { items, videos: videos.length };
}

// Sammenlign med biblioteket: hva finnes fra før (med eller uten Fil), og hva blir nytt
function plexPreview(items, lib) {
	const byTmdb = new Map();
	const byTitle = new Map();
	for (const r of lib) {
		if (r.tmdb_id && r.media_type === 'movie') byTmdb.set(r.tmdb_id, r);
		for (const t of [r.title, r.tmdb_title]) if (t) byTitle.set(`${t.toLowerCase()}\u0000${r.year}`, r);
	}
	const p = { hasFile: [], addFile: [], newWithId: [], newNoId: [] };
	for (const i of items) {
		const row = (i.tmdb_id && byTmdb.get(i.tmdb_id)) || byTitle.get(`${i.title.toLowerCase()}\u0000${i.year}`);
		if (row) (String(row.formats).split('|').includes('Digital') ? p.hasFile : p.addFile).push(i);
		else (i.tmdb_id ? p.newWithId : p.newNoId).push(i);
	}
	return p;
}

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
const lb = { data: null, found: null };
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
function renderLbStart() {
	const d = lb.data;
	const over = d.films.length > 200;
	openLbModal(`
		<p class="mt-1 text-sm text-slate-400">${d.films.length} ${d.films.length === 1 ? 'film' : 'filmer'} i filen${over ? ' · bare de 200 første tas med (største liste i appen)' : ''}. Listen blir din (${esc(me)}).</p>
		<label class="mt-4 block text-sm text-slate-300">Navn<input id="lb-title" maxlength="100" value="${esc(d.title)}" class="mt-1 w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2" /></label>
		<label class="mt-3 block text-sm text-slate-300">Beskrivelse<textarea id="lb-desc" maxlength="500" rows="3" class="mt-1 w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2">${esc(d.description)}</textarea></label>
		<label class="mt-3 flex items-center gap-2 text-sm text-slate-300"><input id="lb-ranked" type="checkbox" checked /> Nummerert liste (1, 2, 3 … i Letterboxd-rekkefølgen)</label>
		<div class="mt-3 max-h-40 overflow-auto rounded-lg border border-slate-700 p-2 text-xs text-slate-400">${d.films
			.slice(0, 200)
			.map((f, i) => `${i + 1}. ${esc(f.name)}${f.year ? ` (${f.year})` : ''}`)
			.join('<br>')}</div>
		<p id="lb-msg" class="mt-3 text-sm text-amber-300"></p>
		<button id="lb-find" class="mt-3 rounded-full bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-900">Finn filmene</button>`);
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
			<div class="mt-1 flex gap-2"><input data-lb-q value="${esc(f.name)}" class="min-w-0 flex-1 rounded-lg bg-slate-800 border border-slate-700 px-2 py-1 text-sm" /><button data-lb-search class="rounded-full border border-slate-700 px-3 py-1 text-sm text-slate-300">Søk</button></div>
			<div data-lb-hits class="mt-1 space-y-1"></div>
		</div>`;
	};
	$('#lb-result').innerHTML = `
		<p class="text-sm font-semibold">${ok.length} av ${found.length} funnet</p>
		${missing.length ? `<p class="mt-3 text-sm text-slate-300">Ikke funnet (${missing.length}). Søk og velg riktig film nå, eller la den stå: de som står igjen, legges i «Å rette» i Lister, så du kan rette dem senere.</p>${missing.map(fixRow).join('')}` : ''}
		${fuzzy.length ? `<details class="mt-3 text-sm"${missing.length ? '' : ' open'}><summary class="cursor-pointer text-slate-300">Usikre treff (${fuzzy.length}) – tas med, kan endres</summary>${fuzzy.map(fixRow).join('')}</details>` : ''}
		${ok.length ? `<button id="lb-save" class="mt-4 rounded-full bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-900">${lb.mode === 'seen' ? `Lagre som sett (${ok.length} filmer)` : lb.mode === 'want' ? `Lagre på «Vil se» (${ok.length} filmer)` : `Lagre liste (${ok.length} filmer)`}</button>` : ''}`;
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
					<div class="h-12 w-8 shrink-0 overflow-hidden bg-slate-700">${h.poster_path ? `<img src="${posterSrc(h.poster_path, 'w92')}" alt="" class="h-full w-full object-cover" />` : ''}</div>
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
		<p class="mt-3 text-xs text-slate-400">Karakterer du alt har gitt i Filmtips, endres ikke. Filmer du alt har merket som sett, får bare nye visninger, og samme dato legges ikke inn to ganger. Å finne filmene tar omtrent ${mins} min; la siden stå åpen.</p>
		<p id="lb-msg" class="mt-3 text-sm text-amber-300"></p>
		<button id="lb-find" class="mt-3 rounded-full bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-900">Finn filmene</button>`, 'Letterboxd: sett, karakterer og dagbok');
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
		const fixed = missing.length ? await saveLbUnmatched('seen', missing, { source: 'Letterboxd' }).catch(() => 0) : 0;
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
// Letterboxd watchlist.csv → «Vil se». Samme søk og retting som listeimporten; ingen 200-grense.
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
	lb.mode = 'want';
	lb.data = d;
	lb.found = null;
	openLbModal(
		`<p class="mt-1 text-sm text-slate-400">${d.films.length} filmer i filen. Legges på «Vil se» for ${esc(me)}. Filmer som står der fra før, hoppes over. Filmer du har sett, tas med og fjernes når du legger inn en ny visning.</p>
		<p id="lb-msg" class="mt-3 text-sm text-amber-300"></p>
		<button id="lb-find" class="mt-3 rounded-full bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-900">Finn filmene</button>`,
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
		const fixed = missing.length ? await saveLbUnmatched('want', missing, { source: 'Letterboxd' }).catch(() => 0) : 0;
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
		const films = lb.mode === 'seen' || lb.mode === 'want' ? lb.data.films : lb.data.films.slice(0, 200);
		const found = [];
		const status = $('#import-status');
		try {
			for (let i = 0; i < films.length; i += 8) {
				const part = films.slice(i, i + 8);
				const msg = `Finner filmene hos TMDB… ${i} av ${films.length}`;
				status.textContent = msg;
				$('#lb-msg').textContent = msg;
				let r;
				try {
					r = await api('/api/import/letterboxd/match', { method: 'POST', body: JSON.stringify({ items: part }) });
				} catch {
					r = await api('/api/import/letterboxd/match', { method: 'POST', body: JSON.stringify({ items: part }) }); // ett nytt forsøk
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

/* ---------- Faner ---------- */
function setTab(tab) {
	// Anbefalinger ligger under Lister (punkt 205), ikke som egen fane
	if (tab === 'feed') {
		listsSub = 'feed';
		tab = 'lists';
	}
	document.querySelectorAll('.tab').forEach((b) => {
		const on = b.dataset.tab === tab;
		b.classList.toggle('bg-amber-400', on);
		b.classList.toggle('text-slate-900', on);
		b.classList.toggle('bg-slate-800', !on);
	});
	$('#tab-search').classList.toggle('hidden', tab !== 'search');
	$('#tab-library').classList.toggle('hidden', tab !== 'library');
	$('#tab-nights').classList.toggle('hidden', tab !== 'nights');
	$('#tab-lists').classList.toggle('hidden', tab !== 'lists');
	$('#tab-stats').classList.toggle('hidden', tab !== 'stats');
	$('#tab-chat').classList.toggle('hidden', tab !== 'chat');
	if (typeof chatTab === 'function') chatTab(tab); // chatten (punkt 187), public/chat.js
	renderNightBanner();
	if (tab === 'lists') applyListsSub();
	if (tab === 'lists') checkListInvites();
	if (tab === 'nights') loadNights();
	if (tab === 'library') loadLibrary(true);
	if (tab === 'stats') loadStats(); // public/statistikk.js (punkt 189)
}
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));

// Logoen øverst går til start (Søk-fanen, som når appen åpnes): lukker vinduer, går ut av åpne lister og kvelder, tømmer søket
$('#home').addEventListener('click', (e) => {
	e.preventDefault();
	closeModal(true);
	listId = null;
	combinedKey = null;
	listsSub = 'lists';
	nightId = null;
	const q = $('#q');
	if (q.value) {
		q.value = '';
		q.dispatchEvent(new Event('input', { bubbles: true }));
	}
	setTab('search');
	window.scrollTo({ top: 0 });
});

// Utseende: lyst (standard) eller det gamle mørke. Valget huskes i nettleseren. Se public/lys.css.
function renderTheme() {
	const light = document.documentElement.classList.contains('lys');
	$('#theme').innerHTML = light ? `${ik('moon')} Mørkt utseende` : `${ik('sun')} Lyst utseende`;
	$('#theme').title = light ? 'Bytt til mørkt utseende' : 'Bytt til lyst utseende';
	document.querySelector('meta[name=theme-color]').content = light ? '#f7f7f5' : '#0f172a';
}
$('#theme').addEventListener('click', () => {
	const light = document.documentElement.classList.toggle('lys');
	try {
		localStorage.setItem('filmtips_utseende', light ? 'lys' : 'mork');
	} catch {}
	renderTheme();
});
renderTheme();

/* ---------- Søk ---------- */
$('#q').addEventListener('input', (e) => {
	clearTimeout(searchTimer);
	const q = e.target.value.trim();
	if (q.length < 2) {
		lastSearchResults = [];
		searchPeopleSeq++;
		$('#results').innerHTML = '';
		$('#search-people').innerHTML = '';
		$('#search-lib').innerHTML = '';
		$('#search-status').textContent = '';
		return;
	}
	searchTimer = setTimeout(() => search(q), 350);
});

function posterTag(path, title, size = 'w342') {
	return path
		? `<img src="${posterSrc(path, size)}" alt="${esc(title)}" loading="lazy" class="w-full h-full object-cover" />`
		: `<div class="w-full h-full flex items-center justify-center text-slate-500 text-xs p-2 text-center">${esc(title)}</div>`;
}

let lastSearchResults = [];

function searchItemHtml(m) {
	const data = esc(JSON.stringify({ id: m.id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path, overview: m.overview }));
	const meta = `${esc(m.year ?? '')}${m.media_type === 'tv' ? ' · TV' : ''}`;
	if (lib.view === 'list') {
		return filmRow({
			attr: `data-movie='${data}'`,
			cls: 'movie',
			poster: m.poster_path,
			title: m.title,
			directors: m.director,
			year: m.year,
			tv: m.media_type === 'tv',
			rating: m.avg_rating,
			formats: m.library_formats,
			runtime: m.runtime,
					genres: m.genres,
			notes: m.original_title && m.original_title !== m.title ? `<div class="text-xs text-slate-500">${esc(m.original_title)}</div>` : '',
		});
	}
	return `
			<button data-movie='${data}'
				class="movie flex flex-col justify-start text-left bg-slate-800 plakatkort overflow-hidden hover:ring-2 hover:ring-amber-400">
				<div class="aspect-[2/3] bg-slate-700">${posterTag(m.poster_path, m.title)}</div>
				<div class="p-2">
					${gridTitle(m.title, m.avg_rating)}
					<div class="text-xs text-slate-400">${withRuntime(meta, m.runtime)}</div>
					${libBadge(m.library_formats)}
				</div>
			</button>`;
}

function renderSearchResults() {
	$('#search-legend').classList.toggle('hidden', !lastSearchResults.some((m) => m.library_formats));
	$('#results').innerHTML = lastSearchResults.map(searchItemHtml).join('');
}

let searchPeopleSeq = 0;
// Personkort (bilde, navn, rolle, «Vis filmer →») i Søk og Bibliotek. Trykk åpner personsiden.
// roles: rollene til en person med flere roller; gir knappen «Vis bidrag ▾» inne i raden.
// Raden er da en <div> (en knapp kan ikke ligge inne i en knapp); klikk fanges av [data-director]-lytteren lenger ned.
function personCard(p, roles = null) {
	const tag = roles ? 'div' : 'button';
	return `<${tag} data-director="${esc(p.name)}" data-person-id="${p.id}" data-role="${esc(p.role || 'director')}"${roles ? ' role="button" tabindex="0"' : ''} class="flex w-full cursor-pointer items-center gap-3 rounded-xl bg-slate-800 p-2 text-left ring-1 ring-amber-400/40 hover:ring-2 hover:ring-amber-400">
				<div class="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-slate-700">${p.profile_path ? `<img src="${IMG}w185${esc(p.profile_path)}" alt="" loading="lazy" class="h-full w-full object-cover" />` : ''}</div>
				<div class="min-w-0 flex-1">
					<div class="text-sm font-semibold">${ROLE_ICON[p.role] || ROLE_ICON.director} ${esc(p.name)} <span class="font-normal text-slate-400">· ${ROLE_LABEL[p.role] || 'regissør'}</span></div>
					${p.count ? `<div class="text-xs text-slate-300">${p.count} ${p.count === 1 ? 'film' : 'filmer'}${p.in_library ? ` · ${p.in_library_by ? ownerCounts(p.in_library_by) : `${p.in_library} i biblioteket`}` : ''}</div>` : ''}
					<div class="truncate text-xs text-slate-400">${esc(p.known_for.join(', '))}</div>
					${roles ? `<button data-roles-toggle class="mt-1 rounded-full bg-slate-700 px-2 py-0.5 text-xs text-slate-200 hover:text-amber-300"><span>Vis bidrag ▾</span> ${roles.map((r) => ROLE_ICON[r.role]).join(' ')}</button>` : ''}
				</div>
				<div class="shrink-0 text-sm text-amber-300">Vis filmer →</div>
			</${tag}>`;
}

// Personer med flere roller vises som én rad («alle bidrag»); rollene hver for seg foldes ut med «Vis bidrag ▾» i raden
function renderSearchPeople(people, target = '#search-people') {
	const groups = [];
	for (const p of people) {
		const g = groups.at(-1);
		if (g && g.all && g.all.id === p.id && p.role !== 'all') g.roles.push(p);
		else groups.push(p.role === 'all' ? { all: p, roles: [] } : { single: p });
	}
	$(target).innerHTML = groups
		.map((g) =>
			g.single
				? personCard(g.single)
				: `<div data-person-group>
				${personCard(g.all, g.roles)}
				<div data-roles class="mt-2 ml-6 hidden space-y-2">${g.roles.map((r) => personCard(r)).join('')}</div>
			</div>`,
		)
		.join('');
}
// «Vis bidrag ▾» / «Skjul bidrag ▴» i Søk og Bibliotek
for (const sel of ['#search-people', '#lib-people']) {
	$(sel).addEventListener('click', (e) => {
		const t = e.target.closest('[data-roles-toggle]');
		if (!t) return;
		const box = t.closest('[data-person-group]').querySelector('[data-roles]');
		const open = box.classList.toggle('hidden') === false;
		t.firstElementChild.textContent = open ? 'Skjul bidrag ▴' : 'Vis bidrag ▾';
	});
	// Raden med «alle roller» er en <div>: Enter åpner personsiden som for de andre radene
	$(sel).addEventListener('keydown', (e) => {
		if (e.key === 'Enter' && e.target.matches('div[data-director]')) e.target.click();
	});
}

async function search(q) {
	$('#search-status').textContent = 'Søker…';
	const seq = ++searchPeopleSeq;
	api('/api/search/people?q=' + encodeURIComponent(q))
		.then(({ results }) => seq === searchPeopleSeq && renderSearchPeople(results))
		.catch(() => {});
	// Filmer i biblioteket som ikke finnes som film hos TMDB (f.eks. Small Axe-filmene), på tittel, regissør eller medvirkende
	$('#search-lib').innerHTML = '';
	api('/api/library?notmdb=1&count=0&limit=12&q=' + encodeURIComponent(q))
		.then(({ results }) => {
			if (seq !== searchPeopleSeq || !results.length) return;
			const wrap = lib.view === 'list' ? 'space-y-2' : 'grid grid-cols-2 sm:grid-cols-3 gap-3';
			$('#search-lib').innerHTML = `<h3 class="mb-2 text-sm font-semibold text-amber-300">${ik('disc-3')} Bare i biblioteket</h3><div class="${wrap}">${results.map(libItemHtml).join('')}</div>`;
		})
		.catch(() => {});
	try {
		const { results } = await api('/api/search?q=' + encodeURIComponent(q));
		$('#search-status').textContent = results.length || $('#search-lib').innerHTML ? '' : 'Ingen treff.';
		lastSearchResults = results;
		renderSearchResults();
	} catch (err) {
		$('#search-status').textContent = err.message;
	}
}

$('#search-lib').addEventListener('click', (e) => {
	const fix = e.target.closest('.fix-btn');
	if (fix) return openFix(JSON.parse(fix.dataset.fix));
	const ep = e.target.closest('.lib-item[data-episode]');
	if (ep) openEpisode(JSON.parse(ep.dataset.episode));
});
$('#results').addEventListener('click', (e) => {
	const btn = e.target.closest('.movie');
	if (btn) openMovie(JSON.parse(btn.dataset.movie));
});

/* ---------- Kommentarer på anbefalinger ---------- */
// extra: valgfri knapp til høyre på samme linje (f.eks. «Slett» i Anbefalinger)
function commentStrip(r, extra = '') {
	const n = Number(r.comment_count) || 0;
	return `<div data-thread-wrap class="mt-1 px-1">
		<div class="flex items-center justify-between gap-3"><button data-thread-toggle="${r.id}" class="text-xs text-slate-400 hover:text-amber-300">${commentLabel(n)}</button>${extra}</div>
		<div data-thread="${r.id}" class="hidden mt-2 space-y-2"></div>
	</div>`;
}

const commentLabel = (n) => `${ik('message-circle')} ${n ? `${n} ${n === 1 ? 'kommentar' : 'kommentarer'}` : 'Kommenter'}`;

async function loadThread(recId, box) {
	box.innerHTML = '<div class="text-xs text-slate-500">Henter…</div>';
	try {
		const { results } = await api(`/api/recommendations/${recId}/comments`);
		box.innerHTML =
			results
				.map(
					(cm) => `<div class="bg-slate-900 rounded-lg px-3 py-2 text-sm">
						<div class="text-xs text-slate-400">${esc(cm.username)} · ${fmtDate(cm.created_at)}${cm.username === me || isAdmin ? ` <button data-cm-del="${cm.id}" class="ml-2 text-red-400 hover:underline">Slett</button>` : ''}</div>
						<p class="text-slate-200 break-words whitespace-pre-line">${esc(cm.body)}</p>
					</div>`,
				)
				.join('') +
			`<form data-cm-form="${recId}" class="flex gap-2">
				<input maxlength="500" placeholder="Skriv en kommentar…" autocomplete="off"
					class="flex-1 min-w-0 rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400" />
				<button class="rounded-lg bg-amber-400 text-slate-900 text-sm font-semibold px-3">Send</button>
			</form>`;
		for (const t of document.querySelectorAll(`[data-thread-toggle="${recId}"]`)) t.innerHTML = commentLabel(results.length);
	} catch (err) {
		box.innerHTML = `<div class="text-xs text-red-400">${esc(err.message)}</div>`;
	}
}

// Klikk på åpne/lukk og slett. Returnerer true hvis klikket var for kommentarer.
async function threadClick(e) {
	const tog = e.target.closest('[data-thread-toggle]');
	if (tog) {
		// Kommentarfeltet ligger i samme `data-thread-wrap` som knappen (knappen står i en egen linje sammen med «Slett»)
		const box = (tog.closest('[data-thread-wrap]') ?? tog.parentElement).querySelector('[data-thread]');
		const hiddenNow = box.classList.toggle('hidden');
		if (!hiddenNow) await loadThread(tog.dataset.threadToggle, box);
		return true;
	}
	const del = e.target.closest('[data-cm-del]');
	if (del) {
		if (!confirm('Slette kommentaren?')) return true;
		const box = del.closest('[data-thread]');
		try {
			await api(`/api/comments/${del.dataset.cmDel}`, { method: 'DELETE' });
			await loadThread(box.dataset.thread, box);
		} catch (err) {
			alert(err.message);
		}
		return true;
	}
	return false;
}

async function threadSubmit(e) {
	const form = e.target.closest('[data-cm-form]');
	if (!form) return;
	e.preventDefault();
	const box = form.closest('[data-thread]');
	const input = form.querySelector('input');
	const body = input.value.trim();
	if (!body) return;
	if (!me) return alert('Velg navnet ditt først.');
	try {
		await api(`/api/recommendations/${form.dataset.cmForm}/comments`, { method: 'POST', body: JSON.stringify({ username: me, body }) });
		await loadThread(box.dataset.thread, box);
	} catch (err) {
		alert(err.message);
	}
}

/* ---------- Kommentarer på filmen, uten anbefaling (punkt 173) ---------- */
function initFilmComments(movie, mt) {
	const box = $('#film-comments');
	if (!box) return;
	const key = `${mt}:${movie.id}`;
	const load = async () => {
		try {
			const { results } = await api(`/api/film-comments?tmdb_id=${movie.id}&media_type=${mt}`);
			if (box.dataset.for !== key || !box.isConnected) return;
			box.innerHTML =
				results
					.map(
						(cm) => `<div class="bg-slate-900 rounded-lg px-3 py-2">
							<div class="text-xs text-slate-400">${esc(cm.username)} · ${fmtDate(cm.created_at)}${cm.username === me || isAdmin ? ` <button type="button" data-fc-del="${cm.id}" class="ml-2 text-red-400 hover:underline">Slett</button>` : ''}</div>
							<p class="text-slate-200 break-words whitespace-pre-line">${esc(cm.body)}</p>
						</div>`,
					)
					.join('') +
				(me
					? `<form data-fc-form class="flex gap-2">
						<textarea rows="2" maxlength="1000" placeholder="Skriv en kommentar…"
							class="flex-1 min-w-0 rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"></textarea>
						<button class="self-end rounded-lg bg-amber-400 text-slate-900 text-sm font-semibold px-3 py-2">Send</button>
					</form>`
					: '<p class="text-xs text-slate-500">Velg navnet ditt for å skrive en kommentar.</p>');
		} catch (err) {
			if (box.dataset.for === key) box.innerHTML = `<div class="text-xs text-red-400">${esc(err.message)}</div>`;
		}
	};
	box.addEventListener('submit', async (e) => {
		const form = e.target.closest('[data-fc-form]');
		if (!form) return;
		e.preventDefault();
		const input = form.querySelector('textarea');
		const body = input.value.trim();
		if (!body) return;
		const btn = form.querySelector('button');
		btn.disabled = true;
		try {
			await api('/api/film-comments', { method: 'POST', body: JSON.stringify({ tmdb_id: movie.id, media_type: mt, username: me, body }) });
			await load();
		} catch (err) {
			btn.disabled = false;
			alert(err.message);
		}
	});
	box.addEventListener('click', async (e) => {
		const del = e.target.closest('[data-fc-del]');
		if (!del) return;
		if (!confirm('Slette kommentaren?')) return;
		try {
			await api(`/api/film-comments/${del.dataset.fcDel}`, { method: 'DELETE' });
			await load();
		} catch (err) {
			alert(err.message);
		}
	});
	load();
}

/* ---------- Filmlister ---------- */
let listId = null;
let listsSub = 'lists'; // «Lister» eller «Sett» i fanen Lister

const seenVisible = () => !$('#tab-lists').classList.contains('hidden') && !$('#tab-seen').classList.contains('hidden');

function applyListsSub() {
	const seen = listsSub === 'seen';
	const want = listsSub === 'want';
	const fix = listsSub === 'fix';
	const feed = listsSub === 'feed';
	$('#lists-main').classList.toggle('hidden', seen || want || fix || feed);
	$('#tab-seen').classList.toggle('hidden', !seen);
	$('#tab-want').classList.toggle('hidden', !want);
	$('#tab-fix').classList.toggle('hidden', !fix);
	$('#tab-feed').classList.toggle('hidden', !feed);
	if (seen) loadSeen();
	else if (want) loadWant();
	else if (fix) loadFix();
	else if (feed) loadFeed();
	else loadLists();
}
const feedVisible = () => !$('#tab-lists').classList.contains('hidden') && !$('#tab-feed').classList.contains('hidden');
$('#lists-feed').addEventListener('click', () => {
	listsSub = 'feed';
	applyListsSub();
});
$('#feed-back').addEventListener('click', () => {
	listsSub = 'lists';
	applyListsSub();
});
$('#want-back').addEventListener('click', () => {
	listsSub = 'lists';
	applyListsSub();
});
const wantVisible = () => !$('#tab-lists').classList.contains('hidden') && !$('#tab-want').classList.contains('hidden');
$('#seen-back').addEventListener('click', () => {
	listsSub = 'lists';
	applyListsSub();
});
let currentList = null;
let combinedKey = null; // åpen «felles liste» (levende visning av lister med samme navn)
let combinedCache = [];
let listKeys = new Set(); // "media_type:tmdb_id" for filmer som allerede er i åpen liste
let listTimer;
const INPUT_CLS = 'w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-amber-400';

function listFormHtml(v = {}) {
	return `<form data-list-form="${v.id ?? ''}" class="bg-slate-800 rounded-xl p-3 space-y-2">
		<input name="title" maxlength="100" value="${esc(v.title ?? '')}" placeholder="Navn, f.eks. Favorittfilmer eller Film noir" autocomplete="off" class="${INPUT_CLS}" />
		<input name="description" maxlength="500" value="${esc(v.description ?? '')}" placeholder="Beskrivelse (valgfri)" autocomplete="off" class="${INPUT_CLS}" />
		<label class="flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" name="ranked" ${v.ranked ? 'checked' : ''} /> Rangert liste (nummerert, du bestemmer rekkefølgen)</label>
		<p data-list-err class="text-red-400 text-sm hidden"></p>
		<div class="flex gap-2">
			<button class="flex-1 rounded-lg bg-amber-400 text-slate-900 font-semibold py-2">Lagre</button>
			<button type="button" data-list-cancel class="flex-1 rounded-lg bg-slate-900 border border-slate-700 py-2 text-sm">Avbryt</button>
		</div>
	</form>`;
}

// Listeoversikten som plakatvegg: hver liste er et kort med fire plakater i rute.
// Filter (Mine, Delt med meg, Andres, Felles, Sett, Alle), søk i navn/beskrivelse/eier og sortering. Filter og sortering huskes i nettleseren.
const LIST_FILTERS = [['mine', 'Mine'], ['shared', 'Delt med meg'], ['others', 'Andres'], ['combined', 'Felles'], ['seen', 'Sett'], ['want', 'Vil se'], ['all', 'Alle']];
const listsUi = { items: [], filter: 'mine', sort: 'updated', q: '' };
try {
	listsUi.filter = localStorage.getItem('filmtips_lists_filter') || 'mine';
	listsUi.sort = localStorage.getItem('filmtips_lists_sort') || 'updated';
} catch {}

function listCollage(posters, empty) {
	const pp = posters.slice(0, 4);
	if (!pp.length) return `<div class="flex aspect-[2/3] items-center justify-center bg-slate-700 text-4xl text-slate-300">${empty}</div>`;
	if (pp.length === 1) return `<div class="aspect-[2/3] bg-slate-700"><img src="${posterSrc(pp[0], 'w342')}" alt="" loading="lazy" class="h-full w-full object-cover" /></div>`;
	return `<div class="grid aspect-[2/3] grid-cols-2 grid-rows-2 gap-px bg-slate-900">${[0, 1, 2, 3]
		.map((i) => (pp[i] ? `<img src="${posterSrc(pp[i], 'w185')}" alt="" loading="lazy" class="h-full w-full object-cover" />` : '<div class="bg-slate-700"></div>'))
		.join('')}</div>`;
}

function renderLists() {
	$('#lists-filter').innerHTML = LIST_FILTERS.map(
		([k, label]) => `<button data-lists-filter="${k}" class="rounded-full px-3 py-1 text-xs ${listsUi.filter === k ? 'bg-amber-400 text-slate-900' : 'bg-slate-800 text-slate-300'}">${label}</button>`,
	).join('');
	$('#lists-sort').value = listsUi.sort;
	const q = listsUi.q.toLowerCase();
	let items = listsUi.items.filter((it) => (listsUi.filter === 'all' ? true : it.groups.includes(listsUi.filter)));
	if (q) items = items.filter((it) => it.search.includes(q));
	if (listsUi.sort === 'name') items = [...items].sort((a, b) => a.title.localeCompare(b.title, 'nb'));
	else if (listsUi.sort === 'count') items = [...items].sort((a, b) => b.count - a.count);
	else items = [...items].sort((a, b) => b.updated.localeCompare(a.updated));
	$('#lists-status').textContent = items.length
		? ''
		: listsUi.items.length
			? q
				? 'Ingen lister passer søket.'
				: 'Ingen lister her. Prøv «Alle».'
			: 'Ingen lister ennå. Lag den første!';
	// ☰: listene som rader (liten plakat, navn, eier og antall), samme valg som ellers i appen
	const rows = lib.view === 'list';
	$('#lists-list').className = rows ? 'flex flex-col rounded-xl overflow-hidden border border-slate-700' : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3';
	if (rows) {
		$('#lists-list').innerHTML = items
			.map(
				(it) => `<button ${it.attr} class="${ROW_CLS} w-full text-left hover:bg-slate-700/60 ${it.ring || ''}">
				<div class="flex h-[4.5rem] w-12 shrink-0 items-center justify-center overflow-hidden bg-slate-700 text-xl text-slate-300">${it.posters[0] ? `<img src="${posterSrc(it.posters[0], 'w92')}" alt="" loading="lazy" class="h-full w-full object-cover" />` : it.empty}</div>
				<div class="flex min-w-0 flex-1 flex-col justify-center px-3 py-2">
					<div class="break-words text-sm font-semibold leading-tight">${it.icon ? `${it.icon} ` : ''}${esc(it.title)}</div>
					<div class="mt-0.5 text-xs text-slate-400">${it.sub}</div>
				</div>
				<div class="flex shrink-0 items-center pr-3 text-amber-300">→</div>
			</button>`,
			)
			.join('');
		return;
	}
	$('#lists-list').innerHTML = items
		.map(
			(it) => `<button ${it.attr} class="flex flex-col justify-start text-left bg-slate-800 plakatkort overflow-hidden hover:ring-2 hover:ring-amber-400 ${it.ring || ''}">
				${listCollage(it.posters, it.empty)}
				<div class="p-2">
					<div class="text-sm font-semibold leading-tight break-words">${it.icon ? `${it.icon} ` : ''}${esc(it.title)}</div>
					<div class="mt-0.5 text-xs text-slate-400">${it.sub}</div>
				</div>
			</button>`,
		)
		.join('');
}

async function loadLists() {
	if (listId) return openList(listId);
	if (combinedKey) return openCombined(combinedKey);
	$('#lists-view').classList.remove('hidden');
	$('#list-detail').classList.add('hidden');
	$('#lists-status').textContent = 'Henter…';
	try {
		const seenUsers = [...(users.includes(me) ? [me] : []), ...users.filter((u) => u !== me)];
		const [{ results }, combined, ...rest] = await Promise.all([
			api('/api/lists'),
			api('/api/lists/combined').then((r) => r.results).catch(() => []),
			...seenUsers.map((u) => api(`/api/films/${encodeURIComponent(u)}?summary=1`).catch(() => ({ count: 0, rated: 0, avg: null, posters: [] }))),
			...seenUsers.map((u) => api(`/api/watchlist/${encodeURIComponent(u)}?summary=1`).catch(() => ({ count: 0, posters: [] }))),
			me ? api(`/api/import/fix?summary=1&username=${encodeURIComponent(me)}`).catch(() => ({ count: 0 })) : Promise.resolve({ count: 0 }),
		]);
		const fixSum = rest.pop();
		const seenAll = rest.slice(0, seenUsers.length);
		const wantAll = rest.slice(seenUsers.length);
		combinedCache = combined;
		const filmer = (n) => `${n} ${n === 1 ? 'film' : 'filmer'}`;
		listsUi.items = [
			...results.map((l) => {
				const members = l.members ?? [];
				const groups = l.username === me ? ['mine'] : members.includes(me) ? ['mine', 'shared'] : ['others'];
				return {
					attr: `data-list="${l.id}"`,
					groups,
					title: l.title,
					sub: `av ${esc([l.username, ...members].join(' + '))} · ${filmer(l.item_count)}${l.ranked ? ' · rangert' : ''}`,
					posters: l.posters,
					empty: ik('list'),
					count: l.item_count,
					updated: l.updated_at || '',
					search: `${l.title} ${l.description ?? ''} ${l.username} ${members.join(' ')}`.toLowerCase(),
				};
			}),
			...combined.map((g) => ({
				attr: `data-combined="${esc(g.key)}"`,
				groups: ['combined'],
				icon: ik('handshake'),
				title: `${g.title} – felles`,
				sub: `${g.list_count} lister fra ${esc(g.contributors.join(', '))} · ${filmer(g.film_count)}`,
				posters: g.films.filter((f) => f.poster_path).map((f) => f.poster_path),
				empty: ik('handshake'),
				ring: 'ring-1 ring-amber-400/40',
				count: g.film_count,
				updated: '',
				search: `${g.title} felles ${g.contributors.join(' ')}`.toLowerCase(),
			})),
			...seenUsers.map((u, i) => {
				const sum = seenAll[i];
				return {
					attr: `data-list-seen="${esc(u)}"`,
					groups: u === me ? ['mine', 'seen'] : ['others', 'seen'],
					icon: EYE,
					title: `Sett – ${u}`,
					sub: `${filmer(sum.count)}${sum.avg ? ` · snitt ${sum.avg}/10` : ''}`,
					posters: sum.posters,
					empty: EYE,
					count: sum.count,
					updated: '',
					search: `sett ${u}`.toLowerCase(),
				};
			}),
		];
		listsUi.items.push(
			...seenUsers
				.map((u, i) => ({ u, sum: wantAll[i] }))
				.filter(({ u, sum }) => sum.count || u === me) // tomme «Vil se» vises bare for deg selv
				.map(({ u, sum }) => ({
					attr: `data-list-want="${esc(u)}"`,
					groups: u === me ? ['mine', 'want'] : ['others', 'want'],
					icon: ik('target'),
					title: `Vil se – ${u}`,
					sub: filmer(sum.count),
					posters: sum.posters,
					empty: ik('target'),
					count: sum.count,
					updated: '',
					search: `vil se watchlist ${u}`.toLowerCase(),
				})),
		);
		// «Å rette»: egen linje over plakatveggen, synlig uansett filter
		$('#lists-fix').classList.toggle('hidden', !fixSum.count);
		$('#lists-fix').innerHTML = fixSum.count
			? `${ik('wrench')} <b>${fixSum.count} ${fixSum.count === 1 ? 'film' : 'filmer'} å rette</b> <span class="text-slate-400">– ble ikke funnet ved import</span> <span class="float-right text-amber-300">→</span>`
			: '';
		if (!me && listsUi.filter !== 'all' && listsUi.filter !== 'combined') listsUi.filter = 'all';
		renderLists();
	} catch (err) {
		$('#lists-status').textContent = err.message;
	}
}

$('#lists-filter').addEventListener('click', (e) => {
	const b = e.target.closest('[data-lists-filter]');
	if (!b) return;
	listsUi.filter = b.dataset.listsFilter;
	try {
		localStorage.setItem('filmtips_lists_filter', listsUi.filter);
	} catch {}
	renderLists();
});
$('#lists-sort').addEventListener('change', (e) => {
	listsUi.sort = e.target.value;
	try {
		localStorage.setItem('filmtips_lists_sort', listsUi.sort);
	} catch {}
	renderLists();
});
$('#lists-q').addEventListener('input', (e) => {
	listsUi.q = e.target.value.trim();
	renderLists();
});

$('#list-new').addEventListener('click', () => {
	if (!me) return alert('Velg navnet ditt først.');
	const box = $('#list-create');
	box.innerHTML = listFormHtml();
	box.classList.remove('hidden');
	box.querySelector('[name=title]').focus();
});

$('#lists-list').addEventListener('click', (e) => {
	const wb = e.target.closest('[data-list-want]');
	if (wb) {
		wantState.user = wb.dataset.listWant;
		listsSub = 'want';
		applyListsSub();
		return;
	}
	const sb = e.target.closest('[data-list-seen]');
	if (sb) {
		seenState.user = sb.dataset.listSeen;
		listsSub = 'seen';
		applyListsSub();
		return;
	}
	const cb = e.target.closest('[data-combined]');
	if (cb) return openCombined(cb.dataset.combined);
	const b = e.target.closest('[data-list]');
	if (b) openList(Number(b.dataset.list));
});

$('#list-back').addEventListener('click', () => {
	listId = null;
	combinedKey = null;
	$('#list-results').innerHTML = '';
	$('#list-q').value = '';
	loadLists();
});

// Plakatvisning i lister (samme valg som Søk og Bibliotek): nummer i hjørnet, ◀ ▶ ✕ under kortet for dem som kan endre
// bottom: legges nederst i kortet, så det står på linje på tvers av kortene i samme rad (f.eks. rollene på personsiden)
function listGridCard({ attr, cls = 'list-movie', poster, title, year, tv, rating, formats, runtime, genres, rank, controls = '', extra = '', bottom = '' }) {
	const meta = `${esc(year ?? '')}${tv ? ' · TV' : ''}`;
	return `<div class="flex flex-col">
		<button ${attr} class="${cls} flex w-full flex-1 flex-col justify-start text-left bg-slate-800 plakatkort overflow-hidden hover:ring-2 hover:ring-amber-400">
			<div class="relative aspect-[2/3] bg-slate-700">${posterTag(poster, title)}${rank ? `<span class="absolute left-1 top-1 rounded-full bg-slate-900/85 px-2 py-0.5 text-sm font-bold text-amber-300">${rank}</span>` : ''}</div>
			<div class="${bottom ? 'flex flex-1 flex-col ' : ''}p-2">
				${gridTitle(title, rating)}
				<div class="text-xs text-slate-400">${withRuntime(meta, runtime)}</div>
				${genreLine(genres)}${libBadge(formats)}${extra}
				${bottom ? `<div class="pt-1" style="margin-top:auto">${bottom}</div>` : ''}
			</div>
		</button>
		${controls ? `<div class="mt-1 flex justify-center gap-1">${controls}</div>` : ''}
	</div>`;
}

async function openList(id) {
	if (newListInvites.some((l) => l.id === id)) markListKnown([id]);
	listId = id;
	combinedKey = null;
	$('#lists-view').classList.add('hidden');
	$('#list-detail').classList.remove('hidden');
	try {
		const { list, items, can_edit, is_owner, members } = await api(`/api/lists/${id}`);
		currentList = { ...list, members };
		listKeys = new Set(items.map((i) => `${i.media_type}:${i.tmdb_id}`));
		$('#list-head').innerHTML = `
			<h2 class="text-xl font-bold break-words">${esc(list.title)}</h2>
			<div class="text-sm text-slate-400">av ${esc(list.username)}${members.length ? ` · delt med ${esc(members.join(', '))}` : ''} · ${items.length} ${items.length === 1 ? 'film' : 'filmer'}${list.ranked ? ' · rangert' : ''}</div>
			${list.description ? `<p class="text-sm text-slate-300 mt-1 break-words">${esc(list.description)}</p>` : ''}
			${is_owner ? `<div class="mt-3 flex gap-2 overflow-x-auto"><button data-list-edit class="flex-1 shrink-0 rounded-lg bg-slate-800 hover:bg-slate-700 py-2 px-3 text-xs sm:text-sm font-medium whitespace-nowrap">${ik('pencil')} Rediger</button><button data-list-share class="flex-1 shrink-0 rounded-lg bg-slate-800 hover:bg-slate-700 py-2 px-3 text-xs sm:text-sm font-medium whitespace-nowrap">${ik('handshake')} Samarbeid</button><button data-list-delete class="flex-1 shrink-0 rounded-lg bg-slate-800 hover:bg-slate-700 py-2 px-3 text-xs sm:text-sm font-medium whitespace-nowrap text-red-400">${ik('trash-2')} Slett liste</button></div>` : members.includes(me) ? `<div class="mt-3 flex gap-2"><button data-list-leave class="flex-1 rounded-lg bg-slate-800 hover:bg-slate-700 py-2 px-3 text-xs sm:text-sm font-medium whitespace-nowrap text-red-400">Forlat listen</button></div>` : ''}
			<div id="list-share" class="hidden mt-3"></div>`;
		$('#list-add').classList.toggle('hidden', !can_edit);
		if (listShown?.id !== id) facetState.list = null; // ny liste: nullstill nedtrekkene
		listShown = { id, list, items, can_edit };
		renderListItems();
	} catch (err) {
		listId = null;
		alert(err.message);
		loadLists();
	}
}

// Filmene i en åpen liste (openList), med nedtrekkene for sjanger, regissør og karakter (punkt 180)
let listShown = null; // { id, list, items, can_edit }
function renderListItems() {
	const { list, items, can_edit } = listShown;
	const grid = lib.view !== 'list';
	// Nedtrekkene filtrerer bare visningen. Plassnummer og flytteknapper gjelder hele listen, så de følger filmens plass,
	// og flytting skjules mens et filter er valgt.
	const shown = renderFacets($('#list-facets'), 'list', items, (r) => r.avg_rating, 'Alle karakterer (snitt)');
	const filtered = facetsActive('list');
	const pos = new Map(items.map((m, i) => [m, i]));
	$('#list-items').innerHTML = shown.length
		? shown
				.map((m) => [m, pos.get(m)])
				.map(([m, i]) =>
					grid
						? listGridCard({
								attr: `data-movie='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path }))}'`,
								poster: m.poster_path,
								title: m.title,
								year: m.year,
								tv: m.media_type === 'tv',
								rating: m.avg_rating,
								formats: m.library_formats,
								runtime: m.runtime,
					genres: m.genres,
								rank: list.ranked ? i + 1 : 0,
								controls: can_edit
									? `${list.ranked && !filtered ? `<button data-item-move="${m.id}" data-dir="up" ${i === 0 ? 'disabled' : ''} class="px-2 py-0.5 text-slate-300 disabled:opacity-25" aria-label="Flytt opp">◀</button><button data-item-move="${m.id}" data-dir="down" ${i === items.length - 1 ? 'disabled' : ''} class="px-2 py-0.5 text-slate-300 disabled:opacity-25" aria-label="Flytt ned">▶</button>` : ''}<button data-item-del="${m.id}" class="px-2 py-0.5 text-red-400" aria-label="Fjern fra listen">✕</button>`
									: '',
							})
						: filmRow({
						attr: `data-movie='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path }))}'`,
						cls: 'list-movie',
						poster: m.poster_path,
						title: m.title,
						directors: m.director,
						year: m.year,
						tv: m.media_type === 'tv',
						rating: m.avg_rating,
						formats: m.library_formats,
						runtime: m.runtime,
					genres: m.genres,
						right: m.added_day ? `Lagt til: ${esc(fmtDay(m.added_day))}` : '',
						lead: list.ranked ? `<div class="flex w-9 shrink-0 items-center justify-center text-lg font-bold text-amber-300">${i + 1}</div>` : '',
						trail: can_edit
							? `<div class="flex shrink-0 flex-col items-center justify-center gap-0.5 pr-1">
				${list.ranked && !filtered ? `<button data-item-move="${m.id}" data-dir="up" ${i === 0 ? 'disabled' : ''} class="px-2 py-1 text-slate-300 disabled:opacity-25" aria-label="Flytt opp">▲</button><button data-item-move="${m.id}" data-dir="down" ${i === items.length - 1 ? 'disabled' : ''} class="px-2 py-1 text-slate-300 disabled:opacity-25" aria-label="Flytt ned">▼</button>` : ''}
				<button data-item-del="${m.id}" class="px-2 py-1 text-red-400" aria-label="Fjern fra listen">✕</button>
			</div>`
							: '',
					}),
				)
				.join('')
		: items.length
			? '<p class="p-3 text-sm text-slate-400">Ingen filmer i listen passer filtrene.</p>'
			: `<p class="p-3 text-sm text-slate-400">${can_edit ? 'Ingen filmer ennå. Søk over for å legge til.' : 'Ingen filmer i listen ennå.'}</p>`;
}
bindFacets($('#list-facets'), 'list', () => listShown && renderListItems());

// Samarbeid: eieren legger til og fjerner medlemmer direkte
function renderShare() {
	const others = users.filter((u) => u !== currentList.username);
	const members = currentList.members ?? [];
	$('#list-share').innerHTML = `<div class="bg-slate-800 rounded-xl p-3">
		<div class="text-sm text-slate-300 mb-2">Alle som er med kan legge til, fjerne og flytte filmer. Bare du kan endre navn, slette listen og styre hvem som er med.</div>
		<div class="flex flex-wrap gap-2">${others
			.map((u) => (members.includes(u)
				? `<button data-member-remove="${esc(u)}" class="rounded-full bg-amber-400 text-slate-900 text-sm px-3 py-1">${esc(u)} ✓ Fjern</button>`
				: `<button data-member-add="${esc(u)}" class="rounded-full bg-slate-900 border border-slate-700 text-sm px-3 py-1 hover:border-amber-400">＋ ${esc(u)}</button>`))
			.join('')}</div>
		<button data-list-share-close class="mt-2 text-sm text-slate-400 underline">Lukk</button>
	</div>`;
}

// Felles liste: lister med samme navn slått sammen, rangert etter plassering og antall lister
async function openCombined(key) {
	combinedKey = key;
	listId = null;
	listShown = null;
	$('#list-facets').innerHTML = ''; // nedtrekkene gjelder bare vanlige lister
	$('#lists-view').classList.add('hidden');
	$('#list-detail').classList.remove('hidden');
	$('#list-add').classList.add('hidden');
	$('#list-edit').classList.add('hidden');
	try {
		const g = (await api('/api/lists/combined')).results.find((x) => x.key === key);
		if (!g) {
			combinedKey = null;
			return loadLists();
		}
		$('#list-head').innerHTML = `
			<h2 class="text-xl font-bold break-words">${ik('handshake')} ${esc(g.title)} – felles</h2>
			<div class="text-sm text-slate-400">${g.list_count} lister fra ${esc(g.contributors.join(', '))} · ${g.film_count} filmer</div>
			<p class="text-sm text-slate-300 mt-1">Slått sammen automatisk og oppdateres når listene endres. Plassering teller mest, men filmer som er med på flere lister får bonus.</p>
			${me ? `<div class="mt-3 flex gap-2"><button data-combined-save class="flex-1 rounded-lg bg-slate-800 hover:bg-slate-700 py-2 px-3 text-xs sm:text-sm font-medium whitespace-nowrap">${ik('save')} Lagre som min liste</button></div>` : ''}`;
		const grid = lib.view !== 'list';
		$('#list-items').innerHTML = g.films
			.map((m, i) =>
				grid
					? listGridCard({
							attr: `data-movie='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path }))}'`,
							poster: m.poster_path,
							title: m.title,
							year: m.year,
							tv: m.media_type === 'tv',
							runtime: m.runtime,
					genres: m.genres,
							rank: i + 1,
							extra: `<div class="mt-1 text-xs text-slate-500">${m.score} p · på ${m.lists} av ${g.list_count}</div>`,
						})
					: filmRow({
					attr: `data-movie='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path }))}'`,
					cls: 'list-movie',
					poster: m.poster_path,
					title: m.title,
					directors: m.director,
					year: m.year,
					tv: m.media_type === 'tv',
					runtime: m.runtime,
					genres: m.genres,
					lead: `<div class="flex w-9 shrink-0 items-center justify-center text-lg font-bold text-amber-300">${i + 1}</div>`,
					notes: `<div class="text-xs text-slate-500">${m.places.map((p) => `${esc(p.user)}${p.place ? ` #${p.place}` : ''}`).join(' · ')}</div>`,
					right: `på ${m.lists} av ${g.list_count} lister · <b class="text-slate-200">${m.score} p</b>`,
				}),
			)
			.join('');
	} catch (err) {
		combinedKey = null;
		alert(err.message);
		loadLists();
	}
}

// Lagre felleslisten som en vanlig, rangert liste (øyeblikksbilde). Navnet må være et annet enn fellesnavnet.
async function saveCombined() {
	const g = combinedCache.find((x) => x.key === combinedKey);
	const today = new Date().toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' });
	const base = g ? g.title : 'Felles';
	const title = prompt('Navn på din nye liste (må være et annet enn felleslisten):', `${base} – felles ${today}`);
	if (title === null) return;
	try {
		const r = await api('/api/lists/combined/save', {
			method: 'POST',
			body: JSON.stringify({
				username: me,
				key: combinedKey,
				title,
				description: g ? `Lagret fra felleslisten «${g.title}» ${today} (${g.list_count} lister fra ${g.contributors.join(', ')})` : '',
			}),
		});
		alert(`Lagret som «${title.trim()}» med ${r.count} filmer. Listen endres ikke når de andre listene endres.`);
		openList(r.id);
	} catch (err) {
		alert(err.message);
	}
}

// Skjema: opprett, rediger, avbryt
$('#tab-lists').addEventListener('submit', async (e) => {
	const form = e.target.closest('[data-list-form]');
	if (!form) return;
	e.preventDefault();
	const errEl = form.querySelector('[data-list-err]');
	errEl.classList.add('hidden');
	const f = form.elements; // merk: form.title er attributtet «title», ikke feltet
	const body = { title: f.title.value, description: f.description.value, ranked: f.ranked.checked };
	try {
		if (form.dataset.listForm) {
			await api(`/api/lists/${form.dataset.listForm}`, { method: 'PATCH', body: JSON.stringify(body) });
			$('#list-edit').classList.add('hidden');
			openList(Number(form.dataset.listForm));
		} else {
			const r = await api('/api/lists', { method: 'POST', body: JSON.stringify({ ...body, username: me }) });
			$('#list-create').classList.add('hidden');
			openList(r.id);
		}
	} catch (err) {
		errEl.textContent = err.message;
		errEl.classList.remove('hidden');
	}
});

$('#tab-lists').addEventListener('click', async (e) => {
	if (e.target.closest('[data-combined-save]')) return saveCombined();
	if (e.target.closest('[data-list-cancel]')) {
		$('#list-create').classList.add('hidden');
		$('#list-edit').classList.add('hidden');
		return;
	}
	if (e.target.closest('[data-list-edit]')) {
		$('#list-edit').innerHTML = listFormHtml(currentList);
		$('#list-edit').classList.remove('hidden');
		return;
	}
	if (e.target.closest('[data-list-share]')) {
		renderShare();
		$('#list-share').classList.toggle('hidden');
		return;
	}
	if (e.target.closest('[data-list-share-close]')) return $('#list-share').classList.add('hidden');
	const madd = e.target.closest('[data-member-add]');
	const mrem = e.target.closest('[data-member-remove]');
	if (madd || mrem) {
		try {
			const r = madd
				? await api(`/api/lists/${listId}/members`, { method: 'POST', body: JSON.stringify({ username: madd.dataset.memberAdd }) })
				: await api(`/api/lists/${listId}/members/${encodeURIComponent(mrem.dataset.memberRemove)}`, { method: 'DELETE' });
			currentList.members = r.members;
			await openList(listId);
			renderShare();
			$('#list-share').classList.remove('hidden');
		} catch (err) {
			alert(err.message);
		}
		return;
	}
	if (e.target.closest('[data-list-leave]')) {
		if (!confirm(`Forlate listen «${currentList.title}»? Filmene blir værende i listen.`)) return;
		try {
			await api(`/api/lists/${listId}/members/${encodeURIComponent(me)}`, { method: 'DELETE' });
			listId = null;
			loadLists();
		} catch (err) {
			alert(err.message);
		}
		return;
	}
	if (e.target.closest('[data-list-delete]')) {
		if (!confirm(`Slette listen «${currentList.title}»?`)) return;
		try {
			await api(`/api/lists/${listId}`, { method: 'DELETE' });
			listId = null;
			loadLists();
		} catch (err) {
			alert(err.message);
		}
		return;
	}
	const del = e.target.closest('[data-item-del]');
	if (del) {
		try {
			await api(`/api/lists/${listId}/items/${del.dataset.itemDel}`, { method: 'DELETE' });
			openList(listId);
		} catch (err) {
			alert(err.message);
		}
		return;
	}
	const mv = e.target.closest('[data-item-move]');
	if (mv) {
		try {
			await api(`/api/lists/${listId}/items/${mv.dataset.itemMove}/move`, { method: 'POST', body: JSON.stringify({ direction: mv.dataset.dir }) });
			openList(listId);
		} catch (err) {
			alert(err.message);
		}
		return;
	}
	const add = e.target.closest('[data-list-add]');
	if (add) {
		add.disabled = true;
		try {
			await api(`/api/lists/${listId}/items`, { method: 'POST', body: add.dataset.listAdd });
			add.textContent = '✓ Lagt til';
			openList(listId);
		} catch (err) {
			add.disabled = false;
			alert(err.message);
		}
		return;
	}
	const mov = e.target.closest('.list-movie');
	if (mov) openMovie(JSON.parse(mov.dataset.movie));
});

// Søk i både biblioteket og TMDB når man legger til filmer
function listResultRow(m, source) {
	const key = `${m.media_type}:${m.tmdb_id}`;
	const already = listKeys.has(key);
	const data = esc(JSON.stringify({ tmdb_id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year || null, poster_path: m.poster_path }));
	const action = !m.tmdb_id
		? '<span class="shrink-0 text-xs text-slate-500">ikke i TMDB</span>'
		: already
			? '<span class="shrink-0 text-xs text-emerald-300">✓ I listen</span>'
			: `<button data-list-add='${data}' class="shrink-0 rounded-full bg-amber-400 text-slate-900 text-sm font-semibold px-3 py-1">＋ Legg til</button>`;
	const extra = source === 'lib' ? `<div class="text-xs text-emerald-300">${ik('disc-3')} ${esc(String(m.formats || '').split('|').map(fmtLabel).join(' · '))}</div>` : libBadge(m.library_formats);
	return `<div class="flex items-center gap-3 bg-slate-800 rounded-xl p-2">
		<div class="w-10 shrink-0 aspect-[2/3] bg-slate-700 overflow-hidden">${posterTag(m.poster_path, m.title, 'w92')}</div>
		<div class="min-w-0 flex-1">
			<div class="text-sm font-medium leading-tight">${esc(m.title)}</div>
			<div class="text-xs text-slate-400">${esc(m.year ?? '')}${m.media_type === 'tv' ? ' · TV' : ''}</div>
			${extra}
		</div>
		${action}
	</div>`;
}

$('#list-q').addEventListener('input', (e) => {
	clearTimeout(listTimer);
	const q = e.target.value.trim();
	if (q.length < 2) {
		$('#list-results').innerHTML = '';
		return;
	}
	listTimer = setTimeout(async () => {
		$('#list-results').innerHTML = '<p class="text-sm text-slate-400">Søker…</p>';
		const [lib, tmdb] = await Promise.allSettled([
			api('/api/library?limit=8&count=0&q=' + encodeURIComponent(q)),
			api('/api/search?type=multi&q=' + encodeURIComponent(q)),
		]);
		const libRows = lib.status === 'fulfilled' ? lib.value.results.map((m) => ({ ...m, title: m.tmdb_title || m.title })) : [];
		const tmdbRows = tmdb.status === 'fulfilled' ? tmdb.value.results.map((m) => ({ ...m, tmdb_id: m.id })) : [];
		const section = (title, rows, source, empty) =>
			`<h4 class="text-xs font-semibold text-slate-400 mt-2">${title}</h4>` +
			(rows.length ? rows.map((m) => listResultRow(m, source)).join('') : `<p class="text-sm text-slate-500">${empty}</p>`);
		$('#list-results').innerHTML =
			section(`${ik('disc-3')} Fra biblioteket`, libRows, 'lib', lib.status === 'fulfilled' ? 'Ingen treff i biblioteket.' : 'Kunne ikke søke i biblioteket.') +
			section(`${ik('globe')} Fra TMDB`, tmdbRows, 'tmdb', tmdb.status === 'fulfilled' ? 'Ingen treff i TMDB.' : 'Kunne ikke søke i TMDB.');
	}, 350);
});

/* ---------- Hvordan og når en film ble sett ---------- */
const SEEN_HOW = [['kino', 'Kino'], ['streaming', 'Streaming'], ['bluray', 'Blu-ray'], ['4k', '4K UHD'], ['dvd', 'DVD'], ['fil', 'Fil / digital kopi'], ['tv', 'TV-sending'], ['annet', 'Annet']];
const howLabel = (v) => SEEN_HOW.find(([k]) => k === v)?.[1] ?? '';
const fmtDay = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/* ---------- Sett og karakterer per bruker ---------- */
const seenState = { user: '', filter: 'all', how: '', sort: 'recent', q: '', rows: [], limit: 200, partial: false, total: 0, rated: 0, cache: {}, load: 0 }; // limit: antall rader som vises (200 om gangen)

// Sett-listen hentes i to steg (punkt 182): de 200 nyeste først, så de vises med en gang, og resten etterpå. Filtre og
// antall i nedtrekkene trenger hele listen og kommer når alt er hentet. Listen huskes per bruker, så neste gang vises
// den med en gang og oppdateres i bakgrunnen.
const SEEN_FIRST = 200;
async function loadSeen() {
	$('#seen-user').innerHTML = users.map((u) => `<option>${esc(u)}</option>`).join('');
	if (!users.includes(seenState.user)) seenState.user = users.includes(me) ? me : users[0] || '';
	$('#seen-user').value = seenState.user;
	$('#seen-sort').value = seenState.sort;
	$('#seen-how-filter').innerHTML = '<option value="">Alle visninger</option>' + SEEN_HOW.map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
	$('#seen-how-filter').value = seenState.how;
	if (!seenState.user) return;
	const user = seenState.user;
	const load = ++seenState.load;
	const current = () => load === seenState.load && user === seenState.user;
	const url = (qs) => `/api/films/${encodeURIComponent(user)}?${qs}`;
	const show = (rows, partial, data) => {
		if (!current()) return;
		seenState.rows = rows;
		seenState.partial = partial;
		seenState.total = data.total ?? rows.length;
		seenState.rated = data.rated ?? 0;
		renderSeen();
	};
	try {
		const cached = seenState.cache[user];
		if (cached) {
			// Vist før: tegn den lagrede listen med en gang, og bytt til ny når den er hentet (plassen i listen beholdes)
			if (seenState.rows !== cached.rows) ((seenState.limit = SEEN_FIRST), show(cached.rows, false, cached));
			const data = await api(url('limit=20000'));
			seenState.cache[user] = { rows: data.results, total: data.total, rated: data.rated };
			return show(data.results, false, data);
		}
		$('#seen-status').textContent = 'Henter…';
		const first = await api(url(`limit=${SEEN_FIRST}`));
		if (!current()) return;
		seenState.limit = SEEN_FIRST;
		const done = first.results.length >= (first.total ?? 0);
		show(first.results, !done, first);
		if (done) return void (seenState.cache[user] = { rows: first.results, total: first.total, rated: first.rated });
		const rest = await api(url(`offset=${first.results.length}`));
		const rows = [...first.results, ...rest.results];
		seenState.cache[user] = { rows, total: rest.total, rated: rest.rated };
		show(rows, false, rest);
	} catch (err) {
		if (current()) $('#seen-status').textContent = err.message;
	}
}

function renderSeen() {
	const all = seenState.rows;
	const partial = seenState.partial; // bare de første 200 er hentet; tallene kommer fra serveren
	const rated = all.filter((r) => r.rating);
	const total = partial ? seenState.total : all.length;
	const ratedN = partial ? seenState.rated : rated.length;
	const avg = !partial && rated.length ? Math.round((rated.reduce((a, r) => a + r.rating, 0) / rated.length) * 10) / 10 : null;
	const chip = (k, label) =>
		`<button data-seen-filter="${k}" class="rounded-full px-3 py-1 text-xs ${seenState.filter === k ? 'bg-amber-400 text-slate-900' : 'bg-slate-800 text-slate-300'}">${label}</button>`;
	$('#seen-filters').innerHTML = chip('all', `Alle (${total})`) + chip('rated', `Med karakter (${ratedN})`) + chip('unrated', `Uten karakter (${total - ratedN})`);

	const q = seenState.q.toLowerCase();
	let rows = all.filter(
		(r) =>
			(seenState.filter === 'rated' ? r.rating : seenState.filter === 'unrated' ? !r.rating : true) &&
			(!seenState.how || r.viewings.some((v) => v.how === seenState.how)) &&
			(!q || r.title.toLowerCase().includes(q)),
	);
	if (partial) {
		// Nedtrekkene trenger alle filmene for riktige antall; valgte filtre brukes likevel på de som er hentet
		const f = facetsOf('seen');
		rows = rows.filter((r) => facetFits(r, f, (x) => x.rating));
		$('#seen-facets').innerHTML = '<p class="text-xs text-slate-500">Henter resten av filmene før sjanger-, regissør- og karakterfiltrene vises …</p>';
	} else rows = renderFacets($('#seen-facets'), 'seen', rows, (r) => r.rating, 'Alle karakterer (min)');
	const byTitle = (a, b) => a.title.localeCompare(b.title, 'nb');
	if (seenState.sort === 'title') rows = [...rows].sort(byTitle);
	else if (seenState.sort === 'rating') rows = [...rows].sort((a, b) => (b.rating || 0) - (a.rating || 0) || byTitle(a, b));
	else if (seenState.sort === 'rating_asc') rows = [...rows].sort((a, b) => (a.rating || 99) - (b.rating || 99) || byTitle(a, b));

	$('#seen-status').textContent = total
		? `${seenState.user}: ${total} sette · ${ratedN} med karakter${avg ? ` · snitt ${avg}/10` : ''}` +
			(partial ? ` · henter resten (${all.length} av ${total} hentet) …` : rows.length < all.length ? ` · ${rows.length} vises` : '')
		: `${seenState.user} har ikke sett eller gitt karakter på noen filmer ennå.`;
	const more = rows.length - seenState.limit;
	const grid = lib.view !== 'list';
	$('#seen-list').innerHTML = rows
		.slice(0, seenState.limit)
		.map((m) => {
			const v0 = m.viewings[0];
			if (grid)
				return listGridCard({
					attr: `data-movie='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path }))}'`,
					cls: 'seen-movie',
					poster: m.poster_path,
					title: m.title,
					year: m.year,
					tv: m.media_type === 'tv',
					rating: m.rating,
					formats: m.library_formats,
					runtime: m.runtime,
					genres: m.genres,
					extra: `<div class="mt-1 text-xs text-slate-500">${[v0?.seen_on ? esc(fmtDay(v0.seen_on)) : '', m.viewings.length > 1 ? `${m.viewings.length} visninger` : '', m.rating ? '' : 'uten karakter'].filter(Boolean).join(' · ')}</div>`,
				});
			return filmRow({
				attr: `data-movie='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path }))}'`,
				cls: 'seen-movie',
				poster: m.poster_path,
				title: m.title,
				directors: m.director,
				year: m.year,
				tv: m.media_type === 'tv',
				rating: m.rating,
				ratingTitle: `Karakter fra ${esc(seenState.user)}`,
				formats: m.library_formats,
				runtime: m.runtime,
					genres: m.genres,
				notes: m.rating ? '' : `<div class="text-xs text-slate-400">${EYE} Sett, uten karakter</div>`,
				right: [esc(howLabel(v0?.how)), v0?.seen_on ? esc(fmtDay(v0.seen_on)) : '', m.viewings.length > 1 ? `${m.viewings.length} visninger` : ''].filter(Boolean).join(' · '),
			});
		})
		.join('') +
		(more > 0 ? `<button id="seen-more" class="col-span-full w-full py-3 text-sm text-amber-300 hover:text-amber-200">Vis flere (${more} til)</button>` : '');
}
// Nytt filter, søk, sortering eller person: start på de 200 første igjen
const renderSeenFromTop = () => ((seenState.limit = 200), renderSeen());

/* ---------- «Å rette»: filmer som ikke ble funnet ved import ---------- */
const fixState = { rows: [], hits: {} };
$('#lists-fix').addEventListener('click', () => {
	listsSub = 'fix';
	applyListsSub();
});
$('#fix-back').addEventListener('click', () => {
	listsSub = 'lists';
	applyListsSub();
});
async function loadFix() {
	$('#fix-status').textContent = 'Henter…';
	$('#fix-list').innerHTML = '';
	if (!me) return ($('#fix-status').textContent = 'Velg navnet ditt øverst først.');
	try {
		const { results } = await api(`/api/import/fix?username=${encodeURIComponent(me)}`);
		fixState.rows = results;
		fixState.hits = {};
		renderFix();
	} catch (err) {
		$('#fix-status').textContent = err.message;
	}
}
function fixGroup(r) {
	return r.kind === 'list' ? `Liste: ${r.list_title || r.source || 'slettet liste'}` : r.kind === 'seen' ? 'Sett og karakterer' : 'Vil se';
}
function renderFix() {
	const rows = fixState.rows;
	$('#fix-status').textContent = rows.length ? `${rows.length} ${rows.length === 1 ? 'film' : 'filmer'} å rette.` : 'Ingenting å rette.';
	let last = null;
	$('#fix-list').innerHTML = rows
		.map((r) => {
			const g = fixGroup(r);
			const head = g !== last ? `<h3 class="pt-3 text-sm font-semibold text-amber-300">${esc(g)}</h3>` : '';
			last = g;
			const dates = r.dates ? JSON.parse(r.dates) : [];
			const detail = [
				r.kind === 'list' && r.position ? `plass ${r.position}` : '',
				r.rating ? `${ik('star', 'ik-fylt')} ${r.rating}` : '',
				dates.length ? `${dates.length} ${dates.length === 1 ? 'visning' : 'visninger'}` : '',
				r.added ? `lagt til ${esc(fmtDay(r.added))}` : '',
			]
				.filter(Boolean)
				.join(' · ');
			return `${head}<div class="rounded-lg border border-slate-700 p-2" data-fix-row="${r.id}">
				<div class="flex items-start justify-between gap-2">
					<div class="text-sm">${esc(r.name)}${r.year ? ` <span class="text-slate-400">(${r.year})</span>` : ''}${detail ? `<div class="text-xs text-slate-400">${detail}</div>` : ''}</div>
					<button data-fix-del class="px-2 py-1 text-red-400" aria-label="Fjern fra «Å rette»">✕</button>
				</div>
				<div class="mt-1 flex gap-2"><input data-fix-q value="${esc(r.name)}" class="min-w-0 flex-1 rounded-lg bg-slate-800 border border-slate-700 px-2 py-1 text-sm" /><button data-fix-search class="rounded-full border border-slate-700 px-3 py-1 text-sm text-slate-300">Søk</button></div>
				<div data-fix-hits class="mt-1 space-y-1"></div>
			</div>`;
		})
		.join('');
}
async function fixSearch(row) {
	const box = row.querySelector('[data-fix-hits]');
	const q = row.querySelector('[data-fix-q]').value.trim();
	if (q.length < 2) return;
	box.innerHTML = '<p class="text-xs text-slate-400">Søker…</p>';
	try {
		const { results } = await api('/api/search?type=multi&q=' + encodeURIComponent(q));
		fixState.hits[row.dataset.fixRow] = results.slice(0, 6);
		box.innerHTML = results.length
			? results
					.slice(0, 6)
					.map(
						(h, j) => `<button data-fix-pick="${j}" class="flex w-full items-center gap-2 rounded-lg p-1 text-left text-sm hover:bg-slate-700">
					<div class="h-12 w-8 shrink-0 overflow-hidden bg-slate-700">${h.poster_path ? `<img src="${posterSrc(h.poster_path, 'w92')}" alt="" class="h-full w-full object-cover" />` : ''}</div>
					<span>${esc(h.title)}${h.year ? ` <span class="text-slate-400">(${esc(h.year)}${h.media_type === 'tv' ? ' · TV' : ''})</span>` : h.media_type === 'tv' ? ' <span class="text-slate-400">(TV)</span>' : ''}${h.director ? `<br><span class="text-xs text-slate-400">${esc(h.director.split('|')[0])}</span>` : ''}</span></button>`,
					)
					.join('')
			: '<p class="text-xs text-slate-400">Ingen treff. Prøv en annen tittel (f.eks. originaltittelen).</p>';
	} catch (err) {
		box.innerHTML = `<p class="text-xs text-rose-400">${esc(err.message)}</p>`;
	}
}
$('#fix-list').addEventListener('keydown', (e) => {
	if (e.key === 'Enter' && e.target.matches('[data-fix-q]')) fixSearch(e.target.closest('[data-fix-row]'));
});
$('#fix-list').addEventListener('click', async (e) => {
	const row = e.target.closest('[data-fix-row]');
	if (!row) return;
	const id = Number(row.dataset.fixRow);
	if (e.target.closest('[data-fix-search]')) return fixSearch(row);
	try {
		if (e.target.closest('[data-fix-del]')) {
			await api(`/api/import/fix/${id}?username=${encodeURIComponent(me)}`, { method: 'DELETE' });
		} else {
			const pick = e.target.closest('[data-fix-pick]');
			if (!pick) return;
			const h = fixState.hits[id][Number(pick.dataset.fixPick)];
			const r = await api(`/api/import/fix/${id}/resolve`, {
				method: 'POST',
				body: JSON.stringify({ username: me, tmdb_id: h.id, media_type: h.media_type || 'movie', title: h.title, year: h.year || null, poster_path: h.poster_path || null }),
			});
			if (r.note) alert(r.note);
		}
		// Plassene i samme liste kan ha flyttet seg; hent på nytt
		await loadFix();
	} catch (err) {
		alert(err.message);
	}
});

/* ---------- «Vil se» (watchlist) ---------- */
const wantState = { user: '', sort: 'recent', q: '', rows: [], limit: 200 };
async function loadWant() {
	$('#want-user').innerHTML = users.map((u) => `<option>${esc(u)}</option>`).join('');
	if (!users.includes(wantState.user)) wantState.user = users.includes(me) ? me : users[0] || '';
	$('#want-user').value = wantState.user;
	$('#want-sort').value = wantState.sort;
	if (!wantState.user) return;
	$('#want-status').textContent = 'Henter…';
	try {
		const { results } = await api(`/api/watchlist/${encodeURIComponent(wantState.user)}`);
		wantState.rows = results;
		wantState.limit = 200;
		renderWant();
	} catch (err) {
		$('#want-status').textContent = err.message;
	}
}
function renderWant() {
	const all = wantState.rows;
	const q = wantState.q.toLowerCase();
	let rows = q ? all.filter((r) => r.title.toLowerCase().includes(q) || String(r.director ?? '').toLowerCase().includes(q)) : all;
	rows = renderFacets($('#want-facets'), 'want', rows, (r) => r.avg_rating, 'Alle karakterer (snitt)');
	if (wantState.sort === 'title') rows = [...rows].sort((a, b) => a.title.localeCompare(b.title, 'nb'));
	else if (wantState.sort === 'year') rows = [...rows].sort((a, b) => String(b.year ?? '').localeCompare(String(a.year ?? '')));
	else if (wantState.sort === 'rating') rows = [...rows].sort((a, b) => (b.avg_rating || 0) - (a.avg_rating || 0));
	const own = wantState.user === me;
	$('#want-status').textContent = all.length
		? `${wantState.user} vil se ${all.length} ${all.length === 1 ? 'film' : 'filmer'}${rows.length < all.length ? ` · ${rows.length} treff` : ''}`
		: own
			? 'Ingen filmer på «Vil se» ennå. Trykk «Vil se» i et filmvindu, eller importer watchlist fra Letterboxd.'
			: `${wantState.user} har ingen filmer på «Vil se».`;
	const more = rows.length - wantState.limit;
	const grid = lib.view !== 'list';
	const delBtn = (m) => `<button data-want-del='${esc(JSON.stringify({ tmdb_id: m.tmdb_id, media_type: m.media_type }))}' class="px-2 py-1 text-red-400" aria-label="Fjern fra Vil se">✕</button>`;
	$('#want-list').innerHTML =
		rows
			.slice(0, wantState.limit)
			.map((m) =>
				grid
					? listGridCard({
							attr: `data-movie='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path }))}'`,
							cls: 'want-movie',
							poster: m.poster_path,
							title: m.title,
							year: m.year,
							tv: m.media_type === 'tv',
							rating: m.avg_rating,
							formats: m.library_formats,
							runtime: m.runtime,
					genres: m.genres,
							controls: own ? delBtn(m) : '',
						})
					: filmRow({
					attr: `data-movie='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path }))}'`,
					cls: 'want-movie',
					poster: m.poster_path,
					title: m.title,
					directors: m.director,
					year: m.year,
					tv: m.media_type === 'tv',
					rating: m.avg_rating,
					formats: m.library_formats,
					runtime: m.runtime,
					genres: m.genres,
					right: m.added_day ? `Lagt til: ${esc(fmtDay(m.added_day))}` : '',
					trail: own
						? `<div class="flex shrink-0 items-center pr-1"><button data-want-del='${esc(JSON.stringify({ tmdb_id: m.tmdb_id, media_type: m.media_type }))}' class="px-2 py-1 text-red-400" aria-label="Fjern fra Vil se">✕</button></div>`
						: '',
				}),
			)
			.join('') + (more > 0 ? `<button id="want-more" class="col-span-full w-full py-3 text-sm text-amber-300 hover:text-amber-200">Vis flere (${more} til)</button>` : '');
}
bindFacets($('#want-facets'), 'want', () => ((wantState.limit = 200), renderWant()));
bindFacets($('#seen-facets'), 'seen', () => renderSeenFromTop());
$('#want-user').addEventListener('change', (e) => {
	wantState.user = e.target.value;
	loadWant();
});
$('#want-sort').addEventListener('change', (e) => {
	wantState.sort = e.target.value;
	wantState.limit = 200;
	renderWant();
});
$('#want-q').addEventListener('input', (e) => {
	wantState.q = e.target.value.trim();
	wantState.limit = 200;
	renderWant();
});
$('#want-list').addEventListener('click', async (e) => {
	if (e.target.closest('#want-more')) return ((wantState.limit += 200), renderWant());
	const del = e.target.closest('[data-want-del]');
	if (del) {
		try {
			await api('/api/watchlist', { method: 'POST', body: JSON.stringify({ ...JSON.parse(del.dataset.wantDel), username: me, want: false }) });
			loadWant();
		} catch (err) {
			alert(err.message);
		}
		return;
	}
	const b = e.target.closest('.want-movie');
	if (b) openMovie(JSON.parse(b.dataset.movie));
});

$('#seen-user').addEventListener('change', (e) => {
	seenState.user = e.target.value;
	loadSeen();
});
$('#seen-sort').addEventListener('change', (e) => {
	seenState.sort = e.target.value;
	renderSeenFromTop();
});
$('#seen-how-filter').addEventListener('change', (e) => {
	seenState.how = e.target.value;
	renderSeenFromTop();
});
$('#seen-q').addEventListener('input', (e) => {
	seenState.q = e.target.value.trim();
	renderSeenFromTop();
});
$('#seen-filters').addEventListener('click', (e) => {
	const b = e.target.closest('[data-seen-filter]');
	if (!b) return;
	seenState.filter = b.dataset.seenFilter;
	renderSeenFromTop();
});
$('#seen-list').addEventListener('click', (e) => {
	if (e.target.closest('#seen-more')) return ((seenState.limit += 200), renderSeen());
	const b = e.target.closest('.seen-movie');
	if (b) openMovie(JSON.parse(b.dataset.movie));
});

/* ---------- Feed ---------- */
async function loadFeed() {
	$('#feed-status').textContent = 'Henter…';
	try {
		const { results } = await api('/api/recommendations?limit=100');
		$('#feed-status').textContent = results.length ? '' : 'Ingen anbefalinger ennå. Søk opp en film og bli den første!';
		$('#feed').innerHTML = results
			.map(
				(r) => `
			<div class="border-b border-slate-700 bg-slate-800 last:border-b-0">
				${filmRow({
					flat: true,
					attr: `data-movie='${esc(JSON.stringify({ id: r.tmdb_id, title: r.title, poster_path: r.poster_path }))}'`,
					cls: 'movie-feed',
					poster: r.poster_path,
					title: r.title,
					directors: r.director,
					rating: r.rating,
					ratingTitle: `Karakter fra ${esc(r.username)}`,
					formats: r.library_formats,
					runtime: r.runtime,
					notes: r.comment ? `<p class="break-words text-sm text-slate-300">${esc(r.comment)}</p>` : '',
					right: `${esc(r.username)} · ${fmtDate(r.created_at)}`,
				})}
				${commentStrip(r, r.username === me || isAdmin ? `<button data-feed-del="${r.id}" class="px-2 py-1 text-xs text-red-400 hover:underline">Slett</button>` : '')}
			</div>`,
			)
			.join('');
	} catch (err) {
		$('#feed-status').textContent = err.message;
	}
}

$('#feed').addEventListener('submit', threadSubmit);
$('#feed').addEventListener('click', async (e) => {
	if (await threadClick(e)) return;
	const del = e.target.closest('[data-feed-del]');
	if (del) {
		if (!confirm('Slette denne anbefalingen?')) return;
		try {
			await api(`/api/recommendations/${del.dataset.feedDel}?username=${encodeURIComponent(me)}`, { method: 'DELETE' });
			loadFeed();
		} catch (err) {
			alert(err.message);
		}
		return;
	}
	const btn = e.target.closest('.movie-feed');
	if (btn) openMovie(JSON.parse(btn.dataset.movie));
});

/* ---------- Detaljark ---------- */
// Filmvinduet åpnet fra en regissørside: × (og Esc/bakgrunn) går tilbake til regissørlisten i stedet for å lukke alt.
// Kall closeModal(true) når vinduet skal lukkes uansett (f.eks. når man går til en annen fane).
let filmFromDirector = false;
let dirScroll = 0;
function closeModal(force = false) {
	if (force !== true && filmFromDirector && currentModalMovie && dirState.data) return returnToDirector();
	filmFromDirector = false;
	$('#modal').classList.add('hidden');
	document.body.classList.remove('overflow-hidden');
}
$('#modal-close').addEventListener('click', closeModal);
$('#modal').addEventListener('click', (e) => e.target.id === 'modal' && closeModal());
document.addEventListener('keydown', (e) => e.key === 'Escape' && closeModal());

function providerRow(label, list) {
	if (!list?.length) return '';
	return `
		<div class="mb-2">
			<div class="text-xs uppercase tracking-wide text-slate-400 mb-1">${label}</div>
			<div class="flex flex-wrap gap-2">
				${list
					.map(
						(p) => `<img src="${IMG}w92${esc(p.logo_path)}" alt="${esc(p.name)}" title="${esc(p.name)}" class="w-10 h-10 rounded-lg" />`,
					)
					.join('')}
			</div>
		</div>`;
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
		mine = results.filter((l) => l.username === me || (l.members ?? []).includes(me));
	} catch (err) {
		box.textContent = err.message;
		return;
	}
	const others = allLists.filter((l) => l.username !== me && !(l.members ?? []).includes(me) && l.has_item);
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
		<button id="ml-new-toggle" class="mt-2 w-full rounded-lg bg-slate-900 border border-slate-700 hover:border-amber-400 py-2 text-sm font-semibold">${ik('plus')} Opprett ny liste med denne filmen</button>
		<div id="ml-new" class="hidden mt-2 space-y-2">
			<input id="ml-title" maxlength="100" autocomplete="off" placeholder="Navn på ny liste, f.eks. Film noir" class="${INPUT_CLS}" />
			<label class="flex items-center gap-2 text-sm text-slate-300"><input id="ml-ranked" type="checkbox" /> Rangert liste (nummerert)</label>
			<button id="ml-create" class="w-full rounded-lg bg-amber-400 text-slate-900 font-semibold py-2 text-sm">Opprett og legg til</button>
		</div>
		<p id="ml-msg" class="text-sm mt-2 ${message ? 'text-emerald-300' : 'hidden'}">${esc(message)}</p>
		${
			others.length
				? `<h4 class="mt-4 mb-1 text-xs font-semibold text-slate-400">På andres lister</h4>
		<div class="space-y-1">${others
			.map(
				(l) => `<button type="button" data-ml-open="${l.id}" class="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-left text-sm hover:border-amber-400">
			<span class="min-w-0 break-words"><span class="text-slate-100">${esc(l.title)}</span> <span class="text-slate-400">· ${esc(l.username)}${l.ranked ? ` · nr. ${l.item_rank}` : ''}</span></span>
			<span class="shrink-0 font-semibold text-amber-300">Åpne →</span>
		</button>`,
			)
			.join('')}</div>`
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
function starPicker(value) {
	const star = (i) => `<span class="star-cell" data-i="${i}">
		<svg viewBox="0 0 24 24" class="star-empty" aria-hidden="true"><path d="${STAR_PATH}"/></svg>
		<span class="star-fill"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR_PATH}"/></svg></span>
	</span>`;
	return `<div id="rate-stars" class="star-row mt-1" role="slider" tabindex="0" aria-label="Din karakter" aria-valuemin="1" aria-valuemax="10" aria-valuenow="${value || 0}" aria-valuetext="${starText(value)}">${Array.from({ length: STARS }, (_, i) => star(i)).join('')}</div>
		<div id="rate-value" class="text-sm font-semibold ${value ? 'text-amber-300' : 'text-slate-400'}">${starText(value)}</div>`;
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
			label.className = `text-sm font-semibold ${n ? 'text-amber-300' : 'text-slate-400'}`;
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
	if (onMine) onMine(mine);
	box.innerHTML = `
		${
			me
				? `<label class="mb-3 flex items-center gap-3 text-sm text-slate-200 ${mine ? '' : 'cursor-pointer'}">
			<input id="seen-cb" type="checkbox" ${iSeen ? 'checked' : ''} ${mine ? 'disabled' : ''} class="h-5 w-5 shrink-0 accent-amber-400" />
			<span>${EYE} Jeg har sett denne${mine ? ' <span class="text-xs text-slate-500">(har karakter, regnes som sett)</span>' : ''}</span>
		</label>
		<button id="want-btn" type="button" aria-pressed="${iWant}" title="${iWant ? `Står på «Vil se». Trykk for å fjerne.${iSeen ? ' Fjernes av seg selv når du legger til en ny visning.' : ''}` : iSeen ? 'Legg på «Vil se» for å se den igjen' : 'Legg på «Vil se»'}" class="mb-3 rounded-full px-3 py-1.5 text-sm ${iWant ? 'bg-amber-400 text-slate-900 font-semibold' : 'border border-slate-700 text-slate-300 hover:text-white'}">${ik('target')} Vil se${iSeen ? ' igjen' : ''}</button>`
				: ''
		}
		${
			me && iSeen
				? `<div id="viewings" class="mb-3 -mt-1 space-y-2">
			${
				askHow && !myViews.length
					? `<div class="rounded-lg border border-slate-700 bg-slate-900 p-3">
				<div class="text-sm text-slate-200">Hvordan så du den? <span class="text-xs text-slate-500">(valgfritt)</span></div>
				<div class="mt-2 flex flex-wrap gap-2">${SEEN_HOW.map(([k, l]) => `<button type="button" data-ask-how="${k}" class="rounded-full border border-slate-700 px-3 py-1 text-sm hover:border-amber-400">${l}</button>`).join('')}</div>
				<button type="button" data-ask-skip class="mt-2 text-xs text-slate-400 underline">Hopp over</button>
			</div>`
					: ''
			}
			<div class="text-xs font-semibold text-slate-400">Visninger</div>
			${myViews
				.map(
					(v) => `<div data-view="${v.id}" class="flex flex-wrap items-center gap-2">
				<select data-view-how class="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" title="Hvordan så du den?">
					<option value="">Hvordan?</option>${SEEN_HOW.map(([k, l]) => `<option value="${k}" ${v.how === k ? 'selected' : ''}>${l}</option>`).join('')}
				</select>
				<input data-view-on type="date" min="1900-01-01" max="${new Date().getFullYear() + 1}-12-31" value="${esc(v.seen_on ?? '')}" class="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" title="Dato (valgfritt)" />
				<button type="button" data-view-date class="text-xs text-slate-300 underline">${v.seen_on ? 'Tøm dato' : 'I dag'}</button>
				<button type="button" data-view-del class="px-2 py-1 text-red-400" aria-label="Fjern visning">✕</button>
			</div>`,
				)
				.join('')}
			<div class="flex items-center gap-3">
				<button id="view-add" type="button" class="text-sm text-amber-300 underline">＋ Legg til visning</button>
				<span id="seen-saved" class="text-xs"></span>
			</div>
		</div>`
				: ''
		}
		<div class="text-slate-300">${data.count ? `<span class="text-amber-300 font-semibold">${ik('star', 'ik-fylt')} ${data.avg}/10</span> snitt · ${data.count} ${data.count === 1 ? 'karakter' : 'karakterer'}` : 'Ingen har gitt karakter ennå.'}</div>
		${data.seen.length ? `<div class="mt-1 text-xs text-slate-400">Sett av ${data.seen
			.map((n) => {
				const hs = [...new Set(data.viewings.filter((v) => v.username === n && v.how).map((v) => howLabel(v.how)))];
				return esc(n) + (hs.length ? ` (${hs.map(esc).join(', ')})` : '');
			})
			.join(', ')}</div>` : ''}
		${(data.want || []).length ? `<div class="mt-1 text-xs text-slate-400">${ik('target')} Vil se: ${data.want.map(esc).join(', ')}</div>` : ''}
		${data.count ? `<div class="flex flex-wrap gap-2 mt-2">${data.results.map((r) => `<span class="rounded-full bg-slate-900 px-2 py-1 text-xs text-slate-300">${esc(r.username)} <b class="text-amber-300">${fmtRating(r.rating)}</b></span>`).join('')}</div>` : ''}
		${
			me
				? `<div class="mt-3 text-slate-400">Din karakter <span class="text-xs text-slate-500">(trykk eller dra, halve stjerner går an)</span></div>
		${starPicker(mine)}
		<p id="rate-msg" class="text-xs text-red-400 mt-1 hidden"></p>
		${mine ? '<button id="rate-clear" type="button" class="mt-1 text-xs text-slate-400 underline">Fjern karakteren min</button>' : ''}`
				: '<p class="mt-2 text-xs text-slate-500">Velg navnet ditt for å gi karakter.</p>'
		}`;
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

	// «Jeg har sett denne»: lagres med en gang, uten karakter
	$('#seen-cb')?.addEventListener('change', async (e) => {
		const cb = e.target;
		cb.disabled = true;
		try {
			await api('/api/seen', {
				method: 'POST',
				body: JSON.stringify({ tmdb_id: movie.id, media_type: mt, title: movie.title, year: movie.year || null, poster_path: movie.poster_path || null, username: me, seen: cb.checked }),
			});
			initRatings(movie, mt, onMine);
			if (seenVisible()) loadSeen();
		} catch (err) {
			cb.checked = !cb.checked;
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
			if (dateIn) row.querySelector('[data-view-date]').textContent = dateIn.value ? 'Tøm dato' : 'I dag';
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
	return api(`/api/library?tmdb_id=${movie.id}&media_type=${mt}&all=1`)
		.then(({ results }) => {
			const el = $('#lib-badge');
			if (el) el.innerHTML = libBadge(results.map((r) => ownedTag(r.owner, r.formats)).join('|'));
			initLibRemove(movie, mt, results.filter((r) => r.owner === myLibrary));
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
					${formats.map((f) => `<button type="button" data-lib-rm="${esc(f)}" class="min-h-[40px] rounded-full border border-red-400/50 bg-slate-800 px-3 text-sm text-red-300">Fjern ${esc(fmtLabel(f))}</button>`).join('')}
					${formats.length > 1 ? '<button type="button" data-lib-rm="" class="min-h-[40px] rounded-full bg-red-600 px-3 text-sm font-semibold text-white">Fjern hele filmen</button>' : ''}
				</div>
				<button type="button" data-lib-rm-cancel class="min-h-[40px] text-sm text-slate-400 underline">Avbryt</button>
			</div>`
			: `<button type="button" data-lib-rm-open class="mt-1 min-h-[40px] text-sm text-red-300 underline">${ik('trash-2')} Fjern fra biblioteket</button>${message}`;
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
	const draw = (message = '') => {
		box.innerHTML = open
			? `<div class="mt-2 rounded-xl bg-slate-900 p-3 space-y-2">
				<div class="text-sm font-semibold">Velg format</div>
				<div class="flex flex-wrap gap-2">${FORMAT_FILTERS.map(
					(f) => `<button type="button" data-lib-fmt="${esc(f)}" aria-pressed="${valgt.has(f)}" class="rounded-full px-3 min-h-[40px] text-sm ${valgt.has(f) ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-800 border border-slate-700 text-slate-300'}">${f === 'Digital' ? '💾 Fil (digital)' : esc(f)}</button>`,
				).join('')}</div>
				<div class="flex items-center gap-4"><button type="button" data-lib-save class="rounded-lg bg-emerald-600 font-semibold px-4 min-h-[40px]">Legg til</button><button type="button" data-lib-cancel class="text-slate-400 underline min-h-[40px]">Avbryt</button></div>
				<p id="lib-add-error" class="text-red-400 text-sm hidden"></p>
			</div>`
			: `<button type="button" data-lib-open class="mt-2 rounded-full bg-emerald-700 text-white text-sm px-4 min-h-[40px]">＋ Legg til i mitt bibliotek</button>${message}`;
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
		const LBL = 'text-[11px] uppercase tracking-wide text-slate-500 sm:w-24 sm:shrink-0 sm:pt-0.5';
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

async function openMovie(movie) {
	currentModalMovie = movie;
	const mt = movie.media_type === 'tv' ? 'tv' : 'movie';
	const isTv = mt === 'tv';
	$('#modal').classList.remove('hidden');
	document.body.classList.add('overflow-hidden');
	$('#modal-body').parentElement.scrollTop = 0; // alltid start øverst, ikke der forrige film ble scrollet til
	$('#modal-body').innerHTML = `
		${filmFromDirector && dirState.data ? `<button data-film-back class="mb-3 text-sm text-slate-400 hover:text-white">← ${esc(dirState.data.person.name)}</button>` : ''}
		<div class="flex gap-4 pr-6">
			<div class="w-28 shrink-0 self-start aspect-[2/3] bg-slate-700 overflow-hidden">${posterTag(movie.poster_path, movie.title, 'w342')}</div>
			<div class="min-w-0">
				<h2 class="text-xl font-bold leading-tight pr-10">${esc(movie.title)}</h2>
				<div class="text-slate-400 text-sm">${esc(movie.year ?? '')}<span id="modal-genres"></span></div>
				<div id="lib-badge"></div>
				<div id="lib-add-box"></div>
				<div id="lib-remove-box"></div>
				<button type="button" id="share-chat" class="mt-2 inline-flex items-center gap-1 rounded-full border border-slate-700 px-3 py-1 text-sm text-slate-300 hover:text-white">${ik('message-circle')} Del i chat</button>
				${movie.overview ? `<p id="overview" class="text-sm text-slate-300 mt-2" style="display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:10;overflow:hidden">${esc(movie.overview)}</p><button type="button" id="overview-more" class="hidden mt-1 text-sm text-amber-300 hover:underline">Mer ▾</button>` : ''}
			</div>
		</div>

		<div id="credits" data-for="${mt}:${movie.id}" class="mt-4 text-sm text-slate-400">Henter medvirkende…</div>

		<h3 class="font-semibold mt-5 mb-2">Hvor kan du se den i Norge?</h3>
		<div id="providers" class="text-sm text-slate-400">Henter…</div>

		<h3 class="font-semibold mt-5 mb-2">Karakter</h3>
		<div id="ratings" class="text-sm text-slate-400">Henter…</div>

		<h3 class="font-semibold mt-5 mb-2">Mine lister</h3>
		<div id="modal-lists" class="text-sm text-slate-400">Henter…</div>

		<h3 class="font-semibold mt-5 mb-1">Kommentarer</h3>
		<p class="text-xs text-slate-500 mb-2">Skriv hva du synes uten å anbefale filmen. Alle ser kommentaren, og bare du kan slette den.</p>
		<div id="film-comments" data-for="${mt}:${movie.id}" class="space-y-2 text-sm text-slate-400">Henter…</div>

		${
			isTv
				? '<p class="text-xs text-slate-500 mt-5">TV-serie: anbefalinger gjelder bare filmer.</p>'
				: '<h3 class="font-semibold mt-5 mb-2">Anbefalinger</h3><div id="recs" class="space-y-2 text-sm text-slate-400">Henter…</div>'
		}

		${isTv ? '' : `<form id="rec-form" class="mt-5 border-t border-slate-700 pt-4 space-y-3">
			<h3 id="rec-title" class="font-semibold">Anbefal denne filmen</h3>
			<p id="rec-help" class="text-xs text-slate-500">Anbefalingen vises under «Anbefalinger» for de andre. Karakteren din følger med, og kommentar er valgfritt.</p>
			<p id="rec-rating" class="text-sm text-slate-400"></p>
			<textarea id="comment" rows="3" maxlength="1000" placeholder="Kommentar (valgfritt)"
				class="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-400"></textarea>
			<p id="rec-error" class="text-red-400 text-sm hidden"></p>
			<button id="rec-btn" class="w-full rounded-lg bg-amber-400 text-slate-900 font-semibold py-3 hover:bg-amber-300">${ik('star')} Anbefal denne filmen</button>
		</form>`}`;
	// Beskrivelsen: ti linjer, med «Mer ▾» når teksten er lengre
	const ov = $('#overview');
	if (ov && ov.scrollHeight > ov.clientHeight + 2) {
		const more = $('#overview-more');
		more.classList.remove('hidden');
		more.addEventListener('click', () => {
			const open = ov.style.webkitLineClamp !== 'unset';
			ov.style.webkitLineClamp = open ? 'unset' : '10';
			more.textContent = open ? 'Færre ▴' : 'Mer ▾';
		});
	}

	initModalLists(movie, mt);
	initLibAdd(movie, mt);
	initFilmComments(movie, mt);

	// Karakteren settes i «Karakter» over. Anbefalingen bruker den samme karakteren.
	let rating = 0;
	const showRecRating = () => {
		const el = $('#rec-rating');
		if (el) el.innerHTML = rating ? `Din karakter: <b class="text-amber-300">${dice(rating)}</b> (endres under «Karakter» over)` : 'Gi en karakter under «Karakter» over først.';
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
			const gs = (cr.genres ?? []).map(genreName).join(', ');
			if (gs) $('#modal-genres').textContent = `${movie.year ? ' · ' : ''}${gs}`;
			// På mobil står etiketten over navnene (smal skjerm), fra sm og oppover ved siden av
			const LBL = 'text-[11px] uppercase tracking-wide text-slate-500 sm:w-24 sm:shrink-0 sm:pt-0.5';
			const row = (label, names, role) => (names.length ? `<div class="flex flex-col gap-0.5 sm:flex-row sm:gap-3"><div class="${LBL}">${label}</div><div class="min-w-0 text-slate-200">${names.map((n) => (mt === 'tv' && role !== 'director' ? esc(n) : personSpan(n, role))).join(', ')}</div></div>` : '');
			const actor = (p, hidden) => `<div${hidden ? ' data-more-cast class="hidden"' : ''}>${mt === 'tv' ? esc(p.name) : personSpan(p.name, 'actor')}${p.character ? ` <span class="text-slate-500">som ${esc(p.character)}</span>` : ''}</div>`;
			const cast = cr.cast.length
				? `<div class="flex flex-col gap-0.5 sm:flex-row sm:gap-3"><div class="${LBL}">Skuespillere</div><div class="min-w-0 text-slate-200">${cr.cast.map((p, i) => actor(p, i >= 5)).join('')}${cr.cast.length > 5 ? '<button type="button" data-cast-more class="mt-1 text-sm text-amber-300 hover:underline">Mer ▾</button>' : ''}</div></div>`
				: '';
			const html = [row('Regi', cr.directors, 'director'), row('Foto', cr.photo, 'photo'), row('Manus', cr.writers, 'writer'), cast].filter(Boolean).join('');
			el.className = 'mt-4 space-y-2 text-sm';
			el.innerHTML = html || '';
			el.querySelector('[data-cast-more]')?.addEventListener('click', (e) => {
				const open = e.currentTarget.dataset.open !== '1';
				el.querySelectorAll('[data-more-cast]').forEach((n) => n.classList.toggle('hidden', !open));
				e.currentTarget.dataset.open = open ? '1' : '0';
				e.currentTarget.textContent = open ? 'Færre ▴' : 'Mer ▾';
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
		const html =
			providerRow('Strøm', p.flatrate) +
			providerRow('Gratis', p.free) +
			providerRow('Med reklame', p.ads) +
			providerRow('Leie', p.rent) +
			providerRow('Kjøp', p.buy);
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
						(r) => `<div class="bg-slate-900 rounded-lg p-3">
							<div class="text-amber-300">${dice(r.rating)} <span class="text-slate-400">· ${esc(r.username)} · ${fmtDate(r.created_at)}</span>
								${r.username === me || isAdmin ? `<button data-del="${r.id}" class="float-right text-xs text-red-400 hover:underline">Slett</button>` : ''}</div>
							${r.comment ? `<p class="text-slate-300 mt-1 break-words">${esc(r.comment)}</p>` : ''}
							${commentStrip(r)}
						</div>`,
					)
					.join('')
			: 'Ingen har anbefalt denne ennå.';
		const mine = list.find((r) => r.username === me);
		if (mine) {
			rating = mine.rating;
			$('#comment').value = mine.comment ?? '';
			showRecRating();
			$('#rec-title').textContent = 'Din anbefaling ✓';
			$('#rec-btn').textContent = 'Oppdater anbefalingen';
		}
	} else if (!isTv) {
		$('#recs').textContent = 'Kunne ikke hente anbefalinger.';
	}

	$('#recs')?.addEventListener('submit', threadSubmit);
	$('#recs')?.addEventListener('click', async (e) => {
		if (await threadClick(e)) return;
		const id = e.target.dataset.del;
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

start();

/* ---------- Varsel om filmkveld ---------- */
function hiddenNights() {
	try {
		return JSON.parse(localStorage.getItem(NIGHT_HIDDEN_KEY) || '[]');
	} catch {
		return [];
	}
}

// Hva du ennå ikke har gjort på en kveld som ikke er over: svare på om du kommer, og foreslå eller stemme på film (bare mens kvelden er åpen)
function nightTodo(n, today) {
	if (!me || n.date < today) return [];
	const todo = [];
	const answered = String(n.rsvps ?? '').split('|').some((r) => r.split(':')[0] === me);
	if (!answered) todo.push('du har ikke svart på om du kommer');
	const voted = String(n.vote_users ?? '').split('|').includes(me);
	if (n.status === 'open' && !voted) {
		const k = Number(n.wish_count) || 0;
		todo.push(k ? `${k} film${k === 1 ? '' : 'er'} er foreslått, og du har ikke stemt` : 'ingen filmer er foreslått ennå, så foreslå den første');
	}
	return todo;
}

async function checkNights() {
	lastNightCheck = Date.now();
	try {
		const { results } = await api('/api/nights');
		const today = new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD i lokal tid
		pendingNights = results.map((n) => ({ n, todo: nightTodo(n, today) })).filter((x) => x.todo.length);
	} catch {
		pendingNights = [];
	}
	renderNightBanner();
}

function renderNightBanner() {
	$('#nights-dot').classList.toggle('hidden', !pendingNights.length);
	const onNights = !$('#tab-nights').classList.contains('hidden');
	const hidden = hiddenNights();
	const shown = onNights ? [] : pendingNights.filter((x) => !hidden.includes(x.n.id));
	$('#night-banner').classList.toggle('hidden', !shown.length);
	$('#night-banner').innerHTML = shown
		.map(
			({ n, todo }) => `
		<div class="rounded-xl bg-amber-400/15 border border-amber-400/40 p-3 text-sm">
			<div>${ik('clapperboard')} <b>Filmkveld: ${esc(n.title)}</b> <span class="text-slate-300">${esc(nightDate(n.date))} · ${nightWhen(n.date)}</span></div>
			<div class="text-slate-300 mt-1">${todo.map((t) => esc(t.charAt(0).toUpperCase() + t.slice(1))).join('. ')}.</div>
			<div class="mt-2 flex gap-4"><button data-banner-open="${n.id}" class="rounded-full bg-amber-400 text-slate-900 font-semibold px-4 min-h-[40px]">Åpne</button><button data-banner-hide="${n.id}" class="text-slate-400 underline min-h-[40px]">Skjul</button></div>
		</div>`,
		)
		.join('');
}

$('#night-banner').addEventListener('click', (e) => {
	const open = e.target.closest('[data-banner-open]');
	const hide = e.target.closest('[data-banner-hide]');
	if (open) {
		nightId = Number(open.dataset.bannerOpen);
		setTab('nights');
	} else if (hide) {
		try {
			localStorage.setItem(NIGHT_HIDDEN_KEY, JSON.stringify([...hiddenNights(), Number(hide.dataset.bannerHide)]));
		} catch {}
		renderNightBanner();
	}
});

document.addEventListener('visibilitychange', () => {
	if (document.visibilityState === 'visible' && me && Date.now() - lastNightCheck > NIGHT_CHECK_MIN_MS) {
		checkNights();
		checkListInvites();
	}
});

/* ---------- Varsel: noen har lagt deg til i en liste ---------- */
// Listene du er medlem av (ikke eier) og ennå ikke har sett, huskes per navn i nettleseren (ingen databaseendring).
// Varselet vises derfor én gang per enhet.
function knownLists() {
	try {
		return JSON.parse(localStorage.getItem(knownListsKey()) || '[]');
	} catch {
		return [];
	}
}
function markListKnown(ids) {
	try {
		localStorage.setItem(knownListsKey(), JSON.stringify([...new Set([...knownLists(), ...ids])]));
	} catch {}
	newListInvites = newListInvites.filter((l) => !ids.includes(l.id));
	renderListBanner();
}
async function checkListInvites() {
	if (!me) return;
	try {
		const { results } = await api('/api/lists');
		const known = knownLists();
		newListInvites = results.filter((l) => l.username !== me && (l.members ?? []).includes(me) && !known.includes(l.id));
	} catch {
		newListInvites = [];
	}
	renderListBanner();
}
function renderListBanner() {
	$('#lists-dot').classList.toggle('hidden', !newListInvites.length);
	$('#list-banner').classList.toggle('hidden', !newListInvites.length);
	$('#list-banner').innerHTML = newListInvites
		.map(
			(l) => `
		<div class="rounded-xl bg-sky-400/15 border border-sky-400/40 p-3 text-sm">
			<div>${ik('list')} <b>${esc(l.username)}</b> har lagt deg til i listen <b>«${esc(l.title)}»</b></div>
			<div class="text-slate-300 mt-1">Du kan legge til, fjerne og flytte filmer i den.</div>
			<div class="mt-2 flex gap-4"><button data-invite-open="${l.id}" class="rounded-full bg-sky-400 text-slate-900 font-semibold px-4 min-h-[40px]">Åpne</button><button data-invite-ok="${l.id}" class="text-slate-400 underline min-h-[40px]">OK</button></div>
		</div>`,
		)
		.join('');
}
$('#list-banner').addEventListener('click', (e) => {
	const open = e.target.closest('[data-invite-open]');
	const ok = e.target.closest('[data-invite-ok]');
	if (open) {
		const id = Number(open.dataset.inviteOpen);
		markListKnown([id]);
		listsSub = 'lists';
		combinedKey = null;
		listId = id;
		setTab('lists');
	} else if (ok) markListKnown([Number(ok.dataset.inviteOk)]);
});

/* ---------- Filmkveld ---------- */
const RSVP_VALG = [
	['yes', `${ik('circle-check')} Kommer`],
	['maybe', `${ik('circle-help')} Kanskje`],
	['no', `${ik('circle-x')} Kan ikke`],
];
const RSVP_GRUPPER = [
	['yes', 'Kommer'],
	['maybe', 'Kanskje'],
	['no', 'Kan ikke'],
];
let nightId = null;
let nightCache = null; // åpen kveld: tittel og antall ønsker/stemmer/svar (til varselet før sletting)
let nightTimer;
const nightDate = (d) => {
	const s = new Date(d + 'T12:00:00').toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
	return s.charAt(0).toUpperCase() + s.slice(1);
};

// «i dag», «i morgen», «om 3 dager» eller «for 2 dager siden» ut fra datoen (YYYY-MM-DD)
const nightWhen = (d) => {
	const dager = Math.round((new Date(d + 'T12:00:00') - new Date(new Date().toDateString() + ' 12:00:00')) / 86400000);
	if (dager === 0) return 'i dag';
	if (dager === 1) return 'i morgen';
	if (dager > 1) return `om ${dager} dager`;
	return dager === -1 ? 'i går' : `for ${-dager} dager siden`;
};

// Påmelding: tre knapper for ditt svar, og hvem som har svart hva (inkludert de som ikke har svart)
function rsvpHtml(rsvps, users) {
	const mine = rsvps.find((r) => r.username === me)?.status ?? null;
	const knapper = RSVP_VALG.map(
		([v, tekst]) =>
			`<button data-rsvp="${v}" aria-pressed="${mine === v}" class="min-h-[44px] rounded-xl text-sm px-2 ${mine === v ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-700'}">${tekst}</button>`,
	).join('');
	const gruppe = ([v, navn]) => {
		const liste = rsvps.filter((r) => r.status === v).map((r) => esc(r.username));
		return liste.length ? `<div><span class="text-slate-400">${navn} (${liste.length}):</span> ${liste.join(', ')}</div>` : '';
	};
	const svart = new Set(rsvps.map((r) => r.username));
	const ikkeSvart = users.filter((u) => !svart.has(u)).map(esc);
	return `
		<div class="mt-3 rounded-xl bg-slate-800 p-3">
			<div class="text-sm font-semibold mb-2">Kommer du?</div>
			${me ? `<div class="grid grid-cols-3 gap-2">${knapper}</div>` : '<p class="text-sm text-slate-400">Velg navnet ditt øverst for å svare.</p>'}
			<div class="mt-3 space-y-1 text-sm">
				${RSVP_GRUPPER.map(gruppe).join('')}
				${ikkeSvart.length ? `<div><span class="text-slate-400">Ikke svart (${ikkeSvart.length}):</span> <span class="text-slate-400">${ikkeSvart.join(', ')}</span></div>` : ''}
			</div>
		</div>`;
}

// Stegvisning øverst på kvelden: svar → foreslå → stem → vinner. Markerer hvor du er nå.
function nightStepsHtml(open, winner, rsvps, wishes, maxWishes) {
	if (!open && !winner) return ''
	const mineRsvp = rsvps.some((r) => r.username === me)
	const mineCount = wishes.filter((w) => w.username === me).length
	const andres = wishes.filter((w) => w.username !== me)
	const stemte = andres.some((w) => w.voters.includes(me))
	const steg = [
		['Svar', mineRsvp, 'Svar om du kommer.'],
		['Foreslå', mineCount > 0, `Foreslå en film (opptil ${maxWishes}).`],
		['Stem', stemte, andres.length ? `Gi ${ik('thumbs-up')} til filmer du vil se.` : 'Venter på at andre foreslår film.'],
		['Vinner', !!winner, 'Admin velger vinner når avstemningen er ferdig.'],
	]
	const na = me ? steg.findIndex((x) => !x[1]) : -1
	const chips = steg
		.map(([navn, ferdig], i) => {
			const stil = ferdig ? 'bg-emerald-500/20 text-emerald-300' : i === na ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-800 text-slate-400'
			return `<div class="flex-1 rounded-lg px-1 py-1.5 text-center text-xs ${stil}">${ferdig ? '✓' : i + 1} ${navn}</div>`
		})
		.join('')
	const hint = !me ? 'Velg navnet ditt øverst for å være med.' : na >= 0 ? `Neste: ${steg[na][2]}` : ''
	return `<div class="mt-3"><div class="flex gap-1">${chips}</div>${hint ? `<p class="text-sm text-amber-300 mt-1.5">${hint}</p>` : ''}</div>`
}

// «Leder: …» over ønskelisten, eller uavgjort
function nightLeadHtml(wishes) {
	const topp = Math.max(0, ...wishes.map((w) => w.voters.length))
	if (!topp) return ''
	const ledere = wishes.filter((w) => w.voters.length === topp)
	const stemmer = `${topp} stemme${topp === 1 ? '' : 'r'}`
	return `<p class="text-sm text-amber-300 mb-2">${ledere.length === 1 ? `Leder: <b>${esc(ledere[0].title)}</b> (${stemmer})` : `Likt mellom ${ledere.map((w) => `<b>${esc(w.title)}</b>`).join(' og ')} (${stemmer} hver)`}</p>`
}

// Tekst til å lime inn i en gruppechat: kveld, vinner eller ønsker, og hvem som kommer
function nightSummary(night, wishes, rsvps, users, winner) {
	const film = (w) => `${w.title}${w.year ? ` (${w.year})` : ''}`;
	const rader = [`🎬 ${night.title}`, `${nightDate(night.date)} (${nightWhen(night.date)})`];
	if (night.note) rader.push(night.note);
	rader.push('');
	if (winner) rader.push(`🏆 Vi ser: ${film(winner)}`);
	else if (wishes.length) {
		rader.push('Ønsker:');
		for (const w of [...wishes].sort((a, b) => b.voters.length - a.voters.length)) rader.push(`• ${film(w)}, ${w.voters.length} stemme${w.voters.length === 1 ? '' : 'r'}`);
	} else rader.push('Ingen filmer er foreslått ennå.');
	rader.push('');
	for (const [v, navn] of RSVP_GRUPPER) {
		const l = rsvps.filter((r) => r.status === v).map((r) => r.username);
		if (l.length) rader.push(`${navn}: ${l.join(', ')}`);
	}
	const ikke = users.filter((u) => !rsvps.some((r) => r.username === u));
	if (ikke.length) rader.push(`Ikke svart: ${ikke.join(', ')}`);
	return rader.join('\n');
}

async function copyText(t) {
	try {
		await navigator.clipboard.writeText(t);
		return true;
	} catch {
		const ta = document.createElement('textarea');
		ta.value = t;
		ta.style.cssText = 'position:fixed;opacity:0';
		document.body.appendChild(ta);
		ta.select();
		let ok = false;
		try {
			ok = document.execCommand('copy');
		} catch {}
		ta.remove();
		return ok;
	}
}
let nightSummaryText = '';

// «Etter kvelden»: marker vinnerfilmen som sett, gi karakter og ta med ønskene som ikke vant til en annen åpen kveld
async function nightAfterHtml(night, wishes, winner) {
	if (!me || !winner) return '';
	const movie = esc(JSON.stringify({ id: winner.tmdb_id, title: winner.title, year: winner.year, poster_path: winner.poster_path }));
	let carry = '';
	const rest = wishes.filter((w) => w.id !== winner.id);
	if (rest.length) {
		try {
			const { results } = await api('/api/nights');
			const open = results.filter((n) => n.status === 'open' && n.id !== night.id);
			carry = open.length
				? `<div class="pt-2 border-t border-slate-700"><div class="text-slate-300 mb-1">Ta med de ${rest.length} andre ønskene til en annen kveld:</div>
					<div class="flex gap-2"><select id="night-carry-to" class="min-w-0 flex-1 rounded-lg bg-slate-900 px-2 py-2 text-base">${open.map((n) => `<option value="${n.id}">${esc(n.title)} (${esc(n.date)})</option>`).join('')}</select>
					<button data-night-carry class="shrink-0 rounded-lg bg-slate-700 px-3 min-h-[44px]">Ta med</button></div></div>`
				: '<div class="pt-2 border-t border-slate-700 text-slate-400">Foreslå en ny kveld for å kunne ta med de andre ønskene dit.</div>';
		} catch {}
	}
	return `<div class="mt-3 rounded-xl bg-slate-800 p-3 text-sm space-y-2">
		<div class="font-semibold">Etter kvelden</div>
		<div class="flex flex-wrap gap-2"><button data-night-seen='${movie}' class="rounded-lg bg-slate-700 px-3 min-h-[44px]">${ik('check')} Jeg har sett den</button><button data-movie='${movie}' class="night-movie rounded-lg bg-slate-700 px-3 min-h-[44px]">${ik('star')} Gi karakter</button></div>
		${carry}
	</div>`;
}

// Avkrysning av hvem som inviteres (punkt 167). Du selv er alltid med og vises ikke. Alle krysset av = alle (også nye brukere).
function inviteBoxesHtml(checked) {
	return users
		.filter((u) => u !== me)
		.map(
			(u) =>
				`<label class="flex items-center gap-2 rounded-lg bg-slate-900 px-3 min-h-[44px] text-sm cursor-pointer"><input type="checkbox" data-invite value="${esc(u)}" ${checked.includes(u) ? 'checked' : ''} class="h-4 w-4 accent-amber-400" />${esc(u)}</label>`,
		)
		.join('');
}
// null = alle krysset av; ellers listen med de valgte (serveren legger til deg selv)
function readInvites(root) {
	const boxes = [...root.querySelectorAll('[data-invite]')];
	const valgt = boxes.filter((b) => b.checked).map((b) => b.value);
	return valgt.length === boxes.length ? null : valgt;
}
const invitedText = (invited) => (invited?.length ? `Bare for ${invited.join(', ')}` : '');

async function loadNights() {
	$('#night-form').classList.toggle('hidden', !(isAdmin || me));
	// Bygges på nytt bare når navnet er byttet, så avkrysningen ikke nullstilles når listen hentes på nytt
	if ($('#night-invite').dataset.me !== me) {
		$('#night-invite').innerHTML = inviteBoxesHtml(users);
		$('#night-invite').dataset.me = me;
	}
	if (nightId) return openNight(nightId);
	$('#nights-list-view').classList.remove('hidden');
	$('#night-view').classList.add('hidden');
	$('#nights-status').textContent = 'Henter…';
	try {
		const { results } = await api('/api/nights');
		$('#nights-status').textContent = results.length ? '' : isAdmin ? 'Ingen filmkvelder ennå. Opprett den første over.' : me ? 'Ingen filmkvelder ennå. Foreslå den første over.' : 'Ingen filmkvelder ennå.';
		$('#nights-list').innerHTML = results
			.map(
				(n) => `
			<button data-night="${n.id}" class="w-full text-left bg-slate-800 rounded-xl p-3 flex gap-3 items-center hover:ring-2 hover:ring-amber-400 ${n.status === 'open' ? '' : 'opacity-80'}">
				${n.winner_poster ? `<div class="w-12 shrink-0 aspect-[2/3] bg-slate-700 overflow-hidden">${posterTag(n.winner_poster, n.winner_title, 'w92')}</div>` : ''}
				<div class="min-w-0 flex-1">
					<div class="font-semibold leading-tight break-words">${esc(n.title)}</div>
					<div class="text-sm text-slate-400">${esc(nightDate(n.date))} · ${nightWhen(n.date)}</div>
					${n.invited?.length ? `<div class="text-xs text-slate-400">${ik('lock')} ${esc(invitedText(n.invited))}</div>` : ''}
					<div class="text-xs mt-1 ${n.status === 'open' ? 'text-emerald-300' : 'text-amber-300'}">
						${n.status === 'open' ? `Åpen · ${n.wish_count} ønske${n.wish_count === 1 ? '' : 'r'}` : `${ik('trophy')} ${esc(n.winner_title || 'Avsluttet')}`}
						${n.yes_count ? ` · ${ik('circle-check')} ${n.yes_count} kommer` : ''}
					</div>
				</div>
			</button>`,
			)
			.join('');
	} catch (err) {
		$('#nights-status').textContent = err.message;
	}
}

$('#nights-list').addEventListener('click', (e) => {
	const b = e.target.closest('[data-night]');
	if (b) openNight(Number(b.dataset.night));
});

$('#night-form').addEventListener('submit', async (e) => {
	e.preventDefault();
	try {
		// Admin bruker admin-ruten; alle andre foreslår kvelden som seg selv
		const r = await api(isAdmin ? '/api/admin/nights' : '/api/nights', {
			method: 'POST',
			body: JSON.stringify({ username: me, title: $('#night-title').value, date: $('#night-date').value, note: $('#night-note').value, invited: readInvites($('#night-invite')) }),
		});
		$('#night-title').value = '';
		$('#night-note').value = '';
		$('#night-invite').innerHTML = inviteBoxesHtml(users);
		openNight(r.id);
	} catch (err) {
		alert(err.message);
	}
});

$('#night-back').addEventListener('click', () => {
	nightId = null;
	loadNights();
});

async function openNight(id) {
	nightId = id;
	$('#nights-list-view').classList.add('hidden');
	$('#night-view').classList.remove('hidden');
	try {
		const { night, wishes, max_wishes, rsvps, users: guests, invited } = await api(`/api/nights/${id}`);
		const canInvite = isAdmin || (me && night.created_by === me);
		const open = night.status === 'open';
		const winner = wishes.find((w) => w.id === night.winner_wish_id);
		const afterHtml = await nightAfterHtml(night, wishes, winner);
		nightSummaryText = nightSummary(night, wishes, rsvps, guests, winner);
		$('#night-head').innerHTML = `
			<h2 class="text-xl font-bold">${esc(night.title)}</h2>
			<div class="text-slate-400 text-sm">${esc(nightDate(night.date))} · ${nightWhen(night.date)}</div>
			${night.note ? `<p class="text-sm text-slate-300 mt-1 break-words">${esc(night.note)}</p>` : ''}
			<div class="mt-1 text-sm text-slate-400">${invited.length ? `${ik('lock')} ${esc(invitedText(invited))}` : 'Alle er invitert'}${canInvite ? ' · <button data-invite-edit class="underline text-slate-300">Endre</button>' : ''}</div>
			${
				canInvite
					? `<div id="night-invite-edit" class="hidden mt-2 rounded-xl bg-slate-800 p-3"><div class="text-xs text-slate-400 mb-2">Hvem inviteres? De som ikke er krysset av, ser ikke kvelden.</div><div class="flex flex-wrap gap-2">${inviteBoxesHtml(invited.length ? invited : users)}</div><button data-invite-save class="mt-2 rounded-lg bg-amber-400 text-slate-900 font-semibold px-4 min-h-[44px]">Lagre</button></div>`
					: ''
			}
			${
				winner
					? `<div class="mt-3 rounded-xl bg-amber-400/15 p-3 flex gap-3 items-center">
				<button data-movie='${esc(JSON.stringify({ id: winner.tmdb_id, title: winner.title, year: winner.year, poster_path: winner.poster_path }))}' class="night-movie w-20 shrink-0 aspect-[2/3] bg-slate-700 overflow-hidden">${posterTag(winner.poster_path, winner.title, 'w185')}</button>
				<div class="min-w-0 text-amber-300"><div class="text-xs uppercase tracking-wide">${ik('trophy')} Vi ser</div><div class="text-lg font-bold leading-tight break-words">${esc(winner.title)}</div><div class="text-sm">${winner.year || ''}</div></div>
			</div>`
					: ''
			}
			${open && night.date < new Date().toLocaleDateString('sv-SE') ? `<p class="mt-3 text-sm text-amber-300">Kvelden er over, men fortsatt åpen. ${isAdmin ? 'Velg vinner under.' : 'Admin velger vinner.'}</p>` : ''}
			${nightStepsHtml(open, winner, rsvps, wishes, max_wishes)}
			${rsvpHtml(rsvps, guests)}
			${afterHtml}
			<div class="mt-2"><button data-night-copy class="text-sm underline text-slate-300">${ik('clipboard-copy')} Kopier oppsummering</button></div>
			${!open && !winner ? '<div class="mt-3 text-sm text-slate-400">Kvelden er avsluttet.</div>' : ''}
			${isAdmin || (me && night.created_by === me) ? `<div class="mt-2 flex gap-3 text-xs">${isAdmin && !open ? '<button data-night-reopen class="underline text-slate-300">Åpne igjen</button>' : ''}<button data-night-del class="underline text-red-400">Slett kveld</button></div>` : ''}
			${night.created_by ? `<div class="mt-1 text-xs text-slate-500">Opprettet av ${esc(night.created_by)}</div>` : ''}`;
		nightCache = { title: night.title, wishes: wishes.length, votes: wishes.reduce((a, w) => a + w.voters.length, 0), rsvps: rsvps.length };
		$('#night-add').classList.toggle('hidden', !open);
		const mineCount = wishes.filter((w) => w.username === me).length;
		$('#night-q').placeholder = me ? `Søk etter film… (${mineCount}/${max_wishes} ønsker)` : 'Velg navnet ditt øverst for å legge inn ønsker';
		// Flest stemmer øverst; like mange stemmer beholder rekkefølgen de ble foreslått i
		const sortert = [...wishes].sort((x, y) => y.voters.length - x.voters.length)
		$('#night-wishes').innerHTML = wishes.length
			? (open ? nightLeadHtml(wishes) : '') +
				sortert
					.map((w) => {
						const voted = w.voters.includes(me);
						const isWinner = w.id === night.winner_wish_id;
						return `
			<div class="bg-slate-800 rounded-xl p-3 flex gap-3 ${isWinner ? 'ring-2 ring-amber-400' : ''}">
				<button data-movie='${esc(JSON.stringify({ id: w.tmdb_id, title: w.title, year: w.year, poster_path: w.poster_path }))}' class="night-movie w-20 shrink-0 self-start aspect-[2/3] bg-slate-700 overflow-hidden">${posterTag(w.poster_path, w.title, 'w185')}</button>
				<div class="min-w-0 flex-1">
					<div class="font-semibold leading-tight">${esc(w.title)} <span class="text-slate-400 font-normal text-sm">${w.year || ''}</span></div>
					<div class="text-xs text-slate-400">Ønsket av ${esc(w.username)}${w.voters.length ? ` · ${ik('thumbs-up')} ${w.voters.map(esc).join(', ')}` : ''}</div>
					${w.comment ? `<p class="text-sm text-slate-300 mt-1 break-words">${esc(w.comment)}</p>` : ''}
					${libBadge(w.library_formats)}
					<div class="mt-2 flex items-center gap-3 text-sm">
						${open ? `<button data-vote="${w.id}" class="rounded-full px-4 min-h-[40px] ${voted ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-700'}">${ik('thumbs-up')} ${w.voters.length}</button>` : `<span class="text-slate-400">${ik('thumbs-up')} ${w.voters.length}</span>`}
						${isAdmin && open ? `<button data-pick-winner="${w.id}" class="text-amber-300 underline text-xs">Velg som vinner</button>` : ''}
						${open && (isAdmin || w.username === me) ? `<button data-wish-del="${w.id}" class="text-red-400 underline text-xs ml-auto">Slett</button>` : ''}
					</div>
				</div>
			</div>`;
					})
					.join('')
			: '<p class="text-sm text-slate-400">Ingen ønsker ennå. Søk opp en film over og bli den første!</p>';
		checkNights();
	} catch (err) {
		alert(err.message);
		nightId = null;
		loadNights();
	}
}

$('#night-head').addEventListener('click', async (e) => {
	const movie = e.target.closest('.night-movie');
	if (movie) return openMovie(JSON.parse(movie.dataset.movie));
	try {
		const copy = e.target.closest('[data-night-copy]');
		if (copy) {
			const ok = await copyText(nightSummaryText);
			copy.textContent = ok ? '✓ Kopiert' : 'Kunne ikke kopiere';
			return;
		}
		const seen = e.target.closest('[data-night-seen]');
		if (seen) {
			const m = JSON.parse(seen.dataset.nightSeen);
			await api('/api/seen', { method: 'POST', body: JSON.stringify({ username: me, tmdb_id: m.id, title: m.title, year: m.year, poster_path: m.poster_path, seen: true }) });
			seen.textContent = '✓ Markert som sett';
			return;
		}
		if (e.target.closest('[data-invite-edit]')) return $('#night-invite-edit').classList.toggle('hidden');
		if (e.target.closest('[data-invite-save]')) {
			await api(`/api/nights/${nightId}/invites`, { method: 'PUT', body: JSON.stringify({ invited: readInvites($('#night-invite-edit')) }) });
			return openNight(nightId);
		}
		const carry = e.target.closest('[data-night-carry]');
		if (carry) {
			const to = Number($('#night-carry-to').value);
			const r = await api(`/api/nights/${nightId}/carry`, { method: 'POST', body: JSON.stringify({ username: me, to }) });
			alert(`${r.copied} ønske${r.copied === 1 ? '' : 'r'} tatt med.${r.skipped ? ` ${r.skipped} hoppet over (finnes allerede der, eller personen har nådd grensen).` : ''}`);
			return;
		}
		const rsvp = e.target.closest('[data-rsvp]');
		if (rsvp) {
			if (!me) return alert('Velg navnet ditt først.');
			const status = rsvp.getAttribute('aria-pressed') === 'true' ? null : rsvp.dataset.rsvp; // trykk igjen for å ta svaret tilbake
			await api(`/api/nights/${nightId}/rsvp`, { method: 'POST', body: JSON.stringify({ username: me, status }) });
			return openNight(nightId);
		}
		if (e.target.closest('[data-night-del]')) {
			const n = nightCache || {};
			const lost = [n.wishes ? `${n.wishes} ${n.wishes === 1 ? 'ønske' : 'ønsker'}` : '', n.votes ? `${n.votes} ${n.votes === 1 ? 'stemme' : 'stemmer'}` : '', n.rsvps ? `${n.rsvps} ${n.rsvps === 1 ? 'svar' : 'svar'} på hvem som kommer` : ''].filter(Boolean);
			if (!confirm(`Slette filmkvelden «${n.title ?? ''}»?${lost.length ? `\n\nDette slettes også: ${lost.join(', ')}.` : ''}\n\nDet kan ikke angres.`)) return;
			await api(`/api/nights/${nightId}`, { method: 'DELETE' });
			nightId = null;
			loadNights();
		} else if (e.target.closest('[data-night-reopen]')) {
			await api(`/api/admin/nights/${nightId}`, { method: 'PATCH', body: JSON.stringify({ winner_wish_id: null }) });
			openNight(nightId);
		}
	} catch (err) {
		alert(err.message);
	}
});

$('#night-wishes').addEventListener('click', async (e) => {
	const movie = e.target.closest('.night-movie');
	if (movie) return openMovie(JSON.parse(movie.dataset.movie));
	try {
		const vote = e.target.closest('[data-vote]');
		const pick = e.target.closest('[data-pick-winner]');
		const del = e.target.closest('[data-wish-del]');
		if (vote) {
			if (!me) return alert('Velg navnet ditt først.');
			await api(`/api/wishes/${vote.dataset.vote}/vote`, { method: 'POST', body: JSON.stringify({ username: me }) });
		} else if (pick) {
			if (!confirm('Velge denne filmen som vinner og avslutte avstemningen?')) return;
			await api(`/api/admin/nights/${nightId}`, { method: 'PATCH', body: JSON.stringify({ winner_wish_id: Number(pick.dataset.pickWinner) }) });
		} else if (del) {
			if (!confirm('Slette dette ønsket?')) return;
			await api(`/api/wishes/${del.dataset.wishDel}`, { method: 'DELETE' });
		} else return;
		openNight(nightId);
	} catch (err) {
		alert(err.message);
	}
});

$('#night-q').addEventListener('input', (e) => {
	clearTimeout(nightTimer);
	const q = e.target.value.trim();
	if (q.length < 2) {
		$('#night-results').innerHTML = '';
		return;
	}
	nightTimer = setTimeout(async () => {
		try {
			const { results } = await api('/api/search?q=' + encodeURIComponent(q));
			$('#night-results').innerHTML = results.length
				? results
						.slice(0, 8)
						.map(
							(m) => `
				<div class="flex items-center gap-3 bg-slate-800 rounded-xl p-2">
					<div class="w-10 shrink-0 aspect-[2/3] bg-slate-700 overflow-hidden">${posterTag(m.poster_path, m.title, 'w92')}</div>
					<div class="min-w-0 flex-1"><div class="text-sm font-medium leading-tight">${esc(m.title)}</div><div class="text-xs text-slate-400">${esc(m.year ?? '')}</div>${libBadge(m.library_formats)}</div>
					<button data-wish='${esc(JSON.stringify({ tmdb_id: m.id, title: m.title, year: m.year, poster_path: m.poster_path }))}' class="shrink-0 rounded-full bg-amber-400 text-slate-900 text-sm font-semibold px-3 py-1">＋ Ønsk</button>
				</div>`,
						)
						.join('')
				: '<p class="text-sm text-slate-400">Ingen treff.</p>';
		} catch (err) {
			$('#night-results').innerHTML = `<p class="text-sm text-red-400">${esc(err.message)}</p>`;
		}
	}, 350);
});

$('#night-results').addEventListener('click', async (e) => {
	const b = e.target.closest('[data-wish]');
	if (!b) return;
	if (!me) return alert('Velg navnet ditt først.');
	b.disabled = true;
	try {
		await api(`/api/nights/${nightId}/wishes`, { method: 'POST', body: JSON.stringify({ ...JSON.parse(b.dataset.wish), username: me }) });
		$('#night-q').value = '';
		$('#night-results').innerHTML = '';
		openNight(nightId);
	} catch (err) {
		b.disabled = false;
		alert(err.message);
	}
});


/* ---------- Tøm-knapp (×) i alle søkefelt ---------- */
// Nettleserens egen tøm-knapp vises ikke i Tailwind-stilte felt på mobil, så hvert søkefelt får en egen ×.
document.querySelectorAll('input[type="search"]').forEach((input) => {
	const wrap = document.createElement('div');
	wrap.className = 'relative' + (input.classList.contains('flex-1') ? ' flex-1 min-w-0' : '') + (input.classList.contains('mt-2') ? ' mt-2' : '');
	// Feltet fyller boksen (ellers blir det smalt og × havner langt unna)
	input.classList.remove('mt-2', 'flex-1');
	input.classList.add('pr-10', 'w-full');
	input.parentNode.insertBefore(wrap, input);
	wrap.appendChild(input);
	const btn = document.createElement('button');
	btn.type = 'button';
	btn.setAttribute('aria-label', 'Tøm søkefeltet');
	btn.className = 'hidden absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-lg text-slate-400 hover:text-white';
	btn.textContent = '✕';
	wrap.appendChild(btn);
	const sync = () => btn.classList.toggle('hidden', !input.value);
	input.addEventListener('input', sync);
	input.addEventListener('focus', sync);
	btn.addEventListener('click', () => {
		input.value = '';
		sync();
		input.dispatchEvent(new Event('input', { bubbles: true }));
		input.focus();
	});
	sync();
});

/* ---------- Regissørside: filmene til én regissør, etter år ---------- */
const dirState = { data: null, sort: 'desc', back: null, role: 'director', only: '' }; // only: én rolle valgt på siden for alle roller

function renderDirector() {
	const { person, films } = dirState.data;
	// Alle bidrag, men bare ett (f.eks. en ren skuespiller): vis som den rollen, uten knappene for bidrag
	const present = ROLE_ORDER.filter((r) => films.some((f) => (f.roles || []).includes(r)));
	const isAll = dirState.role === 'all' && present.length > 1;
	const label = dirState.role === 'all' && present.length === 1 ? present[0] : dirState.role;
	const shown = isAll && dirState.only ? films.filter((f) => (f.roles || []).includes(dirState.only)) : films;
	const rows = dirState.sort === 'asc' ? [...shown].reverse() : shown;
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
		? `<div class="mt-3 flex flex-wrap gap-2">${onlyBtn('', 'Alle', films.length)}${ROLE_ORDER.map((r) => {
				const n = films.filter((f) => (f.roles || []).includes(r)).length;
				return n ? onlyBtn(r, `${ROLE_ICON[r]} ${ROLE_SHORT[r]}`, n) : '';
			}).join('')}</div>`
		: '';
	let lastYear = null;
	const grid = lib.view !== 'list'; // samme valg (▦/☰) som Søk, Bibliotek og lister
	$('#modal-body').innerHTML = `
		${dirState.back ? `<button data-dir-back class="mb-3 text-sm text-slate-400 hover:text-white">← ${esc(dirState.back.title)}</button>` : ''}
		<div class="flex items-center gap-4 pr-10">
			<div class="h-20 w-20 shrink-0 overflow-hidden rounded-full bg-slate-700">${person.profile_path ? `<img src="${IMG}w185${esc(person.profile_path)}" alt="" class="h-full w-full object-cover" />` : ''}</div>
			<div class="min-w-0">
				<h2 class="text-xl font-bold leading-tight">${esc(person.name)}</h2>
				<div class="text-sm text-slate-400">${(ROLE_LABEL[label] || 'regissør').replace(/^./, (ch) => ch.toUpperCase())} · ${films.length} ${films.length === 1 ? 'film' : 'filmer'}${inLib ? ` · ${ownerCounts(Object.fromEntries(libOwnersHere.map((o) => [o, libBy[o].length])))}` : ''}</div>
				${person.born ? `<div class="text-xs text-slate-500">Født ${esc(person.born)}${person.place ? `, ${esc(person.place)}` : ''}</div>` : ''}
			</div>
		</div>
		${roleChips}
		<div class="mt-4 flex flex-wrap items-center gap-2">
			${sortBtn('desc', 'Nyeste først')}${sortBtn('asc', 'Eldste først')}
			<button data-dir-view type="button" class="rounded-lg border border-slate-700 bg-slate-800 px-2.5 text-base leading-7" title="${grid ? 'Vis som liste' : 'Vis som bildegalleri'}">${ik(grid ? 'list' : 'layout-grid')}</button>
			${
				libOwnersRole.length
					? `<span class="ml-auto flex flex-wrap justify-end gap-1">${libOwnersRole
							.map((o) => `<button data-dir-lib="${esc(o)}" title="Vis i ${esc(genitive(o))} bibliotek" class="whitespace-nowrap rounded-full px-3 py-1 text-xs ${o === myLibrary ? 'bg-amber-400 text-slate-900' : 'bg-slate-800 text-slate-300 hover:text-white'}">${ik('disc-3')} Vis i ${esc(ownerIni(o))} (${libByRole[o].length})</button>`)
							.join('')}</span>`
					: isAll && dirState.only && libOwnersHere.length
						? `<span class="ml-auto text-xs text-slate-500">Ingen filmer som ${esc({ director: 'regissør', actor: 'skuespiller', writer: 'manusforfatter', photo: 'fotograf' }[dirState.only] || dirState.only)} i biblioteket</span>`
					: dirState.role === 'director'
						? `<button data-dir-lib="${esc(libOwner)}" class="ml-auto rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-300 hover:text-white">${ik('disc-3')} Vis i biblioteket</button>`
						: ''
			}
		</div>
		<div class="${grid ? 'mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3' : 'mt-3 overflow-hidden rounded-xl border border-slate-700'}">
			${rows
				.map((f) => {
					// Årsoverskrifter bare i listevisning; i rutenettet står året på kortet (ellers blir det ofte én plakat per rad)
					const head = !grid && f.year !== lastYear ? `<div class="bg-slate-900 px-3 py-1 text-sm font-semibold text-amber-300">${esc(f.year ?? 'Uten år')}</div>` : '';
					lastYear = f.year;
					const attr = `data-movie='${esc(JSON.stringify({ id: f.id, media_type: 'movie', title: f.title, year: f.year, poster_path: f.poster_path }))}'`;
					// Plakatvisning (punkt 174): samme kort som i lister, med bidrag og rollenavn under
					if (grid)
						return (
							listGridCard({
								attr,
								cls: 'dir-film',
								poster: f.poster_path,
								title: f.title,
								year: f.year,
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
								(dirState.role === 'all' ? `<div>${roleBadges(f)}</div>` : '') +
								(f.as ? `<div class="text-xs text-slate-400">${dirState.role === 'actor' ? 'som ' : ''}${esc(f.as)}</div>` : '') +
								(f.original_title && f.original_title !== f.title ? `<div class="text-xs text-slate-500">${esc(f.original_title)}</div>` : ''),
						})
					);
				})
				.join('')}
		</div>`;
}

// Rollen «Vis i biblioteket» gjelder, og personens filmer i den rollen (samme regel for knappene og filteret).
// Alle bidrag: rollen som er valgt på siden, eller den ene rollen personen har.
function dirLibFilms() {
	const all = dirState.data.films;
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
async function openDirector(name, personId, back, film, role = 'director', hint = '') {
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
		renderDirector();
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
		openDirector(el.dataset.director, el.dataset.personId || '', inModal ? currentModalMovie : null, film, role, el.dataset.role || 'director');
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
		clearLibQuery(); // søketeksten ville ellers også måtte passe («detoth» + André de Toth ga ingen filmer)
		// Regi blant bidragene: ta også med bibliotekfilmer med navnet i regissørfeltet som TMDB ikke har regi for
		const directs = role === 'director' || (role === 'all' && present.includes('director'));
		lib.person = { id: person.id, name: person.name, role, ids: films.filter((f) => f.library_formats).map((f) => f.id), dirname: directs ? person.name : '' };
		lib.kind = '';
		lib.format = '';
		lib.tv = false;
		closeModal(true);
		setTab('library'); // laster biblioteket selv (loadLibrary(true)) med filteret over
		return;
	}
	if (e.target.closest('[data-film-back]')) return returnToDirector();
	const film = e.target.closest('.dir-film');
	if (film) {
		dirScroll = $('#modal-body').parentElement.scrollTop;
		filmFromDirector = true;
		openMovie(JSON.parse(film.dataset.movie));
	}
});

/* ---------- Tilbake-knappen på mobil (punkt 154) ---------- */
// Telefonens tilbake-knapp (og sveip tilbake på iPhone) lukket hele appen, fordi vinduene ikke ligger i nettleserhistorikken.
// Nå legges det inn ett historikk-steg hver gang et vindu åpnes. Tilbake lukker det øverste vinduet i stedet for å forlate
// appen (filmvinduet åpnet fra en personside går tilbake til personsiden, som med ×). Lukkes vinduet med × eller
// bakgrunnen, fjernes steget igjen, så historikken ikke fylles opp.
// Øverst først (z-30 før z-20). `close` gjør det samme som vinduets egen ×.
const BACK_OVERLAYS = [
	['pin-modal', () => $('#pin-cancel').click()],
	['restore-modal', () => closeRestore()],
	['fix-modal', () => closeFix()],
	['add-modal', () => closeAdd()],
	['modal', () => closeModal()],
];
let backSteps = 0; // historikk-steg lagt inn for vinduer som er åpne nå
let backIgnore = 0; // popstate vi selv har utløst med history.go(-n), som skal overses
const openOverlays = () => BACK_OVERLAYS.filter(([id]) => !$(`#${id}`).classList.contains('hidden'));

function syncBackSteps() {
	const open = openOverlays().length;
	while (backSteps < open) {
		history.pushState({ filmtipsVindu: true }, '');
		backSteps++;
	}
	if (backSteps > open) {
		// Lukket med × e.l.: ta bort stegene uten å lukke noe mer
		backIgnore++;
		history.go(open - backSteps);
		backSteps = open;
	}
}

window.addEventListener('popstate', (e) => {
	if (backIgnore > 0) {
		backIgnore--;
		// En fane/visning som ble byttet mens vinduet ble lukket, legges inn nå som stegene er tatt bort (punkt 157)
		if (!backIgnore && pendingView) {
			history.pushState({ filmtipsVisning: pendingView }, '');
			pendingView = null;
		}
		return;
	}
	if (backSteps === 0) return restoreView(e.state?.filmtipsVisning ?? START_VIEW); // ingen vinduer åpne: forrige fane/visning
	backSteps--; // nettleseren har allerede tatt steget
	const top = openOverlays()[0];
	if (top) top[1]();
	// Er vinduet fortsatt åpent (f.eks. tilbake til personsiden, eller restore som er opptatt), legges steget inn igjen
	queueMicrotask(syncBackSteps);
});

// Observatøren kjører rett etter trykket som åpnet vinduet. Historikk-steget legges inn med en gang (ikke i en ny
// mikrooppgave), så Safari/Chrome på iPhone regner det som laget av brukeren og ikke hopper over det ved tilbake.
const backObserver = new MutationObserver(syncBackSteps);
for (const [id] of BACK_OVERLAYS) backObserver.observe($(`#${id}`), { attributes: true, attributeFilter: ['class'] });

// Sveip mot høyre i et vindu lukker det, som tilbake (punkt 156). Ønsket av eieren 2026-12-11 (iPhone, Chrome): virker
// også der nettleserens egen tilbake ikke gjør det, og i appen fra startskjermen, som ikke har tilbake. Sveipet må være
// tydelig vannrett (minst 80 px, høyst halvparten så mye loddrett) og starte i venstre halvdel. Stjernevelgeren, felt
// og rader som rulles sidelengs er unntatt.
let swipeStart = null;
document.addEventListener(
	'touchstart',
	(e) => {
		swipeStart = null;
		if (e.touches.length !== 1 || !openOverlays().length) return;
		const t = e.touches[0];
		if (t.clientX > window.innerWidth / 2) return;
		if (e.target.closest('.star-row, input, textarea, select, .overflow-x-auto, [data-no-swipe]')) return;
		swipeStart = { x: t.clientX, y: t.clientY, at: Date.now() };
	},
	{ passive: true },
);
document.addEventListener(
	'touchend',
	(e) => {
		const s = swipeStart;
		swipeStart = null;
		if (!s || Date.now() - s.at > 800) return;
		const t = e.changedTouches[0];
		const dx = t.clientX - s.x;
		const dy = Math.abs(t.clientY - s.y);
		if (dx < 80 || dy > dx / 2) return;
		const top = openOverlays()[0];
		if (top) top[1]();
	},
	{ passive: true },
);

/* ---------- Tilbake mellom faner og visninger (punkt 157) ---------- */
// Ønsket av eieren 2026-12-11: står man i f.eks. Bibliotek og trykker tilbake, skal man komme til forrige fane eller
// visning (åpen liste, filmkveld, Sett, Vil se, Å rette), og til slutt til Søk, før appen forlates. Etter hvert trykk
// sammenlignes visningen med den forrige; er den endret, legges det inn et historikk-steg med visningen. Tilbake viser
// visningen fra steget igjen, uten å legge inn et nytt.
const START_VIEW = { tab: 'search', sub: 'lists', list: null, combined: null, night: null };
const currentTab = () => document.querySelector('.tab.bg-amber-400')?.dataset.tab || 'search';
const currentView = () => ({ tab: currentTab(), sub: listsSub, list: listId, combined: combinedKey, night: nightId });
const viewKey = (v) => JSON.stringify([v.tab, v.tab === 'lists' ? [v.sub, v.list, v.combined] : null, v.tab === 'nights' ? v.night : null]);
let lastViewKey = viewKey(START_VIEW);
let pendingView = null;

function recordView() {
	if ($('#app').classList.contains('hidden')) return;
	const v = currentView();
	const key = viewKey(v);
	if (key === lastViewKey) return;
	lastViewKey = key;
	// Stegene for et vindu som akkurat ble lukket, er ikke tatt bort ennå: vent til de er det (se popstate)
	if (backIgnore > 0) pendingView = v;
	else history.pushState({ filmtipsVisning: v }, '');
}
// Etter alle andre klikk-handlere (boblefasen på dokumentet), men fortsatt i samme trykk, så nettleseren godtar steget
document.addEventListener('click', () => queueMicrotask(recordView));

function restoreView(v) {
	const cur = currentView();
	if (v.tab !== cur.tab) setTab(v.tab);
	if (v.tab === 'lists') {
		if (v.list) {
			if (v.list !== listId) openList(v.list);
		} else if (v.combined) {
			if (v.combined !== combinedKey) openCombined(v.combined);
		} else if (listId || combinedKey) $('#list-back').click();
		if (!v.list && !v.combined && v.sub !== listsSub) {
			listsSub = v.sub;
			applyListsSub();
		}
	}
	if (v.tab === 'nights') {
		if (v.night) {
			if (v.night !== nightId) openNight(v.night);
		} else if (nightId) $('#night-back').click();
	}
	window.scrollTo({ top: 0 });
	lastViewKey = viewKey(currentView());
}

/* ---------- Ny versjon lagt ut (punkt 160) ---------- */
// Ønsket av eieren 2026-12-11 (appen på hjemskjermen på iPhone): appen skal selv si fra når en ny versjon er lagt ut.
// Versjonen (ny id for hver utrulling i Cloudflare) huskes da siden lastes. Den sjekkes igjen når appen kommer i
// forgrunnen og hvert 10. minutt; er den en annen, vises knappen øverst. Trykk laster siden på nytt.
let loadedVersion = null;
async function checkVersion() {
	try {
		const res = await fetch('/api/version', { cache: 'no-store' });
		if (!res.ok) return;
		const { version } = await res.json();
		if (!loadedVersion) loadedVersion = version;
		else if (version !== loadedVersion) $('#update-banner').classList.remove('hidden');
	} catch {}
}
checkVersion();
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && checkVersion());
window.addEventListener('focus', checkVersion);
setInterval(checkVersion, 10 * 60 * 1000);
$('#update-banner').addEventListener('click', () => location.reload());

/* ---------- Til toppen (punkt 164) ---------- */
// Ønsket av eieren 2026-12-11: langt nede i Bibliotek (og alle andre lange lister) skal man raskt kunne komme til
// toppen. Knappen ↑ nederst til høyre vises når siden, eller vinduet som er åpent (f.eks. en personside), er rullet mer
// enn to skjermhøyder ned. Trykk ruller til toppen av det som er rullet.
const modalScroller = () => (!$('#modal').classList.contains('hidden') ? $('#modal-body').parentElement : null);
function updateToTop() {
	const box = modalScroller();
	const y = box ? box.scrollTop : window.scrollY;
	$('#to-top').classList.toggle('hidden', y < window.innerHeight * 2);
}
document.addEventListener('scroll', () => requestAnimationFrame(updateToTop), { capture: true, passive: true });
new MutationObserver(updateToTop).observe($('#modal'), { attributes: true, attributeFilter: ['class'] });
$('#to-top').addEventListener('click', () => {
	const box = modalScroller();
	(box || window).scrollTo({ top: 0, behavior: 'smooth' });
});

