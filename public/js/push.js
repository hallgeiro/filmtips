// Varsler på telefonen (punkt 422): push også når appen er lukket. Valget står øverst i Varsler (bjellen) og i profilmenyen.
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.
// Serveren: src/ruter/push.ts og src/felles/push.ts. Selve varselet vises av service workeren (public/sw.js).
// På iPhone virker push bare når appen er lagt på Hjem-skjermen og åpnes derfra (iOS 16.4 eller nyere).

const PUSH_NAVN = {
	rec: 'Nye anbefalinger',
	comment: 'Kommentarer på anbefalingene dine',
	night: 'Nye filmkvelder du er invitert til',
	notice: 'Nytt under bjellen (utgaver og filmer)',
};
const pushStotte = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const erIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const fraHjemskjerm = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const tilBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
const somB64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function pushAbonnement() {
	const reg = await navigator.serviceWorker.ready;
	return reg.pushManager.getSubscription();
}

// Abonnementet til serveren (sub.toJSON() har endpoint og keys)
const meldPa = (sub, kinds) => api('/api/push', { method: 'POST', body: JSON.stringify({ ...sub.toJSON(), kinds }) });

// Nytt abonnement med appens nøkkel. Et gammelt med en annen nøkkel (etter at nøkkelen er laget på nytt) byttes ut.
async function nyttAbonnement(key) {
	const reg = await navigator.serviceWorker.ready;
	const gammel = await reg.pushManager.getSubscription();
	if (gammel) {
		const k = gammel.options?.applicationServerKey;
		if (k && somB64url(k) === key) return gammel;
		await gammel.unsubscribe().catch(() => {});
	}
	return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: tilBytes(key) });
}

// Når appen starter: er varsler slått på her, sjekkes det at serveren har abonnementet for den som er logget inn
async function pushStart() {
	if (!me || !pushStotte() || Notification.permission !== 'granted') return;
	try {
		const sub = await pushAbonnement();
		if (!sub) return;
		const d = await api(`/api/push?endpoint=${encodeURIComponent(sub.endpoint)}`);
		const k = sub.options?.applicationServerKey;
		if (k && somB64url(k) !== d.key) await meldPa(await nyttAbonnement(d.key), d.kinds || Object.keys(PUSH_NAVN));
		else if (!d.subscribed) await meldPa(sub, Object.keys(PUSH_NAVN));
	} catch (err) {
		console.warn('Push', err.message);
	}
}

// Feltet øverst i Varsler
async function renderPushPanel(el) {
	if (!el) return;
	const boks = (html) => (el.innerHTML = `<div class="mt-3 rounded-xl border border-slate-700 p-3 text-sm">${html}</div>`);
	const tittel = `<div class="font-semibold">${ik('bell')} Varsler på telefonen</div>`;
	if (!pushStotte()) {
		return boks(
			erIos() && !fraHjemskjerm()
				? `${tittel}<p class="mt-1 text-slate-400">På iPhone må Filmtip ligge på Hjem-skjermen: trykk Del-knappen i Safari, velg «Legg til på Hjem-skjerm», og åpne Filmtip derfra. Da kan du slå på varsler her.</p>`
				: `${tittel}<p class="mt-1 text-slate-400">Denne nettleseren kan ikke vise varsler fra Filmtip.</p>`,
		);
	}
	if (Notification.permission === 'denied')
		return boks(`${tittel}<p class="mt-1 text-slate-400">Varsler er sperret for Filmtip. Slå dem på i telefonens innstillinger (Innstillinger → Varslinger → Filmtip), og åpne appen på nytt.</p>`);
	let sub = null;
	let d = null;
	try {
		sub = await pushAbonnement();
		d = await api(`/api/push${sub ? `?endpoint=${encodeURIComponent(sub.endpoint)}` : ''}`);
	} catch (err) {
		return boks(`${tittel}<p class="mt-1 text-red-400">${esc(err.message)}</p>`);
	}
	if (!sub || !d.subscribed || Notification.permission !== 'granted') {
		return boks(`${tittel}
			<p class="mt-1 text-slate-400">Få beskjed når noen anbefaler en film, kommenterer anbefalingen din eller inviterer til filmkveld, også når appen er lukket.</p>
			<button type="button" data-push-on class="mt-2 rounded-lg bg-amber-400 px-4 font-semibold text-slate-900 min-h-[44px]">Slå på varsler her</button>`);
	}
	const valgt = new Set(d.kinds || []);
	boks(`${tittel}
		<p class="mt-1 text-slate-400">På for denne enheten. Velg hva du vil ha varsel om:</p>
		<div class="mt-2 flex flex-col gap-1">${Object.entries(PUSH_NAVN)
			.map(([k, navn]) => `<label class="flex min-h-[44px] items-center gap-2"><input type="checkbox" data-push-kind="${k}" ${valgt.has(k) ? 'checked' : ''} class="h-5 w-5" /> ${esc(navn)}</label>`)
			.join('')}</div>
		<div class="mt-2 flex flex-wrap gap-2">
			<button type="button" data-push-test class="rounded-lg border border-slate-700 px-3 text-slate-300 hover:text-white min-h-[44px]">Send et prøvevarsel</button>
			<button type="button" data-push-off class="rounded-lg border border-slate-700 px-3 text-slate-300 hover:text-white min-h-[44px]">Slå av her</button>
		</div>
		<p data-push-status class="mt-1 text-xs text-slate-400" role="status"></p>`);
}

