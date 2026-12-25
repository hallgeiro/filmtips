// «Velg flere» i Bibliotek (forslag F-D, eieren 2026-12-15): eieren av biblioteket (eller admin) krysser av flere filmer
// og endrer dem samlet: legg til/fjern tagg, legg til/fjern format, sett label, slett. Bruker de vanlige rutene én film
// om gangen (fire samtidig), så reglene for utgaver, box set og tilgang er de samme som i filmvinduet.

const velg = { on: false, busy: false, ids: new Set() };
const libRowsById = new Map(); // id -> raden fra /api/library (fylles i loadLibrary)

function velgTegn() {
	const bar = $('#velg-linje');
	const btn = $('#lib-velg');
	btn.classList.toggle('hidden', !canFixLib());
	btn.setAttribute('aria-pressed', String(velg.on));
	btn.classList.toggle('on', velg.on);
	document.body.classList.toggle('velger', velg.on);
	for (const el of $('#lib-list').querySelectorAll('.lib-item[data-lid]')) {
		const on = velg.ids.has(Number(el.dataset.lid));
		el.classList.toggle('valgt', on);
		el.setAttribute('aria-pressed', velg.on ? String(on) : 'false');
	}
	bar.classList.toggle('hidden', !velg.on);
	if (!velg.on) return;
	$('#velg-antall').textContent = `${velg.ids.size} valgt`;
	if (velg.busy) return;
	for (const b of bar.querySelectorAll('button')) b.disabled = b.hasAttribute('data-krever-valg') && !velg.ids.size;
}

function velgAv() {
	velg.on = false;
	velg.ids.clear();
	$('#velg-panel').innerHTML = '';
	velgTegn();
}

$('#lib-velg').addEventListener('click', () => {
	if (velg.on) return velgAv();
	velg.on = true;
	velgTegn();
});

// I velgemodus velger et trykk filmen i stedet for å åpne den (fangstfasen, før Bibliotek sin egen klikkhåndtering)
$('#lib-list').addEventListener(
	'click',
	(e) => {
		if (!velg.on) return;
		const el = e.target.closest('.lib-item[data-lid]');
		if (!el && !e.target.closest('.fix-btn,[data-director],[data-dir]')) return;
		e.preventDefault();
		e.stopPropagation();
		if (!el) return;
		const id = Number(el.dataset.lid);
		if (velg.ids.has(id)) velg.ids.delete(id);
		else velg.ids.add(id);
		velgTegn();
	},
	true,
);

// Kjør en jobb for hver valgt film, fire samtidig, med fremdrift i linjen
async function velgKjor(navn, jobb) {
	const rows = [...velg.ids].map((id) => libRowsById.get(id)).filter(Boolean);
	const status = $('#velg-status');
	let ferdig = 0;
	let hoppet = 0;
	const feil = [];
	velg.busy = true;
	for (const b of $('#velg-linje').querySelectorAll('button')) b.disabled = true;
	const ko = rows.slice();
	const arbeider = async () => {
		for (let r = ko.shift(); r; r = ko.shift()) {
			try {
				if ((await jobb(r)) === false) hoppet++;
			} catch (err) {
				feil.push(`${r.tmdb_title || r.title}: ${err.message}`);
			}
			status.textContent = `${navn}: ${++ferdig} av ${rows.length}…`;
		}
	};
	await Promise.all([arbeider(), arbeider(), arbeider(), arbeider()]);
	velg.busy = false;
	status.textContent = `${navn}: ${rows.length - hoppet - feil.length} endret${hoppet ? `, ${hoppet} hoppet over` : ''}${feil.length ? `, ${feil.length} feil (${feil.slice(0, 2).join('; ')})` : ''}.`;
	$('#velg-panel').innerHTML = '';
	loadLibrary(true);
	velgTegn();
}

const velgTags = (r) => String(r.tags ?? '').split('|').filter(Boolean);
const VELG_PANEL = {
	tagg: () => `<input data-v="tagg" maxlength="60" placeholder="Tagg, f.eks. Criterion" class="min-w-0 flex-1 rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm">
		<button type="button" data-gjor="tagg+" class="velg-knapp">Legg til</button><button type="button" data-gjor="tagg-" class="velg-knapp">Fjern</button>`,
	format: () => `<select data-v="format" class="rounded-lg bg-slate-900 border border-slate-700 px-2 py-2 text-sm">${FORMAT_FILTERS.map((f) => `<option value="${f}">${esc(fmtLabel(f))}</option>`).join('')}</select>
		<button type="button" data-gjor="format+" class="velg-knapp">Legg til</button><button type="button" data-gjor="format-" class="velg-knapp">Fjern</button>`,
	label: () => `<input data-v="label" maxlength="80" placeholder="Label, f.eks. Arrow Video" class="min-w-0 flex-1 rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm">
		<button type="button" data-gjor="label" class="velg-knapp">Sett label</button>`,
	slett: () => `<span class="text-sm">Slette ${velg.ids.size} ${velg.ids.size === 1 ? 'film' : 'filmer'} fra biblioteket, med utgaver og bilder?</span>
		<button type="button" data-gjor="slett" class="velg-knapp bg-red-600 text-white">Ja, slett</button>`,
};

