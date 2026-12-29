// Box set som egen enhet (punkt 370). Eieren 2026-12-15: «box set må være sin egen enhet der Insect Woman er en av flere
// filmer». Box set-raden i Bibliotek og «Åpne box set» i filmvinduet åpner dette vinduet: forsiden som hovedbilde, navn,
// label, format, plater, EAN, bildene og filmene i rekkefølge (trykk åpner filmen). Bruker samme #modal som filmvinduet.
// Avhenger av bildevisning.js (visBilder), utgaver.js (editionImages, lastOppUtgaveBilde, IMG_LABEL, utgaveSkjema, filmVelger) og
// filmvindu.js (openMovie, closeModal). Fra punkt 433 endres alt ved box setet her, også filmene (før: under Utgaver i en film).

// Bilde for box set-raden: forsiden, eller plakaten til filmen box setet står under når det ikke finnes noen forside
// bildeVer (punkt 456): økes når bilder er endret eller hentet, så Bibliotek ber om forsiden på nytt. Uten den brukte
// Safari svaret fra før (ingen forside → plakaten) selv etter «Hent nå» eller opplasting.
let bildeVer = 0;
function boxFrontTag(eid, poster, title, size = 'w342') {
	return `<img src="/api/library/editions/${encodeURIComponent(eid)}/front${bildeVer ? `?v=${bildeVer}` : ''}" alt="${esc(title)}" loading="lazy" class="w-full h-full object-cover" data-box-front data-poster="${esc(poster || '')}" data-size="${esc(size)}">`;
}
// Inline onerror stoppes av CSP-en, så feil på bilder fanges her (feil-hendelsen bobler ikke, derav capture)
document.addEventListener(
	'error',
	(e) => {
		const img = e.target;
		if (!(img instanceof HTMLImageElement) || !img.hasAttribute('data-box-front')) return;
		img.outerHTML = posterTag(img.dataset.poster || null, img.alt, img.dataset.size || 'w342');
	},
	true,
);

let currentBoxSet = 0;
const SHOP_RE = /radiancefilms\.co\.uk\/products\/|kilde:\s*https:\/\//i; // butikklenke (punkt 377 og 381)
const shopTried = new Set();
let boxReturn = 0; // filmvinduet åpnet fra et box set: × går tilbake til box setet (se closeModal i filmvindu.js)
async function openBoxSet(eid, opt = {}) {
	currentBoxSet = Number(eid);
	boxReturn = 0;
	currentModalMovie = null;
	filmFromDirector = false;
	$('#modal').classList.remove('hidden');
	document.body.classList.add('overflow-hidden');
	$('#modal-body').parentElement.scrollTop = 0;
	$('#modal-body').innerHTML = '<p class="text-slate-400 text-sm">Henter box setet…</p>';
	try {
		let d = await api(`/api/library/boxset/${encodeURIComponent(eid)}`);
		if (currentBoxSet !== Number(eid) || $('#modal').classList.contains('hidden')) return;
		// Første gang et box set med Radiance-lenke åpnes av eieren: hent opplysninger og bilder derfra (punkt 377)
		const e = d.boxset;
		if (d.can_edit && SHOP_RE.test(e.note || '') && (!e.description || !(e.images || []).length) && !shopTried.has(e.id)) {
			shopTried.add(e.id);
			$('#modal-body').innerHTML = '<p class="text-slate-400 text-sm">Henter opplysninger og bilder fra butikken…</p>';
			await api(`/api/library/shop-import?eid=${e.id}`, { method: 'POST' }).catch(() => {});
			d = await api(`/api/library/boxset/${encodeURIComponent(eid)}`);
			if (currentBoxSet !== Number(eid) || $('#modal').classList.contains('hidden')) return;
		}
		renderBoxSet(d);
		if (opt.edit && d.can_edit) showBoxForm(d);
	} catch (err) {
		$('#modal-body').innerHTML = `<p class="text-red-300 text-sm">${esc(err.message)}</p>`;
	}
}

