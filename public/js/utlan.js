// Utlån (punkt 420, likt i Samler): «Lån ut» i filmvinduet for filmer i ditt eget bibliotek, merket «Utlånt» i Bibliotek
// og listen «Utlånt» i ⋯-menyen i Bibliotek (det som er ute, eldste først). Bare du ser dine utlån.
// Rutene er /api/library/loans (src/ruter/utlan.ts).

const utlan = { on: false, loans: [], today: '' };
const utlanIdag = () => new Date().toLocaleDateString('sv-SE'); // ÅÅÅÅ-MM-DD i lokal tid
const utlanDag = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const utlanDager = (fra, til = utlanIdag()) => Math.max(0, Math.round((Date.parse(til) - Date.parse(fra)) / 86400000));
const utlanOver = (l) => !l.returned_on && l.due_on && l.due_on < utlanIdag();
// «4K UHD · Criterion» for utlån av én bestemt utgave
const utlanUtgave = (l) => (l.edition_id ? [l.edition_format && fmtLabel(l.edition_format), l.edition_label, l.edition_name].filter(Boolean).map(esc).join(' · ') : '');

// «23. des. 2026 (5 dager) · tilbake innen 1. jan. 2027» eller «Over fristen (1. jan. 2027)»
function utlanTid(l) {
	const n = utlanDager(l.lent_on);
	const deler = [`${utlanDag(l.lent_on)} (${n === 0 ? 'i dag' : plural(n, 'dag', 'dager')})`];
	if (l.due_on) deler.push(utlanOver(l) ? `<span class="utlant-over">Over fristen (${utlanDag(l.due_on)})</span>` : `tilbake innen ${utlanDag(l.due_on)}`);
	return deler.join(' · ');
}

// Skjema for nytt eller endret utlån
// editions: utgavene som ikke er ute; noenUte: en annen utgave er alt lånt ut, så hele filmen kan ikke velges
function utlanSkjema(l, editions, borrowers, noenUte = false) {
	const felt = (navn, label, verdi, ekstra = '') =>
		`<label class="block text-xs text-slate-400">${label}<input name="${navn}" value="${esc(verdi ?? '')}" ${ekstra} class="mt-1 w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-slate-100"></label>`;
	const utgaver =
		!l.id && (editions.length > 1 || (noenUte && editions.length))
			? `<label class="block text-xs text-slate-400">Utgave<select name="edition_id" class="mt-1 w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm text-slate-100">${noenUte ? '' : '<option value="">Hele filmen</option>'}${editions
					.map((e) => `<option value="${e.id}">${esc([fmtLabel(e.format), e.label, e.edition].filter(Boolean).join(' · '))}</option>`)
					.join('')}</select></label>`
			: '';
	return `<form data-utlan-form class="mt-2 rounded-xl bg-slate-900 p-3 space-y-2">
		<div class="text-sm font-semibold">${l.id ? 'Endre utlånet' : 'Lån ut'}</div>
		${felt('borrower', 'Til hvem', l.borrower, 'list="utlan-navn" maxlength="100" autocomplete="off" required')}
		<datalist id="utlan-navn">${borrowers.map((b) => `<option value="${esc(b)}"></option>`).join('')}</datalist>
		${utgaver}
		<div class="grid grid-cols-2 gap-2">
			${felt('lent_on', 'Dato', l.lent_on || utlanIdag(), 'type="date"')}
			${felt('due_on', 'Tilbake innen (valgfritt)', l.due_on, 'type="date"')}
		</div>
		${felt('note', 'Merknad', l.note, 'maxlength="500"')}
		<div class="flex items-center gap-4"><button type="submit" class="rounded-lg bg-emerald-600 text-white font-semibold px-4 min-h-[44px]">Lagre</button><button type="button" data-utlan-avbryt class="text-slate-400 underline min-h-[40px]">Avbryt</button></div>
		<p data-utlan-feil class="text-red-400 text-sm hidden"></p>
	</form>`;
}

const utlanLes = (form) => {
	const fd = new FormData(form);
	return { borrower: fd.get('borrower'), lent_on: fd.get('lent_on'), due_on: fd.get('due_on'), note: fd.get('note'), edition_id: fd.get('edition_id') || null };
};

