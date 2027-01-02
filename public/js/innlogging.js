// Innlogging, admin, navn og PIN, oppstart (start) og bibliotekmenyen.
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.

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

// Ved oppstart uten innlogging svarer flere forespørsler 401 samtidig, og hver kaller showLogin() (punkt 579).
// Mens innloggingen vises, gjenbrukes den første visningen, så en senere ikke tømmer PIN-en som alt er skrevet.
let loginVises = null;
function showLogin() {
	$('#app').classList.add('hidden');
	if (loginVises && !$('#login').classList.contains('hidden')) return loginVises;
	$('#login').classList.remove('hidden');
	loginVises = fyllLogin();
	return loginVises;
}

async function fyllLogin() {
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
// Punkt 325 (eierens valg 2026-12-15): «Admin ✓» viser og skjuler bare admin-linjen (huskes på enheten), som i Samler.
// Utlogging av admin skjer med «Logg ut av admin» i linjen, ved vanlig «Logg ut», eller av seg selv etter 7 dager.
const adminBarOn = () => localStorage.getItem('ft_admin_bar') !== '0';
function renderAdmin() {
	$('#admin').innerHTML = `${ik('lock')} ${isAdmin ? (adminBarOn() ? 'Admin ✓ · skjul admin-linjen' : 'Admin ✓ · vis admin-linjen') : 'Admin'}`;
	$('#admin').title = isAdmin ? (adminBarOn() ? 'Skjul admin-linjen' : 'Vis admin-linjen') : 'Logg inn som admin';
	$('#admin-bar').classList.toggle('hidden', !isAdmin || !adminBarOn());
	sjekkNattkopi();
	if (typeof sjekkProve === 'function') sjekkProve(); // «Ting å prøve» (punkt 509), public/js/ting-a-prove.js
}

// Rødt merke i admin-linjen når nattkopien mangler eller er eldre enn 36 timer (punkt 405). Spørres én gang per innlasting.
let nattkopiSjekket = false;
async function sjekkNattkopi() {
	if (!isAdmin || nattkopiSjekket) return;
	nattkopiSjekket = true;
	// Nattrapporten (punkt 508): knappen blir rød når siste natt hadde feil
	api('/api/admin/nattrapport').then(({ linjer }) => {
		const siste = linjer?.length ? osloDag(linjer[0].start) : null;
		const feil = (linjer || []).filter((l) => !l.ok && osloDag(l.start) === siste).length;
		if (!feil) return;
		const knapp = $('#show-night');
		knapp.classList.add('text-rose-500', 'border-rose-500');
		knapp.lastChild.textContent = ` Nattrapport (${feil} feil)`;
	}).catch(() => {});
	const r = await api('/api/admin/backups').catch(() => null);
	if (!r || !r.late) return;
	const el = $('#backup-warn');
	el.textContent = r.latest ? `Nattkopien mangler (siste ${new Date(r.latest).toLocaleDateString('nb-NO')})` : 'Ingen nattkopi i skyen';
	el.title = 'Den nattlige sikkerhetskopien er ikke tatt siste 36 timer. Last ned en kopi med «Sikkerhetskopi». Hva du gjør videre, står i driftsveiledningen (docs/drift.md).';
	el.classList.remove('hidden');
}

$('#admin').addEventListener('click', async () => {
	if (isAdmin) {
		localStorage.setItem('ft_admin_bar', adminBarOn() ? '0' : '1');
		renderAdmin();
		return;
	}
	await adminChange(async () => {
		const password = prompt('Admin-passord:');
		if (!password) return false;
		await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ password }) });
		localStorage.setItem('ft_admin_bar', '1');
	});
});
// Feil i appen (punkt 401): antall per dag og fil. Trykk en gang til for å lukke.
$('#show-errors').addEventListener('click', async () => {
	const boks = $('#errors-box')
	if (!boks.classList.toggle('hidden')) {
		boks.textContent = 'Henter …'
		try {
			const { days, errors } = await api('/api/admin/feil')
			boks.innerHTML = errors.length
				? errors.map((f) => `<div>${esc(f.day)} · ${esc(f.source || 'ukjent fil')} · ${f.count}</div>`).join('')
				: `Ingen feil de siste ${days} dagene.`
		} catch (e) {
			boks.textContent = e.message
		}
	}
})
// Nattrapport (punkt 508): én linje per nattjobb, gruppert per natt, nyeste først. Trykk en gang til for å lukke.
const NATTJOBB = {
	sikkerhetskopi: 'Sikkerhetskopi', butikk: 'Tekst fra butikkene', opprydding: 'Opprydding i utgavene', imdb: 'IMDb-karakterer',
	strom: 'Strømmekatalogene', originaltitler: 'Originaltitler', varsler: 'Varsler om nytt', kopivakt: 'Sjekk av sikkerhetskopiene',
};
const osloDag = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Oslo' });
const osloTid = (iso) => new Date(iso).toLocaleTimeString('nb-NO', { timeZone: 'Europe/Oslo', hour: '2-digit', minute: '2-digit' });
const varighet = (ms) => (ms < 1000 ? `${ms} ms` : ms < 120000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60000)} min`);
function visNattrapport(linjer, dager) {
	if (!linjer.length) return `Ingen nattjobber er logget ennå. Den første rapporten kommer i natt (rapporten tar vare på ${dager} netter).`;
	const netter = new Map();
	for (const l of linjer) {
		const d = osloDag(l.start);
		if (!netter.has(d)) netter.set(d, []);
		netter.get(d).push(l);
	}
	const sist = Date.now() - Date.parse(linjer[0].start);
	const advarsel = sist > 36 * 3600 * 1000 ? `<div class="mb-2 font-semibold text-rose-500">${ik('triangle-alert')} Ingen nattjobber har kjørt de siste 36 timene. Ta en kopi med «Sikkerhetskopi». Hva du gjør videre, står i driftsveiledningen (docs/drift.md).</div>` : '';
	return (
		advarsel +
		[...netter].map(([dag, ls]) => {
			const feil = ls.filter((l) => !l.ok).length;
			const tittel = new Date(`${dag}T12:00:00`).toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long' });
			const rader = ls.slice().reverse().map((l) =>
				`<li class="flex gap-2 py-0.5 ${l.ok ? '' : 'text-rose-500'}"><span class="shrink-0">${ik(l.ok ? 'circle-check' : 'triangle-alert')}</span><span class="shrink-0 tabular-nums text-slate-400">${osloTid(l.start)}</span><span><b>${esc(NATTJOBB[l.jobb] || l.jobb)}</b> · ${esc(l.tekst)} <span class="text-slate-500">(${varighet(l.ms)})</span></span></li>`,
			).join('');
			return `<details class="mb-2" ${dag === osloDag(linjer[0].start) || feil ? 'open' : ''}><summary class="cursor-pointer font-semibold">${esc(tittel)} · ${feil ? `<span class="text-rose-500">${feil} feil</span>` : 'alt i orden'}</summary><ul class="mt-1">${rader}</ul></details>`;
		}).join('')
	);
}
$('#show-night').addEventListener('click', async () => {
	const boks = $('#night-box');
	if (!boks.classList.toggle('hidden')) {
		boks.textContent = 'Henter …';
		try {
			const { dager, linjer, error } = await api('/api/admin/nattrapport');
			boks.innerHTML = error ? esc(error) : visNattrapport(linjer, dager);
		} catch (e) {
			boks.textContent = e.message;
		}
	}
});
$('#admin-logout').addEventListener('click', () => adminChange(() => api('/api/admin/logout', { method: 'POST' })));

async function adminChange(fn) {
	try {
		if ((await fn()) === false) return;
		await refreshConfig();
		if (feedVisible()) loadFeed();
		if (!$('#tab-nights').classList.contains('hidden')) loadNights();
		if (!$('#tab-library').classList.contains('hidden')) loadLibrary(true);
	} catch (err) {
		alert(err.message);
	}
}

/* ---------- Navn og PIN ---------- */
function renderUser() {
	$('#profile-initials').textContent = me ? ownerIni(me) : '?';
	$('#user').innerHTML =
		`<option value="">Velg navn…</option>` + users.map((u) => `<option ${u === me ? 'selected' : ''}>${esc(u)}</option>`).join('');
	$('#admin-bar').classList.toggle('hidden', !isAdmin || !adminBarOn());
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
	let cfg;
	({ users, admin: isAdmin, identity, hasPin, my_library, initials: ini, ...cfg } = await api('/api/config'));
	initials = ini || {};
	blocked = cfg.blocked ?? [];
	noNights = cfg.no_nights ?? [];
	myLibrary = my_library ?? null;
	document.querySelectorAll('.lib-owner-only').forEach((el) => el.classList.toggle('hidden', !myLibrary));
	if (isAdmin) {
		if (!users.includes(me)) me = identity || '';
	} else {
		me = identity || '';
	}
	renderAdmin();
	renderUser();
	applyAccess();
	checkNights();
	checkListInvites();
	checkNotices(); // varsler om nytt (punkt 421), public/js/varsler.js
	pushStart(); // varsler på telefonen (punkt 422), public/js/push.js
	visFraAdresse(); // åpnet fra et varsel (?vis=…)
	if (typeof chatStart === 'function') chatStart(); // chatten (punkt 187), public/chat.js
}

// Skjul fanene og knappene for delene som er slått av for deg (punkt 263). Står du i en slik fane, går appen til Søk.
function applyAccess() {
	document.querySelectorAll('.tab[data-tab]').forEach((b) => b.classList.toggle('hidden', !kan(b.dataset.tab)));
	$('#search-stream').classList.toggle('hidden', !kan('stream'));
	if (!kan('library')) document.querySelectorAll('.lib-owner-only').forEach((el) => el.classList.add('hidden'));
	const cur = document.querySelector('.tab.bg-amber-400')?.dataset.tab;
	if (cur && !kan(cur)) setTab('search');
	else if (!$('#tab-stream').classList.contains('hidden') && !kan('stream')) setTab('search');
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
$('#offline-retry').addEventListener('click', () => location.reload());
async function start() {
	try {
		await refreshConfig();
	} catch {
		// showLogin() er allerede kalt ved 401. Ellers svarte ikke serveren (uten nett, punkt 409): si fra i stedet for blank side.
		if ($('#login').classList.contains('hidden')) $('#offline').classList.remove('hidden');
		return;
	}
	$('#offline').classList.add('hidden');
	$('#login').classList.add('hidden');
	// Appen vises først når fanen er satt (punkt 579): før ble Søk valgt etter at bibliotekene var hentet,
	// så en fane man rakk å trykke på i mellomtiden, ble byttet tilbake til Søk
	if (kan('library')) await loadOwners().catch(() => {});
	setTab('search');
	$('#app').classList.remove('hidden');
	visNytt(); // nyhetene siden sist (punkt 510), public/js/nytt.js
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
	resetLibFilters(); // nytt bibliotek: alle filtre på «Alle» (punkt 220)
	loadLibrary(true);
});