function renderBoxSet(d) {
	const { boxset: e, owner, can_edit } = d;
	const imgs = e.images || [];
	const front = imgs.find((i) => i.kind === 'front');
	const name = e.edition || e.label || 'Box set';
	const meta = [e.years, /^\d{4}/.test(e.released || '') ? `utgitt ${e.released.slice(0, 4)}` : '', e.discs ? `${e.discs} ${e.discs === 1 ? 'plate' : 'plater'}` : ''].filter(Boolean).map(esc).join(' · ');
	// Faktaboksen (punkt 374): bare feltene som er fylt inn
	const facts = [
		['År', e.years],
		['Land', e.country],
		['Aldersgrense', e.cert],
		['Region', e.region],
		['Format', edFmt(e.format)],
		['Plater', e.discs],
		['Farge', e.color],
		['Katalognr.', e.catalog],
		['EAN', e.barcode],
		['Utgitt', boxDate(e.released)],
		['Opplag', e.limited],
	].filter(([, v]) => v);
	const factsHtml = facts.length
		? `<dl class="mt-4 grid gap-x-4 gap-y-1 text-sm" style="grid-template-columns:auto 1fr">${facts.map(([k, v]) => `<dt class="text-slate-400">${k}</dt><dd class="text-slate-200">${esc(v)}</dd>`).join('')}</dl>`
		: '';
	// Ekstramateriale som punktliste (felles visning i utgaver.js, punkt 384)
	const extrasHtml = e.extras
		? `<details class="mt-4" open><summary class="text-sm font-semibold text-slate-300 cursor-pointer">Ekstramateriale</summary>${extrasList(e.extras)}</details>`
		: '';
	const block = (title, text) =>
		text ? `<details class="mt-2"><summary class="text-sm text-amber-300 cursor-pointer">${title}</summary><p class="text-sm text-slate-300 mt-1" style="white-space:pre-line">${esc(text)}</p></details>` : '';
	const films = e.films || [];
	const filmItem = (f, i) => {
		const inner = `<span class="w-5 shrink-0 text-right text-slate-400">${i + 1}</span>
			<span class="w-10 shrink-0 overflow-hidden bg-slate-700" style="aspect-ratio:2/3">${posterTag(f.poster_path, f.title, 'w92')}</span>
			<span class="min-w-0 flex-1 ${f.tmdb_id ? 'text-amber-300' : ''}">${esc(f.title)}</span>
			<span class="shrink-0 text-slate-400">${esc(f.year || '')}</span>`;
		return f.tmdb_id
			? `<li><button type="button" data-box-film="${i}" class="flex w-full items-center gap-3 rounded py-1 text-left hover:bg-slate-800">${inner}</button></li>`
			: `<li class="flex items-center gap-3 py-1">${inner}</li>`;
	};
	$('#modal-body').innerHTML = `
		<div class="flex flex-col gap-4 pr-6 sm:flex-row">
			<div class="w-40 shrink-0 self-start overflow-hidden bg-slate-700 sm:w-48">${
				front
					? `<button type="button" data-box-main class="block w-full cursor-zoom-in" aria-label="Forside: vis stort"><img src="${esc(front.url)}" alt="Forside" class="w-full h-auto"></button>`
					: `<div class="flex items-center justify-center p-4 text-center text-xs text-slate-400" style="aspect-ratio:2/3">${esc(name)}<br>(ingen forside ennå)</div>`
			}</div>
			<div class="min-w-0">
				<div class="text-xs uppercase tracking-wide text-sky-400">Box set · ${films.length} ${films.length === 1 ? 'film' : 'filmer'}</div>
				<h2 class="text-xl font-bold leading-tight">${esc(name)}</h2>
				${e.label && e.label !== name ? `<div class="text-sm text-slate-300">${esc(e.label)}</div>` : ''}
				<div class="mt-1 flex flex-wrap items-center gap-1" title="${esc(edFmt(e.format))}">${fmtIcons(e.format)}</div>
				${meta ? `<div class="mt-1 text-xs text-slate-400">${meta}</div>` : ''}
				${owner && !can_edit ? `<div class="mt-1 text-xs text-slate-500">I biblioteket til ${esc(owner)}</div>` : ''}
			</div>
		</div>
		${e.description && e.description !== '–' ? `<p class="mt-4 text-sm text-slate-300" style="white-space:pre-line">${esc(e.description)}</p>` : ''}
		${factsHtml}
		<h3 class="mt-5 text-sm font-semibold text-slate-300">Filmene</h3>
		<ol class="mt-1">${films.map(filmItem).join('')}</ol>
		<div id="box-images">${editionImages(e, can_edit)}</div>
		${extrasHtml}
		${block('Bilde og lyd', e.specs)}
		${venterPåHenting(e) ? venterHtml(e, can_edit) : ''}
		${noteHtml(e.note, 'mt-2', { utenKilder: venterPåHenting(e) })}
		${
			// «Legg i mitt bibliotek» (punkt 462): box set i en annens bibliotek, med filmene du mangler
			owner && myLibrary && owner !== myLibrary
				? `<div class="mt-4 rounded-lg border border-slate-700 bg-slate-800 p-3"><button type="button" data-box-mitt class="rounded-lg bg-amber-400 px-4 text-sm font-semibold text-slate-900 min-h-[44px]">${ik('plus')} Legg i mitt bibliotek</button><p class="mt-1 text-xs text-slate-400">Har du dette box setet? Du får en egen kopi med opplysninger og bilder, og filmene du mangler, legges inn i biblioteket ditt.</p></div>`
				: ''
		}
		${
			can_edit
				? `<div class="mt-4"><button type="button" data-box-edit class="rounded-lg border border-slate-700 px-3 text-sm text-slate-300 hover:text-white min-h-[44px]">${ik('pencil')} Rediger box set og filmene</button></div>
					<div id="box-form"></div>`
				: ''
		}`;
	$('#modal-body').onclick = async (ev) => {
		const fb = ev.target.closest('[data-box-film]');
		if (fb) {
			const f = films[Number(fb.dataset.boxFilm)];
			if (f) (boxReturn = e.id), openMovie({ id: f.tmdb_id, title: f.title, year: f.year, media_type: f.media_type, poster_path: f.poster_path });
			return;
		}
		if (ev.target.closest('[data-box-edit]') && can_edit) return showBoxForm(d);
		const mitt = ev.target.closest('[data-box-mitt]');
		if (mitt) {
			mitt.disabled = true;
			mitt.textContent = 'Legger inn …';
			try {
				const r = await api(`/api/library/boxset/${e.id}/legg-i-mitt`, { method: 'POST' });
				if (r.mangler?.length) alertLite(`Box setet er lagt inn. Disse filmene kunne ikke legges inn: ${r.mangler.join(', ')}.`);
				return boxSetChanged(r.id);
			} catch (err) {
				mitt.disabled = false;
				mitt.textContent = err.message;
			}
			return;
		}
		const hent = ev.target.closest('[data-ed-hent]');
		if (hent && can_edit) return hentNå(hent, e.id, () => boxSetChanged(e.id));
		const up = ev.target.closest('[data-img-up]');
		if (up && can_edit) return lastOppUtgaveBilde(e.id, up.dataset.kind, up, () => boxSetChanged(e.id));
		// Trykk på forsiden eller et lite bilde: stort bilde med piler mellom alle bildene (public/js/bildevisning.js)
		const view = ev.target.closest('[data-img-view],[data-box-main]');
		if (view && imgs.length) {
			const start = view.dataset.imgView ? imgs.findIndex((i) => i.url === view.dataset.imgView) : imgs.indexOf(front);
			return visBilder(imgs.map((i) => ({ src: i.url, label: IMG_LABEL[i.kind] })), Math.max(0, start));
		}
		const del = ev.target.closest('[data-img-del]');
		if (del && can_edit) {
			if (del.dataset.sure !== '1') return (del.dataset.sure = '1'), (del.textContent = 'Slett?');
			try {
				await api(del.dataset.imgDel, { method: 'DELETE' });
				boxSetChanged(e.id);
			} catch (err) {
				del.textContent = err.message;
			}
		}
	};
}

