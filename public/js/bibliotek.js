// Bibliotek, filmrad i listevisning og nedtrekkene for sjanger, regissør og karakter.
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.

/* ---------- Bibliotek (CLZ) ---------- */
const FORMAT_FILTERS = ['4K UHD', 'Blu-ray', 'DVD', 'Digital'];
// Bibliotek åpnes på «Alle» (fysisk og filsamling), punkt 220
const lib = { view: 'grid', kind: '', q: '', format: '', review: false, tv: false, box: false, sort: 'title', decade: 0, director: '', genre: '', rating: '', lang: '', tag: '', person: null, facets: null, facetsKey: '', lastKey: null, offset: 0, total: 0, timer: null, counts: null, countsKey: '' };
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

function libBadge(formats, icons = false) {
	const groups = byOwner(formats);
	if (!groups.length) return '';
	const order = (f) => FORMAT_FILTERS.indexOf(f);
	const pills = groups.map(({ owner, formats: fs }) => {
		const mine = !owner || owner === myLibrary;
		const cls = mine ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-emerald-900/60 text-emerald-300';
		const list = fs.sort((a, b) => order(a) - order(b)).map(fmtLabel).map(esc).join(' · ');
		const who = owner ? `${esc(ownerIni(owner))} ` : '';
		// Filmvinduet: initialene og formatikonene (2026-12-15)
		if (icons)
			return `<span title="${owner ? `${esc(genitive(owner))} bibliotek` : 'Biblioteket'}" class="inline-flex items-center gap-1">${owner ? `<span class="owner-chip${mine ? ' owner-chip-mine' : ''} rounded px-1.5 py-0.5 text-xs font-bold leading-none">${esc(ownerIni(owner))}</span>` : ''}${fmtIcons(fs.join('|'))}</span>`;
		return `<span title="${owner ? `${esc(genitive(owner))} bibliotek` : 'Biblioteket'}" class="lib-pill${mine ? ' lib-pill-mine' : ''} inline-block rounded-full ${cls} text-xs px-2 py-1">${ik('disc-3')} ${who}${list}</span>`;
	});
	return `<div class="mt-2 flex flex-wrap ${icons ? 'gap-x-3 gap-y-1' : 'gap-1'}">${pills.join('')}</div>`;
}

/* ---------- Formatikoner (som CLZ, 2026-12-15) ---------- */
// Små merker i stedet for tekst, alle svarte som 4K UHD (punkt 394); Blu-ray med plate og Fil med harddisk. Egne merker (ikke logoene),
// samme farger i lyst og mørkt utseende. Teksten står i title og aria-label.
const FMT_ICON = {
	'4K UHD': ['fmt-4k', '4K<small>UHD</small>'],
	'Blu-ray': ['fmt-bd', `${ik('disc-3')}Blu-ray`],
	DVD: ['fmt-dvd', 'DVD'],
	Digital: ['fmt-fil', `${ik('hard-drive')}Fil`],
};
const fmtIcon = (f) => {
	const [cls, inner] = FMT_ICON[f] ?? ['fmt-annet', esc(f)];
	return `<span class="fmt-ikon ${cls}" title="${esc(fmtLabel(f))}" aria-label="${esc(fmtLabel(f))}">${inner}</span>`;
};
const FMT_ORDER = ['4K UHD', 'Blu-ray', 'DVD', 'Digital'];
const fmtIcons = (formats) =>
	[...new Set(String(formats ?? '').split('|').map((x) => x.trim()).filter(Boolean))]
		.sort((a, b) => (FMT_ORDER.indexOf(a) + 1 || 9) - (FMT_ORDER.indexOf(b) + 1 || 9))
		.map(fmtIcon)
		.join('');

/* ---------- Filmrad i listevisning (som CLZ Movies) ---------- */
// Plakaten over hele radhøyden, stor tittel, år og snittkarakter øverst til høyre,
// format og spilletid nederst til venstre, dato nederst til høyre.
// Formatbrikker i radene: initialene til eieren først (eget bibliotek i aksentfarge), så formatene
const fmtChips = (formats) =>
	byOwner(formats)
		.map(({ owner, formats: fs }) => {
			const mine = owner === myLibrary;
			const who = owner
				? `<span title="${esc(genitive(owner))} bibliotek" class="owner-chip${mine ? ' owner-chip-mine' : ''} rounded px-1.5 py-0.5 text-xs font-bold leading-none">${esc(ownerIni(owner))}</span>`
				: '';
			const chips = fmtIcons(fs.join('|')); // formatikoner (2026-12-15)
			return `<span class="inline-flex items-center gap-1">${who}${chips}</span>`;
		})
		.join('');
// Egen karakter som merket «Filmtip 8,5» (punkt 328), likt IMDb-merket men i logofargen. Står først, IMDb under.
// Uten karakter står et usynlig merke på plassen, så IMDb-merket havner i samme kolonne og høyde i alle rader og kort.
const ratingBadge = (v, title = 'Snittkarakter fra oss') =>
	v ? `<span title="${title}" class="kar-merke ft-badge"><b>Filmtip</b><i>${esc(karTall(v))}</i></span>` : '<span class="kar-merke ft-badge kar-tom" aria-hidden="true"><b>Filmtip</b><i></i></span>';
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
			// rolle-som: skuespillerrollen («som …» eller «Skuespiller»), som skjules i listevisningen på mobil (punkt 558)
			return `<span class="${r === 'actor' ? 'rolle-som ' : ''}mr-1 mt-1 inline-block rounded-full bg-slate-700 px-2 py-0.5 text-xs text-slate-200">${ROLE_ICON[r]} ${esc(text)}</span>`;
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