$('#modal-body').addEventListener('click', async (e) => {
	const panel = e.target.closest('#push-panel');
	if (!panel) return;
	const status = (t) => {
		const s = panel.querySelector('[data-push-status]');
		if (s) s.textContent = t;
		else flash(t);
	};
	const knapp = e.target.closest('button');
	if (knapp?.matches('[data-push-on]')) {
		knapp.disabled = true;
		try {
			// Spørsmålet om tillatelse må komme rett etter trykket (iPhone krever det)
			const svar = await Notification.requestPermission();
			if (svar !== 'granted') {
				await renderPushPanel(panel);
				return;
			}
			const { key } = await api('/api/push');
			await meldPa(await nyttAbonnement(key), Object.keys(PUSH_NAVN));
			await renderPushPanel(panel);
			status('Varsler er slått på. Trykk «Send et prøvevarsel» for å se at de kommer fram.');
		} catch (err) {
			flash(err.message || 'Fikk ikke slått på varsler');
			knapp.disabled = false;
		}
	} else if (knapp?.matches('[data-push-test]')) {
		knapp.disabled = true;
		try {
			const r = await api('/api/push/test', { method: 'POST', body: '{}' });
			status(r.sendt ? `Sendt til ${r.sendt} ${r.sendt === 1 ? 'enhet' : 'enheter'}. Varselet kommer om noen sekunder.` : 'Fikk ikke sendt. Prøv å slå varsler av og på igjen.');
		} catch (err) {
			status(err.message);
		} finally {
			knapp.disabled = false;
		}
	} else if (knapp?.matches('[data-push-off]')) {
		knapp.disabled = true;
		try {
			const sub = await pushAbonnement();
			if (sub) {
				await api('/api/push/off', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
				await sub.unsubscribe().catch(() => {});
			}
		} finally {
			await renderPushPanel(panel);
		}
	}
});

$('#modal-body').addEventListener('change', async (e) => {
	const cb = e.target.closest('[data-push-kind]');
	if (!cb) return;
	const panel = cb.closest('#push-panel');
	const kinds = [...panel.querySelectorAll('[data-push-kind]:checked')].map((x) => x.dataset.pushKind);
	try {
		const sub = await pushAbonnement();
		if (sub) await meldPa(sub, kinds);
	} catch (err) {
		flash(err.message);
	}
});

// Trykk på et varsel: appen åpnes med ?vis=…, eller får beskjed fra service workeren når den alt er åpen
function visFraVarsel(params) {
	const vis = params.get('vis');
	const id = Number(params.get('id')) || 0;
	if (vis === 'varsler') openNotices();
	else if (vis === 'film' && id) openMovie({ id, media_type: 'movie' });
	else if (vis === 'filmkveld' && id && kan('nights')) {
		setTab('nights');
		openNight(id);
	}
}
function visFraAdresse() {
	const params = new URLSearchParams(location.search);
	if (!params.get('vis') || !me) return;
	history.replaceState(history.state, '', location.pathname);
	visFraVarsel(params);
}
navigator.serviceWorker?.addEventListener('message', (e) => {
	if (e.data?.type === 'push-klikk' && typeof e.data.url === 'string') visFraVarsel(new URL(e.data.url, location.origin).searchParams);
});
$('#profile-push')?.addEventListener('click', () => {
	$('#profile-menu').open = false;
	openNotices();
});
// Merket på app-ikonet tas bort når appen åpnes
const tomMerke = () => navigator.clearAppBadge?.().catch(() => {});
tomMerke();
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && tomMerke());
