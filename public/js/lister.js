// Filmlister: plakatvegg, enkeltliste, fellesliste og samarbeid.
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.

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
		<label class="block space-y-1"><span class="block text-xs text-slate-400">Navn på listen</span><input name="title" maxlength="100" value="${esc(v.title ?? '')}" placeholder="f.eks. Favorittfilmer eller Film noir" autocomplete="off" class="${INPUT_CLS}" /></label>
		<label class="block space-y-1"><span class="block text-xs text-slate-400">Beskrivelse (valgfri)</span><input name="description" maxlength="500" value="${esc(v.description ?? '')}" placeholder="Beskrivelse (valgfri)" autocomplete="off" class="${INPUT_CLS}" /></label>
		<label class="flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" name="ranked" ${v.ranked ? 'checked' : ''} /> Rangert liste (nummerert, du bestemmer rekkefølgen)</label>
		${
			v.id
				? `<label class="flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" name="locked" ${v.locked ? 'checked' : ''} data-list-locked /> ${ik('lock')} Lås som referanseliste (ingen kan legge til, fjerne eller flytte filmer)</label>
		<label data-list-cat class="${v.locked ? '' : 'hidden '}block space-y-1"><span class="block text-xs text-slate-400">Kategori i Referanselister</span><input name="category" maxlength="40" list="list-categories" value="${esc(v.category ?? '')}" placeholder="f.eks. Nettsteder eller Magasiner" autocomplete="off" class="${INPUT_CLS}" />
			<datalist id="list-categories">${LIST_CATEGORIES.map((k) => `<option value="${esc(k)}"></option>`).join('')}</datalist></label>
		<label class="block space-y-1"><span class="block text-xs text-slate-400">Om listen (valgfri): hvem som laget den, når og hvordan filmene er valgt</span><textarea name="about" maxlength="5000" rows="5" placeholder="Forklaring på listen" class="${INPUT_CLS}">${esc(v.about ?? '')}</textarea></label>
		<label class="block space-y-1"><span class="block text-xs text-slate-400">Kilde til forklaringen (lenke, valgfri)</span><input name="about_url" maxlength="500" type="url" value="${esc(v.about_url ?? '')}" placeholder="https://en.wikipedia.org/wiki/…" autocomplete="off" class="${INPUT_CLS}" /></label>
		<div class="flex items-center gap-2"><button type="button" data-list-wiki class="rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-sm">${ik('book-open')} Hent fra Wikipedia</button><span data-list-wiki-status class="text-xs text-slate-400">Lim inn en Wikipedia-lenke som kilde først</span></div>`
				: ''
		}
		<p data-list-err class="text-red-400 text-sm hidden"></p>
		<div class="flex gap-2">
			<button class="flex-1 rounded-lg bg-amber-400 text-slate-900 font-semibold py-2">Lagre</button>
			<button type="button" data-list-cancel class="flex-1 rounded-lg bg-slate-900 border border-slate-700 py-2 text-sm">Avbryt</button>
		</div>
	</form>`;
}

// Listeoversikten som plakatvegg: hver liste er et kort med fire plakater i rute.
// Filter (Mine, Delt med meg, Andres, Felles, Sett, Alle), søk i navn/beskrivelse/eier og sortering. Filter og sortering huskes i nettleseren.
// Kategorier i Referanselister (punkt 279), i denne rekkefølgen; egne kategorier kommer etter, sortert på navn. Samme liste som LIST_CATEGORIES i src/felles/lister.ts
const LIST_CATEGORIES = ['Nettsteder', 'Magasiner', 'Labels', 'Priser og festivaler', 'Bøker og kritikere', 'Institusjoner', 'Andre'];
const LIST_FILTERS = [['mine', 'Mine'], ['shared', 'Delt med meg'], ['others', 'Andres'], ['combined', 'Felles'], ['seen', 'Sett'], ['want', 'Vil se'], ['all', 'Alle']];
const listsUi = { items: [], filter: 'mine', sort: 'updated', q: '', section: 'lists', tekster: {} };
try {
	listsUi.section = localStorage.getItem('filmtips_lists_section') === 'ref' ? 'ref' : 'lists';
	listsUi.filter = localStorage.getItem('filmtips_lists_filter') || 'mine';
	listsUi.sort = localStorage.getItem('filmtips_lists_sort') || 'updated';
} catch {}

// Bokslister under Referanselister (punkt 593): forsiden til box setet fra et bibliotek legges over plakatene. Finnes det
// ingen forside (404), fjernes bildet og plakatene vises som før. Inline onerror stoppes av CSP-en (Safari viste et
// ødelagt bilde, punkt 607), så feilen fanges av lytteren under.
document.addEventListener(
	'error',
	(e) => {
		if (e.target instanceof HTMLImageElement && e.target.hasAttribute('data-boksomslag')) e.target.remove();
	},
	true,
);
const boxCoverImg = (url) =>
	url ? `<img src="${esc(url)}" alt="" loading="lazy" class="absolute inset-0 h-full w-full bg-slate-800 object-contain" data-boksomslag />` : '';
function listCollage(posters, empty, cover) {
	if (cover) return `<div class="relative">${listCollage(posters, empty)}${boxCoverImg(cover)}</div>`;
	const pp = posters.slice(0, 4);
	if (!pp.length) return `<div class="flex aspect-[2/3] items-center justify-center bg-slate-700 text-4xl text-slate-300">${empty}</div>`;
	if (pp.length === 1) return `<div class="aspect-[2/3] bg-slate-700"><img src="${posterSrc(pp[0], 'w342')}" alt="" loading="lazy" class="h-full w-full object-cover" /></div>`;
	return `<div class="grid aspect-[2/3] grid-cols-2 grid-rows-2 gap-px bg-slate-900">${[0, 1, 2, 3]
		.map((i) => (pp[i] ? `<img src="${posterSrc(pp[i], 'w185')}" alt="" loading="lazy" class="h-full w-full object-cover" />` : '<div class="bg-slate-700"></div>'))
		.join('')}</div>`;
}

function listCard(it) {
	return `<button ${it.attr} class="flex flex-col justify-start text-left bg-slate-800 plakatkort overflow-hidden hover:ring-2 hover:ring-amber-400 ${it.ring || ''}">
				${listCollage(it.posters, it.empty, it.cover)}
				<div class="p-2">
					<div class="text-sm font-semibold leading-tight break-words">${it.icon ? `${it.icon} ` : ''}${esc(it.title)}</div>
					<div class="mt-0.5 text-xs text-slate-400">${it.sub}</div>
				</div>
			</button>`;
}
function listRowHtml(it) {
	return `<button ${it.attr} class="${ROW_CLS} w-full text-left hover:bg-slate-700/60 ${it.ring || ''}">
				<div class="relative flex h-[4.5rem] w-12 shrink-0 items-center justify-center overflow-hidden bg-slate-700 text-xl text-slate-300">${boxCoverImg(it.cover)}${it.posters[0] ? `<img src="${posterSrc(it.posters[0], 'w92')}" alt="" loading="lazy" class="h-full w-full object-cover" />` : it.empty}</div>
				<div class="flex min-w-0 flex-1 flex-col justify-center px-3 py-2">
					<div class="break-words text-sm font-semibold leading-tight">${it.icon ? `${it.icon} ` : ''}${esc(it.title)}</div>
					<div class="mt-0.5 text-xs text-slate-400">${it.sub}</div>
				</div>
				<div class="flex shrink-0 items-center pr-3 text-amber-300">→</div>
			</button>`;
}
const sortListItems = (items) =>
	listsUi.sort === 'name'
		? [...items].sort((a, b) => a.title.localeCompare(b.title, 'nb'))
		: listsUi.sort === 'count'
			? [...items].sort((a, b) => b.count - a.count)
			: [...items].sort((a, b) => b.updated.localeCompare(a.updated));
const catRank = (k) => (LIST_CATEGORIES.includes(k) ? LIST_CATEGORIES.indexOf(k) : LIST_CATEGORIES.length - 1.5); // egne kategorier før «Andre»

// Referanselister som mapper (punkt 612, eieren 2027-01-02, forslag A: «den kan være litt tungvint å klikke seg nedover
// i»): én side per nivå med stien øverst (Referanselister › Nettsteder › DVDBeaver › 2025), i stedet for nivåer som
// foldes ut inni hverandre. Hvert ledd i stien kan trykkes, og ← går ett nivå opp. Nivået huskes i nettleseren.
const refHentSti = () => {
	try {
		const s = JSON.parse(localStorage.getItem('filmtips_ref_sti') || '[]');
		return Array.isArray(s) ? s.map(String) : [];
	} catch {
		return [];
	}
};
listsUi.refSti = refHentSti();
try {
	// Hvilke nivåer som var foldet ut (punkt 285/514), brukes ikke lenger
	localStorage.removeItem('filmtips_ref_open');
	localStorage.removeItem('filmtips_ref_closed');
} catch {}

// Bilde for et nivå under en kategori i Referanselister (punkt 512), f.eks. forsiden av festivalkatalogen for et år.
// Nøkkelen er hele kategorien slik den står på listene («Kategori / nivå»).
// Festivalårene med forsidebilde i public/bilder/referanser/ (punkt 514: ett år om gangen fra festivalkatalogene)
const FESTIVAL_AAR = [1979, 1981, 1983, 1984, 1985, 1986, 1987, 1988, 1989, 1990, 1991, 1992, 1993, 1994, 1995, 1996, 1997, 1998, 1999, 2000, 2001, 2003, 2004, 2005, 2006, 2007, 2008, 2009, 2010, 2011, 2021, 2022, 2023, 2024, 2025, 2026];
const REF_BILDER = Object.fromEntries(FESTIVAL_AAR.map((a) => [`Den Norske Filmfestivalen / ${a}`, `/bilder/referanser/den-norske-filmfestivalen-${a}.jpg`]));
// «Den Norske Filmfestivalen / 1996» → kategori «Den Norske Filmfestivalen», nivå «1996» (punkt 512). Uten « / » er det ingen nivåer.
const refDel = (k) => {
	const i = k.indexOf(' / ');
	return i < 0 ? [k, ''] : [k.slice(0, i).trim(), k.slice(i + 3).trim()];
};
// Kategorier som vises under en annen kategori i Referanselister (punkt 586, eieren 2026-12-29). Bare visningen;
// kategorien på listene i D1 er den samme. Finnes ikke foreldrekategorien på noen liste, vises den likevel med barna under.
// DVDBeaver under Nettsteder (punkt 590, eieren 2027-01-01): årslistene «DVDBeaver / 2026» osv.
const REF_FORELDER = { 'Den Norske Filmfestivalen': 'Filmfestivaler og Filmpriser', DVDBeaver: 'Nettsteder' };
const refForelder = (k) => REF_FORELDER[k] || k;
// Under et nivå er «Den Norske Filmfestivalen 1996: » overflødig foran navnet på listen
// «DVDBeaver: Giallo» under DVDBeaver / Sjangerlister blir også «Giallo» (punkt 601)
const refKortTittel = (title, top, sub) => {
	const m = title.match(/^(.*?):\s+(.+)$/);
	return m && [`${top} ${sub}`.toLowerCase(), top.toLowerCase()].includes(m[1].toLowerCase()) ? m[2] : title;
};
// Fast rekkefølge under et festivalår (punkt 555, eieren 2026-12-29): Hovedprogrammet først, så flest filmer først.
// Gjelder uansett sorteringsvalget i Lister. I 1979 heter hovedprogrammet «Nye spillefilmer».
const FESTIVAL_HOVED = ['hovedprogram', 'nye spillefilmer'];
const festivalRekkefolge = (del) =>
	[...del].sort((a, b) => FESTIVAL_HOVED.includes(b.title.toLowerCase()) - FESTIVAL_HOVED.includes(a.title.toLowerCase()) || b.count - a.count || a.title.localeCompare(b.title, 'nb'));
// Fast rekkefølge under et DVDBeaver-år (punkt 590): som i avstemningen, Bokser, Blu-ray, 4K UHD og DVD, resten etter navn
const DVDBEAVER_REKKE = ['bokser', 'blu-ray', '4k uhd', 'dvd'];
const dvdbeaverPlass = (t) => {
	const i = DVDBEAVER_REKKE.indexOf(t.toLowerCase());
	return i < 0 ? 99 : i;
};
// Lister i en gruppe med nummer foran (f.eks. «1. The Complete Kubrick» under Bokser) står i nummerrekkefølge
const refNummerRekkefolge = (del) => [...del].sort((a, b) => (parseInt(a.title, 10) || 999) - (parseInt(b.title, 10) || 999) || a.title.localeCompare(b.title, 'nb'));
const dvdbeaverRekkefolge = (del) => [...del].sort((a, b) => dvdbeaverPlass(a.title) - dvdbeaverPlass(b.title) || a.title.localeCompare(b.title, 'nb'));
// Merknader for et festivalår (punkt 554): usikre punkter og det som ikke er lagt inn, som nedtrekk over listene
function refMerknader(top, sub) {
	const m = top === 'Den Norske Filmfestivalen' && typeof FESTIVAL_MERKNADER !== 'undefined' ? FESTIVAL_MERKNADER[sub] : null;
	if (!m?.length) return '';
	const punkter = m.map(([liste, tekst]) => `<li>${liste ? `<span class="font-semibold text-slate-300">${esc(liste)}:</span> ` : ''}${esc(tekst)}</li>`).join('');
	return `<details class="festival-merknader mb-3 rounded-lg bg-slate-800/60 px-3 py-2 text-sm text-slate-400"><summary class="cursor-pointer select-none text-slate-300">Merknader for ${esc(sub)} (${m.length})</summary><ul class="mt-2 list-disc space-y-1 pl-5">${punkter}</ul></details>`;
}
// Teksten om stedet øverst i en kategori eller et nivå (punkt 600), f.eks. om Nettsteder eller DVDBeaver. Admin kan skrive og
// endre den på kategoriene og nivåene under dem (nøkler uten « / »); årene viser en tekst bare hvis den finnes.
function refTekst(key) {
	const t = listsUi.tekster[key];
	const kan = isAdmin && !key.includes(' / ');
	if (!t && !kan) return '';
	const knapp = kan ? ` <button type="button" data-ref-tekst-rediger="${esc(key)}" class="text-xs text-slate-500 underline">${t ? 'Rediger tekst' : 'Legg til tekst'}</button>` : '';
	return `<div class="ref-tekst mb-3 text-sm text-slate-400" data-ref-tekst="${esc(key)}">${t ? `<p class="whitespace-pre-line">${esc(t)}</p>` : ''}${knapp}</div>`;
}
// Stien til en liste: «DVDBeaver / 2025 / Bokser» → Nettsteder › DVDBeaver › 2025 › Bokser (foreldrekategorien fra
// REF_FORELDER kommer først). Nøkkelen for et nivå er kategorien slik den står på listene (uten foreldrekategorien),
// samme nøkler som tekstene (punkt 600) og forsidebildene (punkt 512).
const refSti = (kat) => {
	const d = kat.split(' / ').map((x) => x.trim());
	return REF_FORELDER[d[0]] ? [REF_FORELDER[d[0]], ...d] : d;
};
const refNokkel = (sti) => (sti.length > 1 && REF_FORELDER[sti[1]] === sti[0] ? sti.slice(1) : sti).join(' / ');
const erAar = (x) => /^\d{4}$/.test(x);
// Overskriften for et nivå: «DVDBeaver 2025», «Bokser 2025», ellers navnet
function refTittel(sti) {
	const [forrige, siste] = [sti[sti.length - 2], sti[sti.length - 1]];
	if (!siste) return 'Referanselister';
	if (forrige && erAar(siste)) return `${forrige} ${siste}`;
	if (forrige && erAar(forrige)) return `${siste} ${forrige}`;
	return siste;
}
// Mappene på et nivå: foreldrekategorier etter den faste rekkefølgen øverst, ellers navn først (f.eks. Sjangerlister)
// og så årene med nyeste først
const refMappeRekke = (n) => (a, b) =>
	n === 0 ? catRank(a) - catRank(b) || a.localeCompare(b, 'nb') : erAar(a) - erAar(b) || (erAar(a) ? b.localeCompare(a) : a.localeCompare(b, 'nb'));
function refGaa(sti) {
	const gammel = listsUi.refSti || [];
	const opp = sti.length < gammel.length && sti.every((x, i) => gammel[i] === x);
	listsUi.refSti = sti;
	try {
		localStorage.setItem('filmtips_ref_sti', JSON.stringify(sti));
	} catch {}
	renderLists();
	// Opp: raden man kom fra, står midt på skjermen. Ned: toppen av det nye nivået.
	const fra = opp ? gammel.slice(0, sti.length + 1).join(' / ') : null;
	const rad = fra && [...document.querySelectorAll('#lists-list [data-ref-mappe]')].find((x) => x.dataset.refMappe === fra && !x.closest('nav'));
	window.scrollTo({ top: rad ? Math.max(0, rad.getBoundingClientRect().top + window.scrollY - innerHeight / 3) : 0 });
}

// Referanselister: låste lister for alle (punkt 279), ett nivå om gangen (punkt 612). Under søk vises alle treff med stien.
function renderRefLists() {
	const q = listsUi.q.toLowerCase();
	let items = listsUi.items.filter((it) => it.groups.includes('ref'));
	const total = items.length;
	if (q) items = items.filter((it) => textMatch(it.search, q));
	items = sortListItems(items);
	$('#lists-status').textContent = items.length ? '' : total ? 'Ingen referanselister passer søket.' : 'Ingen referanselister ennå. Åpne en liste under «Mine lister», trykk «Rediger» og kryss av for «Lås som referanseliste».';
	const el = $('#lists-list');
	const radKlasse = 'flex flex-col rounded-xl overflow-hidden border border-slate-700';
	const kortTittel = (it) => {
		const d = it.category.split(' / ').map((x) => x.trim());
		return d.length > 1 ? refKortTittel(it.title, d[0], d[1]) : it.title;
	};
	if (q) {
		$('#lists-ref-info').classList.add('hidden');
		el.className = items.length ? radKlasse : '';
		el.innerHTML = items.map((it) => listRowHtml({ ...it, title: kortTittel(it), sub: `<span class="text-amber-300">${esc(refSti(it.category).join(' › '))}</span> · ${it.sub}` })).join('');
		return;
	}
	const under = (s) => items.filter((it) => {
		const p = refSti(it.category);
		return p.length >= s.length && s.every((x, i) => p[i] === x);
	});
	// Et nivå som ikke finnes lenger (f.eks. omdøpt kategori), gir nivået over
	let sti = listsUi.refSti || [];
	while (sti.length && !under(sti).length) sti = sti.slice(0, -1);
	listsUi.refSti = sti;
	const n = sti.length;
	const these = under(sti);
	$('#lists-ref-info').classList.toggle('hidden', n > 0);
	// Mappene rett under: kategorier, år og grupper (f.eks. Bokser)
	const navn = [...new Set(these.map((it) => refSti(it.category)).filter((p) => p.length > n).map((p) => p[n]))].sort(refMappeRekke(n));
	const mapper = navn.map((m) => {
		const s = [...sti, m];
		const del = under(s);
		const k = del.map((it) => refSti(it.category));
		// Tallet er det som ligger rett under (punkt 594 og 606): mapper og lister, en gruppe som Bokser teller som én
		const antall = new Set(k.filter((p) => p.length > n + 1).map((p) => p[n + 1])).size + k.filter((p) => p.length === n + 1).length;
		const bareMapper = k.every((p) => p.length > n + 1);
		return listRowHtml({
			attr: `data-ref-mappe="${esc(s.join(' / '))}"`,
			title: m,
			sub: `${antall} ${bareMapper ? (antall === 1 ? 'mappe' : 'mapper') : antall === 1 ? 'liste' : 'lister'}`,
			posters: del.find((it) => it.posters?.length)?.posters || [],
			cover: REF_BILDER[refNokkel(s)] || '',
			empty: ik('folder'),
		});
	});
	// Listene på dette nivået, med kort navn og fast rekkefølge under et festivalår, et DVDBeaver-år og i en gruppe
	let lister = these.filter((it) => refSti(it.category).length === n).map((it) => ({ ...it, title: kortTittel(it) }));
	const key = refNokkel(sti);
	const kd = key.split(' / ');
	if (kd.length === 2 && kd[0] === 'Den Norske Filmfestivalen') lister = festivalRekkefolge(lister);
	else if (kd.length === 2 && kd[0] === 'DVDBeaver') lister = dvdbeaverRekkefolge(lister);
	else if (kd.length >= 3) lister = refNummerRekkefolge(lister);
	// De to øverste nivåene står som rader (punkt 592); lenger ned følger listene valget ▦/☰ (punkt 605)
	const rader = n <= 2 || lib.view === 'list';
	const listeHtml = lister.length ? `<div class="${rader ? radKlasse : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3'}">${lister.map(rader ? listRowHtml : listCard).join('')}</div>` : '';
	let hode = '';
	if (n) {
		const ledd = [['Referanselister', []], ...sti.map((x, i) => [x, sti.slice(0, i + 1)])];
		const stiHtml = ledd
			.map(([t, s], i) => (i === ledd.length - 1 ? `<span class="font-semibold text-amber-300">${esc(t)}</span>` : `<button type="button" data-ref-mappe="${esc(s.join(' / '))}" class="hover:text-white hover:underline">${esc(t)}</button>`))
			.join(' <span class="text-slate-600">›</span> ');
		const bilde = REF_BILDER[key];
		const forside = bilde ? `<img src="${bilde}" alt="Forsiden for ${esc(key)}" loading="lazy" class="h-20 w-14 shrink-0 rounded object-cover ring-1 ring-slate-600" />` : '';
		const [top, sub] = refDel(key);
		hode = `<div data-ref-hode="${esc(key)}">
			<nav class="mb-2 text-xs text-slate-400" aria-label="Sti">${stiHtml}</nav>
			<button type="button" data-ref-opp class="mb-2 text-sm text-amber-300 hover:underline">← ${esc(n > 1 ? refTittel(sti.slice(0, -1)) : 'Referanselister')}</button>
			<div class="mb-2 flex items-center gap-3">${forside}<h2 class="text-xl font-bold break-words">${esc(refTittel(sti))}</h2></div>
			${refTekst(key)}${refMerknader(top, sub)}</div>`;
	}
	el.className = 'space-y-3';
	el.innerHTML = `${hode}${mapper.length ? `<div class="${radKlasse}">${mapper.join('')}</div>` : ''}${listeHtml}`;
}

function renderLists() {
	const ref = listsUi.section === 'ref';
	document.querySelectorAll('[data-lists-section]').forEach((b) => {
		const on = b.dataset.listsSection === listsUi.section;
		b.classList.toggle('bg-amber-400', on);
		b.classList.toggle('text-slate-900', on);
		b.classList.toggle('bg-slate-800', !on);
		b.classList.toggle('text-slate-300', !on);
	});
	$('#lists-tools').classList.toggle('hidden', ref);
	$('#lists-filter').classList.toggle('hidden', ref);
	$('#lists-feed').classList.toggle('hidden', ref);
	$('#lists-ref-info').classList.toggle('hidden', !ref);
	// ▦/☰ i Referanselister (punkt 605, eieren 2027-01-01: «får ikke velge listevisning her»): gjelder nivåene under de to
	// øverste (år, grupper, Sjangerlister). I Mine lister står listene alltid som rader, så der er knappen skjult (punkt 592).
	$('#lists-overview-view').classList.toggle('hidden', !ref);
	if (ref) {
		$('#lists-fix').classList.add('hidden');
		$('#lists-sort').value = listsUi.sort;
		return renderRefLists();
	}
	$('#lists-fix').classList.toggle('hidden', !listsUi.fixCount);
	$('#lists-filter').innerHTML = LIST_FILTERS.map(
		([k, label]) => `<button data-lists-filter="${k}" class="rounded-full px-3 py-1 text-xs ${listsUi.filter === k ? 'bg-amber-400 text-slate-900' : 'bg-slate-800 text-slate-300'}">${label}</button>`,
	).join('');
	$('#lists-sort').value = listsUi.sort;
	const q = listsUi.q.toLowerCase();
	let items = listsUi.items.filter((it) => !it.groups.includes('ref') && (listsUi.filter === 'all' ? true : it.groups.includes(listsUi.filter)));
	if (q) items = items.filter((it) => textMatch(it.search, q));
	items = sortListItems(items);
	$('#lists-status').textContent = items.length
		? ''
		: listsUi.items.length
			? q
				? 'Ingen lister passer søket.'
				: 'Ingen lister her. Prøv «Alle».'
			: 'Ingen lister ennå. Lag den første!';
	// Listene som rader (liten plakat, navn, eier og antall). Alltid listevisning her, som på de to øverste nivåene i
	// Referanselister (punkt 592); valget ☰/plakater gjelder innholdet i en liste og nivåene lenger ned
	const rows = true;
	$('#lists-list').className = rows ? 'flex flex-col rounded-xl overflow-hidden border border-slate-700' : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3';
	$('#lists-list').innerHTML = items.map(rows ? listRowHtml : listCard).join('');
}

async function loadLists() {
	if (listId) return openList(listId);
	if (combinedKey) return openCombined(combinedKey);
	$('#lists-view').classList.remove('hidden');
	$('#list-detail').classList.add('hidden');
	$('#lists-status').textContent = 'Henter…';
	try {
		const seenUsers = [...(users.includes(me) ? [me] : []), ...users.filter((u) => u !== me)];
		const teksterP = api('/api/ref-tekster').then((r) => r.tekster || {}).catch(() => ({}));
		const [{ results }, combined, ...rest] = await Promise.all([
			api('/api/lists'),
			api('/api/lists/combined').then((r) => r.results).catch(() => []),
			...seenUsers.map((u) => api(`/api/films/${encodeURIComponent(u)}?summary=1`).catch(() => ({ count: 0, rated: 0, avg: null, posters: [] }))),
			...seenUsers.map((u) => api(`/api/watchlist/${encodeURIComponent(u)}?summary=1`).catch(() => ({ count: 0, posters: [] }))),
			me ? api(`/api/import/fix?summary=1&username=${encodeURIComponent(me)}`).catch(() => ({ count: 0 })) : Promise.resolve({ count: 0 }),
		]);
		listsUi.tekster = await teksterP;
		const fixSum = rest.pop();
		const seenAll = rest.slice(0, seenUsers.length);
		const wantAll = rest.slice(seenUsers.length);
		combinedCache = combined;
		const filmer = (n) => `${n} ${n === 1 ? 'film' : 'filmer'}`;
		listsUi.items = [
			...results.map((l) => {
				const members = l.members ?? [];
				const groups = l.locked ? ['ref'] : l.username === me ? ['mine'] : members.includes(me) ? ['mine', 'shared'] : ['others'];
				return {
					attr: `data-list="${l.id}"`,
					groups,
					category: l.category || 'Andre',
					title: l.title,
					sub: `${l.locked ? '' : `av ${esc([l.username, ...members].join(' + '))} · `}${filmer(l.item_count)}${l.ranked ? ' · rangert' : ''}`,
					posters: l.posters,
					cover: l.box_cover,
					empty: ik('list'),
					count: l.item_count,
					updated: l.updated_at || '',
					search: `${l.title} ${l.description ?? ''} ${l.username} ${members.join(' ')}${l.locked ? ` ${(l.category || '').replace(/ \/ /g, ' ')}` : ''}`.toLowerCase(),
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
		listsUi.fixCount = fixSum.count;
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
$('#lists-section').addEventListener('click', (e) => {
	const b = e.target.closest('[data-lists-section]');
	if (!b) return;
	listsUi.section = b.dataset.listsSection === 'ref' ? 'ref' : 'lists';
	try {
		localStorage.setItem('filmtips_lists_section', listsUi.section);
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

// Skrive teksten om et sted i Referanselister (punkt 600, bare admin): feltet kommer der teksten står
async function refTekstKlikk(e) {
	const red = e.target.closest('[data-ref-tekst-rediger]');
	if (red) {
		const key = red.dataset.refTekstRediger;
		red.closest('[data-ref-tekst]').innerHTML = `<textarea maxlength="3000" rows="4" placeholder="Kort tekst om ${esc(key)}" class="${INPUT_CLS}">${esc(listsUi.tekster[key] ?? '')}</textarea><div class="mt-2 flex gap-2"><button type="button" data-ref-tekst-lagre="${esc(key)}" class="rounded-lg bg-amber-400 px-3 py-1 text-sm font-semibold text-slate-900">Lagre</button><button type="button" data-ref-tekst-avbryt class="rounded-lg bg-slate-800 px-3 py-1 text-sm text-slate-300">Avbryt</button></div>`;
		return true;
	}
	if (e.target.closest('[data-ref-tekst-avbryt]')) return renderLists(), true;
	const lagre = e.target.closest('[data-ref-tekst-lagre]');
	if (lagre) {
		const key = lagre.dataset.refTekstLagre;
		const tekst = lagre.closest('[data-ref-tekst]').querySelector('textarea').value.trim();
		lagre.disabled = true;
		try {
			await api('/api/ref-tekster', { method: 'PUT', body: JSON.stringify({ kategori: key, tekst }) });
			if (tekst) listsUi.tekster[key] = tekst;
			else delete listsUi.tekster[key];
			renderLists();
		} catch (err) {
			lagre.disabled = false;
			lagre.parentElement.insertAdjacentHTML('beforeend', `<span class="self-center text-xs text-red-400">Kunne ikke lagre: ${esc(err.message)}</span>`);
		}
		return true;
	}
	return false;
}

$('#lists-list').addEventListener('click', (e) => {
	if (e.target.closest('[data-ref-tekst]')) return void refTekstKlikk(e);
	const mappe = e.target.closest('[data-ref-mappe]');
	if (mappe) return refGaa(mappe.dataset.refMappe ? mappe.dataset.refMappe.split(' / ') : []);
	if (e.target.closest('[data-ref-opp]')) return refGaa(listsUi.refSti.slice(0, -1));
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

// Tilbake fra en referanseliste går til nivået den ligger på (punkt 517, som side per nivå fra punkt 612), ikke til toppen
// av alle lister. Gjelder også telefonens tilbakebevegelse, som trykker på denne knappen (navigasjon.js).
$('#list-back').addEventListener('click', () => {
	const kat = listId && currentList?.locked && listsUi.section === 'ref' && !listsUi.q ? currentList.category : null;
	listId = null;
	lukkListeskjema();
	combinedKey = null;
	$('#list-results').innerHTML = '';
	$('#list-q').value = '';
	$('#list-back').textContent = '← Alle lister';
	if (!kat) return loadLists();
	listsUi.refSti = refSti(kat);
	try {
		localStorage.setItem('filmtips_ref_sti', JSON.stringify(listsUi.refSti));
	} catch {}
	// Vis listene vi har fra før med en gang, så nivået står der mens listene hentes på nytt
	if (listsUi.items.length) {
		$('#lists-view').classList.remove('hidden');
		$('#list-detail').classList.add('hidden');
		renderLists();
	}
	window.scrollTo({ top: 0 });
	loadLists();
});

// Plakatvisning i lister (samme valg som Søk og Bibliotek): nummer i hjørnet, ◀ ▶ ✕ under kortet for dem som kan endre
// bottom: legges nederst i kortet, så det står på linje på tvers av kortene i samme rad (f.eks. rollene på personsiden)
// Utgaven filmen i listen gjelder (punkt 595), f.eks. DVDBeavers «Radiance, Blu-ray» eller boksen filmen er med i
// («Radical Japan: Survival and Desire (Radiance)»). Knappen åpner filmvinduet med en ny utgave fylt inn i ditt bibliotek.
function utgaveFraTekst(t) {
	const enkel = /^(.+), (4K UHD|Blu-ray|DVD)$/.exec(t);
	if (enkel) return { label: enkel[1], format: enkel[2], edition: '' };
	const boks = /^(.+) \(([^(),]+)(?:, ([^()]+))?\)$/.exec(t);
	if (boks) return { label: boks[2], format: /4K/.test(boks[3] || '') ? '4K UHD' : 'Blu-ray', edition: boks[1] };
	return { label: '', format: '', edition: t };
}
// Hele boksen i en boksliste (punkt 614): alle filmene med TMDB-id har samme boks som utgave
function boksIListen(items) {
	const filmer = items.filter((m) => m.tmdb_id > 0);
	if (filmer.length < 2 || filmer.some((m) => m.edition !== filmer[0].edition)) return null;
	const u = utgaveFraTekst(filmer[0].edition || '');
	return u.edition && u.label ? { navn: u.edition, label: u.label, format: u.format || 'Blu-ray', filmer } : null;
}
const utgaveLinje = (m) =>
	m.edition
		? `<div class="text-xs text-amber-200/80" data-utgave>Utgave: ${esc(m.edition)}${
				myLibrary && m.tmdb_id > 0
					? // Ikke <button>: raden er selv en knapp, og en knapp i en knapp bryter raden opp i nettleseren (punkt 597)
						` <span role="button" data-utgave-legg='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, ...utgaveFraTekst(m.edition) }))}' title="Legg utgaven i mitt bibliotek" class="ml-1 inline-block whitespace-nowrap rounded border border-amber-300/40 px-1.5 leading-5 text-amber-300 hover:bg-amber-300/10">+ Mitt bibliotek</span>`
					: ''
			}</div>`
		: '';
function listGridCard({ attr, cls = 'list-movie', poster, cover = '', title, year, tv, rating, formats, runtime, genres, rank, controls = '', extra = '', bottom = '' }) {
	const meta = `${esc(year ?? '')}${tv ? ' · TV' : ''}`;
	return `<div class="flex flex-col">
		<button ${attr} class="${cls} flex w-full flex-1 flex-col justify-start text-left bg-slate-800 plakatkort overflow-hidden hover:ring-2 hover:ring-amber-400">
			<div class="relative aspect-[2/3] bg-slate-700">${posterTag(poster, title, 'w342', { genres, year, tv })}${cover ? boxCoverImg(cover) : ''}${rank ? `<span class="absolute left-1 top-1 rounded-full bg-slate-900/85 px-2 py-0.5 text-sm font-bold text-amber-300">${rank}</span>` : ''}</div>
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