// Forslag A «Rolig» (punkt 564, eieren valgte A 2026-12-29): på mobil viser bibliotekradene «år · regissør» på én linje
// under tittelen i stedet for regissør, sjanger, label/språk/land og dato (CSS .rad-fast i public/ikoner.css)
const radAarRegi = (o) => {
	const navn = String(o.directors ?? '').split('|').map((n) => n.trim()).filter(Boolean);
	const tekst = [o.year ? `${o.year}${o.tv ? ' · TV' : ''}` : '', navn.join(', ')].filter(Boolean).join(' · ');
	return tekst ? `<div class="rad-aar-regi">${esc(tekst)}</div>` : '';
};
// o: { attr, cls, poster, title, directors («A|B»), dirLinks, year, tv, rating, ratingTitle, formats, runtime, right, lead, trail, notes, dim }
function filmRow(o) {
	const left = [fmtChips(o.formats), o.runtime ? `<span>${esc(lengthText(o.runtime))}</span>` : ''].filter(Boolean).join('');
	// Mer info (CLZ-ideene 2026-12-15): label/utgaver, originalspråk og land på en linje under sjangrene
	const info = o.info ? `<div class="truncate text-xs text-slate-400">${esc(o.info)}</div>` : '';
	return `<div class="${o.flat ? ROW_CLS_FLAT : ROW_CLS}${o.dim ? ' opacity-70' : ''}${o.fast ? ' rad-fast' : ''}">
		${o.lead ?? ''}
		<button ${o.attr} class="${o.cls ?? ''} flex min-w-0 flex-1 items-stretch text-left hover:bg-slate-700/60">
			<div class="rad-plakat relative min-h-[7.5rem] w-20 shrink-0 overflow-hidden bg-slate-700"><div class="absolute inset-0">${o.img || posterTag(o.poster, o.title, 'w154', { tv: o.tv, genres: o.genres, year: o.year })}</div></div>
			<div class="flex min-w-0 flex-1 flex-col justify-between gap-1 px-3 py-2">
				<div class="rad-topp flex items-start justify-between gap-2">
					<div class="min-w-0">
						<div class="rad-tittel break-words text-base font-bold leading-tight" title="${esc(o.title)}">${esc(o.title)}</div>
						${o.fast ? radAarRegi(o) : ''}
						${dirNames(o.directors)}
						<div class="rad-ekstra">${genreLine(o.genres)}${info}</div>
					</div>
					<div class="kar-kolonne text-sm text-slate-300"><div class="kar-aar">${esc(o.year ?? '')}${o.tv ? ' · TV' : ''}</div>${ratingBadge(o.rating, o.ratingTitle)}<span class="imdb-slot"></span></div>
				</div>
				${o.notes ?? ''}
				<div class="rad-fot flex items-end justify-between gap-2 text-xs text-slate-400">
					<div class="rad-bunn flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">${left}</div>
					<div class="rad-hoyre shrink-0 text-right">${o.right ?? ''}</div>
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
	'Film Noir': 'Film noir', Foreign: 'Ikke-engelskspråklig', History: 'Historie', Horror: 'Skrekk', 'Martial Arts': 'Kampsport', Music: 'Musikk',
	Musical: 'Musikal', Mystery: 'Mystery', News: 'Nyheter', Politics: 'Politikk', Reality: 'Reality', Religious: 'Religion', Romance: 'Romantikk',
	'Science Fiction': 'Science fiction', Silent: 'Stumfilm', Soap: 'Såpe', 'Special Interest': 'Spesialinteresse', Sports: 'Sport',
	Suspense: 'Spenning', Talk: 'Talkshow', 'Action & Adventure': 'Action og eventyr', 'Sci-Fi & Fantasy': 'Science fiction og fantasy',
	'War & Politics': 'Krig og politikk', Thriller: 'Thriller', 'TV Movie': 'TV-film', Tv: 'TV', War: 'Krig', Western: 'Western',
};
// Felles sjangre (punkt 327): kjente navn vises som sin gruppe («Thriller» → «Krim og thriller»), ukjente oversettes eller vises som de er
const genreName = (g) => genreGroupOf(g) || GENRE_NO[g] || g;
// Navnet som lagret (uten gruppe), til «Sjangre → tagger» i admin
const rawGenreName = (g) => GENRE_NO[g] || g;
// Sjangrene på norsk til visning på filmene, f.eks. «Western · Drama» (de tre første)
const genreText = (g, max = 3) => [...new Set(splitNames(g).map(genreName))].slice(0, max).join(' · ');
const genreLine = (g) => (genreText(g) ? `<div class="truncate text-xs text-slate-400">${esc(genreText(g))}</div>` : '');
const splitNames = (s) => [...new Set(String(s ?? '').split('|').map((x) => x.trim()).filter(Boolean))];
// Karakter: grupper og enkeltkarakterer som «fra-til» (til er ikke med), så halve karakterer (7,5) havner riktig.
// Punkt 290: 10 og 9 står nå også under «Enkeltkarakter» (før var de bare grupper), og gruppene er 9–10, 7–8, 4–6 og 1–3.
const RATING_GROUPS = [['9-11', '9–10'], ['7-9', '7–8'], ['4-7', '4–6'], ['1-4', '1–3']];
const RATING_SINGLE = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => [`${n}-${n + 1}`, String(n)]);
// Teksten i karaktermenyen: «★ 7–8 · 12 filmer», så antallet ikke blandes med karakteren (punkt 290)
const ratingOptText = (label, n) => `★ ${label}${n != null ? ` · ${n} ${n === 1 ? 'film' : 'filmer'}` : ''}`;
function ratingFits(v, rating) {
	if (!v) return true;
	if (v === 'none') return !rating;
	const [lo, hi] = v.split('-').map(Number);
	return rating >= lo && rating < hi;
}
// IMDb-karakter i samme meny (punkt 300): verdiene har «imdb:» foran og sammenlignes med `imdb_rating` på raden (fra serveren)
const IMDB_GROUPS = [['imdb:8-11', 'IMDb 8–10'], ['imdb:7-8', 'IMDb 7–7,9'], ['imdb:6-7', 'IMDb 6–6,9'], ['imdb:1-6', 'IMDb under 6']];
const ratingValFits = (v, r, ratingOf) => (String(v).startsWith('imdb:') ? ratingFits(v.slice(5), r.imdb_rating) : ratingFits(v, ratingOf(r)));
const facetState = {}; // nøkkel ('seen', 'want', 'list') -> { genre, dir, rating, lang }
const facetsOf = (key) => (facetState[key] ??= { genre: '', dir: '', rating: '', lang: '', tag: '' });
// Norsk navn på et originalspråk (ISO 639-1, «ja» → «Japansk») fra nettleseren; ukjente koder vises som de er (punkt 219)
// TMDB bruker «cn» for kantonesisk og «zh» for mandarin, men blander dem; de vises som ett språk (punkt 587)
const langKey = (code) => (code === 'cn' ? 'zh' : code);
let langNames = null;
function langName(code) {
	if (code === 'zh' || code === 'cn') return 'Kantonesisk og Mandarin';
	try {
		langNames ||= new Intl.DisplayNames(['nb', 'no', 'en'], { type: 'language' });
		const n = langNames.of(code);
		return n ? n.charAt(0).toUpperCase() + n.slice(1) : code;
	} catch {
		return code;
	}
}
const facetsActive = (key) => Object.values(facetsOf(key)).some(Boolean);
function facetFits(r, f, ratingOf, skip = '') {
	return (
		(skip === 'genre' || !f.genre || genreGroups(r.genres).includes(f.genre)) &&
		(skip === 'dir' || !f.dir || splitNames(r.director).includes(f.dir)) &&
		(skip === 'lang' || !f.lang || langKey(r.language) === langKey(f.lang)) &&
		(skip === 'tag' || !f.tag || splitNames(r.tags).includes(f.tag)) &&
		(skip === 'rating' || ratingValFits(f.rating, r, ratingOf))
	);
}
// Nedtrekkene som HTML. genres/directors/languages: [{ name, n }]; ratingCount(v) gir antall eller null (Bibliotek teller ikke karakterer).
// Språknedtrekket (punkt 219) vises bare når minst én film har kjent originalspråk (fra «Hent filminfo»).
// Taggmenyen (punkt 254) vises bare når minst én film i listen har en tagg.
function facetSelectsHtml(f, genres, directors, ratingCount = () => null, ratingLabel = 'Alle karakterer', languages = [], tags = [], imdb = false) {
	const sel = 'min-w-0 w-full rounded-lg bg-slate-800 border border-slate-700 px-2 py-2 text-sm';
	const opt = (v, label, n, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(label)}${n != null ? ` (${n})` : ''}</option>`;
	const keep = (list, v) => (v && !list.some((x) => x.name === v) ? [...list, { name: v, n: 0 }] : list); // valgt verdi vises selv om den gir 0
	const g = keep(genres, f.genre).map((x) => ({ ...x, label: genreName(x.name) })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, 'nb'));
	const d = keep(directors, f.dir);
	// Karakterer uten filmer (antall 0) gråes ut, så de med filmer er lettere å se (punkt 290)
	const r = (list) =>
		list.map(([v, label]) => {
			const n = ratingCount(v);
			return opt(v, ratingOptText(label, n), null, f.rating === v).replace('<option', n === 0 && f.rating !== v ? '<option disabled' : '<option');
		}).join('');
	const nNone = ratingCount('none');
	const imdbOpts = () => {
		const nNo = ratingCount('imdb:none');
		return `<optgroup label="IMDb-karakter">${r(IMDB_GROUPS).replace(/★ IMDb/g, 'IMDb')}${opt('imdb:none', `Uten IMDb-karakter${nNo != null ? ` · ${nNo} ${nNo === 1 ? 'film' : 'filmer'}` : ''}`, null, f.rating === 'imdb:none').replace('<option', nNo === 0 && f.rating !== 'imdb:none' ? '<option disabled' : '<option')}</optgroup>`;
	};
	const l = keep(languages, f.lang).map((x) => ({ ...x, label: langName(x.name) })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, 'nb'));
	const langSel = l.length
		? `<select data-facet="lang" class="${sel}" title="Originalspråk (antall filmer)">${opt('', 'Alle språk', null, !f.lang)}${l.map((x) => opt(x.name, x.label, x.n, f.lang === x.name)).join('')}</select>`
		: '';
	const t = keep(tags, f.tag);
	const tagSel = t.length
		? `<select data-facet="tag" class="${sel}" title="Tagg (antall filmer)">${opt('', 'Alle tagger', null, !f.tag)}${t.map((x) => opt(x.name, x.name, x.n, f.tag === x.name)).join('')}</select>`
		: '';
	return `<select data-facet="genre" class="${sel}" title="Sjanger">${opt('', 'Alle sjangre', null, !f.genre)}${g.map((x) => opt(x.name, x.label, x.n, f.genre === x.name)).join('')}</select>
		<select data-facet="dir" class="${sel}" title="Regissør (antall filmer)">${opt('', 'Alle regissører', null, !f.dir)}${d.map((x) => opt(x.name, x.name, x.n, f.dir === x.name)).join('')}</select>
		<select data-facet="rating" class="${sel}" title="Karakter">${opt('', ratingLabel, null, !f.rating)}<optgroup label="Grupper">${r(RATING_GROUPS)}</optgroup><optgroup label="Enkeltkarakter">${r(RATING_SINGLE)}</optgroup>${opt('none', `Uten karakter${nNone != null ? ` · ${nNone} ${nNone === 1 ? 'film' : 'filmer'}` : ''}`, null, f.rating === 'none')}${imdb ? imdbOpts() : ''}</select>${langSel}${tagSel}`;
}
// Tegner nedtrekkene for en liste i nettleseren (Sett, Vil se, egne lister) og gir radene som passer.
// Antallene i hvert nedtrekk regnes ut fra de andre valgene, så de alltid stemmer med det man får.
function renderFacets(el, key, rows, ratingOf, ratingLabel) {
	const f = facetsOf(key);
	const count = (skip, namesOf) => {
		const m = new Map();
		for (const r of rows) if (facetFits(r, f, ratingOf, skip)) for (const n of namesOf(r)) m.set(n, (m.get(n) ?? 0) + 1);
		return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'nb')).map(([name, n]) => ({ name, n }));
	};
	const forRating = rows.filter((r) => facetFits(r, f, ratingOf, 'rating'));
	const ratingCount = (v) => forRating.filter((r) => ratingValFits(v, r, ratingOf)).length;
	const langs = count('lang', (r) => (r.language ? [langKey(r.language)] : []));
	el.innerHTML = rows.length ? facetSelectsHtml(f, count('genre', (r) => genreGroups(r.genres)), count('dir', (r) => splitNames(r.director)), ratingCount, ratingLabel, langs, count('tag', (r) => splitNames(r.tags)), true) : '';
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