// ---------- I filmvinduet ----------
// rows: radene for filmen i ditt eget bibliotek (som oftest én)
function initLoanBox(movie, rows) {
	const box = $('#loan-box');
	if (!box) return;
	const row = rows[0];
	if (!row || !myLibrary || !kan('library')) return void (box.innerHTML = '');
	let data = { loans: [], editions: [], borrowers: [] };
	let edit = null; // null = lukket, {} = nytt, utlånet = endre
	let melding = '';
	const draw = () => {
		const ute = data.loans.filter((l) => !l.returned_on);
		const før = data.loans.filter((l) => l.returned_on);
		// Hele filmen er ute når et utlån gjelder hele filmen, eller alle utgavene er lånt ut hver for seg
		const alleUte = ute.some((l) => !l.edition_id) || (data.editions.length > 0 && data.editions.every((e) => ute.some((l) => l.edition_id === e.id)));
		box.innerHTML =
			(ute.length
				? `<div class="mt-2 space-y-1">${ute
						.map(
							(l) => `<div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm rounded-lg bg-slate-900/60 pl-3 pr-1.5 py-1.5">
						<span class="inline-flex items-center gap-1 utlant-tekst">${ik('handshake')} Lånt ut til <b>${esc(l.borrower)}</b></span>
						<span class="text-xs text-slate-400">${[utlanUtgave(l), utlanTid(l), l.note && esc(l.note)].filter(Boolean).join(' · ')}</span>
						<span class="ml-auto flex gap-1">
							<button type="button" data-utlan-tilbake="${l.id}" class="rounded-lg bg-emerald-700 text-white text-sm px-3 min-h-[44px]">Kommet tilbake</button>
							<button type="button" data-utlan-endre="${l.id}" class="rounded-lg border border-slate-700 px-2 text-slate-300 min-h-[44px] min-w-[2.5rem]" aria-label="Endre utlånet">${ik('pencil')}</button>
							<button type="button" data-utlan-slett="${l.id}" class="rounded-lg border border-slate-700 px-2 text-slate-300 min-h-[44px] min-w-[2.5rem]" aria-label="Slett utlånet">${ik('x')}</button>
						</span></div>`,
						)
						.join('')}</div>`
				: '') +
			(edit ? utlanSkjema(edit, data.editions.filter((e) => !ute.some((l) => l.edition_id === e.id)), data.borrowers, ute.length > 0) : alleUte ? '' : `<button type="button" data-utlan-ny class="film-knapp">${ik('handshake')} Lån ut</button>`) +
			(før.length
				? `<details class="mt-2 text-sm text-slate-400"><summary class="cursor-pointer min-h-[32px]">Tidligere utlån (${før.length})</summary><ul class="mt-1 space-y-1">${før
						.map((l) => `<li>${esc(l.borrower)} · ${utlanDag(l.lent_on)}–${utlanDag(l.returned_on)}${utlanUtgave(l) ? ` · ${utlanUtgave(l)}` : ''}${l.note ? ` · ${esc(l.note)}` : ''} <button type="button" data-utlan-angre="${l.id}" class="underline text-slate-500 ml-1">Ikke tilbake likevel</button></li>`)
						.join('')}</ul></details>`
				: '') +
			melding;
	};
	const hent = async () => {
		try {
			data = await api(`/api/library/loans?library_id=${row.id}`);
		} catch {}
		draw();
	};
	const etterpå = () => {
		if (!$('#tab-library').classList.contains('hidden')) (utlan.on ? utlanLast() : loadLibrary(true));
		return hent();
	};
	box.onclick = async (e) => {
		const t = (s) => e.target.closest(s);
		const finn = (id) => data.loans.find((l) => l.id === Number(id));
		melding = '';
		try {
			if (t('[data-utlan-ny]')) edit = {};
			else if (t('[data-utlan-avbryt]')) edit = null;
			else if (t('[data-utlan-endre]')) edit = finn(t('[data-utlan-endre]').dataset.utlanEndre);
			else if (t('[data-utlan-tilbake]')) {
				await api(`/api/library/loans/${t('[data-utlan-tilbake]').dataset.utlanTilbake}/returned`, { method: 'POST', body: '{}' });
				melding = '<p class="mt-2 text-sm text-emerald-300">✓ Kommet tilbake</p>';
				return etterpå();
			} else if (t('[data-utlan-angre]')) {
				await api(`/api/library/loans/${t('[data-utlan-angre]').dataset.utlanAngre}/returned`, { method: 'POST', body: JSON.stringify({ undo: true }) });
				return etterpå();
			} else if (t('[data-utlan-slett]')) {
				const l = finn(t('[data-utlan-slett]').dataset.utlanSlett);
				if (!l || !confirm(`Slette utlånet til ${l.borrower}? Bruk «Kommet tilbake» hvis filmen er levert tilbake.`)) return;
				await api(`/api/library/loans/${l.id}`, { method: 'DELETE' });
				return etterpå();
			} else return;
		} catch (err) {
			return alert(err.message);
		}
		draw();
		if (edit) box.querySelector('[name="borrower"]')?.focus();
	};
	box.onsubmit = async (e) => {
		e.preventDefault();
		const form = e.target;
		const b = utlanLes(form);
		try {
			if (edit?.id) await api(`/api/library/loans/${edit.id}`, { method: 'PUT', body: JSON.stringify(b) });
			else await api('/api/library/loans', { method: 'POST', body: JSON.stringify({ ...b, library_id: row.id }) });
		} catch (err) {
			const p = form.querySelector('[data-utlan-feil]');
			p.textContent = err.message;
			return p.classList.remove('hidden');
		}
		edit = null;
		melding = `<p class="mt-2 text-sm text-emerald-300">✓ Lånt ut til ${esc(String(b.borrower).trim())}</p>`;
		etterpå();
	};
	hent();
}

