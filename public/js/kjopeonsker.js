// Kjøpeønsker (punkt 378, forslag F-B, Hallgeir 2026-12-15): utgaver man vil kjøpe, med prioritet, pristak og butikk.
// «Vil kjøpe» i filmvinduet lager et ønske; «Kjøpeønsker» i Bibliotek viser listen for biblioteket som er valgt i menyen.
// «Kjøpt» legger filmen i ditt bibliotek som en utgave (format, label og utgave fra ønsket) og sletter ønsket.
// Rutene er /api/library/buy (src/ruter/kjopeonsker.ts).

const kjop = { on: false, wishes: [], mine: false, owner: '' };
const PRIO = { 1: 'Høy', 2: 'Middels', 3: 'Lav' };
const prioMerke = (p) => `<span class="prio prio-${p}">${PRIO[p] || ''}</span>`;
const kr = (n) => `${Number(n).toLocaleString('nb-NO')} kr`;
const erLenke = (s) => /^https?:\/\/\S+$/i.test(String(s || ''));
const butikkHtml = (s) => (erLenke(s) ? `<a href="${esc(s)}" target="_blank" rel="noopener" class="underline">${esc(new URL(s).hostname.replace(/^www\./, ''))}</a>` : esc(s));

// Linje med format, label og utgave, f.eks. «4K UHD · Criterion · Director's Cut»
const kjopUtgave = (w) => [fmtIcon(w.format), w.label && esc(w.label), w.edition && esc(w.edition)].filter(Boolean).join(' · ');
const kjopDetaljer = (w) =>
	[prioMerke(w.priority), w.max_price ? `maks ${kr(w.max_price)}` : '', w.store ? butikkHtml(w.store) : '', w.note ? esc(w.note) : ''].filter(Boolean).join(' · ');

// Skjema for nytt eller endret ønske
function kjopSkjema(w = {}) {
	const fmt = w.format || '';
	const felt = (navn, label, verdi, ekstra = '') =>
		`<label class="block text-xs text-slate-400">${label}<input name="${navn}" value="${esc(verdi ?? '')}" ${ekstra} class="mt-1 w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-slate-100"></label>`;
	return `<form data-kjop-form class="mt-2 rounded-xl bg-slate-900 p-3 space-y-2">
		<div class="text-sm font-semibold">${w.id ? 'Endre kjøpeønske' : 'Vil kjøpe'}</div>
		<div class="flex flex-wrap gap-2" role="radiogroup" aria-label="Format">${FORMAT_FILTERS.map(
			(f) =>
				`<button type="button" role="radio" data-kjop-fmt="${esc(f)}" aria-checked="${f === fmt}" class="rounded-full px-3 min-h-[40px] text-sm ${f === fmt ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-800 border border-slate-700 text-slate-300'}">${fmtIcon(f)}</button>`,
		).join('')}</div>
		<div class="grid grid-cols-2 gap-2">
			${felt('label', 'Label', w.label, 'placeholder="f.eks. Criterion" maxlength="100"')}
			${felt('edition', 'Utgave', w.edition, 'placeholder="f.eks. Limited Edition" maxlength="150"')}
			<label class="block text-xs text-slate-400">Prioritet<select name="priority" class="mt-1 w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-slate-100">${[1, 2, 3]
				.map((p) => `<option value="${p}"${p === (w.priority || 2) ? ' selected' : ''}>${PRIO[p]}</option>`)
				.join('')}</select></label>
			${felt('max_price', 'Pristak (kr)', w.max_price, 'inputmode="numeric" placeholder="f.eks. 300"')}
		</div>
		${felt('store', 'Butikk eller lenke', w.store, 'maxlength="300"')}
		${felt('note', 'Notat', w.note, 'maxlength="1000"')}
		<div class="flex items-center gap-4"><button type="submit" class="rounded-lg bg-emerald-600 text-white font-semibold px-4 min-h-[44px]">Lagre</button><button type="button" data-kjop-avbryt class="text-slate-400 underline min-h-[40px]">Avbryt</button></div>
		<p data-kjop-feil class="text-red-400 text-sm hidden"></p>
	</form>`;
}

// Leser skjemaet. Format ligger på knappene (aria-checked).
function kjopLes(form) {
	const fd = new FormData(form);
	const format = form.querySelector('[data-kjop-fmt][aria-checked="true"]')?.dataset.kjopFmt || '';
	return { format, label: fd.get('label'), edition: fd.get('edition'), priority: Number(fd.get('priority')), max_price: fd.get('max_price'), store: fd.get('store'), note: fd.get('note') };
}
function kjopVelgFormat(btn) {
	for (const b of btn.parentElement.querySelectorAll('[data-kjop-fmt]')) {
		const on = b === btn;
		b.setAttribute('aria-checked', String(on));
		b.className = `rounded-full px-3 min-h-[40px] text-sm ${on ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-800 border border-slate-700 text-slate-300'}`;
	}
}
const kjopFeil = (form, msg) => {
	const p = form.querySelector('[data-kjop-feil]');
	p.textContent = msg;
	p.classList.remove('hidden');
};