// Formatraden (CLZ-ideene 2026-12-15, i stedet for egen mappevisning): formatikonene og antallet filmer med de andre
// filtrene, f.eks. «4K UHD 337». En kombipakke (4K UHD + Blu-ray) telles under begge, så tallene blir til sammen mer enn «Alle».
function renderFormatChips() {
	const n = (k) => {
		const v = k === '' ? lib.counts?.all : lib.counts?.folders?.find((f) => f.key === k)?.n;
		return v == null ? '' : ` <span class="fmt-antall">${v.toLocaleString('nb-NO')}</span>`;
	};
	// Avkrysning (eieren 2026-12-15): formatene kan kombineres (f.eks. 4K UHD + Blu-ray), og Box set, TV og Å sjekke
	// kan legges til. «Alle» fjerner alle valgene. Valgte knapper får ✓.
	const chip = (f, label, on) =>
		`<button data-f="${esc(f)}" role="checkbox" aria-checked="${on}" class="fmt-knapp inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${on ? 'bg-amber-400 text-slate-900' : 'bg-slate-800 text-slate-300'}" title="${esc(f.startsWith('__') ? '' : f ? fmtLabel(f) : 'Alle')}">${f && on ? '<span class="fmt-hake" aria-hidden="true">' + ik('check') + '</span>' : ''}${label}${f === '__review' ? '' : n(f)}</button>`;
	const valgt = libFormats();
	const ingen = !valgt.length && !lib.review && !lib.tv && !lib.box;
	$('#lib-formats').innerHTML =
		`<button data-f="" class="fmt-knapp inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${ingen ? 'bg-amber-400 text-slate-900' : 'bg-slate-800 text-slate-300'}">Alle${n('')}</button>` +
		FORMAT_FILTERS.map((f) => chip(f, fmtIcon(f), valgt.includes(f))).join('') +
		chip('__box', `${ik('disc-3')} Box set`, lib.box) + // box set (punkt 357)
		chip('__tv', `${ik('tv')} TV`, lib.tv) + // TV-serier og titler som har fått TV-treff (media_type = 'tv')
		(canFixLib() ? chip('__review', `${ik('triangle-alert')} Å sjekke`, lib.review) : '');
	renderFilterToggle();
}
// Valgte formater (lib.format er en kommaliste, «4K UHD,Blu-ray»)
const libFormats = () => String(lib.format || '').split(',').filter(Boolean);
// Antallet per format hentes på nytt når søk eller andre filtre endres (ikke når bare formatet byttes)
function loadFormatCounts() {
	const p = libParams();
	for (const k of ['format', 'box', 'media_type', 'review', 'sort']) p.delete(k);
	// Biblioteket som vises, er med i nøkkelen (punkt 399): ellers ble antallene fra ditt eget bibliotek stående når du byttet
	// til en annens, og formatraden viste f.eks. «4K UHD 340» i et bibliotek med én film.
	const key = `${libOwner}|${p.toString()}`;
	if (lib.counts && lib.countsKey === key) return;
	lib.countsKey = key;
	api('/api/library/folders?' + p.toString())
		.then((c) => {
			if (lib.countsKey !== key) return;
			lib.counts = c;
			renderFormatChips();
		})
		.catch(() => {});
}

function loadLibView() {
	try {
		lib.view = localStorage.getItem('filmtips_lib_view') === 'list' ? 'list' : 'grid';
		// Sorteringen du valgte sist, på denne enheten (punkt 485, eieren 2026-12-28: «slik at jeg ikke må endre det hele tiden»)
		const sort = localStorage.getItem('filmtips_lib_sort');
		if (sort && [...$('#lib-sort').options].some((o) => o.value === sort)) (lib.sort = sort), ($('#lib-sort').value = sort);
	} catch {}
}

