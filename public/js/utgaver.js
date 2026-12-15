// Flere utgaver av samme film (punkt 351, docs/flere-utgaver.md). Boksen «Utgaver» i filmvinduet: ett kort per fysisk
// utgave (format, label, utgavenavn, land, region, plater, strekkode, bilde og lyd, ekstramateriale) for hvert bibliotek
// som har filmen. Eieren av biblioteket kan legge til, endre og slette utgaver.

const ED_FORMATS = ['4K UHD', 'Blu-ray', 'DVD', 'Digital'];
const edFmt = (f) => String(f ?? '').split('|').filter(Boolean).map((x) => (x === 'Digital' ? 'Fil' : x)).join(' + ');

// rows: radene fra /api/library?tmdb_id=…&all=1 (alle bibliotekene som har filmen)
async function renderEditions(rows) {
	const box = document.getElementById('editions');
	if (!box) return;
	if (!rows.length) return (box.innerHTML = '');
	const forFilm = box.dataset.for;
	let lists;
	try {
		lists = await Promise.all(rows.map((r) => api(`/api/library/${r.id}/editions`).then((d) => ({ row: r, editions: d.editions }))));
	} catch {
		return (box.innerHTML = ''); // tabellen finnes ikke ennå, eller ingen tilgang
	}
	if (box.dataset.for !== forFilm) return; // et annet filmvindu er åpnet i mellomtiden
	const own = (r) => r.owner === myLibrary || isAdmin;
	const many = rows.length > 1 || rows[0].owner !== myLibrary;
	const n = lists.reduce((s, l) => s + l.editions.length, 0);
	box.innerHTML = `
		<details class="mt-4 rounded-lg bg-slate-900 border border-slate-700" ${n > 1 || box.dataset.open === '1' ? 'open' : ''}>
			<summary class="flex items-center justify-between gap-3 px-3 py-2 text-sm cursor-pointer select-none">
				<span class="font-semibold">${ik('disc-3')} Utgaver · ${n}</span><span class="text-slate-400">${ik('chevron-down')}</span>
			</summary>
			<div class="px-3 pb-3 space-y-3">
				${lists
					.map(
						({ row, editions }) => `
					${many ? `<div class="text-xs uppercase tracking-wide text-slate-400 mt-2">${esc(row.owner)}</div>` : ''}
					${editions.map((e) => editionCard(e, own(row))).join('')}
					${own(row) ? `<button type="button" data-ed-new="${row.id}" class="min-h-[40px] rounded-full border border-slate-700 px-3 text-sm text-slate-300 hover:text-white">${ik('plus')} Legg til utgave</button>` : ''}
					<div data-ed-form-for="${row.id}"></div>`,
					)
					.join('')}
			</div>
		</details>`;
	box.querySelector('details').addEventListener('toggle', (ev) => (box.dataset.open = ev.target.open ? '1' : ''));
	box.onclick = async (ev) => {
		const neu = ev.target.closest('[data-ed-new]');
		const edit = ev.target.closest('[data-ed-edit]');
		const del = ev.target.closest('[data-ed-del]');
		if (neu) return showEditionForm(box, Number(neu.dataset.edNew), null, rows);
		if (edit) {
			const e = lists.flatMap((l) => l.editions).find((x) => x.id === Number(edit.dataset.edEdit));
			return e && showEditionForm(box, e.library_id, e, rows);
		}
		if (del) {
			if (del.dataset.sure !== '1') {
				del.dataset.sure = '1';
				del.textContent = 'Trykk igjen for å slette';
				return;
			}
			try {
				await api(`/api/library/editions/${del.dataset.edDel}`, { method: 'DELETE' });
				box.dataset.open = '1';
				editionsChanged(rows);
			} catch (err) {
				del.textContent = err.message;
			}
		}
	};
}

function editionCard(e, canEdit) {
	const line = [e.label, e.edition].filter(Boolean).map(esc).join(' · ');
	const meta = [e.country, e.region ? `Region ${e.region}` : '', e.discs ? `${e.discs} ${e.discs === 1 ? 'plate' : 'plater'}` : '', e.released, e.barcode ? `EAN ${e.barcode}` : '']
		.filter(Boolean)
		.map(esc)
		.join(' · ');
	const block = (title, text) =>
		text ? `<details class="mt-1"><summary class="text-sm text-amber-300 cursor-pointer">${title}</summary><p class="text-sm text-slate-300 mt-1" style="white-space:pre-line">${esc(text)}</p></details>` : '';
	return `
		<div class="rounded-lg border border-slate-700 p-3">
			<div class="flex items-start justify-between gap-3">
				<div class="min-w-0">
					<div class="font-semibold">${esc(edFmt(e.format))}</div>
					${line ? `<div class="text-sm text-slate-300">${line}</div>` : ''}
					${meta ? `<div class="text-xs text-slate-400">${meta}</div>` : ''}
				</div>
				${canEdit ? `<button type="button" data-ed-edit="${e.id}" class="-my-2 px-2 py-2 text-slate-400 hover:text-amber-300" aria-label="Rediger utgaven">${ik('pencil')}</button>` : ''}
			</div>
			${block('Bilde og lyd', e.specs)}
			${block('Ekstramateriale', e.extras)}
			${e.note ? `<p class="text-sm text-slate-400 mt-1">${esc(e.note)}</p>` : ''}
		</div>`;
}