// «Kjøpt»: spør, legger i biblioteket og sletter ønsket
async function kjopKjopt(w) {
	if (!confirm(`Kjøpt «${w.title}» (${fmtLabel(w.format)}${w.label ? `, ${w.label}` : ''})? Filmen legges i biblioteket ditt, og ønsket slettes.`)) return null;
	const r = await api(`/api/library/buy/${w.id}/bought`, { method: 'POST', body: '{}' });
	if (!$('#tab-library').classList.contains('hidden') && !kjop.on) loadLibrary(true);
	return r;
}

// ---------- I filmvinduet ----------
function initBuyBox(movie, mt) {
	const box = $('#buy-box');
	if (!box || !myLibrary || !kan('library')) return; // ønskene er dine egne
	let wishes = [];
	let edit = null; // null = lukket, {} = nytt, ønsket = endre
	let melding = '';
	const draw = () => {
		box.innerHTML =
			(wishes.length
				? `<div class="mt-2 space-y-1">${wishes
						.map(
							(w) => `<div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm rounded-lg bg-slate-900/60 pl-3 pr-1.5 py-1.5">
						<span class="inline-flex items-center gap-1 text-slate-200">${ik('shopping-cart')} ${kjopUtgave(w)}</span>
						<span class="text-xs text-slate-400">${kjopDetaljer(w)}</span>
						<span class="ml-auto flex gap-1">
							<button type="button" data-kjop-kjopt="${w.id}" class="rounded-lg bg-emerald-700 text-white text-sm px-3 min-h-[44px]">Kjøpt</button>
							<button type="button" data-kjop-endre="${w.id}" class="rounded-lg border border-slate-700 px-2 text-slate-300 min-h-[44px] min-w-[2.5rem]" aria-label="Endre kjøpeønsket">${ik('pencil')}</button>
							<button type="button" data-kjop-slett="${w.id}" class="rounded-lg border border-slate-700 px-2 text-slate-300 min-h-[44px] min-w-[2.5rem]" aria-label="Slett kjøpeønsket">${ik('x')}</button>
						</span></div>`,
						)
						.join('')}</div>`
				: '') +
			(edit ? kjopSkjema(edit) : `<button type="button" data-kjop-ny class="film-knapp">${ik('shopping-cart')} Vil kjøpe</button>`) +
			melding;
	};
	const hent = async () => {
		try {
			const r = await api(`/api/library/buy?owner=${encodeURIComponent(myLibrary)}&tmdb_id=${movie.id}&media_type=${mt}`);
			wishes = r.wishes || [];
		} catch {}
		draw();
	};
	box.addEventListener('click', async (e) => {
		const t = (s) => e.target.closest(s);
		const finn = (id) => wishes.find((w) => w.id === Number(id));
		melding = '';
		if (t('[data-kjop-ny]')) edit = {};
		else if (t('[data-kjop-avbryt]')) edit = null;
		else if (t('[data-kjop-fmt]')) return kjopVelgFormat(t('[data-kjop-fmt]'));
		else if (t('[data-kjop-endre]')) edit = finn(t('[data-kjop-endre]').dataset.kjopEndre);
		else if (t('[data-kjop-slett]')) {
			const w = finn(t('[data-kjop-slett]').dataset.kjopSlett);
			if (!w || !confirm(`Slette kjøpeønsket (${fmtLabel(w.format)}${w.label ? `, ${w.label}` : ''})?`)) return;
			try {
				await api(`/api/library/buy/${w.id}`, { method: 'DELETE' });
			} catch (err) {
				return alert(err.message);
			}
			return hent();
		} else if (t('[data-kjop-kjopt]')) {
			const w = finn(t('[data-kjop-kjopt]').dataset.kjopKjopt);
			try {
				if (!w || !(await kjopKjopt(w))) return;
			} catch (err) {
				return alert(err.message);
			}
			melding = `<p class="mt-2 text-sm text-emerald-300">✓ Lagt i biblioteket som ${esc(fmtLabel(w.format))}${w.label ? `, ${esc(w.label)}` : ''}</p>`;
			refreshLibBadge(movie, mt);
			return hent();
		} else return;
		draw();
	});
	box.addEventListener('submit', async (e) => {
		e.preventDefault();
		const form = e.target;
		const b = kjopLes(form);
		if (!b.format) return kjopFeil(form, 'Velg et format.');
		try {
			if (edit?.id) await api(`/api/library/buy/${edit.id}`, { method: 'PUT', body: JSON.stringify(b) });
			else await api('/api/library/buy', { method: 'POST', body: JSON.stringify({ ...b, tmdb_id: movie.id, media_type: mt, title: movie.title, year: Number(String(movie.year ?? movie.release_date ?? '').slice(0, 4)) || 0, poster_path: movie.poster_path }) });
		} catch (err) {
			return kjopFeil(form, err.message);
		}
		edit = null;
		melding = '<p class="mt-2 text-sm text-emerald-300">✓ Lagret i kjøpeønskene</p>';
		hent();
	});
	hent();
}