function applyLibView() {
	const list = lib.view === 'list';
	const cls = list ? 'flex flex-col mt-3 rounded-xl overflow-hidden border border-slate-700' : 'grid grid-cols-2 sm:grid-cols-3 gap-3 mt-3';
	$('#lib-list').className = cls;
	$('#results').className = cls;
	$('#list-items').className = list ? 'mt-2 rounded-xl overflow-hidden border border-slate-700' : 'mt-2 grid grid-cols-2 sm:grid-cols-3 gap-3';
	for (const id of ['#seen-list', '#want-list']) $(id).className = list ? 'mt-3 empty:hidden rounded-xl overflow-hidden border border-slate-700' : 'mt-3 grid grid-cols-2 sm:grid-cols-3 gap-3';
	for (const id of ['#lib-view', '#search-view', '#list-view', '#seen-view', '#want-view', '#lists-overview-view', '#stream-view']) {
		$(id).innerHTML = ik(list ? 'layout-grid' : 'list');
		$(id).title = list ? 'Vis som bildegalleri' : 'Vis som liste';
		$(id).setAttribute('aria-label', $(id).title); // skjermlesere leser ikke title på ikonknapper (punkt 232)
	}
}

function toggleView() {
	const forFoldet = foldedMode() || libGroupLoad.size > 0;
	lib.view = lib.view === 'list' ? 'grid' : 'list';
	try {
		localStorage.setItem('filmtips_lib_view', lib.view);
	} catch {}
	applyLibView();
	// En åpen liste tegnes på nytt i valgt visning, med det som alt er hentet (punkt 570). Før ble listen hentet fra
	// serveren igjen, og mens den ble hentet sto de gamle radene i rutenettet (eller plakatene i listen), så det blinket.
	if (!$('#list-detail').classList.contains('hidden')) {
		if (combinedKey) combinedShown?.key === combinedKey ? renderCombinedItems() : openCombined(combinedKey);
		else if (listId) listShown?.id === listId ? renderListItems() : openList(listId);
	}
	if (!$('#tab-seen').classList.contains('hidden')) renderSeen();
	if (!$('#tab-want').classList.contains('hidden')) renderWant();
	if (!$('#lists-view').classList.contains('hidden')) renderLists();
	if (!$('#tab-stream').classList.contains('hidden')) renderStream();
	// Bibliotek og Søk tegnes også på nytt, selv om de ligger bak et åpent vindu (punkt 294). Ellers ble filmene
	// som var tegnet som plakatkort, stående i en liste-beholder når visningen ble byttet fra personsiden,
	// og hver plakat fylte hele bredden da vinduet ble lukket.
	if ($('#lib-list').children.length && !tegnBiblioteketOm(forFoldet)) loadLibrary(true);
	if (lastSearchResults.length) renderSearchResults();
}
for (const id of ['#list-view', '#seen-view', '#want-view', '#lists-overview-view', '#stream-view']) $(id).addEventListener('click', toggleView);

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

// Sjanger, regissør (med antall filmer i biblioteket), karakter (snittet vårt) og originalspråk (punkt 219) over Bibliotek (punkt 180).
// Filtreres på serveren.
function renderLibFacets() {
	const el = $('#lib-facets');
	renderFilterToggle();
	if (!lib.facets) return void (el.innerHTML = '');
	el.innerHTML = facetSelectsHtml({ genre: lib.genre, dir: lib.person ? '' : lib.director, rating: lib.rating, lang: lib.lang, tag: lib.tag }, lib.facets.genres ?? [], lib.facets.directors ?? [], undefined, 'Alle karakterer (snitt)', lib.facets.languages ?? [], lib.facets.tags ?? []);
}
// «Filter ▾» på mobil (punkt 352, designforslag F4): viser antall valgte filtre, og åpner/lukker panelet
function libFilterCount() {
	return [libFormats().length + lib.tv + lib.box + lib.review, lib.decade, lib.genre, lib.rating, lib.lang, lib.tag, lib.person ? '' : lib.director].filter(Boolean).length;
}
function renderFilterToggle() {
	const n = libFilterCount();
	const open = !$('#lib-filters').classList.contains('hidden');
	$('#lib-filter-toggle').querySelector('span').innerHTML = `Filter${n ? ` (${n})` : ''} <span class="pil${open ? ' pil-opp' : ''}" aria-hidden="true"></span>`;
	$('#lib-filter-toggle').classList.toggle('ring-2', n > 0);
	$('#lib-filter-toggle').classList.toggle('ring-amber-400', n > 0);
	$('#lib-filter-toggle').setAttribute('aria-expanded', String(open));
}
$('#lib-filter-toggle').addEventListener('click', () => {
	$('#lib-filters').classList.toggle('hidden');
	renderFilterToggle();
});

function renderDirChip() {
	const label = lib.person ? `${(ROLE_LABEL[lib.person.role] || '').replace(/^./, (ch) => ch.toUpperCase())}: ${lib.person.name}` : lib.director ? `Regissør: ${lib.director}` : '';
	$('#lib-dir').innerHTML = label ? `<button id="lib-dir-clear" class="rounded-full bg-amber-400 text-slate-900 text-xs px-3 py-1">${esc(label)} ${ik('x')}</button>` : '';
	// Personkortene fra søket skjules mens en person er valgt, og kommer tilbake når filteret fjernes (✕)
	$('#lib-people').classList.toggle('hidden', !!label);
}

// Første bokstav i tittelen slik biblioteket sorteres (tittelen som vises, SHOWN i src/ruter/bibliotek.ts, COLLATE NOCASE:
// Æ, Ø, Å og É kommer etter Z; en ledende «The», «A» eller «An» hoppes over); tall og tegn samles under «#» først.
// Samme regel som titleLetterSql i src/felles/tittelsortering.ts: A–Z store, tegn utenfor ASCII som de er (de vanligste store).
const STORE_BOKSTAVER = { æ: 'Æ', ø: 'Ø', å: 'Å', é: 'É', è: 'È', ä: 'Ä', ö: 'Ö', ü: 'Ü', ç: 'Ç', ñ: 'Ñ' };
function titleLetter(t) {
	const c = sortTitle(t).charAt(0); // «The Godfather» under G (2026-12-28)
	if (/[a-z]/i.test(c)) return c.toUpperCase();
	if (c && c.codePointAt(0) > 127 && !'“”‘’«»„¡¿…–—'.includes(c)) return STORE_BOKSTAVER[c] || c; // tegnene: TEGN i tittelsortering.ts
	return '#';
}

