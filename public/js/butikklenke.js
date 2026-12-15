// Utgave fra butikklenke (punkt 381, eieren 2026-12-15: «lage en funksjon for dette under Admin, så kan jeg legge inn
// lenke for enkeltfilmer eller box sets hos andre labels, Arrow, Criterion og Eureka for eksempel»). Importer ▾ →
// «Utgave fra butikklenke…»: lim inn lenken, se hva som ble funnet, velg én film (utgave) eller flere (box set), og legg
// inn. Serveren henter tekst og bilder (POST /api/library/shop-preview og /shop-add, src/felles/butikk.ts).

const shop = { data: null, films: [], busy: false };
const SHOP_FMTS = ['4K UHD', 'Blu-ray', 'DVD'];

function openShopModal() {
	$('#import-menu')?.removeAttribute('open');
	shop.data = null;
	shop.films = [];
	$('#shop-url').value = '';
	$('#shop-status').textContent = '';
	$('#shop-form').classList.add('hidden');
	$('#shop-modal').classList.remove('hidden');
	$('#shop-url').focus();
}
const closeShopModal = () => $('#shop-modal').classList.add('hidden');

// Søkeord fra produktnavnet: uten «Limited Edition», format og parenteser
const shopQuery = (t) =>
	String(t || '')
		.replace(/\((?:[^)]*)\)/g, ' ')
		.replace(/\b(limited|special|standard|collector'?s|deluxe)\b.*$/i, ' ')
		.replace(/\b(4k|uhd|blu-?ray|dvd|bd|le)\b/gi, ' ')
		.replace(/[:–-]\s*$/, '')
		.replace(/\s+/g, ' ')
		.trim();

async function shopFetch() {
	const url = $('#shop-url').value.trim();
	if (!url || shop.busy) return;
	shop.busy = true;
	$('#shop-status').textContent = 'Henter siden …';
	$('#shop-form').classList.add('hidden');
	try {
		shop.data = await api('/api/library/shop-preview', { method: 'POST', body: JSON.stringify({ url }) });
		shop.films = [];
		$('#shop-status').textContent = '';
		renderShopForm();
	} catch (err) {
		$('#shop-status').textContent = err.message;
	} finally {
		shop.busy = false;
	}
}

function renderShopForm() {
	const d = shop.data;
	const i = d.info || {};
	const valgt = new Set(String(d.format || '').split('|'));
	const facts = [
		['År', i.years],
		['Land', i.country],
		['Aldersgrense', i.cert],
		['Region', i.region],
		['Plater', i.discs],
		['Katalognr.', i.catalog],
		['EAN', i.barcode],
		['Utgitt', i.released],
		['Opplag', i.limited],
	].filter(([, v]) => v);
	const nEx = i.extras ? i.extras.split('\n').length : 0;
	$('#shop-form').innerHTML = `
		<p class="font-semibold">${esc(d.title)}</p>
		<p class="text-sm text-slate-400">${facts.map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(' · ') || 'Ingen faktaopplysninger funnet'}</p>
		<p class="text-sm text-slate-400">${i.description ? 'Omtale funnet' : 'Ingen omtale funnet'} · ${nEx} punkter ekstramateriale · ${d.images.length} bilder</p>
		<label class="block text-sm">Navn på utgaven / box setet
			<input id="shop-edition" value="${esc(d.edition)}" class="mt-1 w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-base" /></label>
		<label class="block text-sm">Label
			<input id="shop-label" value="${esc(d.label)}" class="mt-1 w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-base" /></label>
		<div class="flex flex-wrap gap-3 text-sm">${SHOP_FMTS.map((f) => `<label class="flex items-center gap-2 min-h-[40px]"><input type="checkbox" data-shop-fmt="${esc(f)}" ${valgt.has(f) ? 'checked' : ''} class="h-5 w-5" /> ${esc(f)}</label>`).join('')}</div>
		<label class="block text-sm">Film(er) i biblioteket ditt. Velg flere for et box set.
			<input id="shop-q" type="search" value="${esc(shopQuery(d.title))}" autocomplete="off" class="mt-1 w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-base" /></label>
		<div id="shop-picked" class="flex flex-wrap gap-2"></div>
		<div id="shop-hits" class="space-y-1"></div>
		<button id="shop-save" type="button" class="w-full rounded-lg bg-emerald-600 py-3 font-semibold hover:bg-emerald-500 disabled:opacity-50" disabled>Legg til</button>`;
	$('#shop-form').classList.remove('hidden');
	drawShopPicked();
	shopSearch();
}

function drawShopPicked() {
	$('#shop-picked').innerHTML = shop.films
		.map((f) => `<button type="button" data-shop-rm="${f.id}" class="rounded-full border border-amber-400 px-3 min-h-[36px] text-sm">${esc(f.title)}${f.year ? ` (${esc(f.year)})` : ''} ${ik('x')}</button>`)
		.join('');
	const btn = $('#shop-save');
	btn.disabled = !shop.films.length;
	btn.textContent = shop.films.length > 1 ? `Legg til som box set (${shop.films.length} filmer)` : 'Legg til som utgave';
}

let shopTimer;
function shopSearch() {
	clearTimeout(shopTimer);
	const q = $('#shop-q').value.trim();
	if (q.length < 2) return ($('#shop-hits').innerHTML = '');
	shopTimer = setTimeout(async () => {
		try {
			const { results } = await api(`/api/library?owner=${encodeURIComponent(myLibrary)}&q=${encodeURIComponent(q)}&limit=8&count=0`);
			$('#shop-hits').innerHTML = results
				.filter((r) => !shop.films.some((f) => f.id === r.id))
				.map((r) => `<button type="button" data-shop-add="${r.id}" data-t="${esc(r.title)}" data-y="${esc(r.year || '')}" class="block w-full text-left rounded-lg border border-slate-700 px-3 min-h-[40px] text-slate-100">${ik('plus')} ${esc(r.title)} ${r.year ? `(${esc(r.year)})` : ''} <span class="text-slate-500 text-xs">${esc(r.formats || '')}</span></button>`)
				.join('') || '<p class="text-sm text-slate-500">Ingen treff i biblioteket ditt.</p>';
		} catch {}
	}, 250);
}

async function shopSave() {
	if (shop.busy || !shop.films.length) return;
	const format = [...document.querySelectorAll('[data-shop-fmt]:checked')].map((x) => x.dataset.shopFmt).join('|');
	if (!format) return ($('#shop-status').textContent = 'Velg et format.');
	shop.busy = true;
	const btn = $('#shop-save');
	btn.disabled = true;
	btn.textContent = 'Henter tekst og bilder …';
	try {
		const r = await api('/api/library/shop-add', {
			method: 'POST',
			body: JSON.stringify({ url: shop.data.url, library_ids: shop.films.map((f) => f.id), format, label: $('#shop-label').value, edition: $('#shop-edition').value }),
		});
		const msg = `${r.boxset ? 'Box setet' : 'Utgaven'} er lagt inn med ${r.images} bilder${r.errors?.length ? ` (${r.errors.join('; ')})` : ''}.`;
		$('#shop-form').classList.add('hidden');
		$('#shop-status').innerHTML = `${esc(msg)}${r.boxset ? ' <button type="button" id="shop-open" class="underline">Åpne box setet</button>' : ' Du finner den under Utgaver i filmvinduet.'}`;
		if (r.boxset)
			$('#shop-open').onclick = () => {
				closeShopModal();
				openBoxSet(r.id);
			};
		$('#shop-url').value = '';
		if (typeof loadLibrary === 'function') loadLibrary(true).catch(() => {});
	} catch (err) {
		$('#shop-status').textContent = err.message;
		btn.disabled = false;
		drawShopPicked();
	} finally {
		shop.busy = false;
	}
}

$('#import-shop').addEventListener('click', openShopModal);
$('#shop-close').addEventListener('click', closeShopModal);
$('#shop-fetch').addEventListener('click', shopFetch);
$('#shop-url').addEventListener('keydown', (ev) => ev.key === 'Enter' && shopFetch());
$('#shop-modal').addEventListener('input', (ev) => ev.target.id === 'shop-q' && shopSearch());
$('#shop-modal').addEventListener('click', (ev) => {
	if (ev.target.id === 'shop-modal') return closeShopModal();
	const add = ev.target.closest('[data-shop-add]');
	const rm = ev.target.closest('[data-shop-rm]');
	if (add) {
		shop.films.push({ id: Number(add.dataset.shopAdd), title: add.dataset.t, year: add.dataset.y });
		add.remove();
		drawShopPicked();
	}
	if (rm) {
		shop.films = shop.films.filter((f) => f.id !== Number(rm.dataset.shopRm));
		drawShopPicked();
		shopSearch();
	}
	if (ev.target.closest('#shop-save')) shopSave();
});

// «Hent fra butikkene» for alle egne utgaver med butikklenke, også enkeltutgaver (punkt 383)
$('#import-shop-all').addEventListener('click', (ev) => shopImportAll(ev.currentTarget, 0));