// «Om listen» (punkt 486): forklaringen på listen med kilde, som et nedtrekk under overskriften. Vises bare når den finnes.
function omListenHtml(list) {
	if (!list.about) return '';
	let kilde = '';
	if (list.about_url && /^https?:\/\//i.test(list.about_url)) {
		let navn = list.about_url;
		try {
			const u = new URL(list.about_url);
			const wiki = /^(\w+)(?:\.m)?\.wikipedia\.org$/.exec(u.hostname);
			navn = wiki ? `${decodeURIComponent(u.pathname.replace(/^\/wiki\//, '')).replace(/_/g, ' ')} på Wikipedia` : u.hostname.replace(/^www\./, '');
		} catch {
			/* vis lenken som den er */
		}
		const cc = /wikipedia\.org/i.test(list.about_url) ? ' (CC BY-SA 4.0)' : '';
		kilde = `<p class="mt-2 text-xs text-slate-500">Kilde: <a href="${esc(list.about_url)}" target="_blank" rel="noopener" class="underline hover:text-white">${esc(navn)}</a>${cc}</p>`;
	}
	return `<details data-om-listen class="mt-3 rounded-lg bg-slate-900 border border-slate-700">
		<summary class="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer select-none"><span class="text-slate-400">${ik('info')}</span><span class="font-semibold">Om listen</span><span class="ml-auto text-slate-400">${ik('chevron-down')}</span></summary>
		<div class="px-3 pb-3 text-sm"><p class="text-slate-300 break-words" style="white-space:pre-line">${esc(list.about)}</p>${kilde}</div>
	</details>`;
}