// Overskrifter i Bibliotek (forslag F-C, eieren 2026-12-15): regissør, label, tiår, år og format, med antall filmer og
// «Fold sammen». Nøkkelen er den samme som i /api/library/groups (GROUP_KEYS i src/ruter/bibliotek.ts).
// Tittel A–Å og Å–A har bokstavene som overskrifter som kan foldes sammen (eieren 2026-12-28), men ikke under et søk, der
// treffene i tittelen kommer først.
const GROUP_SORTS = ['title', 'title_desc', 'director', 'label', 'decade', 'year_desc', 'year_asc', 'format'];
const TITLE_SORTS = ['title', 'title_desc'];
const groupSort = () => GROUP_SORTS.includes(lib.sort) && !(lib.q && TITLE_SORTS.includes(lib.sort));
const FORMAT_GROUP = { 1: '4K UHD', 2: 'Blu-ray', 3: 'DVD', 4: 'Fil', 5: 'Uten format' };
// Navnet på overskriften ut fra nøkkelen fra serveren (null = ukjent)
function groupName(sort, raw) {
	if (sort === 'format') return FORMAT_GROUP[raw] ?? 'Uten format';
	if (raw == null || raw === '') return sort === 'director' ? 'Ukjent regissør' : sort === 'label' ? 'Uten label' : 'Ukjent år';
	return sort === 'decade' ? `${raw}-tallet` : String(raw);
}
function groupKeyOf(m) {
	const firstLabel = (d) => String(d ?? '').split(' / ')[0].trim();
	switch (lib.sort) {
		case 'director': return groupName('director', firstDirector(m.director));
		case 'label': return groupName('label', firstLabel(m.distributor));
		case 'decade': return groupName('decade', m.year ? Math.floor(m.year / 10) * 10 : null);
		case 'year_desc': case 'year_asc': return groupName('year', m.year || null);
		// Etter tittelen som vises, og i Box set etter navnet på box setet (2026-12-28)
		case 'title': case 'title_desc': return titleLetter((lib.box && m.box_name) || m.tmdb_title || m.title);
		case 'format': {
			const f = String(m.formats ?? '');
			return groupName('format', f.includes('4K UHD') ? 1 : f.includes('Blu-ray') ? 2 : f.includes('DVD') ? 3 : f.includes('Digital') ? 4 : 5);
		}
	}
	return null;
}
// Foldet sammen: alle (fold.all) unntatt de i fold.except, eller bare de i fold.except
const libFold = { all: false, except: new Set() };
const isFolded = (key) => (libFold.all ? !libFold.except.has(key) : libFold.except.has(key));
// Overskriften for en film når den hører til en ny gruppe; ellers ''. Settes på lib.groupOf, så filmen kan skjules.
function groupHeading(m) {
	let key = null;
	const byYear = lib.sort === 'year_desc' || lib.sort === 'year_asc';
	lib.groupOf = null;
	// Plakatvisning sortert på år: ingen årsoverskrifter (med én film per år ble det én plakat per rad);
	// årstallet står i stedet som merke på hver plakat (se libItemHtml)
	if (byYear && lib.view !== 'list') return '';
	if (groupSort()) key = groupKeyOf(m);
	if (key === null) return '';
	lib.groupOf = key;
	if (key === lib.lastKey) return '';
	lib.lastKey = key;
	return groupHeadHtml(key, lib.groupCounts?.get(key));
}
function groupHeadHtml(key, n) {
	return `<button type="button" data-gruppe="${esc(key)}" aria-expanded="${!isFolded(key)}" class="gruppe-hode ${lib.view === 'list' ? '' : 'col-span-full rounded-md mt-2'}">
		<span class="gruppe-pil">${ik('chevron-right')}</span><span class="min-w-0 flex-1 truncate">${esc(key)}</span><span class="gruppe-tall" data-gtall="${esc(key)}">${n != null ? n.toLocaleString('nb-NO') : ''}</span></button>`;
}
// Antallet per overskrift hentes én gang per søk/filter/sortering og fylles inn i overskriftene som står
// Gir overskriftene i samme rekkefølge som listen: [{ name, raw, n }] (raw er nøkkelen fra serveren, null = «Ukjent …»).
function loadGroupCounts() {
	lib.groupCounts = null;
	lib.groupList = null;
	if (!groupSort()) return Promise.resolve(null);
	const p = libParams();
	p.set('by', lib.sort);
	const key = p.toString();
	lib.groupKey = key;
	return api('/api/library/groups?' + key)
		.then(({ groups }) => {
			if (lib.groupKey !== key) return null;
			const kind = lib.sort === 'year_desc' || lib.sort === 'year_asc' ? 'year' : lib.sort;
			lib.groupList = groups.map((g) => ({ name: groupName(kind, g.key), raw: g.key, n: g.n }));
			lib.groupCounts = new Map(lib.groupList.map((g) => [g.name, g.n]));
			for (const el of $('#lib-list').querySelectorAll('[data-gtall]')) {
				const n = lib.groupCounts.get(el.dataset.gtall);
				el.textContent = n != null ? n.toLocaleString('nb-NO') : '';
			}
			return lib.groupList;
		})
		.catch(() => null);
}

// Alle overskrifter foldet sammen (punkt 430): før hentet «Vis flere» 60 filmer om gangen også inn i lukkede overskrifter,
// så med 6718 filmer på tiår kom det bare ett nytt tiår per trykk. Nå vises alle overskriftene med antall med en gang, og
// filmene under en overskrift hentes først når den åpnes (60 om gangen, med egen «Vis flere» under overskriften).
const foldedMode = () =>
	libFold.all && groupSort() && !(lib.view !== 'list' && (lib.sort === 'year_desc' || lib.sort === 'year_asc'));
const libGroupLoad = new Map(); // navnet på overskriften → { raw, n, offset, busy }
function renderFoldedHeads(groups) {
	libGroupLoad.clear();
	$('#lib-list').innerHTML = groups
		.map((g) => {
			libGroupLoad.set(g.name, { raw: g.raw, n: g.n, offset: 0, busy: false });
			return groupHeadHtml(g.name, g.n) + `<div class="contents" data-g="${esc(g.name)}" hidden></div>`;
		})
		.join('');
	for (const g of groups) if (!isFolded(g.name)) loadGroupFilms(g.name);
}
async function loadGroupFilms(name) {
	const st = libGroupLoad.get(name);
	if (!st || st.busy || (st.offset && st.offset >= st.n)) return;
	const box = [...$('#lib-list').querySelectorAll('[data-g]')].find((el) => el.dataset.g === name);
	if (!box) return;
	st.busy = true;
	const seq = libLoadSeq;
	const more = box.querySelector('[data-gmore]');
	if (more) more.textContent = 'Henter…';
	else if (!st.offset) box.insertAdjacentHTML('beforeend', `<p data-gmore-wait class="col-span-full px-3 py-2 text-sm text-slate-400">Henter…</p>`);
	try {
		const params = libParams();
		params.set('group_by', lib.sort);
		if (st.raw == null) params.set('group_null', '1');
		else params.set('group', String(st.raw));
		params.set('limit', '60');
		params.set('offset', String(st.offset));
		params.set('count', '0');
		const { results } = await api('/api/library?' + params);
		if (seq !== libLoadSeq) return; // listen er tegnet på nytt
		box.querySelector('[data-gmore-wait]')?.remove();
		more?.remove();
		st.offset += results.length;
		for (const m of results) libRowsById.set(m.id, m);
		const left = results.length ? st.n - st.offset : 0;
		box.insertAdjacentHTML(
			'beforeend',
			results.map(libItemHtml).join('') +
				(left > 0
					? `<button type="button" data-gmore class="col-span-full w-full rounded-lg bg-slate-800 py-3 text-sm hover:bg-slate-700">Vis flere i ${esc(name)} (${left.toLocaleString('nb-NO')} til)</button>`
					: ''),
		);
		velgTegn();
	} catch (err) {
		if (seq === libLoadSeq) {
			box.querySelector('[data-gmore-wait]')?.remove();
			if (more) more.textContent = err.message;
			else box.insertAdjacentHTML('beforeend', `<p data-gmore-wait class="col-span-full px-3 py-2 text-sm text-red-400">${esc(err.message)}</p>`);
		}
	} finally {
		st.busy = false;
	}
}
// Vis/skjul filmene under en overskrift, og «Fold sammen alle» / «Åpne alle»
function paintFolds() {
	for (const h of $('#lib-list').querySelectorAll('[data-gruppe]')) h.setAttribute('aria-expanded', String(!isFolded(h.dataset.gruppe)));
	for (const el of $('#lib-list').querySelectorAll('[data-g]')) el.hidden = isFolded(el.dataset.g);
	const btn = $('#lib-fold');
	btn.classList.toggle('hidden', !groupSort() || (lib.view !== 'list' && (lib.sort === 'year_desc' || lib.sort === 'year_asc')));
	btn.textContent = libFold.all && !libFold.except.size ? 'Åpne alle' : 'Fold sammen alle';
}

