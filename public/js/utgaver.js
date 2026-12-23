// Flere utgaver av samme film (punkt 348, docs/flere-utgaver.md), box set og farge (punkt 354). Boksen «Utgaver» i filmvinduet: ett kort per fysisk
// utgave (format, label, utgavenavn, land, region, plater, strekkode, bilde og lyd, ekstramateriale) for hvert bibliotek
// som har filmen. Eieren av biblioteket kan legge til, endre og slette utgaver.

const ED_FORMATS = ['4K UHD', 'Blu-ray', 'DVD', 'Digital'];
let edAskBox = null; // «mt:id» for filmen som nettopp ble lagt til i biblioteket: spør om box set (punkt 356)
const edFmt = (f) => String(f ?? '').split('|').filter(Boolean).map((x) => (x === 'Digital' ? 'Fil' : x)).join(' + ');

// rows: radene fra /api/library?tmdb_id=…&all=1 (alle bibliotekene som har filmen)
async function renderEditions(rows) {
	const box = document.getElementById('editions');
	if (!box) return;
	if (!rows.length) return (box.innerHTML = ''), setFilmImages([]);
	const forFilm = box.dataset.for;
	let lists;
	try {
		lists = await Promise.all(rows.map((r) => api(`/api/library/${r.id}/editions`).then((d) => ({ row: r, editions: d.editions }))));
	} catch {
		return (box.innerHTML = ''); // tabellen finnes ikke ennå, eller ingen tilgang
	}
	if (box.dataset.for !== forFilm) return; // et annet filmvindu er åpnet i mellomtiden
	setFilmImages(lists); // bildestripen øverst i filmvinduet (public/js/filmvindu.js)
	const own = (r) => r.owner === myLibrary || isAdmin;
	const many = rows.length > 1 || rows[0].owner !== myLibrary;
	const n = lists.reduce((s, l) => s + l.editions.length, 0);
	// Spørsmålet etter «Legg til i mitt bibliotek» (punkt 356): er filmen del av et box set?
	const ask = edAskBox === forFilm ? lists.find((l) => l.row.owner === myLibrary && !l.editions.some((e) => e.films)) : null;
	edAskBox = null;
	// Lukket som standard (punkt 396, eieren 2026-12-17: «Utgave nedfellsbildet er veldig dominerende»): én lav linje med små
	// forsider av utgavene, antallet og format + label. Har utgavene samme forside (samme bildefil) eller ingen, vises én.
	const all = lists.flatMap((l) => l.editions);
	const fronts = [...new Set(all.map((e) => (e.images || []).find((i) => i.kind === 'front')?.url).filter(Boolean))];
	const thumbs = fronts.slice(0, 3).map((u) => `<img src="${esc(u)}" alt="" loading="lazy" class="h-10 w-7 shrink-0 rounded-sm object-cover">`).join('');
	// Samme label på alle (f.eks. Criterion): formatene først og labelen én gang
	const labels = [...new Set(all.map((e) => e.label || ''))];
	const oneLabel = labels.length === 1 && labels[0];
	const infos = [...new Set(all.map((e) => `${fmtIcons(e.format)}${e.label && !oneLabel ? ` <span>${esc(e.label)}</span>` : ''}`))];
	const info = infos.slice(0, 3).join('<span class="text-slate-500"> · </span>') + (infos.length > 3 ? ` <span class="text-slate-500">+${infos.length - 3}</span>` : '') + (oneLabel ? ` <span>${esc(oneLabel)}</span>` : '');
	box.innerHTML = `
		<details class="mt-4 rounded-lg bg-slate-900 border border-slate-700" ${ask || box.dataset.open === '1' ? 'open' : ''}>
			<summary class="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer select-none">
				${thumbs ? `<span class="flex shrink-0 gap-1">${thumbs}</span>` : `<span class="text-slate-400">${ik('disc-3')}</span>`}
				<span class="min-w-0"><span class="block font-semibold">${n} ${n === 1 ? 'utgave' : 'utgaver'}</span>${n ? `<span class="mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-slate-400">${info}</span>` : ''}</span>
				<span class="ml-auto text-slate-400">${ik('chevron-down')}</span>
			</summary>
			<div class="px-3 pb-3 space-y-3">
				${lists
					.map(
						({ row, editions }) => `
					${many ? `<div class="text-xs uppercase tracking-wide text-slate-400 mt-2">${esc(row.owner)}</div>` : ''}
					${ask && ask.row === row ? `<div data-ed-ask class="rounded-lg border border-slate-700 bg-slate-800 p-3 text-sm"><div class="font-semibold">Er filmen del av et box set?</div><div class="mt-2 flex flex-wrap gap-2"><button type="button" data-ed-box="${row.id}" class="min-h-[40px] rounded-full bg-emerald-600 px-3 font-semibold text-white">${ik('plus')} Ja, legg i box set</button><button type="button" data-ed-ask-no class="min-h-[40px] px-3 text-slate-400 underline">Nei</button></div></div>` : ''}
					${editions.map((e) => editionCard(e, own(row), row.id)).join('')}
					${own(row) ? `<div class="flex flex-wrap gap-2"><button type="button" data-ed-new="${row.id}" class="min-h-[40px] rounded-full border border-slate-700 px-3 text-sm text-slate-300 hover:text-white">${ik('plus')} Legg til utgave</button><button type="button" data-ed-box="${row.id}" class="min-h-[40px] rounded-full border border-slate-700 px-3 text-sm text-slate-300 hover:text-white">${ik('plus')} Legg i box set</button><button type="button" data-ed-label="${row.id}" class="min-h-[40px] rounded-full border border-slate-700 px-3 text-sm text-slate-300 hover:text-white">${ik('disc-3')} Fra label</button></div>` : ''}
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
		const film = ev.target.closest('[data-ed-film]');
		if (film) {
			const e = lists.flatMap((l) => l.editions).find((x) => x.id === Number(film.dataset.edOf));
			const f = e?.films?.[Number(film.dataset.edFilm)];
			if (f) openMovie({ id: f.tmdb_id, title: f.title, year: f.year, media_type: f.media_type, poster_path: f.poster_path });
			return;
		}
		if (neu) return showEditionForm(box, Number(neu.dataset.edNew), null, rows);
		const boxBtn = ev.target.closest('[data-ed-box]');
		if (boxBtn) {
			box.querySelector('[data-ed-ask]')?.remove();
			return showBoxPanel(box, Number(boxBtn.dataset.edBox), rows);
		}
		const labelBtn = ev.target.closest('[data-ed-label]');
		if (labelBtn) return showLabelPanel(box, Number(labelBtn.dataset.edLabel), rows);
		if (ev.target.closest('[data-ed-ask-no]')) return box.querySelector('[data-ed-ask]')?.remove();
		// «Hent fra lenke» på en utgave (punkt 382)
		if (shopLinkClick(ev, box, () => ((box.dataset.open = '1'), editionsChanged(rows)))) return;
		const up = ev.target.closest('[data-img-up]');
		if (up)
			return lastOppUtgaveBilde(Number(up.dataset.imgUp), up.dataset.kind, up, () => {
				box.dataset.open = '1';
				editionsChanged(rows);
			});
		// Trykk på et lite bilde: stort bilde med piler mellom bildene av utgaven (public/js/bildevisning.js)
		const view = ev.target.closest('[data-img-view]');
		if (view) {
			const fig = [...view.closest('[data-img-list]').querySelectorAll('[data-img-view]')];
			return visBilder(fig.map((f) => ({ src: f.dataset.imgView, label: f.dataset.label })), fig.indexOf(view));
		}
		const imgDel = ev.target.closest('[data-img-del]');
		if (imgDel) {
			if (imgDel.dataset.sure !== '1') return (imgDel.dataset.sure = '1'), (imgDel.textContent = 'Slett?');
			try {
				await api(imgDel.dataset.imgDel, { method: 'DELETE' });
				box.dataset.open = '1';
				editionsChanged(rows);
			} catch (err) {
				imgDel.textContent = err.message;
			}
			return;
		}
		const leave = ev.target.closest('[data-ed-leave]');
		if (leave) {
			if (leave.dataset.sure !== '1') return (leave.dataset.sure = '1'), (leave.textContent = 'Trykk igjen for å ta den ut');
			try {
				await api(`/api/library/editions/${leave.dataset.edLeave}/leave`, { method: 'POST', body: JSON.stringify({ library_id: Number(leave.dataset.lib) }) });
				box.dataset.open = '1';
				editionsChanged(rows);
			} catch (err) {
				leave.textContent = err.message;
			}
			return;
		}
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

// Ekstramateriale som liste (punkt 384): én ting per linje. Linjer i store bokstaver («BLU-RAY DISC») blir
// overskrifter, linjer med innrykk blir underpunkter, og lange punkter viser starten med en «mer»-knapp.
function extrasList(text) {
	const lines = String(text || '').split('\n').filter((l) => l.trim());
	if (!lines.length) return '';
	const item = (raw) => {
		const t = raw.trim().replace(/^[*•]\s*|^-\s+/, '');
		if (t.length <= 110) return esc(t);
		const cut = t.indexOf(' - ');
		const name = cut > 0 && cut < 80 ? t.slice(0, cut) : '';
		const rest = name ? t.slice(cut + 3) : t;
		const short = rest.slice(0, name ? 70 : 100).replace(/\s+\S*$/, '');
		return `<details class="group"><summary class="cursor-pointer list-none">${name ? `<span class="text-slate-200">${esc(name)}</span> – ` : ''}<span class="group-open:hidden">${esc(short)} … <span class="text-sky-300 underline">mer</span></span></summary><span>${esc(rest)}</span></details>`;
	};
	return `<ul class="mt-1 space-y-1 text-sm text-slate-300" style="list-style:disc;padding-left:1.25rem">${lines
		.map((l) => {
			if (/^[A-Z0-9][A-Z0-9 +\-\/&]*$/.test(l.trim()) && /[A-Z]{3}/.test(l) && l.trim().length <= 40)
				return `<li class="list-none -ml-5 mt-2 text-xs font-semibold uppercase tracking-wide text-slate-400">${esc(l.trim())}</li>`;
			return `<li${/^\s{2,}/.test(l) ? ' class="ml-4"' : ''}>${item(l)}</li>`;
		})
		.join('')}</ul>`;
}

// Merknaden (punkt 387): «Kilde: <lenke>»-linjer (og rene lenker) legges i en egen nedtrekksmeny «Kilde»
function noteHtml(note, cls = 'mt-1') {
	const src = [];
	const text = [];
	for (const l of String(note || '').split('\n')) {
		const m = /^\s*(?:kilde:\s*)?(https:\/\/\S+)\s*$/i.exec(l);
		if (m) src.push(m[1]);
		else if (l.trim()) text.push(l);
	}
	const host = (u) => {
		try {
			return new URL(u).hostname.replace(/^www\./, '');
		} catch {
			return u;
		}
	};
	return `${text.length ? `<p class="text-sm text-slate-400 ${cls}" style="white-space:pre-line">${esc(text.join('\n'))}</p>` : ''}${
		src.length
			? `<details class="${cls}"><summary class="text-sm text-amber-300 cursor-pointer">Kilde${src.length > 1 ? ` (${src.length})` : ''}</summary><ul class="mt-1 space-y-1 text-sm">${src
					.map((u) => `<li><a href="${esc(u)}" target="_blank" rel="noopener" class="text-sky-300 underline break-all">${esc(host(u))}</a></li>`)
					.join('')}</ul></details>`
			: ''
	}`;
}

function editionCard(e, canEdit, libId) {
	const line = [e.label, e.edition].filter(Boolean).map(esc).join(' · ');
	const meta = [e.country, e.region ? `Region ${e.region}` : '', e.discs ? `${e.discs} ${e.discs === 1 ? 'plate' : 'plater'}` : '', e.color, e.years, e.cert ? `Aldersgrense ${e.cert}` : '', e.released, e.catalog, e.barcode ? `EAN ${e.barcode}` : '', e.limited]
		.filter(Boolean)
		.map(esc)
		.join(' · ');
	const block = (title, text) =>
		text ? `<details class="mt-1"><summary class="text-sm text-amber-300 cursor-pointer">${title}</summary><p class="text-sm text-slate-300 mt-1" style="white-space:pre-line">${esc(text)}</p></details>` : '';
	return `
		<div class="rounded-lg border border-slate-700 p-3">
			<div class="flex items-start justify-between gap-3">
				<div class="min-w-0">
					<div class="font-semibold flex flex-wrap items-center gap-1" title="${esc(edFmt(e.format))}">${fmtIcons(e.format)}</div>
					${line ? `<div class="text-sm text-slate-300">${line}</div>` : ''}
					${meta ? `<div class="text-xs text-slate-400">${meta}</div>` : ''}
				</div>
				${canEdit ? `<button type="button" data-ed-edit="${e.id}" class="-my-2 px-2 py-2 text-slate-400 hover:text-amber-300" aria-label="Rediger utgaven">${ik('pencil')}</button>` : ''}
			</div>
			${
				e.films
					? `<div class="mt-2 text-sm"><div class="flex flex-wrap items-center justify-between gap-2"><span class="text-slate-400">Box set · ${e.films.length} ${e.films.length === 1 ? 'film' : 'filmer'}</span><button type="button" data-open-boxset="${e.id}" class="min-h-[40px] rounded-full border border-slate-700 px-3 text-sm text-sky-300 hover:text-white">Åpne box set</button></div><ol class="mt-1 space-y-1">${e.films
							.map(
								(f, i) =>
									`<li class="flex gap-2"><span class="text-slate-400">${i + 1}</span>${f.tmdb_id ? `<button type="button" data-ed-film="${i}" data-ed-of="${e.id}" class="text-left text-amber-300 hover:underline">${esc(f.title)}</button>` : `<span>${esc(f.title)}</span>`}<span class="ml-auto text-slate-400">${esc(f.year || '')}</span></li>`,
							)
							.join('')}</ol></div>`
					: ''
			}
			${canEdit && e.films && e.library_id !== libId ? `<button type="button" data-ed-leave="${e.id}" data-lib="${libId}" class="mt-1 min-h-[40px] text-sm text-red-300 underline">Ta filmen ut av box set</button>` : ''}
			${editionImages(e, canEdit)}
			${block('Omtale', e.description)}
			${block('Bilde og lyd', e.specs)}
			${e.extras ? `<details class="mt-1"><summary class="text-sm text-amber-300 cursor-pointer">Ekstramateriale</summary>${extrasList(e.extras)}</details>` : ''}
			${noteHtml(e.note)}
		</div>`;
}

function showEditionForm(box, libId, e, rows) {
	const slot = box.querySelector(`[data-ed-form-for="${libId}"]`) || box.querySelector('[data-ed-form-for]');
	const owner = (rows.find((r) => r.id === libId) || rows.find((r) => r.owner === myLibrary) || rows[0]).owner;
	let films = (e?.films || []).filter((f) => f.library_id !== e.library_id).map((f) => ({ id: f.library_id, title: f.title, year: f.year }));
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
				${input('years', 'År / periode', 'placeholder="1958–1964"')}
				${input('cert', 'Aldersgrense', 'placeholder="18"')}
				${input('catalog', 'Katalognummer', 'placeholder="RAD212UHDLE, CC1072"')}
				${input('limited', 'Opplag', 'placeholder="Limited Edition of 5000 copies"')}
			</div>
			<label class="block text-sm text-slate-400">Farge<select data-ed="color" class="mt-1 w-full rounded-lg bg-slate-900 border border-slate-700 px-3 min-h-[40px] text-slate-100">${['', 'Farge', 'Svart-hvitt', 'Farge og svart-hvitt'].map((c) => `<option value="${c}" ${(e?.color || '') === c ? 'selected' : ''}>${c || 'Ikke valgt'}</option>`).join('')}</select></label>
			${input('barcode', 'Strekkode (EAN/UPC)', 'inputmode="numeric"')}
			<div class="text-sm text-slate-400">Box set: andre filmer i samme utgave
				<div data-ed-films class="mt-1 space-y-1"></div>
				<input data-ed-film-q placeholder="Søk i biblioteket for å legge til en film" class="mt-1 w-full rounded-lg bg-slate-900 border border-slate-700 px-3 min-h-[40px] text-slate-100">
				<div data-ed-film-hits class="mt-1 space-y-1"></div>
			</div>
			${area('description', 'Omtale', 'Teksten fra utgiveren om utgaven')}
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
	const drawFilms = () =>
		(slot.querySelector('[data-ed-films]').innerHTML = films
			.map(
				(f, i) =>
					`<div class="flex items-center gap-2 text-slate-100"><span class="text-slate-400">${i + 2}</span><span class="min-w-0 truncate">${esc(f.title)} ${f.year ? `(${esc(f.year)})` : ''}</span><button type="button" data-ed-film-rm="${f.id}" class="ml-auto px-2 min-h-[40px] text-slate-400 hover:text-white" aria-label="Ta ut av box set">${ik('x')}</button></div>`,
			)
			.join(''));
	drawFilms();
	let filmTimer;
	const hits = slot.querySelector('[data-ed-film-hits]');
	slot.querySelector('[data-ed-film-q]').addEventListener('input', (ev) => {
		clearTimeout(filmTimer);
		const q = ev.target.value.trim();
		if (q.length < 2) return (hits.innerHTML = '');
		filmTimer = setTimeout(async () => {
			try {
				const { results } = await api(`/api/library?owner=${encodeURIComponent(owner)}&q=${encodeURIComponent(q)}&limit=8&count=0`);
				hits.innerHTML = results
					.filter((r) => r.id !== libId && !films.some((f) => f.id === r.id))
					.map((r) => `<button type="button" data-ed-film-add="${r.id}" data-t="${esc(r.title)}" data-y="${esc(r.year || '')}" class="block w-full text-left rounded-lg border border-slate-700 px-3 min-h-[40px] text-slate-100">${ik('plus')} ${esc(r.title)} ${r.year ? `(${esc(r.year)})` : ''}</button>`)
					.join('');
			} catch {}
		}, 250);
	});
	slot.onclick = (ev) => {
		const add = ev.target.closest('[data-ed-film-add]');
		const rm = ev.target.closest('[data-ed-film-rm]');
		if (add) {
			films.push({ id: Number(add.dataset.edFilmAdd), title: add.dataset.t, year: add.dataset.y });
			add.remove();
			drawFilms();
		}
		if (rm) {
			films = films.filter((f) => f.id !== Number(rm.dataset.edFilmRm));
			drawFilms();
		}
	};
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
			const r = await api(e ? `/api/library/editions/${e.id}` : `/api/library/${libId}/editions`, { method: e ? 'PUT' : 'POST', body: JSON.stringify(body) });
			const eid = e ? e.id : r.id;
			const before = (e?.films || []).filter((f) => f.library_id !== e.library_id).map((f) => f.library_id).join(',');
			if (eid && films.map((f) => f.id).join(',') !== before)
				await api(`/api/library/editions/${eid}/films`, { method: 'PUT', body: JSON.stringify({ library_ids: films.map((f) => f.id) }) });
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

// «Legg i box set» (punkt 356): velg et box set i biblioteket, eller lag et nytt med navn, label, format og strekkode
async function showBoxPanel(box, libId, rows) {
	const slot = box.querySelector(`[data-ed-form-for="${libId}"]`);
	if (!slot) return;
	const owner = (rows.find((r) => r.id === libId) || rows[0]).owner;
	slot.innerHTML = '<p class="text-sm text-slate-400">Henter box set…</p>';
	let boxsets = [];
	try {
		boxsets = (await api(`/api/library/boxsets?owner=${encodeURIComponent(owner)}`)).boxsets.filter((b) => !b.films?.some((f) => f.library_id === libId));
	} catch {}
	const valgt = new Set(['Blu-ray']);
	const fmtBtn = (f) =>
		`<button type="button" data-bx-fmt="${esc(f)}" aria-pressed="${valgt.has(f)}" class="rounded-full px-3 min-h-[40px] text-sm ${valgt.has(f) ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-800 border border-slate-700 text-slate-300'}">${f === 'Digital' ? 'Fil (digital)' : esc(f)}</button>`;
	const field = (k, label, extra = '') =>
		`<label class="block text-sm text-slate-400">${label}<input data-bx="${k}" ${extra} class="mt-1 w-full rounded-lg bg-slate-900 border border-slate-700 px-3 min-h-[40px] text-slate-100"></label>`;
	slot.innerHTML = `
		<div class="rounded-lg border border-slate-700 bg-slate-800 p-3 space-y-3">
			<div class="font-semibold text-sm">Legg i box set</div>
			${
				boxsets.length
					? `<div class="space-y-2"><div class="text-sm text-slate-400">Velg et box set du har:</div>${boxsets
							.map(
								(b) =>
									`<button type="button" data-bx-join="${b.id}" class="block w-full text-left rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 min-h-[40px]"><span class="font-semibold">${esc(b.edition || 'Box set uten navn')}</span><span class="block text-xs text-slate-400">${[b.label, edFmt(b.format), `${b.films?.length || 1} ${(b.films?.length || 1) === 1 ? 'film' : 'filmer'}`].filter(Boolean).map(esc).join(' · ')}</span></button>`,
							)
							.join('')}</div>`
					: '<p class="text-sm text-slate-400">Du har ingen box set ennå. Lag et nytt under.</p>'
			}
			<div class="space-y-2">
				<div class="text-sm text-slate-400">${boxsets.length ? 'Eller lag et nytt box set:' : 'Nytt box set:'}</div>
				${field('edition', 'Navn på box set', 'placeholder="Radical Japan 2"')}
				${field('label', 'Label / utgiver', 'placeholder="Radiance"')}
				<div class="flex flex-wrap gap-2">${ED_FORMATS.map(fmtBtn).join('')}</div>
				<div class="grid grid-cols-2 gap-2">
					${field('discs', 'Antall plater', 'inputmode="numeric"')}
					${field('barcode', 'Strekkode', 'inputmode="numeric"')}
				</div>
				<div class="flex flex-wrap items-center gap-4">
					<button type="button" data-bx-new class="rounded-lg bg-emerald-600 font-semibold px-4 min-h-[40px]">Lag box set</button>
					<button type="button" data-bx-cancel class="text-slate-400 underline min-h-[40px]">Avbryt</button>
				</div>
			</div>
			<p data-bx-error class="text-red-400 text-sm hidden"></p>
		</div>`;
	const fail = (m) => {
		const el = slot.querySelector('[data-bx-error]');
		el.textContent = m;
		el.classList.remove('hidden');
	};
	slot.onclick = async (ev) => {
		ev.stopPropagation();
		const fb = ev.target.closest('[data-bx-fmt]');
		if (fb) {
			const f = fb.dataset.bxFmt;
			valgt.has(f) ? valgt.delete(f) : valgt.add(f);
			fb.outerHTML = fmtBtn(f);
			return;
		}
		if (ev.target.closest('[data-bx-cancel]')) return (slot.innerHTML = '');
		const join = ev.target.closest('[data-bx-join]');
		try {
			if (join) await api(`/api/library/editions/${join.dataset.bxJoin}/join`, { method: 'POST', body: JSON.stringify({ library_id: libId }) });
			else if (ev.target.closest('[data-bx-new]')) {
				if (!valgt.size) return fail('Velg minst ett format.');
				const body = { format: [...valgt].join('|') };
				slot.querySelectorAll('[data-bx]').forEach((el) => (body[el.dataset.bx] = el.value));
				if (!String(body.edition).trim()) return fail('Skriv navnet på box set.');
				await api(`/api/library/${libId}/boxset`, { method: 'POST', body: JSON.stringify(body) });
			} else return;
			box.dataset.open = '1';
			editionsChanged(rows);
		} catch (err) {
			fail(err.message);
		}
	};
	slot.querySelector('input')?.focus();
}

// «Fra label» (punkt 423): utgivelsene av filmen hos Criterion (fra Wikipedia) og labelenes nettbutikker. Trykk på
// formatet du har, så blir det en utgave med label, katalognummer og kilde; fra butikkene hentes også tekst og bilder.
async function showLabelPanel(box, libId, rows) {
	const slot = box.querySelector(`[data-ed-form-for="${libId}"]`);
	if (!slot) return;
	slot.innerHTML = '<p class="text-sm text-slate-400">Ser etter utgivelser…</p>';
	let d;
	try {
		d = await api(`/api/library/${libId}/label-releases`);
	} catch (err) {
		slot.innerHTML = `<p class="text-sm text-red-400">${esc(err.message)}</p>`;
		return;
	}
	const fmts = ['4K UHD', 'Blu-ray', 'DVD'];
	const line = (r) => {
		const info = [r.catalog, r.box ? `i ${r.box}` : '', r.year, r.director].filter(Boolean).map((x) => esc(String(x))).join(' · ');
		const btns = r.have
			? `<span class="text-xs text-slate-400">${ik('check')} Ligger under filmen</span>`
			: (r.format ? [r.format] : fmts).map((f) => `<button type="button" data-lr="${r.id}" data-lr-fmt="${esc(f)}" class="min-h-[40px] rounded-full border border-slate-700 px-3 text-sm text-slate-200 hover:text-white">${ik('plus')} ${esc(f)}</button>`).join('');
		return `<div class="rounded-lg border border-slate-700 bg-slate-900 p-2 flex gap-3">
			${r.image ? `<img src="${esc(r.image)}" alt="" loading="lazy" class="h-16 w-12 shrink-0 rounded-sm object-cover">` : ''}
			<div class="min-w-0 flex-1"><div class="text-sm font-semibold">${esc(r.label)}</div>
				<div class="text-xs text-slate-400">${esc(r.title)}${info ? ` · ${info}` : ''}</div>
				${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener" class="text-xs text-slate-400 underline">Se hos labelen</a>` : ''}
				<div class="mt-2 flex flex-wrap items-center gap-2">${btns}</div></div></div>`;
	};
	const tom = d.catalog_size
		? '<p class="text-sm text-slate-400">Fant ingen utgivelser av filmen i katalogen. Har du en butikklenke, bruk «Hent fra lenke» på en utgave eller «Importer ▾ → Utgave fra butikklenke».</p>'
		: '<p class="text-sm text-slate-400">Labelkatalogen er ikke hentet ennå. Den fylles i nattjobben, eller av admin med «Hent labelkatalogen».</p>';
	slot.innerHTML = `
		<div class="rounded-lg border border-slate-700 bg-slate-800 p-3 space-y-2">
			<div class="flex items-center"><div class="font-semibold text-sm">Utgivelser fra labels</div><button type="button" data-lr-close class="ml-auto text-slate-400 underline min-h-[40px]">Lukk</button></div>
			${d.releases.length ? `<p class="text-xs text-slate-400">Trykk på formatet du har.</p>${d.releases.map(line).join('')}` : tom}
			<p data-lr-msg class="text-sm hidden"></p>
			<p class="text-[11px] text-slate-500">Criterion-listen er fra Wikipedia (CC BY-SA), de andre fra labelenes egne nettbutikker.</p>
		</div>`;
	slot.onclick = async (ev) => {
		ev.stopPropagation();
		if (ev.target.closest('[data-lr-close]')) return (slot.innerHTML = '');
		const b = ev.target.closest('[data-lr]');
		if (!b) return;
		const msg = slot.querySelector('[data-lr-msg]');
		b.disabled = true;
		msg.className = 'text-sm text-slate-400';
		msg.textContent = 'Legger inn utgaven…';
		try {
			const r = await api(`/api/library/${libId}/label-releases/${b.dataset.lr}`, { method: 'POST', body: JSON.stringify({ format: b.dataset.lrFmt }) });
			box.dataset.open = '1';
			if (r.errors?.length) {
				msg.className = 'text-sm text-amber-300';
				msg.textContent = `Utgaven er lagt inn, men tekst eller bilder kunne ikke hentes (${r.errors[0]}).`;
				return setTimeout(() => editionsChanged(rows), 2500);
			}
			editionsChanged(rows);
		} catch (err) {
			b.disabled = false;
			msg.className = 'text-sm text-red-400';
			msg.textContent = err.message;
		}
	};
}

// Bilder av utgaven (punkt 358): forside, bakside og andre. Trykk på et bilde for å se det stort.
const IMG_LABEL = { front: 'Forside', back: 'Bakside', other: 'Annet' };
// «Hent fra lenke» på en utgave (punkt 382, eieren 2026-12-15: «mulighet å gjøre det fra Filmbildet på utgave også»):
// knappen viser et felt for butikklenken; tomme felt og bilder hentes (POST /api/library/editions/:eid/shop). Brukes i
// Utgaver i filmvinduet og i box set-vinduet. Gir true når klikket var for denne funksjonen.
function shopLinkClick(ev, root, done) {
	const shopBtn = ev.target.closest('[data-shop-link]');
	if (shopBtn) {
		const slot = root.querySelector(`[data-shop-slot="${shopBtn.dataset.shopLink}"]`);
		slot.innerHTML = `<div class="mt-2 flex gap-2"><input type="url" data-shop-url placeholder="https://… (produktsiden i butikken)" class="flex-1 min-w-0 rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-base" /><button type="button" data-shop-go="${shopBtn.dataset.shopLink}" class="rounded-lg bg-amber-400 text-slate-900 font-semibold px-4 min-h-[44px]">Hent</button></div><p data-shop-msg class="mt-1 text-sm text-slate-400">Tomme felt fylles inn. Bilder hentes hvis utgaven ikke har noen.</p>`;
		slot.querySelector('[data-shop-url]').focus();
		return true;
	}
	const shopGo = ev.target.closest('[data-shop-go]');
	if (!shopGo) return false;
	const slot = shopGo.closest('[data-shop-slot]');
	const url = slot.querySelector('[data-shop-url]').value.trim();
	if (!url) return true;
	const msg = slot.querySelector('[data-shop-msg]');
	shopGo.disabled = true;
	msg.textContent = 'Henter …';
	api(`/api/library/editions/${shopGo.dataset.shopGo}/shop`, { method: 'POST', body: JSON.stringify({ url }) })
		.then((r) => {
			msg.textContent = `Hentet fra «${r.title}»: ${r.fields} felt fylt inn, ${r.images} bilder${r.had_images ? ' (bare bildetyper utgaven manglet)' : ''}${r.errors.length ? `. ${r.errors.join('; ')}` : ''}.`;
			setTimeout(done, 1800);
		})
		.catch((err) => {
			msg.textContent = err.message;
			shopGo.disabled = false;
		});
	return true;
}

function editionImages(e, canEdit) {
	const imgs = e.images || [];
	if (!imgs.length && !canEdit) return '';
	const has = (k) => imgs.some((i) => i.kind === k);
	const upBtn = (kind, label) =>
		`<button type="button" data-img-up="${e.id}" data-kind="${kind}" class="min-h-[40px] rounded-full border border-slate-700 px-3 text-sm text-slate-300 hover:text-white">${ik('camera')} ${label}</button>`;
	return `
		<div class="mt-2">
			${
				imgs.length
					? `<div data-img-list class="flex gap-2 overflow-x-auto pb-1">${imgs
							.map(
								(i) => `<figure class="shrink-0 text-center">
								<button type="button" data-img-view="${esc(i.url)}" data-label="${IMG_LABEL[i.kind]}" class="block cursor-zoom-in" aria-label="${IMG_LABEL[i.kind]}: vis stort"><img src="${esc(i.url)}" alt="${IMG_LABEL[i.kind]}" loading="lazy" class="rounded border border-slate-700" style="height:7rem;width:auto"></button>
								<figcaption class="text-xs text-slate-400">${IMG_LABEL[i.kind]}${canEdit ? ` <button type="button" data-img-del="${esc(i.url)}" class="px-1 text-slate-400 hover:text-white" aria-label="Slett bildet">${ik('x')}</button>` : ''}</figcaption>
							</figure>`,
							)
							.join('')}</div>`
					: ''
			}
			${canEdit ? `<div class="mt-1 flex flex-wrap gap-2">${upBtn('front', has('front') ? 'Ny forside' : 'Forside')}${upBtn('back', has('back') ? 'Ny bakside' : 'Bakside')}${upBtn('other', 'Annet bilde')}<button type="button" data-shop-link="${e.id}" class="min-h-[40px] rounded-full border border-slate-700 px-3 text-sm text-slate-300 hover:text-white">${ik('download')} Hent fra lenke</button></div><div data-shop-slot="${e.id}"></div>` : ''}
		</div>`;
}

// Last opp et bilde av en utgave (forside, bakside eller annet) fra kameraet eller bildebiblioteket. btn viser fremdrift og feil.
// Brukes i Utgaver og fra «Bilde» under plakaten i filmvinduet.
function lastOppUtgaveBilde(eid, kind, btn, done) {
	const inp = document.createElement('input');
	inp.type = 'file';
	inp.accept = 'image/*';
	inp.onchange = async () => {
		const file = inp.files?.[0];
		if (!file) return;
		const was = btn.innerHTML;
		btn.textContent = 'Laster opp…';
		try {
			const blob = await shrinkForEdition(file);
			const res = await fetch(`/api/library/editions/${eid}/images?kind=${kind}`, { method: 'POST', headers: { 'content-type': blob.type }, body: blob });
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(data.error || 'Noe gikk galt');
			btn.innerHTML = was;
			done();
		} catch (err) {
			btn.textContent = err.message;
		}
	};
	inp.click();
}

// Gjør bildet mindre i nettleseren (maks 1600 px på den lengste siden, JPEG) før opplasting
function shrinkForEdition(file) {
	return new Promise((resolve, reject) => {
		const url = URL.createObjectURL(file);
		const img = new Image();
		img.onload = () => {
			const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
			const cv = document.createElement('canvas');
			cv.width = Math.round(img.naturalWidth * scale);
			cv.height = Math.round(img.naturalHeight * scale);
			cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
			URL.revokeObjectURL(url);
			cv.toBlob((b) => (b ? resolve(b) : reject(new Error('Kunne ikke lese bildet'))), 'image/jpeg', 0.85);
		};
		img.onerror = () => {
			URL.revokeObjectURL(url);
			reject(new Error('Kunne ikke lese bildet'));
		};
		img.src = url;
	});
}