// «2026-11-30» → «30.11.2026»; år og år-måned vises som de er
function boxDate(d) {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || '');
	return m ? `${Number(m[3])}.${m[2]}.${m[1]}` : d || '';
}

// Rediger box setet i box set-vinduet (punkt 374): fra punkt 433 det felles skjemaet (utgaver.js) med filmene, så filmer
// kan legges til, flyttes og tas ut her. Slettes box setet, lukkes vinduet.
function showBoxForm(d) {
	const slot = $('#box-form');
	if (!slot) return;
	utgaveSkjema(slot, {
		e: d.boxset,
		libId: d.boxset.library_id,
		owner: d.owner,
		films: [],
		box: true,
		onDone: () => boxSetChanged(d.boxset.id),
		onDeleted: () => {
			closeModal();
			if (typeof loadLibrary === 'function' && !$('#tab-library')?.classList.contains('hidden')) loadLibrary(true);
		},
	});
	slot.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

// ---------- Gamle box set fra CLZ (punkt 433, forslag 4) ----------
// CLZ-importen la noen box set inn som én «film» uten filmliste (library.collection = 1, f.eks. «Before Trilogy: Criterion box
// set»). Trykk på en slik rad i Bibliotek åpner dette vinduet: velg filmene i box setet, så blir det et ekte box set med
// egen side (POST /api/library/:id/to-boxset). Format, label, strekkode, «Lagt til» og et eget cover følger med.
function openClzBox(m) {
	currentBoxSet = 0;
	boxReturn = 0;
	currentModalMovie = null;
	filmFromDirector = false;
	$('#modal').classList.remove('hidden');
	document.body.classList.add('overflow-hidden');
	$('#modal-body').parentElement.scrollTop = 0;
	const kan = m.owner === myLibrary || isAdmin;
	$('#modal-body').innerHTML = `
		<div class="flex flex-col gap-4 pr-6 sm:flex-row">
			<div class="w-32 shrink-0 self-start overflow-hidden bg-slate-700" style="aspect-ratio:2/3">${posterTag(m.poster_path, m.title, 'w342')}</div>
			<div class="min-w-0">
				<div class="text-xs uppercase tracking-wide text-sky-400">Box set fra CLZ</div>
				<h2 class="text-xl font-bold leading-tight">${esc(m.title)}</h2>
				${m.distributor ? `<div class="text-sm text-slate-300">${esc(m.distributor)}</div>` : ''}
				<div class="mt-1 flex flex-wrap items-center gap-1">${fmtIcons(m.formats)}</div>
				${m.owner !== myLibrary ? `<div class="mt-1 text-xs text-slate-500">I biblioteket til ${esc(m.owner)}</div>` : ''}
			</div>
		</div>
		${
			kan
				? `<p class="mt-4 text-sm text-slate-300">Dette box setet kom fra CLZ uten filmliste. Velg filmene som er i det, så blir det et ekte box set med egen side. Format, label og eget bilde følger med.</p>
					<div class="mt-3 text-sm text-slate-400">Filmene i box setet<div id="clz-filmer" class="mt-1"></div></div>
					<button type="button" id="clz-lagre" class="mt-3 w-full rounded-lg bg-emerald-600 font-semibold disabled:opacity-50 min-h-[44px]" disabled>Gjør om til box set</button>
					<p id="clz-feil" class="mt-2 text-sm text-red-400 hidden"></p>`
				: '<p class="mt-4 text-sm text-slate-400">Box setet har ingen filmliste ennå.</p>'
		}`;
	$('#modal-body').onclick = null;
	if (!kan) return;
	const fmt = String(m.formats || 'Blu-ray').split('|')[0];
	const velger = filmVelger($('#clz-filmer'), {
		owner: m.owner,
		films: [],
		format: () => fmt,
		onChange: (films) => {
			const b = $('#clz-lagre');
			if (!b) return;
			b.disabled = !films.length;
			b.textContent = films.length ? `Gjør om til box set (${films.length} ${films.length === 1 ? 'film' : 'filmer'})` : 'Gjør om til box set';
		},
	});
	$('#clz-lagre').onclick = async () => {
		const b = $('#clz-lagre');
		b.disabled = true;
		try {
			const r = await api(`/api/library/${m.id}/to-boxset`, { method: 'POST', body: JSON.stringify({ library_ids: velger.films().map((f) => f.id) }) });
			if (typeof loadLibrary === 'function' && !$('#tab-library')?.classList.contains('hidden')) loadLibrary(true);
			openBoxSet(r.id);
		} catch (err) {
			b.disabled = false;
			$('#clz-feil').textContent = err.message;
			$('#clz-feil').classList.remove('hidden');
		}
	};
}

// Nytt bilde eller slettet bilde: vis vinduet på nytt, og oppdater Bibliotek (forsiden i raden) i bakgrunnen
function boxSetChanged(eid) {
	bildeVer = Date.now();
	openBoxSet(eid);
	if (typeof loadLibrary === 'function' && !$('#tab-library')?.classList.contains('hidden')) loadLibrary(true);
}

// «Åpne box set» i Utgaver i filmvinduet
document.addEventListener('click', (ev) => {
	const b = ev.target.closest('[data-open-boxset]');
	if (!b) return;
	ev.preventDefault();
	ev.stopPropagation();
	openBoxSet(Number(b.dataset.openBoxset));
});