// Rutenett (kort med plakat): tittel, så «Filmtip» og «IMDb» side om side på egen linje (punkt 328), og spilletid under
const gridTitle = (title, rating) =>
	`<div class="min-w-0 text-sm font-medium leading-tight">${esc(title)}</div><div class="kar-rad">${ratingBadge(rating)}<span class="imdb-slot"></span></div>`;
// Lengden som tekst: minutter for filmer, «3 sesonger · 24 episoder» for TV-serier (punkt 248; tekst vises som den er)
const lengthText = (rt) => (typeof rt === 'string' && !/^\d+$/.test(rt) ? rt : `${rt} min`);
const withRuntime = (meta, runtime) => (runtime ? `${meta}${meta ? ' · ' : ''}${esc(lengthText(runtime))}` : meta);
// Lengden til en tittel: for TV-serier sesonger og episoder (ikke spilletiden til én episode), ellers minutter
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const rtOf = (m) =>
	m?.media_type !== 'tv'
		? m?.runtime
		: m.episodes
			? (m.seasons ? `${plural(m.seasons, 'sesong', 'sesonger')} · ` : '') + plural(m.episodes, 'episode', 'episoder')
			: null;

// Label (sammendrag av utgavene), antall utgaver, originalspråk og land, f.eks. «Criterion · 2 utgaver · Japansk · JP»
function libInfoText(m) {
	const parts = [];
	if (m.distributor) parts.push(m.distributor);
	if (m.n_editions > 1) parts.push(`${m.n_editions} utgaver`);
	if (m.language) parts.push(langName(m.language));
	if (m.countries) parts.push(String(m.countries).split('|').filter(Boolean).slice(0, 3).join('/'));
	return parts.join(' · ');
}

function libItemHtml(m) {
	const shown = m.tmdb_title || m.title; // engelsk tittel fra TMDB når filmen er matchet
	const list = lib.view === 'list';
	// Film koblet til en TV-episode (f.eks. Small Axe): åpnes i et eget, enklere filmvindu
	const movieAttr = `data-lid="${m.id}" ` + (m.tmdb_id
		? `data-movie='${esc(JSON.stringify({ id: m.tmdb_id, media_type: m.media_type, title: shown, year: m.year || null, poster_path: m.poster_path }))}'`
		: m.episode
			? `data-episode='${esc(JSON.stringify({ id: m.id, episode: m.episode, title: m.title, year: m.year || null, poster_path: m.poster_path, director: m.director, formats: m.formats, runtime: m.runtime }))}'`
			: m.collection
				? `data-clzbox='${esc(JSON.stringify({ id: m.id, owner: m.owner, title: m.title, formats: m.formats, distributor: m.distributor, poster_path: m.poster_path }))}'` // gammelt CLZ-box set (punkt 433)
				: 'aria-disabled="true"'); // ikke «disabled»: filmen må kunne velges i «Velg flere»
	// «Rett match» (punkt 559): ingen knapp oppå plakaten lenger. Filmer uten TMDB åpner Rett match når man trykker på dem;
	// de andre har knappen i filmvinduet (eller episodevinduet).
	const fixData = esc(JSON.stringify({ id: m.id, title: m.title, shown: m.tmdb_title || m.title, year: m.year, director: m.director, poster_path: m.poster_path }));
	const unmatched = !m.tmdb_id && !m.episode && !m.collection;
	const fixAttr = unmatched && canFixLib() ? ` data-fixitem='${fixData}'` : '';
	const hover = m.tmdb_id || m.episode || m.collection ? 'hover:ring-2 hover:ring-amber-400' : `opacity-70${fixAttr ? ' hover:ring-2 hover:ring-amber-400' : ''}`;
	// Box set-filteret (punkt 362): et box set fra Utgaver vises med navnet sitt, ikke som filmen det står under
	const boxName = lib.box && m.box_name ? m.box_name : '';
	const title = boxName || shown;
	// Box set som egen enhet (punkt 370): forsiden som bilde, og trykk åpner box set-vinduet, ikke filmen det står under
	const box = boxName && m.box_info ? JSON.parse(m.box_info) : null;
	const boxId = box?.id || 0;
	const attr = boxId ? `data-boxset="${esc(boxId)}"` : movieAttr;
	const img = (size) => (boxId ? boxFrontTag(boxId, m.poster_path, title, size) : posterTag(m.poster_path, title, size, { genres: m.genres, year: m.year, tv: m.media_type === 'tv' }));
	const dirTag = m.director
		? `<span data-director="${esc(firstDirector(m.director))}" class="inline-block cursor-pointer text-xs text-slate-400 hover:text-amber-300 hover:underline">${esc(firstDirector(m.director))}</span>`
		: '';
	const notes = boxName
		? `<div class="text-xs text-sky-400">Box set · ${esc(m.box_n)} ${m.box_n === 1 ? 'film' : 'filmer'}</div>`
		: `${m.match === 'fuzzy' ? '<div class="text-xs text-amber-400">usikker match</div>' : ''}${m.tmdb_id ? '' : m.episode ? '<div class="text-xs text-slate-500">episode hos TMDB</div>' : m.collection ? '<div class="text-xs text-sky-400">Box set</div>' : '<div class="text-xs text-slate-500">ikke funnet i TMDB</div>'}`;
	// Utlån (punkt 420): «Lånt ut til …» under tittelen og et merke på plakaten; loan_to fylles bare i ditt eget bibliotek
	const loanNote = m.loan_to ? `<div class="text-xs utlant-tekst">Lånt ut til ${esc(m.loan_to)}</div>` : '';
	const loanTag = m.loan_to ? `<span class="utlant-merke" title="Lånt ut til ${esc(m.loan_to)}">Utlånt</span>` : '';
	const meta = [m.year || '', m.media_type === 'tv' ? 'TV' : '', m.runtime ? `${esc(m.runtime)} min` : '', esc(m.formats.split('|').map(fmtLabel).join(' · '))].filter(Boolean).join(' · ');
	if (box) {
		// Box set-raden viser box setet selv: forside, navn, antall filmer, format, label og plater (ikke filmen det står under)
		const boxInfo = [box.label, box.discs ? `${box.discs} ${box.discs === 1 ? 'plate' : 'plater'}` : ''].filter(Boolean).join(' · ');
		if (list)
			return filmRow({ attr, cls: 'lib-item', poster: m.poster_path, img: img('w154'), title, formats: box.format, info: boxInfo, notes, right: m.added_date ? `<span class="rad-lagt">Lagt til: </span>${esc(fmtAddedDate(m.added_date))}` : '', fast: true });
		return `
			<div class="relative">
			<button ${attr} class="lib-item flex h-full w-full flex-col justify-start text-left bg-slate-800 plakatkort overflow-hidden ${hover}">
				<div class="relative aspect-[2/3] bg-slate-700">${img('w342')}</div>
				<div class="p-2">
					${gridTitle(title)}
					<div class="text-xs text-slate-400">${esc([String(box.format || '').split('|').filter(Boolean).map(fmtLabel).join(' · '), boxInfo].filter(Boolean).join(' · '))}</div>
					${notes}
				</div>
			</button>
			</div>`;
	}
	if (list) {
		return filmRow({
			attr: movieAttr + fixAttr,
			cls: 'lib-item',
			poster: m.poster_path,
			title,
			year: m.year,
			tv: m.media_type === 'tv',
			rating: m.avg_rating,
			formats: m.formats,
			runtime: m.runtime,
					genres: m.genres,
			right: m.added_date ? `<span class="rad-lagt">Lagt til: </span>${esc(fmtAddedDate(m.added_date))}` : '',
			info: libInfoText(m),
			directors: m.director,
			notes: notes + loanNote,
			dim: !m.tmdb_id && !m.episode,
			fast: true, // samme høyde på alle radene på mobil (punkt 554b)
		});
	}
	// Årstallsmerke nederst til venstre på plakaten når biblioteket er sortert på år
	const yearTag =
		(lib.sort === 'year_desc' || lib.sort === 'year_asc') && m.year
			? `<span class="absolute bottom-1 left-1 rounded bg-slate-900/90 px-1.5 py-0.5 text-xs font-semibold text-amber-300">${esc(m.year)}</span>`
			: '';
	return `
			<div class="relative">
			<button ${movieAttr}${fixAttr}
				class="lib-item flex h-full w-full flex-col justify-start text-left bg-slate-800 plakatkort overflow-hidden ${hover}">
				<div class="relative aspect-[2/3] bg-slate-700">${posterTag(m.poster_path, title, 'w342', { genres: m.genres, year: m.year, tv: m.media_type === 'tv' })}${yearTag}${loanTag}</div>
				<div class="p-2">
					${gridTitle(title, m.avg_rating)}
					<div class="text-xs text-slate-400">${meta}</div>
					${dirTag}${genreLine(m.genres)}${notes}${loanNote}
				</div>
			</button>
			</div>`;
}