// ---------- I Bibliotek ----------
// Valget «Utlånt» finnes bare når ditt eget bibliotek er valgt
function utlanVis() {
	const btn = $('#lib-loans');
	if (!btn) return;
	const mitt = canEditLib() && kan('library');
	btn.classList.toggle('hidden', !mitt);
	if (!mitt && utlan.on) (utlan.on = false), utlanTegnKnapp();
}

function utlanTegnKnapp() {
	const btn = $('#lib-loans');
	btn.setAttribute('aria-pressed', String(utlan.on));
	btn.classList.toggle('on', utlan.on);
	$('#tab-library').classList.toggle('utlan-pa', utlan.on);
	$('#loan-list').classList.toggle('hidden', !utlan.on);
	if (utlan.on) utlanLast();
}

async function utlanLast() {
	const el = $('#loan-list');
	el.innerHTML = '<p class="text-slate-400 text-sm">Henter…</p>';
	try {
		const r = await api('/api/library/loans');
		utlan.loans = r.loans || [];
	} catch (err) {
		el.innerHTML = `<p class="text-red-400 text-sm">${esc(err.message)}</p>`;
		return;
	}
	utlanTegnListe();
}

function utlanTegnListe() {
	const el = $('#loan-list');
	const n = utlan.loans.length;
	const over = utlan.loans.filter(utlanOver).length;
	el.innerHTML = `<p class="text-slate-400 text-sm">${n ? `Utlånt nå: ${plural(n, 'film', 'filmer')}${over ? `, <span class="utlant-over">${over} over fristen</span>` : ''}.` : 'Ingenting er lånt ut. Lån ut med «Lån ut» i filmvinduet.'}</p>
		<div class="mt-3 space-y-2">${utlan.loans
			.map(
				(l) => `<div class="flex items-stretch gap-3 rounded-xl bg-slate-800 border border-slate-700 p-2">
			<button type="button" data-utlan-film="${l.id}" class="shrink-0 w-12" aria-label="Åpne ${esc(l.title)}">${l.poster_path ? `<img src="${posterSrc(l.poster_path, 'w92')}" alt="" loading="lazy" class="w-12 rounded">` : `<div class="w-12 h-[72px] rounded bg-slate-700"></div>`}</button>
			<div class="min-w-0 flex-1">
				<button type="button" data-utlan-film="${l.id}" class="text-left font-semibold leading-tight hover:underline">${esc(l.title)}${l.year ? ` <span class="font-normal text-slate-400">(${l.year})</span>` : ''}</button>
				<div class="text-sm utlant-tekst">Lånt ut til ${esc(l.borrower)}</div>
				<div class="text-xs text-slate-400">${[utlanUtgave(l), utlanTid(l), l.note && esc(l.note)].filter(Boolean).join(' · ')}</div>
			</div>
			<div class="flex flex-col gap-1 shrink-0"><button type="button" data-utlan-tilbake="${l.id}" class="rounded-lg bg-emerald-700 text-white text-sm px-3 min-h-[44px]">Kommet tilbake</button></div>
		</div>`,
			)
			.join('')}</div>`;
}

$('#lib-loans').addEventListener('click', () => {
	utlan.on = !utlan.on;
	if (utlan.on && kjop.on) (kjop.on = false), kjopTegnKnapp();
	if (utlan.on && typeof velg !== 'undefined' && velg.on) velgAv();
	$('#lib-meny').open = false;
	utlanTegnKnapp();
	if (!utlan.on) loadLibrary(true);
});

$('#loan-list').addEventListener('click', async (e) => {
	const t = (s) => e.target.closest(s);
	const finn = (b, k) => utlan.loans.find((l) => l.id === Number(b.dataset[k]));
	if (t('[data-utlan-film]')) {
		const l = finn(t('[data-utlan-film]'), 'utlanFilm');
		if (l?.tmdb_id) openMovie({ id: l.tmdb_id, media_type: l.media_type, title: l.title, year: l.year || null, poster_path: l.poster_path });
	} else if (t('[data-utlan-tilbake]')) {
		const l = finn(t('[data-utlan-tilbake]'), 'utlanTilbake');
		if (!l) return;
		try {
			await api(`/api/library/loans/${l.id}/returned`, { method: 'POST', body: '{}' });
		} catch (err) {
			return alert(err.message);
		}
		utlanLast();
	}
});