// Redigeringsskjemaet hører til listen det ble åpnet for. Det lukkes når en annen liste åpnes eller man går tilbake,
// ellers sto skjemaet for forrige liste (f.eks. Hovedprogram) over neste liste og kunne lagres på feil liste (punkt 556).
function lukkListeskjema() {
	$('#list-edit').classList.add('hidden');
	$('#list-edit').innerHTML = '';
}
async function openList(id) {
	if (id !== listId || id !== listShown?.id) lukkListeskjema();
	if (newListInvites.some((l) => l.id === id)) markListKnown([id]);
	listId = id;
	combinedKey = null;
	$('#lists-view').classList.add('hidden');
	$('#list-detail').classList.remove('hidden');
	try {
		const { list, items, can_edit, is_owner, members } = await api(`/api/lists/${id}`);
		// Svaret for en liste man alt har gått fra (Tilbake eller en annen liste), skal ikke tegnes over den nye (punkt 579)
		if (listId !== id) return;
		currentList = { ...list, members };
		// Tilbakeknappen sier hvor den går: til året for en referanseliste med nivå (punkt 517)
		$('#list-back').textContent = list.locked ? `← ${refTittel(refSti(list.category || 'Andre'))}` : '← Alle lister';
		listKeys = new Set(items.map((i) => `${i.media_type}:${i.tmdb_id}`));
		$('#list-head').innerHTML = `
			<h2 class="text-xl font-bold break-words">${esc(list.title)}</h2>
			${list.locked ? `<div class="mt-1 text-xs text-amber-300">${ik('book-open')} Referanseliste · ${esc(list.category || 'Andre')} · låst, filmene kan merkes men ikke legges til eller fjernes</div>` : ''}
			<div class="text-sm text-slate-400">av ${esc(list.username)}${members.length ? ` · delt med ${esc(members.join(', '))}` : ''} · ${items.length} ${items.length === 1 ? 'film' : 'filmer'}${list.ranked ? ' · rangert' : ''}</div>
			${list.description ? `<p class="text-sm text-slate-300 mt-1 break-words">${esc(list.description)}</p>` : ''}
			${omListenHtml(list)}
			${myLibrary && boksIListen(items) ? `<button data-liste-boks class="mt-3 w-full rounded-lg bg-emerald-700 hover:bg-emerald-600 py-2 px-3 text-sm font-semibold">${ik('package')} Legg hele boksen i mitt bibliotek (${boksIListen(items).filmer.length} filmer)</button>` : ''}
			${is_owner ? `<div class="mt-3 flex gap-2 overflow-x-auto"><button data-list-edit class="flex-1 shrink-0 rounded-lg bg-slate-800 hover:bg-slate-700 py-2 px-3 text-xs sm:text-sm font-medium whitespace-nowrap">${ik('pencil')} Rediger</button><button data-list-share class="flex-1 shrink-0 rounded-lg bg-slate-800 hover:bg-slate-700 py-2 px-3 text-xs sm:text-sm font-medium whitespace-nowrap">${ik('handshake')} Samarbeid</button><button data-list-delete class="flex-1 shrink-0 rounded-lg bg-slate-800 hover:bg-slate-700 py-2 px-3 text-xs sm:text-sm font-medium whitespace-nowrap text-red-400">${ik('trash-2')} Slett liste</button></div>` : members.includes(me) ? `<div class="mt-3 flex gap-2"><button data-list-leave class="flex-1 rounded-lg bg-slate-800 hover:bg-slate-700 py-2 px-3 text-xs sm:text-sm font-medium whitespace-nowrap text-red-400">Forlat listen</button></div>` : ''}
			<div id="list-share" class="hidden mt-3"></div>`;
		$('#list-add').classList.toggle('hidden', !can_edit);
		if (listShown?.id !== id) {
			facetState.list = null; // ny liste: nullstill nedtrekkene
			listLimit = LIST_PAGE;
		}
		listShown = { id, list, items, can_edit };
		renderListItems();
	} catch (err) {
		if (listId !== id) return;
		listId = null;
		alert(err.message);
		loadLists();
	}
}