// Knappen «Rett match» i filmvinduet og episodevinduet (punkt 559), i stedet for «Rett» oppå plakaten i Bibliotek
const fixKnapp = (item) =>
	`<button type="button" data-fix='${esc(JSON.stringify(item))}' class="film-knapp" title="Rett hvilken film dette er hos TMDB">${ik('pen-line')} Rett match</button>`;
$('#modal-body').addEventListener('click', (e) => {
	const f = e.target.closest('[data-fix]');
	if (f) openFix(JSON.parse(f.dataset.fix));
});

// Søket og filtrene i Bibliotek som URL-parametre (til /api/library og antallene per format i /api/library/folders)
function libParams() {
	const params = new URLSearchParams();
	if (lib.q) params.set('q', lib.q);
	if (lib.format) params.set('format', lib.format);
	if (lib.review && canFixLib()) params.set('review', '1');
	if (lib.tv) params.set('media_type', 'tv');
	if (lib.box) params.set('box', '1');
	if (lib.sort !== 'title') params.set('sort', lib.sort);
	if (lib.decade) params.set('decade', String(lib.decade));
	if (lib.director) params.set('director', lib.director);
	if (lib.genre) params.set('genre', lib.genre);
	if (lib.rating) params.set('rating', lib.rating);
	if (lib.lang) params.set('lang', lib.lang);
	if (lib.tag) params.set('tag', lib.tag);
	if (lib.person) {
		params.set('person', String(lib.person.id));
		params.set('role', lib.person.role);
		params.set('ids', lib.person.ids.join(','));
		if (lib.person.dirname) params.set('dirname', lib.person.dirname);
	}
	return params;
}

let libLoadSeq = 0; // bare det siste kallet får skrive til listen (to samtidige innlastinger ga dobbel liste)
// Safari på iPad (punkt 453): etter at lista er tømt og fylt på nytt, ble siden stående blank til man rullet. Et eget
// tegnelag i ett bilde tvinger Safari til å tegne lista på nytt; det merkes ikke i andre nettlesere.
function tegnPaNytt() {
	const el = $('#lib-list');
	el.style.transform = 'translateZ(0)';
	requestAnimationFrame(() => requestAnimationFrame(() => (el.style.transform = '')));
}

async function loadLibrary(reset) {
	const seq = ++libLoadSeq;
	$('#lib-add').classList.toggle('hidden', !canEditLib());
	$('#lib-tools').classList.toggle('hidden', !canEditLib()); // kryssjekk og fyll inn gjelder ditt eget bibliotek
	if (typeof utlanVis === 'function') utlanVis(); // «Utlånt» gjelder bare ditt eget bibliotek (punkt 420)
	if (typeof visBsfKort === 'function') visBsfKort(); // box set-forslag ett om gangen (punkt 435)
	if (reset) loadOwners().catch(() => {}); // oppdaterer antallene i menyen
	if (reset) {
		lib.offset = 0;
		lib.lastKey = null;
		lib.hentet = [];
		$('#lib-list').innerHTML = '';
		renderFormatChips();
		renderDirChip();
		// Antallene i menyene regnes med valgt sjanger, tagg og språk (punkt 281), så de hentes på nytt når et av dem endres.
		// De gamle menyene står til de nye er hentet.
		const fp = new URLSearchParams();
		if (lib.genre) fp.set('genre', lib.genre);
		if (lib.tag) fp.set('tag', lib.tag);
		if (lib.lang) fp.set('lang', lib.lang);
		const fkey = fp.toString();
		if (!lib.facets || lib.facetsKey !== fkey) {
			lib.facetsKey = fkey;
			api('/api/library/facets?' + fkey)
				.then((f) => {
					if (lib.facetsKey !== fkey) return; // et nyere valg har overtatt
					lib.facets = f; // { decades, genres, directors, languages, tags }
					renderDecades();
				})
				.catch(() => {});
		}
		renderDecades();
	}
	$('#lib-status').textContent = 'Henter…';
	if (reset) loadFormatCounts();
	if (reset && foldedMode()) {
		const groups = await loadGroupCounts();
		if (seq !== libLoadSeq) return;
		if (groups) {
			lib.total = groups.reduce((a, g) => a + g.n, 0);
			lib.offset = lib.total;
			$('#lib-status').textContent = lib.total ? (lib.box ? `${lib.total} box set` : `${lib.total} filmer`) : 'Ingen filmer passer søket og filtrene.';
			$('#lib-more').classList.add('hidden');
			renderFoldedHeads(groups);
			paintFolds();
			tegnPaNytt();
			return;
		}
	}
	if (reset) {
		libGroupLoad.clear();
		loadGroupCounts();
	}
	if (reset && typeof kjop !== 'undefined' && kjop.on) kjopLast(); // kjøpeønskene for biblioteket som er valgt (punkt 378)
	if (reset && typeof utlan !== 'undefined' && utlan.on) utlanLast(); // utlånene (punkt 420)
	try {
		const params = libParams();
		params.set('limit', '60');
		params.set('offset', String(lib.offset));
		const { results, total } = await api('/api/library?' + params);
		if (seq !== libLoadSeq) return; // et nyere kall har overtatt
		if (total != null) lib.total = total; // serveren teller bare på første side
		lib.offset += results.length;
		$('#lib-status').textContent = lib.total
			? lib.box
				? `${lib.total} box set` // punkt 361
				: `${lib.total} filmer`
			: lib.q || lib.person || lib.director || lib.genre || lib.rating || lib.lang || lib.tag || lib.format || lib.decade || lib.review || lib.tv || lib.box
				? lib.box
					? 'Ingen box set passer søket og filtrene.'
					: 'Ingen filmer passer søket og filtrene.'
				: canEditLib()
					? 'Ingen filmer i biblioteket ditt ennå. Legg til med «Legg til film» over, eller importer fra CLZ eller Plex under «Importer ▾» nederst. Andres biblioteker kan velges i menyen.'
					: 'Ingen filmer i biblioteket ennå.';
		for (const m of results) libRowsById.set(m.id, m); // til «Velg flere» (bibliotek-velg.js)
		lib.hentet.push(...results.map((m) => m.id));
		$('#lib-list').insertAdjacentHTML('beforeend', libRaderHtml(results));
		$('#lib-more').classList.toggle('hidden', lib.offset >= lib.total);
		paintFolds();
		velgTegn();
		if (reset) tegnPaNytt();
	} catch (err) {
		if (seq === libLoadSeq) $('#lib-status').textContent = err.message;
	}
}