// ---------- I Bibliotek ----------
function kjopTegnKnapp() {
	const btn = $('#lib-buy');
	btn.setAttribute('aria-pressed', String(kjop.on));
	btn.classList.toggle('on', kjop.on);
	$('#tab-library').classList.toggle('kjop-pa', kjop.on);
	$('#buy-list').classList.toggle('hidden', !kjop.on);
	if (kjop.on) kjopLast();
}

async function kjopLast() {
	const el = $('#buy-list');
	el.innerHTML = '<p class="text-slate-400 text-sm">Henter…</p>';
	try {
		const r = await api('/api/library/buy');
		Object.assign(kjop, { wishes: r.wishes || [], mine: !!r.mine, owner: r.owner || '' });
	} catch (err) {
		el.innerHTML = `<p class="text-red-400 text-sm">${esc(err.message)}</p>`;
		return;
	}
	kjopTegnListe();
}

function kjopTegnListe() {
	const el = $('#buy-list');
	const n = kjop.wishes.length;
	const sum = kjop.wishes.reduce((s, w) => s + (w.max_price || 0), 0);
	const hvem = kjop.mine ? 'Dine kjøpeønsker' : `Kjøpeønskene til ${esc(kjop.owner)}`;
	el.innerHTML = `<p class="text-slate-400 text-sm">${hvem}: ${n ? `${plural(n, 'utgave', 'utgaver')}${sum ? `, pristak til sammen ${kr(sum)}` : ''}` : 'ingen ennå.'}${kjop.mine ? ' Legg til med «Vil kjøpe» i filmvinduet.' : ''}</p>
		<div class="mt-3 space-y-2">${kjop.wishes
			.map(
				(w) => `<div class="flex items-stretch gap-3 rounded-xl bg-slate-800 border border-slate-700 p-2">
			<button type="button" data-kjop-film="${w.id}" class="shrink-0 w-12" aria-label="Åpne ${esc(w.title)}">${w.poster_path ? `<img src="${posterSrc(w.poster_path, 'w92')}" alt="" loading="lazy" class="w-12 rounded">` : `<div class="w-12 h-[72px] rounded bg-slate-700"></div>`}</button>
			<div class="min-w-0 flex-1">
				<button type="button" data-kjop-film="${w.id}" class="text-left font-semibold leading-tight hover:underline">${esc(w.title)}${w.year ? ` <span class="font-normal text-slate-400">(${w.year})</span>` : ''}</button>
				<div class="text-sm text-slate-300">${kjopUtgave(w)}</div>
				<div class="text-xs text-slate-400">${kjopDetaljer(w)}</div>
			</div>
			${kjop.mine ? `<div class="flex flex-col gap-1 shrink-0"><button type="button" data-kjop-kjopt="${w.id}" class="rounded-lg bg-emerald-700 text-white text-sm px-3 min-h-[44px]">Kjøpt</button><button type="button" data-kjop-slett="${w.id}" class="rounded-lg border border-slate-700 text-sm text-slate-300 px-3 min-h-[44px]">Slett</button></div>` : ''}
		</div>`,
			)
			.join('')}</div>`;
}

$('#lib-buy').addEventListener('click', () => {
	kjop.on = !kjop.on;
	if (kjop.on && typeof utlan !== 'undefined' && utlan.on) (utlan.on = false), utlanTegnKnapp(); // utlån (punkt 420)
	if (kjop.on && typeof velg !== 'undefined' && velg.on) velgAv();
	kjopTegnKnapp();
	if (!kjop.on) loadLibrary(true);
});

$('#buy-list').addEventListener('click', async (e) => {
	const t = (s) => e.target.closest(s);
	const finn = (b, k) => kjop.wishes.find((w) => w.id === Number(b.dataset[k]));
	if (t('[data-kjop-film]')) {
		const w = finn(t('[data-kjop-film]'), 'kjopFilm');
		if (w) openMovie({ id: w.tmdb_id, media_type: w.media_type, title: w.title, year: w.year || null, poster_path: w.poster_path });
	} else if (t('[data-kjop-slett]')) {
		const w = finn(t('[data-kjop-slett]'), 'kjopSlett');
		if (!w || !confirm(`Slette kjøpeønsket for «${w.title}» (${fmtLabel(w.format)})?`)) return;
		try {
			await api(`/api/library/buy/${w.id}`, { method: 'DELETE' });
		} catch (err) {
			return alert(err.message);
		}
		kjopLast();
	} else if (t('[data-kjop-kjopt]')) {
		const w = finn(t('[data-kjop-kjopt]'), 'kjopKjopt');
		try {
			if (!w || !(await kjopKjopt(w))) return;
		} catch (err) {
			return alert(err.message);
		}
		kjopLast();
	}
});