// Filmene i en åpen liste (openList), med nedtrekkene for sjanger, regissør og karakter (punkt 180)
let listShown = null; // { id, list, items, can_edit }
// Store lister (opptil 10 000 filmer, punkt 217) vises 500 om gangen, så telefonen ikke må tegne alt på en gang
const LIST_PAGE = 500;
let listLimit = LIST_PAGE;
function renderListItems() {
	const { list, items, can_edit } = listShown;
	const grid = lib.view !== 'list';
	// Nedtrekkene filtrerer bare visningen. Plassnummer og flytteknapper gjelder hele listen, så de følger filmens plass,
	// og flytting skjules mens et filter er valgt.
	const shown = renderFacets($('#list-facets'), 'list', items, (r) => r.avg_rating, 'Alle karakterer (snitt)');
	const filtered = facetsActive('list');
	const pos = new Map(items.map((m, i) => [m, i]));
	const more = shown.length - listLimit;
	$('#list-items').innerHTML = shown.length
		? shown
				.slice(0, listLimit)
				.map((m) => [m, pos.get(m)])
				.map(([m, i]) =>
					grid
						? listGridCard({
								attr: `data-movie='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path, ...(m.tmdb_id < 0 ? { genres: m.genres, director: m.director } : {}) }))}'`,
								poster: m.poster_path,
								cover: m.edition_cover, // omslaget til utgaven over plakaten (punkt 596); plakaten vises hvis bildet ikke lastes
								title: m.title,
								year: m.year,
								tv: m.media_type === 'tv',
								rating: m.avg_rating,
								formats: m.library_formats,
								runtime: rtOf(m),
					genres: m.genres,
								rank: list.ranked ? i + 1 : 0,
								extra: utgaveLinje(m),
								controls: can_edit
									? `${list.ranked && !filtered ? `<button data-item-move="${m.id}" data-dir="up" ${i === 0 ? 'disabled' : ''} class="knapp-ik text-slate-300 disabled:opacity-25" aria-label="Flytt opp">${ik('chevron-left')}</button><button data-item-move="${m.id}" data-dir="down" ${i === items.length - 1 ? 'disabled' : ''} class="knapp-ik text-slate-300 disabled:opacity-25" aria-label="Flytt ned">${ik('chevron-right')}</button>` : ''}<button data-item-del="${m.id}" class="knapp-ik text-red-400" aria-label="Fjern fra listen">${ik('x')}</button>`
									: '',
							})
						: filmRow({
						attr: `data-movie='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path, ...(m.tmdb_id < 0 ? { genres: m.genres, director: m.director } : {}) }))}'`,
						cls: 'list-movie',
						poster: m.poster_path,
						img: m.edition_cover ? posterTag(m.poster_path, m.title, 'w154', { tv: m.media_type === 'tv', genres: m.genres, year: m.year }) + boxCoverImg(m.edition_cover) : '',
						title: m.title,
						directors: m.director,
						year: m.year,
						tv: m.media_type === 'tv',
						rating: m.avg_rating,
						formats: m.library_formats,
						runtime: rtOf(m),
					genres: m.genres,
						notes: utgaveLinje(m),
						right: m.added_day ? `Lagt til: ${esc(fmtDay(m.added_day))}` : '',
						lead: list.ranked ? `<div class="flex w-9 shrink-0 items-center justify-center text-lg font-bold text-amber-300">${i + 1}</div>` : '',
						trail: can_edit
							? `<div class="flex shrink-0 flex-col items-center justify-center gap-0.5 pr-1">
				${list.ranked && !filtered ? `<button data-item-move="${m.id}" data-dir="up" ${i === 0 ? 'disabled' : ''} class="knapp-ik knapp-lav text-slate-300 disabled:opacity-25" aria-label="Flytt opp">${ik('chevron-up')}</button><button data-item-move="${m.id}" data-dir="down" ${i === items.length - 1 ? 'disabled' : ''} class="knapp-ik knapp-lav text-slate-300 disabled:opacity-25" aria-label="Flytt ned">${ik('chevron-down')}</button>` : ''}
				<button data-item-del="${m.id}" class="knapp-ik knapp-lav text-red-400" aria-label="Fjern fra listen">${ik('x')}</button>
			</div>`
							: '',
					}),
				)
				.join('') +
			(more > 0
				? `<div class="col-span-full p-3 text-center"><button data-list-more class="rounded-lg bg-slate-800 hover:bg-slate-700 px-4 py-2 text-sm">Vis flere (${Math.min(more, LIST_PAGE)} av ${more} til)</button></div>`
				: '')
		: items.length
			? '<p class="p-3 text-sm text-slate-400">Ingen filmer i listen passer filtrene.</p>'
			: `<p class="p-3 text-sm text-slate-400">${can_edit ? 'Ingen filmer ennå. Søk over for å legge til.' : 'Ingen filmer i listen ennå.'}</p>`;
}
bindFacets($('#list-facets'), 'list', () => {
	listLimit = LIST_PAGE;
	if (listShown) renderListItems();
});
$('#list-items').addEventListener('click', (e) => {
	if (!e.target.closest('[data-list-more]') || !listShown) return;
	listLimit += LIST_PAGE;
	renderListItems();
});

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
	combinedShown = null;
	$('#list-back').textContent = '← Alle lister';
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
		combinedShown = g;
		renderCombinedItems();
	} catch (err) {
		combinedKey = null;
		alert(err.message);
		loadLists();
	}
}