// Filmene med overskrifter, i rekkefølgen de er hentet (fortsetter fra lib.lastKey)
function libRaderHtml(rows) {
	return rows
		.map((m) => {
			const head = groupHeading(m);
			const g = lib.groupOf;
			// Filmen i en gruppe ligger i en usynlig ramme (display: contents), så den kan foldes sammen med overskriften
			return head + (g ? `<div class="contents" data-g="${esc(g)}"${isFolded(g) ? ' hidden' : ''}>${libItemHtml(m)}</div>` : libItemHtml(m));
		})
		.join('');
}

// Bytte mellom liste og plakater (punkt 572): filmene som alt er hentet, tegnes på nytt med en gang, i stedet for at
// listen tømmes og hentes fra serveren igjen (da ble siden tom med «Henter…» et øyeblikk, og det blinket).
// Gjelder bare vanlig visning før og etter byttet; med alle overskrifter foldet sammen hentes listen på nytt som før.
function tegnBiblioteketOm(forFoldet) {
	if (forFoldet || foldedMode() || libGroupLoad.size || !lib.hentet?.length || lib.hentet.length !== lib.offset) return false;
	const rows = lib.hentet.map((id) => libRowsById.get(id));
	if (rows.some((m) => !m)) return false;
	lib.lastKey = null;
	$('#lib-list').innerHTML = libRaderHtml(rows);
	paintFolds();
	velgTegn();
	tegnPaNytt();
	return true;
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
		// Personer med navnet (regissør, skuespiller, foto, manus) øverst, som i Søk, men flest filmer i biblioteket først (2026-12-28)
		const seq = ++libPeopleSeq;
		if (lib.q.length < 3) return renderSearchPeople([], '#lib-people');
		api('/api/search/people?sort=bibliotek&q=' + encodeURIComponent(lib.q))
			.then(({ results }) => seq === libPeopleSeq && renderSearchPeople(results, '#lib-people'))
			.catch(() => {});
	}, 300);
});
// Alle filtre tilbake til «Alle» (punkt 220): brukes når man bytter til et annet bibliotek (sitt eget eller en annens).
// Søketekst og sortering beholdes.
function resetLibFilters() {
	Object.assign(lib, { kind: '', format: '', review: false, tv: false, box: false, decade: 0, director: '', genre: '', rating: '', lang: '', tag: '', person: null, facets: null });
}
$('#lib-formats').addEventListener('click', (e) => {
	const b = e.target.closest('button');
	if (!b) return;
	const f = b.dataset.f;
	if (!f) Object.assign(lib, { format: '', review: false, tv: false, box: false }); // «Alle»
	else if (f === '__review') lib.review = !lib.review;
	else if (f === '__tv') lib.tv = !lib.tv;
	else if (f === '__box') lib.box = !lib.box;
	else {
		const v = libFormats();
		lib.format = (v.includes(f) ? v.filter((x) => x !== f) : [...v, f]).sort((a, b) => FORMAT_FILTERS.indexOf(a) - FORMAT_FILTERS.indexOf(b)).join(',');
	}
	loadLibrary(true);
});
$('#lib-more').addEventListener('click', () => loadLibrary(false));
$('#lib-fold').addEventListener('click', () => {
	libFold.all = !(libFold.all && !libFold.except.size);
	libFold.except.clear();
	// Sammenfoldet: bare overskriftene; åpnet: hele listen 60 om gangen som før (punkt 430)
	if (foldedMode() || libGroupLoad.size) loadLibrary(true);
	else paintFolds();
});
// Bibliotek og Søk tegnes på nytt i toggleView()
$('#lib-view').addEventListener('click', toggleView);
$('#search-view').addEventListener('click', toggleView);
loadLibView();
applyLibView();
$('#lib-sort').addEventListener('change', (e) => {
	lib.sort = e.target.value;
	try {
		localStorage.setItem('filmtips_lib_sort', lib.sort);
	} catch {}
	libFold.all = false;
	libFold.except.clear();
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
	else if (s.dataset.facet === 'lang') lib.lang = s.value;
	else if (s.dataset.facet === 'tag') lib.tag = s.value;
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
// Terning (fra Samler, «Hva skal jeg høre i dag?»): trekker en tilfeldig film blant treffene med valgt søk og filtre.
// Henter én rad på et tilfeldig sted i listen fra serveren, så den virker også når bare de første 60 er lastet.
$('#lib-dice').addEventListener('click', async () => {
	const btn = $('#lib-dice');
	if (lib.box) return void ($('#lib-status').textContent = 'Terningen trekker filmer. Ta bort «Box set» først.');
	if (!lib.total) return void ($('#lib-status').textContent = 'Ingen filmer å trekke blant.');
	btn.disabled = true;
	try {
		for (let i = 0; i < 4; i++) {
			const params = libParams();
			params.set('limit', '1');
			params.set('offset', String(Math.floor(Math.random() * lib.total)));
			const { results } = await api('/api/library?' + params);
			const m = results[0];
			if (m && m.tmdb_id) {
				openMovie({ id: m.tmdb_id, media_type: m.media_type, title: m.tmdb_title || m.title, year: m.year || null, poster_path: m.poster_path });
				return;
			}
		}
		$('#lib-status').textContent = 'Fant ingen film å vise. Prøv igjen.';
	} catch (err) {
		$('#lib-status').textContent = err.message;
	} finally {
		btn.disabled = false;
	}
});
$('#lib-list').addEventListener('click', (e) => {
	const gh = e.target.closest('[data-gruppe]');
	if (gh) {
		const k = gh.dataset.gruppe;
		if (libFold.except.has(k)) libFold.except.delete(k);
		else libFold.except.add(k);
		paintFolds();
		if (libGroupLoad.has(k) && !isFolded(k)) loadGroupFilms(k); // hentes først når overskriften åpnes (punkt 430)
		return;
	}
	const gm = e.target.closest('[data-gmore]');
	if (gm) return loadGroupFilms(gm.closest('[data-g]').dataset.g);
	const dir = e.target.closest('[data-dir]');
	if (dir) {
		lib.director = dir.dataset.dir;
		lib.person = null;
		clearLibQuery();
		loadLibrary(true);
		return;
	}
	const bx = e.target.closest('.lib-item[data-boxset]');
	if (bx) return openBoxSet(Number(bx.dataset.boxset)); // punkt 370
	const clz = e.target.closest('.lib-item[data-clzbox]');
	if (clz) return openClzBox(JSON.parse(clz.dataset.clzbox)); // gammelt CLZ-box set: velg filmene (punkt 433)
	const ep = e.target.closest('.lib-item[data-episode]');
	if (ep) return openEpisode(JSON.parse(ep.dataset.episode));
	const b = e.target.closest('.lib-item[data-movie]');
	if (b) return openMovie(JSON.parse(b.dataset.movie));
	const uf = e.target.closest('.lib-item[data-fixitem]'); // film uten TMDB: trykk åpner Rett match (punkt 559)
	if (uf) openFix(JSON.parse(uf.dataset.fixitem));
});

// ⋯-menyen i Bibliotek (designrunde 3, punkt 415): lukkes når et valg er trykket, og når man trykker utenfor
$('#lib-meny').addEventListener('click', (e) => {
	if (e.target.closest('.lib-meny-valg')) $('#lib-meny').open = false;
});
document.addEventListener('click', (e) => {
	if ($('#lib-meny').open && !e.target.closest('#lib-meny')) $('#lib-meny').open = false;
});
