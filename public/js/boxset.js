// Box set som egen enhet (punkt 370). Eieren 2026-12-15: «box set må være sin egen enhet der Insect Woman er en av flere
// filmer». Box set-raden i Bibliotek og «Åpne box set» i filmvinduet åpner dette vinduet: forsiden som hovedbilde, navn,
// label, format, plater, EAN, bildene og filmene i rekkefølge (trykk åpner filmen). Bruker samme #modal som filmvinduet.
// Avhenger av bildevisning.js (visBilder), utgaver.js (editionImages, lastOppUtgaveBilde, IMG_LABEL) og filmvindu.js (openMovie, closeModal).

// Bilde for box set-raden: forsiden, eller plakaten til filmen box setet står under når det ikke finnes noen forside
function boxFrontTag(eid, poster, title, size = 'w342') {
	return `<img src="/api/library/editions/${encodeURIComponent(eid)}/front" alt="${esc(title)}" loading="lazy" class="w-full h-full object-cover" data-box-front data-poster="${esc(poster || '')}" data-size="${esc(size)}">`;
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
async function openBoxSet(eid) {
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
	} catch (err) {
		$('#modal-body').innerHTML = `<p class="text-red-300 text-sm">${esc(err.message)}</p>`;
	}
}

function renderBoxSet({ boxset: e, owner, can_edit }) {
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
		${e.description ? `<p class="mt-4 text-sm text-slate-300" style="white-space:pre-line">${esc(e.description)}</p>` : ''}
		${factsHtml}
		<h3 class="mt-5 text-sm font-semibold text-slate-300">Filmene</h3>
		<ol class="mt-1">${films.map(filmItem).join('')}</ol>
		<div id="box-images">${editionImages(e, can_edit)}</div>
		${extrasHtml}
		${block('Bilde og lyd', e.specs)}
		${noteHtml(e.note, 'mt-2')}
		${
			can_edit
				? `<div class="mt-4"><button type="button" data-box-edit class="min-h-[40px] rounded-full border border-slate-700 px-3 text-sm text-slate-300 hover:text-white">${ik('pencil')} Rediger box set</button>
					${SHOP_RE.test(e.note || '') ? `<button type="button" data-shop-all class="ml-2 min-h-[40px] rounded-full border border-slate-700 px-3 text-sm text-slate-300 hover:text-white">${ik('download')} Hent fra butikkene (alle utgavene dine)</button>` : ''}
					<p class="mt-1 text-xs text-slate-500">Filmene i box setet endres under Utgaver i filmvinduet til en av filmene.</p></div>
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
		if (ev.target.closest('[data-box-edit]') && can_edit) return showBoxForm(e);
		if (can_edit && shopLinkClick(ev, $('#modal-body'), () => boxSetChanged(e.id))) return; // punkt 382
		const shop = ev.target.closest('[data-shop-all]');
		if (shop && can_edit) return shopImportAll(shop, e.id);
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

// «Hent fra butikkene»: fyller inn alle egne utgaver med butikklenke, noen om gangen, til ingen gjenstår (punkt 377 og 381)
async function shopImportAll(btn, eid) {
	btn.disabled = true;
	let total = 0;
	let imgs = 0;
	const errors = [];
	let after = 0;
	try {
		// Går videre forbi utgaver som feiler (punkt 383); stopper når alle er sett
		// Feiler et kall (tidsavbrudd, nettverk), prøves det på nytt to ganger; så hoppes utgaven over (punkt 388)
		let fails = 0;
		for (let i = 0; i < 400; i++) {
			btn.textContent = `Henter fra butikkene … ${total} utgaver ferdig`;
			let r;
			try {
				r = await api(`/api/library/shop-import?after=${after}${fails > 2 ? '&skip=1' : ''}`, { method: 'POST' });
				fails = 0;
			} catch (err) {
				if (++fails > 4) throw err;
				await new Promise((ok) => setTimeout(ok, 3000));
				continue;
			}
			total += r.editions;
			imgs += r.images;
			errors.push(...r.errors);
			after = r.last_id ?? after;
			if (!r.left || !r.editions) break;
		}
		btn.textContent = `Ferdig: ${total} utgaver, ${imgs} bilder${errors.length ? `, ${errors.length} feil` : ''}`;
		if (errors.length) console.warn(errors);
		if (eid) setTimeout(() => boxSetChanged(eid), 1200);
	} catch (err) {
		btn.textContent = err.message;
	}
}

// «2026-11-30» → «30.11.2026»; år og år-måned vises som de er
function boxDate(d) {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || '');
	return m ? `${Number(m[3])}.${m[2]}.${m[1]}` : d || '';
}

// Rediger box setet i box set-vinduet (punkt 374): alle feltene unntatt filmlisten. Lagres med PUT /api/library/editions/:eid.
function showBoxForm(e) {
	const slot = $('#box-form');
	if (!slot) return;
	const valgt = new Set(String(e.format || '').split('|').filter(Boolean));
	const v = (k) => esc(e[k] ?? '');
	const field = 'mt-1 w-full rounded-lg bg-slate-900 border border-slate-700 px-3 min-h-[40px] text-slate-100';
	const input = (k, label, extra = '') => `<label class="block text-sm text-slate-400">${label}<input data-bf="${k}" value="${v(k)}" ${extra} class="${field}"></label>`;
	const area = (k, label, rows, ph = '') =>
		`<label class="block text-sm text-slate-400">${label}<textarea data-bf="${k}" rows="${rows}" placeholder="${ph}" class="${field} py-2">${v(k)}</textarea></label>`;
	const fmtBtn = (f) =>
		`<button type="button" data-bf-fmt="${esc(f)}" aria-pressed="${valgt.has(f)}" class="rounded-full px-3 min-h-[40px] text-sm ${valgt.has(f) ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-800 border border-slate-700 text-slate-300'}">${f === 'Digital' ? 'Fil (digital)' : esc(f)}</button>`;
	slot.innerHTML = `
		<div class="mt-3 rounded-lg border border-slate-700 bg-slate-800 p-3 space-y-2">
			<div class="font-semibold text-sm">Rediger box set</div>
			<div class="flex flex-wrap gap-2">${ED_FORMATS.map(fmtBtn).join('')}</div>
			${input('edition', 'Navn')}
			${input('label', 'Label / utgiver')}
			${area('description', 'Omtale', 6, 'Teksten fra utgiveren')}
			<div class="grid grid-cols-2 gap-2">
				${input('years', 'År / periode', 'placeholder="1958–1964"')}
				${input('country', 'Land')}
				${input('cert', 'Aldersgrense', 'placeholder="18"')}
				${input('region', 'Region', 'placeholder="A, B, Regionfri"')}
				${input('discs', 'Antall plater', 'inputmode="numeric"')}
				${input('released', 'Utgitt', 'placeholder="2026-11-30"')}
				${input('catalog', 'Katalognummer')}
				${input('barcode', 'EAN', 'inputmode="numeric"')}
			</div>
			<label class="block text-sm text-slate-400">Farge<select data-bf="color" class="${field}">${['', 'Farge', 'Svart-hvitt', 'Farge og svart-hvitt'].map((c) => `<option value="${c}" ${(e.color || '') === c ? 'selected' : ''}>${c || 'Ikke valgt'}</option>`).join('')}</select></label>
			${input('limited', 'Opplag', 'placeholder="Limited Edition of 5000 copies"')}
			${area('extras', 'Ekstramateriale (én ting per linje)', 8)}
			${area('specs', 'Bilde og lyd', 3)}
			${input('note', 'Merknad')}
			<div class="flex flex-wrap items-center gap-4">
				<button type="button" data-bf-save class="rounded-lg bg-emerald-600 font-semibold px-4 min-h-[40px]">Lagre</button>
				<button type="button" data-bf-cancel class="text-slate-400 underline min-h-[40px]">Avbryt</button>
			</div>
			<p data-bf-error class="text-red-400 text-sm hidden"></p>
		</div>`;
	slot.onclick = async (ev) => {
		ev.stopPropagation();
		const fb = ev.target.closest('[data-bf-fmt]');
		if (fb) {
			const f = fb.dataset.bfFmt;
			valgt.has(f) ? valgt.delete(f) : valgt.add(f);
			fb.outerHTML = fmtBtn(f);
			return;
		}
		if (ev.target.closest('[data-bf-cancel]')) return (slot.innerHTML = '');
		if (!ev.target.closest('[data-bf-save]')) return;
		const err = slot.querySelector('[data-bf-error]');
		if (!valgt.size) return (err.textContent = 'Velg minst ett format.'), err.classList.remove('hidden');
		const body = { format: [...valgt].join('|') };
		slot.querySelectorAll('[data-bf]').forEach((el) => (body[el.dataset.bf] = el.value));
		try {
			await api(`/api/library/editions/${e.id}`, { method: 'PUT', body: JSON.stringify(body) });
			boxSetChanged(e.id);
		} catch (x) {
			err.textContent = x.message;
			err.classList.remove('hidden');
		}
	};
	slot.querySelector('input')?.focus();
}

// Nytt bilde eller slettet bilde: vis vinduet på nytt, og oppdater Bibliotek (forsiden i raden) i bakgrunnen
function boxSetChanged(eid) {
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