$('#velg-linje').addEventListener('click', async (e) => {
	const b = e.target.closest('button');
	if (!b) return;
	if (b.dataset.velg === 'alle') {
		for (const el of $('#lib-list').querySelectorAll('.lib-item[data-lid]')) velg.ids.add(Number(el.dataset.lid));
		return velgTegn();
	}
	if (b.dataset.velg === 'ingen') return velg.ids.clear(), velgTegn();
	if (b.dataset.velg === 'ferdig') return velgAv();
	const panel = $('#velg-panel');
	if (b.dataset.panel) {
		panel.innerHTML = panel.dataset.vis === b.dataset.panel ? '' : `<div class="flex flex-wrap items-center gap-2">${VELG_PANEL[b.dataset.panel]()}</div>`;
		panel.dataset.vis = panel.innerHTML ? b.dataset.panel : '';
		panel.querySelector('input')?.focus();
		return;
	}
	const gjor = b.dataset.gjor;
	if (!gjor) return;
	const v = (k) => panel.querySelector(`[data-v="${k}"]`)?.value.trim() ?? '';
	if (gjor === 'tagg+' || gjor === 'tagg-') {
		const tagg = v('tagg');
		if (!tagg) return panel.querySelector('input')?.focus();
		const sett = new Set();
		return velgKjor(gjor === 'tagg+' ? `Legger til «${tagg}»` : `Fjerner «${tagg}»`, async (r) => {
			const key = `${r.media_type}:${r.tmdb_id}`;
			if (!r.tmdb_id || sett.has(key)) return false; // uten TMDB-treff kan filmen ikke tagges
			sett.add(key);
			const har = velgTags(r);
			const finnes = har.some((t) => t.toLowerCase() === tagg.toLowerCase());
			if (gjor === 'tagg+' ? finnes : !finnes) return false;
			const tags = gjor === 'tagg+' ? [...har, tagg] : har.filter((t) => t.toLowerCase() !== tagg.toLowerCase());
			await api(`/api/tags/${r.media_type === 'tv' ? 'tv' : 'movie'}/${r.tmdb_id}`, { method: 'PUT', body: JSON.stringify({ username: me, tags }) });
		});
	}
	if (gjor === 'format+' || gjor === 'format-') {
		const f = v('format');
		return velgKjor(gjor === 'format+' ? `Legger til ${fmtLabel(f)}` : `Fjerner ${fmtLabel(f)}`, async (r) => {
			const har = String(r.formats ?? '').split('|').filter(Boolean);
			if (gjor === 'format+') {
				if (har.includes(f)) return false;
				await api(`/api/library/${r.id}/editions`, { method: 'POST', body: JSON.stringify({ format: f }) });
			} else {
				if (!har.includes(f) || har.length < 2) return false; // eneste format: filmen slettes ikke her (bruk Slett)
				await api('/api/admin/library/remove', { method: 'POST', body: JSON.stringify({ id: r.id, format: f }) });
			}
		});
	}
	if (gjor === 'label') {
		const label = v('label');
		if (!label) return panel.querySelector('input')?.focus();
		const gjort = new Set(); // et box set står under flere filmer
		// Har filmen én utgave, får den labelen. Har den flere, får bare utgavene uten label den.
		return velgKjor(`Setter label «${label}»`, async (r) => {
			const { editions } = await api(`/api/library/${r.id}/editions`);
			const mål = editions.filter((ed) => (!ed.id || !gjort.has(ed.id)) && (editions.length === 1 || !ed.label) && ed.label !== label);
			if (!mål.length) return false;
			for (const ed of mål) {
				const id = await utgaveId(ed); // virtuell utgave (punkt 433) blir en rad først
				gjort.add(id);
				await api(`/api/library/editions/${id}`, { method: 'PUT', body: JSON.stringify({ ...ed, id, label }) });
			}
		});
	}
	if (gjor === 'slett') {
		const ids = [...velg.ids];
		await velgKjor('Sletter', (r) => api('/api/admin/library/remove', { method: 'POST', body: JSON.stringify({ id: r.id }) }));
		ids.forEach((id) => velg.ids.delete(id));
		velgTegn();
	}
});