function showEditionForm(box, libId, e, rows) {
	const slot = box.querySelector(`[data-ed-form-for="${libId}"]`);
	if (!slot) return;
	const valgt = new Set(String(e?.format ?? '').split('|').filter(Boolean));
	const v = (k) => esc(e?.[k] ?? '');
	const input = (k, label, extra = '') =>
		`<label class="block text-sm text-slate-400">${label}<input data-ed="${k}" value="${v(k)}" ${extra} class="mt-1 w-full rounded-lg bg-slate-900 border border-slate-700 px-3 min-h-[40px] text-slate-100"></label>`;
	const area = (k, label, ph) =>
		`<label class="block text-sm text-slate-400">${label}<textarea data-ed="${k}" rows="3" placeholder="${ph}" class="mt-1 w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-slate-100">${v(k)}</textarea></label>`;
	slot.innerHTML = `
		<div class="rounded-lg border border-slate-700 bg-slate-800 p-3 space-y-2">
			<div class="font-semibold text-sm">${e ? 'Rediger utgave' : 'Ny utgave'}</div>
			<div class="flex flex-wrap gap-2">${ED_FORMATS.map(
				(f) => `<button type="button" data-ed-fmt="${esc(f)}" aria-pressed="${valgt.has(f)}" class="rounded-full px-3 min-h-[40px] text-sm ${valgt.has(f) ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-800 border border-slate-700 text-slate-300'}">${f === 'Digital' ? 'Fil (digital)' : esc(f)}</button>`,
			).join('')}</div>
			${input('label', 'Label / utgiver', 'placeholder="Criterion, StudioCanal, Arrow …"')}
			${input('edition', 'Utgave', 'placeholder="Criterion Collection #1072, Steelbook …"')}
			<div class="grid grid-cols-2 gap-2">
				${input('country', 'Land', 'placeholder="USA, UK, Norge"')}
				${input('region', 'Region', 'placeholder="A, B, Regionfri"')}
				${input('discs', 'Antall plater', 'inputmode="numeric"')}
				${input('released', 'Utgitt', 'placeholder="2021 eller 2021-10-26"')}
			</div>
			${input('barcode', 'Strekkode (EAN/UPC)', 'inputmode="numeric"')}
			${area('specs', 'Bilde og lyd', 'Dolby Vision, HDR10, DTS-HD MA 5.1, norsk tekst …')}
			${area('extras', 'Ekstramateriale', 'Én ting per linje')}
			${input('note', 'Merknad')}
			<div class="flex flex-wrap items-center gap-4">
				<button type="button" data-ed-save class="rounded-lg bg-emerald-600 font-semibold px-4 min-h-[40px]">Lagre</button>
				<button type="button" data-ed-cancel class="text-slate-400 underline min-h-[40px]">Avbryt</button>
				${e ? `<button type="button" data-ed-del="${e.id}" class="ml-auto text-sm text-red-300 underline min-h-[40px]">${ik('trash-2')} Slett utgaven</button>` : ''}
			</div>
			<p data-ed-error class="text-red-400 text-sm hidden"></p>
		</div>`;
	slot.querySelectorAll('[data-ed-fmt]').forEach((b) =>
		b.addEventListener('click', () => {
			const f = b.dataset.edFmt;
			valgt.has(f) ? valgt.delete(f) : valgt.add(f);
			const on = valgt.has(f);
			b.setAttribute('aria-pressed', on);
			b.className = `rounded-full px-3 min-h-[40px] text-sm ${on ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-800 border border-slate-700 text-slate-300'}`;
		}),
	);
	slot.querySelector('[data-ed-cancel]').addEventListener('click', (ev) => (ev.stopPropagation(), (slot.innerHTML = '')));
	slot.querySelector('[data-ed-save]').addEventListener('click', async (ev) => {
		ev.stopPropagation();
		const err = slot.querySelector('[data-ed-error]');
		if (!valgt.size) return (err.textContent = 'Velg minst ett format.'), err.classList.remove('hidden');
		const body = { format: [...valgt].join('|') };
		slot.querySelectorAll('[data-ed]').forEach((el) => (body[el.dataset.ed] = el.value));
		try {
			await api(e ? `/api/library/editions/${e.id}` : `/api/library/${libId}/editions`, { method: e ? 'PUT' : 'POST', body: JSON.stringify(body) });
			box.dataset.open = '1';
			editionsChanged(rows);
		} catch (x) {
			err.textContent = x.message;
			err.classList.remove('hidden');
		}
	});
	slot.querySelector('input')?.focus();
}

// Etter endring: formatene i biblioteket kan ha endret seg, så merket og Bibliotek tegnes på nytt
function editionsChanged() {
	if (typeof currentModalMovie !== 'undefined' && currentModalMovie) {
		const mt = currentModalMovie.media_type === 'tv' ? 'tv' : 'movie';
		refreshLibBadge(currentModalMovie, mt);
	}
	if (!$('#tab-library').classList.contains('hidden')) loadLibrary(true);
}
