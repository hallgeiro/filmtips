// Varsel om filmkveld og nye lister, og Filmkveld.
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.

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
		if (!kan('nights')) throw new Error('Ikke tilgang'); // punkt 263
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
	// Én kort linje (punkt 345, designforslag F2): hele linjen åpner kvelden, ✕ skjuler den. Før tok varselet en firedel av iPhone-skjermen.
	$('#night-banner').innerHTML = shown
		.map(({ n, todo }) => {
			const full = todo.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join('. ') + '.';
			const ask = nightAsk(todo);
			return `
		<div class="flex items-center gap-1 rounded-xl bg-amber-400/15 border border-amber-400/40 text-sm">
			<button data-banner-open="${n.id}" title="${esc(full)}" class="flex min-h-[40px] min-w-0 flex-1 items-center gap-1.5 px-3 text-left">
				${ik('clapperboard')}<b class="shrink-0">Filmkveld</b><span class="hidden truncate sm:inline">«${esc(n.title)}»</span><span class="shrink-0 text-slate-300">${nightWhen(n.date)}</span>
				<span class="ml-auto min-w-0 truncate font-semibold text-amber-300">${esc(ask)}</span><span class="shrink-0 text-amber-300">${ik('chevron-right')}</span>
			</button>
			<button data-banner-hide="${n.id}" aria-label="Skjul varselet" title="Skjul" class="knapp-ik shrink-0 text-slate-400">${ik('x')}</button>
		</div>`;
		})
		.join('');
}

// Kort handling til varselet: «Svar», «Stem», «Svar og stem», «Foreslå film»
function nightAsk(todo) {
	const svar = todo.some((t) => t.startsWith('du har ikke svart'));
	const stem = todo.some((t) => t.includes('ikke stemt'));
	const foreslaa = todo.some((t) => t.includes('foreslå den første'));
	const del = [svar ? 'Svar' : '', stem ? 'stem' : foreslaa ? 'foreslå film' : ''].filter(Boolean);
	const txt = del.join(' og ');
	return txt.charAt(0).toUpperCase() + txt.slice(1);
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
	if (!me || !kan('lists')) return;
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
			<div class="mt-2 flex gap-4"><button data-invite-open="${l.id}" class="rounded-lg bg-sky-400 text-slate-900 font-semibold px-4 min-h-[44px]">Åpne</button><button data-invite-ok="${l.id}" class="text-slate-400 underline min-h-[40px]">OK</button></div>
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
		.filter((u) => u !== me && !noNights.includes(u)) // ikke de uten Filmkveld (punkt 263)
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

// Skjemaet for ny kveld er lukket til «Ny filmkveld» trykkes, eller når det ikke finnes noen kvelder (punkt 345)
let nightFormOpen = false;
function showNightForm(hasNights) {
	const canCreate = Boolean(isAdmin || me);
	const open = canCreate && (nightFormOpen || !hasNights);
	$('#night-form').classList.toggle('hidden', !open);
	$('#night-new').classList.toggle('hidden', !canCreate || open);
	$('#night-form-cancel').classList.toggle('hidden', !hasNights);
}
$('#night-new').addEventListener('click', () => {
	nightFormOpen = true;
	showNightForm(true);
	$('#night-title').focus();
});
$('#night-form-cancel').addEventListener('click', () => {
	nightFormOpen = false;
	showNightForm(true);
});

async function loadNights() {
	showNightForm(true);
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
		showNightForm(results.length > 0);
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
		nightFormOpen = false;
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
					<button data-wish='${esc(JSON.stringify({ tmdb_id: m.id, title: m.title, year: m.year, poster_path: m.poster_path }))}' class="shrink-0 rounded-lg bg-amber-400 text-slate-900 text-sm font-semibold px-3 min-h-[44px]">＋ Ønsk</button>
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
