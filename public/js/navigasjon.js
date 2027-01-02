// Tøm-knapp i søkefelt, tilbake-knappen, ny versjon og «til toppen». Lastes sist og starter appen.
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.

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
	btn.className = 'knapp-ik hidden absolute right-0 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white'; // 44 px trykkfelt (punkt 232)
	btn.innerHTML = ik('x');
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
const START_VIEW = { tab: 'search', sub: 'lists', list: null, combined: null, night: null, ref: '' };
const currentTab = () => document.querySelector('.tab.bg-amber-400')?.dataset.tab || 'search';
// ref: nivået i Referanselister (punkt 608), så tilbake går ett nivå opp, f.eks. fra DVDBeaver 2025 til DVDBeaver
const refNiva = () => (listsUi.section === 'ref' ? listsUi.refSti.join(' / ') : '');
const currentView = () => ({ tab: currentTab(), sub: listsSub, list: listId, combined: combinedKey, night: nightId, ref: refNiva() });
const viewKey = (v) => JSON.stringify([v.tab, v.tab === 'lists' ? [v.sub, v.list, v.combined, v.list || v.combined ? '' : v.ref || ''] : null, v.tab === 'nights' ? v.night : null]);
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
		// Et nivå i Referanselister: opp ett nivå står raden man kom fra der den sto (se refGaa i lister.js)
		if (!v.list && !v.combined && listsUi.section === 'ref' && (v.ref || '') !== refNiva()) {
			refGaa(v.ref ? v.ref.split(' / ') : []);
			lastViewKey = viewKey(currentView());
			return;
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
// Service worker (punkt 409): lagrer selve appen, så den starter raskt ved dårlig dekning. Se public/sw.js.
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
$('#update-banner').addEventListener('click', async () => {
	try {
		const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
		if (reg) await reg.update();
	} catch {}
	window.scrollTo(0, 0); // ny versjon starter øverst (punkt 459)
	location.reload();
});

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

// Start appen når alle filene er lastet (sto før midt i den gamle app.js, punkt 210)
start();