// Filmene i en åpen felles liste. Egen funksjon, så bytte mellom liste og plakater tegner på nytt uten å hente
// listen fra serveren igjen (punkt 570: ellers sto de gamle radene et øyeblikk i rutenettet og det blinket).
let combinedShown = null;
function renderCombinedItems() {
	const g = combinedShown;
	const grid = lib.view !== 'list';
	$('#list-items').innerHTML = g.films
		.map((m, i) =>
			grid
				? listGridCard({
						attr: `data-movie='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path, ...(m.tmdb_id < 0 ? { genres: m.genres, director: m.director } : {}) }))}'`,
						poster: m.poster_path,
						title: m.title,
						year: m.year,
						tv: m.media_type === 'tv',
						runtime: rtOf(m),
				genres: m.genres,
						rank: i + 1,
						extra: `<div class="mt-1 text-xs text-slate-500">${m.score} p · på ${m.lists} av ${g.list_count}</div>`,
					})
				: filmRow({
				attr: `data-movie='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path, ...(m.tmdb_id < 0 ? { genres: m.genres, director: m.director } : {}) }))}'`,
				cls: 'list-movie',
				poster: m.poster_path,
				title: m.title,
				directors: m.director,
				year: m.year,
				tv: m.media_type === 'tv',
				runtime: rtOf(m),
				genres: m.genres,
				lead: `<div class="flex w-9 shrink-0 items-center justify-center text-lg font-bold text-amber-300">${i + 1}</div>`,
				notes: `<div class="text-xs text-slate-500">${m.places.map((p) => `${esc(p.user)}${p.place ? ` #${p.place}` : ''}`).join(' · ')}</div>`,
				right: `på ${m.lists} av ${g.list_count} lister · <b class="text-slate-200">${m.score} p</b>`,
			}),
		)
		.join('');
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
	const body = {
		title: f.title.value,
		description: f.description.value,
		ranked: f.ranked.checked,
		...(f.locked ? { locked: f.locked.checked, category: f.category.value } : {}),
		...(f.about ? { about: f.about.value, about_url: f.about_url.value } : {}),
	};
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

// «Hent fra Wikipedia» (punkt 486): fyller «Om listen» med innledningen til artikkelen i Kilde-feltet. Lagres først med «Lagre».
$('#tab-lists').addEventListener('click', async (e) => {
	const b = e.target.closest('[data-list-wiki]');
	if (!b) return;
	const form = b.closest('[data-list-form]');
	const status = form.querySelector('[data-list-wiki-status]');
	const url = form.elements.about_url.value.trim();
	if (form.elements.about.value.trim() && !confirm('Erstatte forklaringen med teksten fra Wikipedia?')) return;
	status.textContent = 'Henter…';
	b.disabled = true;
	try {
		const o = await api(`/api/lists/${form.dataset.listForm}/wikipedia?url=${encodeURIComponent(url)}`);
		form.elements.about.value = o.text;
		form.elements.about_url.value = o.url;
		status.textContent = `Hentet fra «${o.title}». Les gjennom, og trykk Lagre.`;
	} catch (err) {
		status.textContent = err.message;
	} finally {
		b.disabled = false;
	}
});

// Kategorifeltet vises bare når listen låses
$('#tab-lists').addEventListener('change', (e) => {
	const cb = e.target.closest('[data-list-locked]');
	if (cb) cb.form.querySelector('[data-list-cat]').classList.toggle('hidden', !cb.checked);
});

$('#tab-lists').addEventListener('click', async (e) => {
	if (e.target.closest('[data-combined-save]')) return saveCombined();
	if (e.target.closest('[data-list-cancel]')) {
		$('#list-create').classList.add('hidden');
		$('#list-edit').classList.add('hidden');
		return;
	}
	const lb = e.target.closest('[data-liste-boks]');
	if (lb && listShown) {
		const b = boksIListen(listShown.items);
		if (!b || !confirm(`Legge «${b.navn}» (${b.label}, ${b.format}) med ${b.filmer.length} filmer i biblioteket ditt som ett bokssett?`)) return;
		lb.disabled = true;
		lb.textContent = 'Legger til …';
		try {
			const r = await api('/api/admin/library/add-boks', {
				method: 'POST',
				body: JSON.stringify({ films: b.filmer.map((m) => ({ id: m.tmdb_id, media_type: m.media_type })), formats: [b.format], navn: b.navn, label: b.label }),
			});
			lb.textContent = `✓ Bokssettet er lagt til med ${r.films.length} filmer${r.feil?.length ? ` (${r.feil.length} kunne ikke legges til)` : ''}`;
		} catch (err) {
			lb.disabled = false;
			lb.textContent = err.message;
		}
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
	// «Legg utgaven i mitt bibliotek» (punkt 595): filmvinduet åpnes og utgaveskjemaet fylles inn (public/js/utgaver.js)
	const legg = e.target.closest('[data-utgave-legg]');
	utgaveForslag = legg ? JSON.parse(legg.dataset.utgaveLegg) : null;
	if (mov) openMovie(JSON.parse(mov.dataset.movie));
});

// «Finner du ikke filmen? Legg den til uten TMDB» (punkt 502)
$('#list-egen-form').addEventListener('submit', async (e) => {
	e.preventDefault();
	const f = e.target;
	const btn = f.querySelector('button');
	const el = f.elements; // f.title er skjemaets egen title-egenskap, så feltene hentes via elements
	const body = { egen: true, title: el.title.value.trim(), year: el.year.value.trim() || null, director: el.director.value.trim() || null, genres: el.genres.value || null };
	if (!body.title || !listShown) return;
	btn.disabled = true;
	try {
		const r = await api(`/api/lists/${listShown.id}/items`, { method: 'POST', body: JSON.stringify(body) });
		if (!r.added) alert('Filmen står allerede i listen.');
		f.reset();
		$('#list-egen').open = false;
		openList(listShown.id);
	} catch (err) {
		alert(err.message);
	} finally {
		btn.disabled = false;
	}
});

// Søk i både biblioteket og TMDB når man legger til filmer
function listResultRow(m, source) {
	const key = `${m.media_type}:${m.tmdb_id}`;
	const already = listKeys.has(key);
	// Filmer i biblioteket uten TMDB-treff legges til som film uten TMDB (punkt 502), med år, regissør og sjanger derfra
	const data = esc(JSON.stringify(m.tmdb_id ? { tmdb_id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year || null, poster_path: m.poster_path } : { egen: true, title: m.title, year: m.year || null, director: m.director || null, genres: m.genres || null }));
	const action = !m.tmdb_id
		? `<button data-list-add='${data}' class="shrink-0 rounded-lg bg-slate-700 text-slate-100 text-sm font-semibold px-3 py-1" title="Filmen finnes ikke på TMDB">＋ Uten TMDB</button>`
		: already
			? '<span class="shrink-0 text-xs text-emerald-300">✓ I listen</span>'
			: `<button data-list-add='${data}' class="shrink-0 rounded-lg bg-amber-400 text-slate-900 text-sm font-semibold px-3 py-1">＋ Legg til</button>`;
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

// Sveip mot høyre på et nivå i Referanselister går ett nivå opp (punkt 612), som sveipet som lukker et vindu (punkt 156):
// appen fra startskjermen på iPhone har ingen tilbake. Samme krav til sveipet; helt ytterst til venstre er nettleserens eget.
let refSveip = null;
$('#lists-view').addEventListener(
	'touchstart',
	(e) => {
		refSveip = null;
		if (e.touches.length !== 1 || listsUi.section !== 'ref' || listsUi.q || !listsUi.refSti?.length) return;
		const t = e.touches[0];
		if (t.clientX < 24 || t.clientX > window.innerWidth / 2) return;
		if (e.target.closest('input, textarea, select, .overflow-x-auto, [data-no-swipe]')) return;
		refSveip = { x: t.clientX, y: t.clientY, at: Date.now() };
	},
	{ passive: true },
);
$('#lists-view').addEventListener(
	'touchend',
	(e) => {
		const s = refSveip;
		refSveip = null;
		if (!s || Date.now() - s.at > 800 || (typeof openOverlays === 'function' && openOverlays().length)) return;
		const t = e.changedTouches[0];
		const dx = t.clientX - s.x;
		if (dx < 80 || Math.abs(t.clientY - s.y) > dx / 2) return;
		document.querySelector('#lists-list [data-ref-opp]')?.click();
	},
	{ passive: true },
);
