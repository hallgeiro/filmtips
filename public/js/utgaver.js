// Flere utgaver av samme film (punkt 348, docs/flere-utgaver.md), box set og farge (punkt 354). Boksen «Utgaver» i filmvinduet: ett kort per fysisk
// utgave (format, label, utgavenavn, land, region, plater, strekkode, bilde og lyd, ekstramateriale) for hvert bibliotek
// som har filmen. Eieren av biblioteket kan legge til, endre og slette utgaver.
// Forenklet i punkt 433 (eieren 2026-12-25, «forenkle og effektivisere utgaver og box set»): én knapp «＋ Legg til utgave»
// med valgene Fra label, Fra butikklenke, Skriv selv og Box set du har; ett felles skjema (utgaveSkjema) for utgaver og box
// set, med de vanligste feltene øverst og resten under «Flere detaljer»; butikklenken er et felt i skjemaet.

const ED_FORMATS = ['4K UHD', 'Blu-ray', 'DVD', 'Digital'];
const edFmt = (f) => String(f ?? '').split('|').filter(Boolean).map((x) => (x === 'Digital' ? 'Fil' : x)).join(' + ');

// rows: radene fra /api/library?tmdb_id=…&all=1 (alle bibliotekene som har filmen)
// Utgave foreslått fra en referanseliste (punkt 595): { id, media_type, label, format, edition }. Settes av knappen
// «Legg utgaven i mitt bibliotek» i Lister og brukes én gang, når filmvinduet for den filmen viser utgavene.
let utgaveForslag = null;
const forslagFor = (key) => (utgaveForslag && `${utgaveForslag.media_type}:${utgaveForslag.id}` === key ? utgaveForslag : null);

async function renderEditions(rows) {
	const box = document.getElementById('editions');
	if (!box) return;
	if (!rows.length) return (box.innerHTML = ''), setFilmImages([]);
	const forFilm = box.dataset.for;
	let lists;
	try {
		lists = await Promise.all(rows.map((r) => api(`/api/library/${r.id}/editions`).then((d) => ({ row: r, editions: d.editions, serie: d.serie || null, utenDisk: d.uten_disk || [] }))));
	} catch {
		return (box.innerHTML = ''); // tabellen finnes ikke ennå, eller ingen tilgang
	}
	if (box.dataset.for !== forFilm) return; // et annet filmvindu er åpnet i mellomtiden
	setFilmImages(lists); // bildestripen øverst i filmvinduet (public/js/filmvindu.js)
	const own = (r) => r.owner === myLibrary || isAdmin;
	// «Knytt til min film» (punkt 460): utgaver andre har av filmen, når du har filmen selv. Samme butikklenke som en av
	// dine utgaver = du har den allerede.
	const minListe = lists.find((l) => l.row.owner === myLibrary);
	// Samme utgave (punkt 488, eieren 2026-12-28: «Universal noir ligger som to utgaver, men er samme utgave box set»): samme
	// butikklenke eller samme strekkode og format. Har du den, vises den bare én gang, med «Odd Harald har også denne» under.
	const kilderI = (e) => splittKilder(e.note).kilder.map((k) => k.url);
	const samme = (a, b) => kilderI(a).some((u) => kilderI(b).includes(u)) || (!!a.barcode && a.barcode === b.barcode && a.format === b.format);
	const minFor = (e) => (minListe && e.id ? minListe.editions.find((m) => m.id && samme(m, e)) : null);
	const ogsåHos = new Map(); // id til din utgave → navnene til andre som har den
	if (minListe)
		for (const l of lists)
			if (l !== minListe)
				for (const e of l.editions) {
					const m = minFor(e);
					if (m && !(ogsåHos.get(m.id) || []).includes(l.row.owner)) ogsåHos.set(m.id, [...(ogsåHos.get(m.id) || []), l.row.owner]);
				}
	const vises = (l) => (l === minListe ? l.editions : l.editions.filter((e) => !minFor(e)));
	const knytt = (row, e) => (!minListe || row.owner === myLibrary || !e.id ? '' : 'kan');
	const many = rows.length > 1 || rows[0].owner !== myLibrary;
	const n = lists.reduce((s, l) => s + vises(l).length, 0);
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
	// TV-serier (punkt 487): sesongene hver eier har, sendt og kommende. Trykk på en sesong du mangler legger den inn.
	// Uten svar fra TMDB (ukjent) vises sesongene man har, pluss den neste
	serieNå = rows[0].media_type === 'tv' ? lists.find((l) => l.serie)?.serie || { utgitt: 0, kommer: null, ukjent: true } : null;
	if (serieNå) serieNå.utenDisk = new Set(lists.flatMap((l) => l.utenDisk)); // «Ikke utgitt på disk» (punkt 491)
	if (serieNå) serieNå.maks = Math.max(serieNå.utgitt, ...lists.flatMap((l) => l.editions.flatMap((e) => sesongerI(e, serieNå.utgitt))), 0);
	box.innerHTML = `
		${serieNå ? sesongRad(lists, own) : ''}
		<details class="mt-4 rounded-lg bg-slate-900 border border-slate-700" ${box.dataset.open === '1' ? 'open' : ''}>
			<summary class="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer select-none">
				${thumbs ? `<span class="flex shrink-0 gap-1">${thumbs}</span>` : `<span class="text-slate-400">${ik('disc-3')}</span>`}
				<span class="min-w-0"><span class="block font-semibold">${n} ${n === 1 ? 'utgave' : 'utgaver'}</span>${n ? `<span class="mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-slate-400">${info}</span>` : ''}</span>
				<span class="ml-auto text-slate-400">${ik('chevron-down')}</span>
			</summary>
			<div class="px-3 pb-3 space-y-3">
				${lists
					.map(
						(l) => {
							const { row } = l;
							const editions = vises(l);
							if (!editions.length && !own(row)) return ''; // alle utgavene hans er også dine
							return `
					${many ? `<div class="text-xs uppercase tracking-wide text-slate-400 mt-2">${minListe && row.owner !== myLibrary ? `Finnes hos ${esc(row.owner)}` : esc(row.owner)}</div>` : ''}
					${editions.map((e) => editionCard(e, own(row), row.id, { knytt: knytt(row, e), minId: minListe?.row.id, ogsåHos: row.owner === myLibrary ? ogsåHos.get(e.id) : null })).join('')}
					${own(row) ? `<button type="button" data-ed-add="${row.id}" class="min-h-[40px] rounded-lg border border-slate-700 px-3 text-sm text-slate-300 hover:text-white">${ik('plus')} ${serieNå ? 'Legg til sesong eller utgave' : 'Legg til utgave'}</button>` : ''}
					<div data-ed-form-for="${row.id}"></div>`;
						},
					)
					.join('')}
			</div>
		</details>`;
	box.querySelector('details').addEventListener('toggle', (ev) => (box.dataset.open = ev.target.open ? '1' : ''));
	brukForslag(box, lists);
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
		const hent = ev.target.closest('[data-ed-hent]');
		if (hent)
			return hentNå(hent, hent.dataset.edHent, () => {
				box.dataset.open = '1';
				editionsChanged(rows);
			});
		const kn = ev.target.closest('[data-ed-knytt]');
		if (kn) return knyttUtgave(kn, Number(kn.dataset.lib), Number(kn.dataset.edKnytt), () => {
			box.dataset.open = '1';
			editionsChanged(rows);
		});
		const ses = ev.target.closest('[data-ses]');
		if (ses) {
			const nr = Number(ses.dataset.ses);
			const lib = Number(ses.dataset.lib);
			if (ses.dataset.eid !== undefined) {
				// Sesongen du har: åpne utgaven den står i
				const e = lists.flatMap((l) => l.editions).find((x) => String(x.id) === ses.dataset.eid && (x.id || x.format === ses.dataset.fmt));
				const row = rows.find((r) => r.id === e?.library_id) || rows.find((r) => r.id === lib);
				if (e && row) return (box.querySelector('details').open = true), visSkjema(box, row.id, e, row);
				return;
			}
			// Sesong du mangler: legg den inn, eller merk at den ikke finnes på disk (punkt 491)
			const meny = ses.parentElement.nextElementSibling;
			const k = 'min-h-[40px] rounded-full border border-slate-600 px-3 text-sm text-slate-300 hover:border-amber-400';
			meny.innerHTML = `<div class="mt-2 flex flex-wrap items-center gap-2 text-sm"><span class="text-slate-400">Sesong ${nr}:</span><button type="button" data-ses-legg="${nr}" data-lib="${lib}" class="${k}">${ik('plus')} Legg inn</button>${
				ses.dataset.udisk ? `<button type="button" data-ses-udisk="${nr}" data-lib="${lib}" data-av="1" class="${k}">Finnes på disk</button>` : `<button type="button" data-ses-udisk="${nr}" data-lib="${lib}" class="${k}">Ikke utgitt på disk</button>`
			}<button type="button" data-ses-lukk class="min-h-[40px] text-slate-400 underline">Avbryt</button></div>`;
			return;
		}
		const alleKn = ev.target.closest('[data-ses-alle]');
		if (alleKn) {
			const lib = Number(alleKn.dataset.lib);
			const row = rows.find((r) => r.id === lib);
			const format = String(row?.formats || '').split('|').filter((f) => ED_FORMATS.includes(f)).sort((a, b) => ED_FORMATS.indexOf(a) - ED_FORMATS.indexOf(b))[0] || 'Blu-ray';
			alleKn.disabled = true;
			alleKn.textContent = 'Legger inn …';
			try {
				for (const n of alleKn.dataset.sesAlle.split(',').map(Number).filter(Boolean))
					await api(`/api/library/${lib}/editions`, { method: 'POST', body: JSON.stringify({ format, edition: sesongNavn([n]) }) });
				editionsChanged(rows);
			} catch (err) {
				alleKn.textContent = err.message;
			}
			return;
		}
		if (ev.target.closest('[data-ses-lukk]')) return (ev.target.closest('[data-ses-meny]').innerHTML = '');
		const legg = ev.target.closest('[data-ses-legg]');
		if (legg) {
			const lib = Number(legg.dataset.lib);
			const row = rows.find((r) => r.id === lib);
			const format = String(row?.formats || '').split('|').filter((f) => ED_FORMATS.includes(f)).sort((a, b) => ED_FORMATS.indexOf(a) - ED_FORMATS.indexOf(b))[0] || 'Blu-ray';
			legg.disabled = true;
			try {
				await api(`/api/library/${lib}/editions`, { method: 'POST', body: JSON.stringify({ format, edition: sesongNavn([Number(legg.dataset.sesLegg)]) }) });
				editionsChanged(rows);
			} catch (err) {
				legg.textContent = err.message;
			}
			return;
		}
		const ud = ev.target.closest('[data-ses-udisk]');
		if (ud) {
			ud.disabled = true;
			try {
				await api(`/api/library/${ud.dataset.lib}/sesong-uten-disk`, { method: 'POST', body: JSON.stringify({ season: Number(ud.dataset.sesUdisk), uten_disk: !ud.dataset.av }) });
				editionsChanged(rows);
			} catch (err) {
				ud.textContent = err.message;
			}
			return;
		}
		const add = ev.target.closest('[data-ed-add]');
		if (add) return showAddPanel(box, Number(add.dataset.edAdd), rows);
		const up = ev.target.closest('[data-img-up]');
		if (up) {
			// En virtuell utgave (punkt 433) blir en rad først, så bildet har et sted å ligge
			const e = lists.flatMap((l) => l.editions).find((x) => String(x.id) === up.dataset.imgUp && (x.id || x.format === up.dataset.fmt));
			return utgaveId(e)
				.then((eid) =>
					lastOppUtgaveBilde(eid, up.dataset.kind, up, () => {
						box.dataset.open = '1';
						editionsChanged(rows);
					}),
				)
				.catch((err) => (up.textContent = err.message));
		}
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
			const e = lists.flatMap((l) => l.editions).find((x) => x.id === Number(edit.dataset.edEdit) && (x.id || x.format === edit.dataset.fmt));
			if (!e) return;
			if (e.films) return openBoxSet(e.id, { edit: true }); // box set endres i box set-vinduet (punkt 433)
			const row = rows.find((r) => r.id === e.library_id) || rows[0];
			return visSkjema(box, row.id, e, row);
		}
	};
}

// Id-en til en utgave; en virtuell utgave (punkt 433: bare formatet i biblioteket) blir en rad først
async function utgaveId(e) {
	if (!e) throw new Error('Fant ikke utgaven');
	if (e.id) return e.id;
	const r = await api(`/api/library/${e.library_id}/editions/materialize`, { method: 'POST', body: JSON.stringify({ format: e.format }) });
	return r.id;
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

// Merknaden (punkt 387): «Kilde: <lenke>»-linjer, «Indicator: <lenke>»-linjer fra nattjobben og rene lenker legges i en
// egen nedtrekksmeny «Kilde» med korte butikknavn (punkt 454) i stedet for hele lenken.
const KORT_BUTIKK = {
	'powerhousefilms.co.uk': 'Indicator',
	'powerhouse-films.co.uk': 'Indicator',
	'radiancefilms.co.uk': 'Radiance',
	'arrowfilms.com': 'Arrow',
	'arrowfilms.co.uk': 'Arrow',
	'eurekavideo.co.uk': 'Eureka',
	'criterion.com': 'Criterion',
	'blu-ray.com': 'Blu-ray.com',
	'rarewaves.com': 'Rarewaves',
	'shop.bfi.org.uk': 'BFI',
	'en.wikipedia.org': 'Wikipedia',
};
function kildeNavn(u, navn) {
	if (navn && !/^kilde$/i.test(navn)) return navn;
	try {
		const h = new URL(u).hostname.replace(/^www\./, '');
		return KORT_BUTIKK[h] || h;
	} catch {
		return u;
	}
}
function splittKilder(note) {
	const kilder = [];
	const tekst = [];
	for (const l of String(note || '').split('\n')) {
		const m = /^\s*(?:([^:\n]{1,40}?):\s*)?(https:\/\/\S+)\s*$/i.exec(l);
		if (m) kilder.push({ url: m[2], navn: kildeNavn(m[2], m[1]?.trim()) });
		else if (l.trim()) tekst.push(l);
	}
	return { kilder, tekst };
}
const kildeLenke = (k) => `<a href="${esc(k.url)}" target="_blank" rel="noopener" class="text-sky-300 underline">${esc(k.navn)}</a>`;
function noteHtml(note, cls = 'mt-1', opt = {}) {
	const { kilder, tekst } = splittKilder(note);
	return `${tekst.length ? `<p class="text-sm text-slate-400 ${cls}" style="white-space:pre-line">${esc(tekst.join('\n'))}</p>` : ''}${
		kilder.length && !opt.utenKilder
			? `<details class="${cls}"><summary class="text-sm text-amber-300 cursor-pointer">Kilde${kilder.length > 1 ? ` (${kilder.length})` : ''}</summary><ul class="mt-1 space-y-1 text-sm">${kilder
					.map((k) => `<li>${kildeLenke(k)}</li>`)
					.join('')}</ul></details>`
			: ''
	}`;
}

// Venter på henting (punkt 454, eieren 2026-12-28): utgaven har butikklenke, men omtale, ekstramateriale og bilder er
// ikke hentet ennå (description er tom; «–» betyr prøvd uten omtale). Vis det, med korte butikknavn og «Hent nå».
function venterPåHenting(e) {
	return !!e.id && !e.description && splittKilder(e.note).kilder.some((k) => !/wikipedia\.org/.test(k.url));
}
function venterHtml(e, canEdit) {
	const kilder = splittKilder(e.note).kilder;
	const navn = kilder.map(kildeLenke);
	const liste = navn.length > 1 ? `${navn.slice(0, -1).join(', ')} og ${navn.at(-1)}` : navn[0];
	return `<div class="mt-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm">
		<div class="flex flex-wrap items-center gap-x-2 gap-y-1"><span class="font-semibold text-amber-300">${ik('download')} Venter på henting</span><span class="text-slate-400">fra ${liste}</span></div>
		<p class="mt-1 text-xs text-slate-400">Omtale, ekstramateriale og bilder hentes om natten, noen utgaver hver natt.${canEdit ? ' Trykk «Hent nå» for å hente dem med en gang.' : ''}</p>
		${canEdit ? `<button type="button" data-ed-hent="${e.id}" class="mt-2 min-h-[40px] rounded-lg bg-amber-400 px-4 text-sm font-semibold text-slate-900">${ik('refresh-cw')} Hent nå</button>` : ''}
	</div>`;
}
// «Hent nå»: POST /api/library/editions/:id/hent. Knappen viser fremdrift og feil; done() tegner utgaven på nytt.
async function hentNå(btn, eid, done) {
	btn.disabled = true;
	btn.textContent = 'Henter …';
	try {
		const r = await api(`/api/library/editions/${eid}/hent`, { method: 'POST' });
		if (!r.ok && r.errors?.length) alertLite(`Fant ikke noe å hente: ${r.errors.join('; ')}`);
		done();
	} catch (err) {
		btn.disabled = false;
		btn.textContent = err.message;
	}
}

// Knytt til min film (punkt 460): POST /api/library/<min film>/knytt gir en egen kopi med opplysninger og bilder
async function knyttUtgave(btn, libId, eid, done) {
	btn.disabled = true;
	btn.textContent = 'Knytter …';
	try {
		const r = await api(`/api/library/${libId}/knytt`, { method: 'POST', body: JSON.stringify({ edition_id: eid }) });
		if (r.mangler?.length) alertLite(`Box setet er lagt inn. Disse filmene er ikke i biblioteket ditt og ble ikke med: ${r.mangler.join(', ')}.`);
		done();
	} catch (err) {
		btn.disabled = false;
		btn.textContent = err.message;
	}
}
function knyttHtml(e, opt) {
	if (opt.ogsåHos?.length) {
		const navn = opt.ogsåHos.map(esc);
		return `<p class="mt-2 text-xs text-slate-400">${ik('users')} ${navn.length > 1 ? `${navn.slice(0, -1).join(', ')} og ${navn.at(-1)}` : navn[0]} har også denne</p>`;
	}
	if (opt.knytt !== 'kan') return '';
	return `<div class="mt-2 flex flex-wrap items-center gap-2"><button type="button" data-ed-knytt="${e.id}" data-lib="${opt.minId}" class="min-h-[40px] rounded-lg bg-amber-400 px-4 text-sm font-semibold text-slate-900">${ik('plus')} Knytt til min film</button><span class="text-xs text-slate-400">Har du denne? Du får en egen kopi med omtale, ekstramateriale og bilder${e.films ? ', med filmene du har' : ''}.</span></div>`;
}
// ---------- TV-sesonger (punkt 487, eieren 2026-12-28) ----------
// Sesongen står i navnet på utgaven («Sesong 1», «Sesong 1–4»); serveren leser den (src/felles/sesonger.ts) og sender den som
// `sesonger` ({ alle, nr }). `serieNå`: sesongene TMDB har sendt ({ utgitt, kommer: { nr, dato } }) for serien som vises.
let serieNå = null;
function sesongNavn(nr) {
	const s = [...new Set(nr.filter((n) => n > 0))].sort((a, b) => a - b);
	if (!s.length) return '';
	const deler = [];
	for (let i = 0; i < s.length; ) {
		let j = i;
		while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
		deler.push(j > i ? `${s[i]}–${s[j]}` : String(s[i]));
		i = j + 1;
	}
	return `Sesong ${deler.length > 1 ? `${deler.slice(0, -1).join(', ')} og ${deler.at(-1)}` : deler[0]}`;
}
const sesongerI = (e, utgitt) => (!e.sesonger ? [] : e.sesonger.alle ? Array.from({ length: utgitt }, (_, i) => i + 1) : e.sesonger.nr);
const datoTekst = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? new Date(`${d}T12:00:00`).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
function sesongRad(lists, own) {
	const { utgitt, kommer } = serieNå;
	// Én linje per eier; dine egne først
	const perEier = new Map();
	for (const l of lists) {
		const p = perEier.get(l.row.owner) || { rows: [], har: new Map(), kan: false };
		p.rows.push(l.row);
		p.kan ||= own(l.row);
		for (const e of l.editions) for (const n of sesongerI(e, utgitt)) if (!p.har.has(n)) p.har.set(n, e);
		perEier.set(l.row.owner, p);
	}
	const eiere = [...perEier.entries()].sort((a, b) => (b[0] === myLibrary) - (a[0] === myLibrary));
	const linje = ([eier, p]) => {
		const utenDisk = serieNå.utenDisk || new Set();
		const maks = Math.max(utgitt, ...p.har.keys(), ...[...utenDisk].filter((n) => n <= utgitt), 0) + (serieNå.ukjent && p.kan ? 1 : 0);
		// Raden nye sesonger legges under: den uten sesong i tittelen, ellers den første
		const hoved = p.rows.find((r) => !/\b(season|sesong)\b/i.test(r.title || '')) || p.rows[0];
		const brikke = (n) => {
			const e = p.har.get(n);
			if (e)
				return `<button type="button" ${p.kan ? `data-ses="${n}" data-lib="${hoved.id}" data-eid="${e.id}" data-fmt="${esc(e.format)}"` : 'disabled'} class="min-h-[32px] rounded-full border border-amber-400 bg-amber-400 px-3 text-sm font-semibold text-slate-900" title="${esc(e.edition || edFmt(e.format))}${e.semi ? ' (semi-offisiell)' : ''}">${n} ✓${e.semi ? ' · semi' : ''}</button>`;
			if (utenDisk.has(n))
				return `<${p.kan ? `button type="button" data-ses="${n}" data-lib="${hoved.id}" data-udisk="1"` : 'span'} class="inline-flex min-h-[32px] items-center rounded-full border border-slate-700 px-3 text-sm text-slate-500" style="border-style:dotted" title="Sesong ${n} er ikke utgitt på disk">${n} · ikke på disk</${p.kan ? 'button' : 'span'}>`;
			return p.kan
				? `<button type="button" data-ses="${n}" data-lib="${hoved.id}" class="min-h-[32px] rounded-full border border-slate-600 px-3 text-sm text-slate-300 hover:border-amber-400" title="Trykk for å legge inn sesong ${n}">${n}</button>`
				: `<span class="inline-flex min-h-[32px] items-center rounded-full border border-slate-600 px-3 text-sm text-slate-500">${n}</span>`;
		};
		const kommerBrikke =
			kommer && kommer.nr > maks
				? `<span class="inline-flex min-h-[32px] items-center rounded-full border border-slate-700 px-3 text-sm text-slate-500" style="border-style:dashed">${kommer.nr} · ${kommer.dato ? `kommer ${esc(datoTekst(kommer.dato))}` : 'kommer'}</span>`
				: '';
		// Ingen sesonger registrert (punkt 501): serien står i biblioteket uten utgaver med sesong. Da vises ikke «Har 0 av 6»,
		// men «Sesongene er ikke registrert» og knappen «Har alle», som legger inn hver sesong som finnes på disk.
		if (!p.har.size && utgitt && !serieNå.ukjent) {
			const alle = Array.from({ length: utgitt }, (_, i) => i + 1).filter((n) => !utenDisk.has(n));
			const nøytral = (n) =>
				utenDisk.has(n) ? brikke(n) : p.kan ? brikke(n) : `<span class="inline-flex min-h-[32px] items-center rounded-full border border-slate-700 px-3 text-sm text-slate-500">${n}</span>`;
			return `<div class="mt-2"><div class="flex flex-wrap items-center gap-1.5">${Array.from({ length: maks }, (_, i) => nøytral(i + 1)).join('')}${kommerBrikke}</div><div data-ses-meny></div><div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400"><span>${eier === myLibrary ? '' : `${esc(eier)}: `}Sesongene er ikke registrert.</span>${
				p.kan ? `<button type="button" data-ses-alle="${alle.join(',')}" data-lib="${hoved.id}" class="min-h-[36px] rounded-full border border-amber-400 px-3 text-sm text-amber-300">Har alle${alle.length > 1 ? ` (${sesongNavn(alle).replace('Sesong ', '')})` : ''}</button>` : ''
			}</div></div>`;
		}
		const antHar = [...p.har.keys()].filter((n) => n <= utgitt).length;
		// Sesonger som bare er vist på TV, telles ikke med
		const påDisk = utgitt - [...utenDisk].filter((n) => n <= utgitt && !p.har.has(n)).length;
		const tekst = serieNå.ukjent
			? `Har ${plural(p.har.size, 'sesong', 'sesonger')}.`
			: !utgitt
			? 'Ingen sesong er sendt ennå.'
			: antHar >= påDisk
				? påDisk === 1 ? 'Har sesongen som finnes.' : `Har alle ${påDisk} sesongene som finnes.`
				: `Har ${antHar} av ${påDisk} ${påDisk === 1 ? 'sesong' : 'sesonger'} som er sendt${påDisk < utgitt ? ' og finnes på disk' : ''}.`;
		const hvem = eier === myLibrary ? '' : `${esc(eier)}: `;
		return `<div class="mt-2"><div class="flex flex-wrap items-center gap-1.5">${Array.from({ length: maks }, (_, i) => brikke(i + 1)).join('')}${kommerBrikke}</div><div data-ses-meny></div><div class="mt-1 text-xs text-slate-400">${hvem}${tekst}${p.kan && (antHar < påDisk || serieNå.ukjent) ? ' Trykk på en sesong du har for å legge den inn.' : ''}</div></div>`;
	};
	return `<div class="mt-4"><div class="text-xs uppercase tracking-wide text-slate-400">Sesonger</div>${eiere.map(linje).join('')}</div>`;
}

function editionCard(e, canEdit, libId, opt = {}) {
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
					<div class="font-semibold flex flex-wrap items-center gap-1" title="${esc(edFmt(e.format))}">${fmtIcons(e.format)}${e.semi ? ' <span class="rounded border border-amber-400 px-2 text-xs font-normal text-amber-300" title="Semi-offisiell utgave">Semi-offisiell</span>' : ''}</div>
					${line ? `<div class="text-sm text-slate-300">${line}</div>` : ''}
					${meta ? `<div class="text-xs text-slate-400">${meta}</div>` : ''}
				</div>
				${canEdit ? `<button type="button" data-ed-edit="${e.id}" data-fmt="${esc(e.format)}" class="-my-2 px-2 py-2 text-slate-400 hover:text-amber-300" aria-label="${e.films ? 'Rediger box setet' : 'Rediger utgaven'}">${ik('pencil')}</button>` : ''}
			</div>
			${
				e.films
					? `<div class="mt-2 text-sm"><div class="flex flex-wrap items-center justify-between gap-2"><span class="text-slate-400">Box set · ${e.films.length} ${e.films.length === 1 ? 'film' : 'filmer'}</span><button type="button" data-open-boxset="${e.id}" class="min-h-[40px] rounded-lg border border-slate-700 px-3 text-sm text-sky-300 hover:text-white">Åpne box set</button></div><ol class="mt-1 space-y-1">${e.films
							.map(
								(f, i) =>
									`<li class="flex gap-2"><span class="text-slate-400">${i + 1}</span>${f.tmdb_id ? `<button type="button" data-ed-film="${i}" data-ed-of="${e.id}" class="text-left text-amber-300 hover:underline">${esc(f.title)}</button>` : `<span>${esc(f.title)}</span>`}<span class="ml-auto text-slate-400">${esc(f.year || '')}</span></li>`,
							)
							.join('')}</ol></div>`
					: ''
			}
			${canEdit && e.films && e.films.length > 1 ? `<button type="button" data-ed-leave="${e.id}" data-lib="${libId}" class="mt-1 min-h-[40px] text-sm text-red-300 underline">Ta filmen ut av box set</button>` : ''}
			${editionImages(e, canEdit)}
			${block('Omtale', e.description === '–' ? '' : e.description)}
			${block('Bilde og lyd', e.specs)}
			${e.extras ? `<details class="mt-1"><summary class="text-sm text-amber-300 cursor-pointer">Ekstramateriale</summary>${extrasList(e.extras)}</details>` : ''}
			${venterPåHenting(e) ? venterHtml(e, canEdit) : ''}
			${noteHtml(e.note, 'mt-1', { utenKilder: venterPåHenting(e) })}
			${knyttHtml(e, opt)}
		</div>`;
}

// ---------- «＋ Legg til utgave» (punkt 433, forslag 1) ----------
// Én knapp i stedet for fire (Legg til utgave, Legg i box set, Fra label og Hent fra lenke). Panelet spør hvor utgaven skal
// komme fra. Om den blir et box set, avgjøres av hvor mange filmer som velges.
async function showAddPanel(box, libId, rows) {
	const slot = box.querySelector(`[data-ed-form-for="${libId}"]`);
	if (!slot) return;
	const row = rows.find((r) => r.id === libId) || rows[0];
	let boxsets = [];
	try {
		boxsets = (await api(`/api/library/boxsets?owner=${encodeURIComponent(row.owner)}`)).boxsets.filter((b) => !b.films?.some((f) => f.library_id === libId));
	} catch {}
	const valg = (k, ikon, tittel, tekst) =>
		`<button type="button" data-add-valg="${k}" class="flex w-full items-start gap-3 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-left min-h-[44px] hover:border-amber-400"><span class="mt-0.5 text-slate-400">${ik(ikon)}</span><span><span class="block font-semibold text-sm">${tittel}</span><span class="block text-xs text-slate-400">${tekst}</span></span></button>`;
	slot.innerHTML = `
		<div class="rounded-lg border border-slate-700 bg-slate-800 p-3 space-y-2">
			<div class="flex items-center"><div class="font-semibold text-sm">Ny utgave: hvor vil du hente fra?</div><button type="button" data-add-lukk class="ml-auto text-slate-400 underline min-h-[40px]">Avbryt</button></div>
			${valg('label', 'disc-3', 'Fra label', 'Criterion, Eureka, Radiance, Arrow og flere. Tekst og bilder hentes.')}
			${valg('lenke', 'download', 'Fra butikklenke', 'Lim inn lenken til produktsiden. Tekst og bilder hentes.')}
			${valg('selv', 'pencil', 'Skriv selv', 'Fyll inn format, label og det du vil.')}
			${boxsets.length ? valg('boks', 'plus', 'Box set du har', `Legg filmen i et av dine ${boxsets.length} box set.`) : ''}
			<p class="text-xs text-slate-500">Velger du flere filmer, blir utgaven et box set.</p>
		</div>`;
	slot.onclick = (ev) => {
		ev.stopPropagation();
		if (ev.target.closest('[data-add-lukk]')) return (slot.innerHTML = '');
		const v = ev.target.closest('[data-add-valg]')?.dataset.addValg;
		if (v === 'label') return showLabelPanel(box, libId, rows);
		if (v === 'lenke') return butikkPanel(box, libId, row, rows);
		if (v === 'selv') return visSkjema(box, libId, null, row);
		if (v === 'boks') return boksValg(box, libId, boxsets, rows);
	};
}

// «Box set du har»: velg et box set i biblioteket, så legges filmen i det
function boksValg(box, libId, boxsets, rows) {
	const slot = box.querySelector(`[data-ed-form-for="${libId}"]`);
	slot.innerHTML = `
		<div class="rounded-lg border border-slate-700 bg-slate-800 p-3 space-y-2">
			<div class="flex items-center"><div class="font-semibold text-sm">Legg filmen i et box set</div><button type="button" data-bx-lukk class="ml-auto text-slate-400 underline min-h-[40px]">Avbryt</button></div>
			${boxsets
				.map(
					(b) =>
						`<button type="button" data-bx-join="${b.id}" class="block w-full text-left rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 min-h-[40px]"><span class="font-semibold">${esc(b.edition || 'Box set uten navn')}</span><span class="block text-xs text-slate-400">${[b.label, edFmt(b.format), `${b.films?.length || 1} ${(b.films?.length || 1) === 1 ? 'film' : 'filmer'}`].filter(Boolean).map(esc).join(' · ')}</span></button>`,
				)
				.join('')}
			<p data-bx-error class="text-red-400 text-sm hidden"></p>
		</div>`;
	slot.onclick = async (ev) => {
		ev.stopPropagation();
		if (ev.target.closest('[data-bx-lukk]')) return (slot.innerHTML = '');
		const join = ev.target.closest('[data-bx-join]');
		if (!join) return;
		try {
			await api(`/api/library/editions/${join.dataset.bxJoin}/join`, { method: 'POST', body: JSON.stringify({ library_id: libId }) });
			box.dataset.open = '1';
			editionsChanged(rows);
		} catch (err) {
			const el = slot.querySelector('[data-bx-error]');
			el.textContent = err.message;
			el.classList.remove('hidden');
		}
	};
}

// «Fra butikklenke»: lim inn lenken, se hva som ble funnet, velg format og filmene (denne filmen er valgt), og legg inn.
// Samme server som Importer ▾ → «Utgave fra butikklenke…» (POST /api/library/shop-preview og /shop-add).
function butikkPanel(box, libId, row, rows) {
	const slot = box.querySelector(`[data-ed-form-for="${libId}"]`);
	const tittel = (typeof currentModalMovie !== 'undefined' && currentModalMovie?.title) || '';
	slot.innerHTML = `
		<div class="rounded-lg border border-slate-700 bg-slate-800 p-3 space-y-2">
			<div class="flex items-center"><div class="font-semibold text-sm">Utgave fra butikklenke</div><button type="button" data-bl-lukk class="ml-auto text-slate-400 underline min-h-[40px]">Avbryt</button></div>
			<div class="flex gap-2"><input type="url" data-bl-url placeholder="https://… (produktsiden i butikken)" class="flex-1 min-w-0 rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-base text-slate-100" /><button type="button" data-bl-hent class="rounded-lg bg-amber-400 text-slate-900 font-semibold px-4 min-h-[44px]">Hent</button></div>
			<p data-bl-msg class="text-sm text-slate-400">Arrow, Criterion, Eureka, Radiance, 88 Films, Second Sight, Severin, Vinegar Syndrome og flere.</p>
			<div data-bl-skjema></div>
		</div>`;
	const msg = slot.querySelector('[data-bl-msg]');
	let data = null;
	let velger = null;
	const hent = async () => {
		const url = slot.querySelector('[data-bl-url]').value.trim();
		if (!url) return;
		msg.textContent = 'Henter siden …';
		try {
			data = await api('/api/library/shop-preview', { method: 'POST', body: JSON.stringify({ url }) });
		} catch (err) {
			msg.textContent = err.message;
			return;
		}
		const i = data.info || {};
		const valgt = new Set(String(data.format || '').split('|').filter(Boolean));
		msg.textContent = `Fant «${data.title}»: ${i.description ? 'omtale, ' : ''}${i.extras ? 'ekstramateriale, ' : ''}${data.images.length} bilder.`;
		const sk = slot.querySelector('[data-bl-skjema]');
		sk.innerHTML = `
			<div class="space-y-2">
				<div class="flex flex-wrap gap-2">${ED_FORMATS.filter((f) => f !== 'Digital').map((f) => fmtKnapp(f, valgt.has(f))).join('')}</div>
				${felt('label', 'Label', data.label)}
				${felt('edition', 'Navn på utgaven (påkrevd for box set)', data.edition)}
				<div class="text-sm text-slate-400">Filmer i utgaven<div data-bl-filmer class="mt-1"></div></div>
				<button type="button" data-bl-lagre class="w-full rounded-lg bg-emerald-600 py-3 font-semibold">Legg til</button>
				<p data-bl-feil class="text-red-400 text-sm hidden"></p>
			</div>`;
		velger = filmVelger(sk.querySelector('[data-bl-filmer]'), {
			owner: row.owner,
			films: [{ id: libId, title: tittel, year: '' }],
			format: () => [...valgt][0] || 'Blu-ray',
			onChange: (films) => (sk.querySelector('[data-bl-lagre]').textContent = films.length > 1 ? `Legg til som box set (${films.length} filmer)` : 'Legg til'),
		});
		sk.onclick = async (ev) => {
			const fb = ev.target.closest('[data-fmt-knapp]');
			if (fb) {
				const f = fb.dataset.fmtKnapp;
				valgt.has(f) ? valgt.delete(f) : valgt.add(f);
				fb.outerHTML = fmtKnapp(f, valgt.has(f));
				return;
			}
			const lagre = ev.target.closest('[data-bl-lagre]');
			if (!lagre) return;
			const feil = sk.querySelector('[data-bl-feil]');
			const vis = (t) => ((feil.textContent = t), feil.classList.remove('hidden'));
			if (!valgt.size) return vis('Velg minst ett format.');
			const films = velger.films();
			const edition = sk.querySelector('[data-f="edition"]').value.trim();
			if (films.length > 1 && !edition) return vis('Skriv navnet på box setet.');
			lagre.disabled = true;
			lagre.textContent = 'Henter tekst og bilder …';
			try {
				const r = await api('/api/library/shop-add', {
					method: 'POST',
					body: JSON.stringify({ url: data.url, library_ids: films.map((f) => f.id), format: [...valgt].join('|'), label: sk.querySelector('[data-f="label"]').value, edition }),
				});
				box.dataset.open = '1';
				editionsChanged(rows);
				if (r.errors?.length) alertLite(`Lagt inn, men noe kunne ikke hentes: ${r.errors.join('; ')}`);
			} catch (err) {
				lagre.disabled = false;
				lagre.textContent = 'Legg til';
				vis(err.message);
			}
		};
	};
	slot.onclick = (ev) => {
		ev.stopPropagation();
		if (ev.target.closest('[data-bl-lukk]')) return (slot.innerHTML = '');
		if (ev.target.closest('[data-bl-hent]')) hent();
	};
	slot.querySelector('[data-bl-url]').addEventListener('keydown', (ev) => ev.key === 'Enter' && hent());
	slot.querySelector('[data-bl-url]').focus();
}

// En kort beskjed nederst på skjermen (uten alert, som stopper siden)
function alertLite(text) {
	const el = document.createElement('div');
	el.className = 'fixed bottom-20 left-1/2 z-[80] -translate-x-1/2 rounded-lg bg-slate-800 border border-slate-600 px-4 py-2 text-sm text-slate-100 shadow-lg';
	el.textContent = text;
	document.body.appendChild(el);
	setTimeout(() => el.remove(), 6000);
}

const fmtKnapp = (f, on) =>
	`<button type="button" data-fmt-knapp="${esc(f)}" aria-pressed="${on}" class="rounded-full px-3 min-h-[40px] text-sm ${on ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-800 border border-slate-700 text-slate-300'}">${f === 'Digital' ? 'Fil (digital)' : esc(f)}</button>`;
const feltKlasse = 'mt-1 w-full rounded-lg bg-slate-900 border border-slate-700 px-3 min-h-[40px] text-slate-100';
const felt = (k, label, verdi = '', extra = '') => `<label class="block text-sm text-slate-400">${label}<input data-f="${k}" value="${esc(verdi ?? '')}" ${extra} class="${feltKlasse}"></label>`;
const tekstFelt = (k, label, verdi = '', rows = 3, ph = '') =>
	`<label class="block text-sm text-slate-400">${label}<textarea data-f="${k}" rows="${rows}" placeholder="${ph}" class="${feltKlasse} py-2">${esc(verdi ?? '')}</textarea></label>`;

// Butikklenken ligger i merknaden som «Kilde: <lenke>» (punkt 381). Skjemaet viser den som eget felt.
function splittMerknad(note) {
	const lenker = [];
	const tekst = [];
	for (const l of String(note || '').split('\n')) {
		const m = /^\s*(?:kilde:\s*)?(https:\/\/\S+)\s*$/i.exec(l);
		if (m) lenker.push(m[1]);
		else if (l.trim()) tekst.push(l);
	}
	return { lenke: lenker.find((u) => !/wikipedia\.org/.test(u)) || '', andre: lenker.filter((u) => /wikipedia\.org/.test(u)), tekst: tekst.join('\n') };
}

// Skjemaet i filmvinduet (Skriv selv og blyanten på en utgave)
// Åpner skjemaet for en ny utgave med forslaget fylt inn, når du har filmen i biblioteket
function brukForslag(box, lists) {
	const f = forslagFor(box.dataset.for);
	const min = lists.find((l) => l.row.owner === myLibrary);
	if (!f || !min) return;
	utgaveForslag = null;
	box.dataset.open = '1';
	const d = box.querySelector('details');
	if (d) d.open = true;
	visSkjema(box, min.row.id, null, min.row, f);
	box.querySelector(`[data-ed-form-for="${min.row.id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

function visSkjema(box, libId, e, row, forslag = null) {
	const slot = box.querySelector(`[data-ed-form-for="${libId}"]`) || box.querySelector('[data-ed-form-for]');
	if (!slot) return;
	const tittel = (typeof currentModalMovie !== 'undefined' && currentModalMovie?.title) || '';
	utgaveSkjema(slot, {
		e,
		libId,
		owner: row.owner,
		films: [{ id: libId, title: tittel, year: '' }],
		forslag,
		onDone: () => {
			box.dataset.open = '1';
			editionsChanged();
		},
	});
}

// ---------- Ett skjema for utgaver og box set (punkt 433, forslag 2) ----------
// Øverst det man nesten alltid fyller inn (format, label, navn, strekkode, butikklenke og filmene), resten under «Flere
// detaljer». Brukes i filmvinduet og i box set-vinduet (box: true). Flere filmer = box set (navn påkrevd).
// opt: { e (utgaven, null = ny), libId (filmen den står under / legges under), owner, films [{ id, title, year }], box, onDone(eid), onDeleted }
function utgaveSkjema(slot, opt) {
	const e = opt.e;
	const valgt = new Set(String(e?.format ?? opt.forslag?.format ?? (opt.box ? 'Blu-ray' : '')).split('|').filter(Boolean));
	const m = splittMerknad(e?.note);
	const fylt = (k) => e && e[k] != null && e[k] !== '' && e[k] !== '–';
	const åpne = ['country', 'region', 'discs', 'released', 'years', 'cert', 'catalog', 'limited', 'color', 'specs', 'extras'].some(fylt) || !!m.tekst;
	const v = (k) => (fylt(k) ? e[k] : (!e && opt.forslag?.[k]) || '');
	// TV-serie (punkt 487): kryss av for sesongene i utgaven; navnet fylles inn («Sesong 1–4») når det er tomt eller laget her
	const serie = !opt.box && serieNå ? serieNå : null;
	const fraFør = e ? sesongerI(e, serie?.utgitt || 0) : [];
	const valgteSes = new Set(fraFør);
	const antallSes = serie ? Math.max(serie.utgitt, serie.maks || 0, ...fraFør, 0) + (serie.ukjent ? 1 : 0) : 0;
	const sesKnapp = (n) =>
		`<button type="button" data-ses-valg="${n}" aria-pressed="${valgteSes.has(n)}" class="min-h-[36px] min-w-[44px] rounded-full border px-3 text-sm ${valgteSes.has(n) ? 'border-amber-400 bg-amber-400 font-semibold text-slate-900' : 'border-slate-600 text-slate-300'}">${n}</button>`;
	const sesongValg = antallSes ? Array.from({ length: antallSes }, (_, i) => sesKnapp(i + 1)).join('') : '';
	let autoNavn = e ? (sesongNavn(fraFør) === String(e.edition || '').trim() ? e.edition : null) : '';
	slot.innerHTML = `
		<div class="rounded-lg border border-slate-700 bg-slate-800 p-3 space-y-2">
			<div class="font-semibold text-sm">${opt.box ? 'Rediger box set' : e ? 'Rediger utgave' : 'Ny utgave'}</div>
			<div class="flex flex-wrap gap-2">${ED_FORMATS.map((f) => fmtKnapp(f, valgt.has(f))).join('')}</div>
			${felt('label', 'Label / utgiver', v('label'), 'placeholder="Criterion, StudioCanal, Arrow …"')}
			<label class="flex min-h-[40px] items-center gap-2 text-sm text-slate-300"><input type="checkbox" data-semi ${e?.semi ? 'checked' : ''} class="h-5 w-5"> Semi-offisiell utgave <span class="text-xs text-slate-500">(f.eks. fra Kina; skriv landet under Flere detaljer)</span></label>
			${sesongValg ? `<div class="text-sm text-slate-400">Sesonger i utgaven<div class="mt-1 flex flex-wrap gap-1.5">${sesongValg}</div></div>` : ''}
			${felt('edition', opt.box ? 'Navn på box setet' : 'Navn på utgaven', v('edition'), `placeholder="${serie ? 'Sesong 1, Sesong 1–4, Steelbook …' : 'Criterion Collection #1072, Steelbook, Radical Japan …'}"`)}
			${felt('barcode', 'Strekkode (EAN/UPC)', v('barcode'), 'inputmode="numeric"')}
			${felt('lenke', 'Butikklenke (tekst og bilder hentes når du lagrer)', m.lenke, 'type="url" placeholder="https://… (produktsiden)"')}
			${opt.box ? tekstFelt('description', 'Omtale', v('description'), 5, 'Teksten fra utgiveren') : ''}
			<div class="text-sm text-slate-400">${opt.box ? 'Filmene i box setet' : 'Filmer i utgaven'} ${opt.box ? "" : "<span class=\"text-xs text-slate-500\">(velg flere for et box set)</span>"}<div data-sk-filmer class="mt-1"></div></div>
			<details class="rounded-lg border border-slate-700 px-3 py-1" ${åpne ? 'open' : ''}>
				<summary class="cursor-pointer select-none py-2 text-sm text-amber-300">Flere detaljer</summary>
				<div class="space-y-2 pb-2">
					<div class="grid grid-cols-2 gap-2">
						${felt('discs', 'Antall plater', v('discs'), 'inputmode="numeric"')}
						${felt('released', 'Utgitt', v('released'), 'placeholder="2021 eller 2021-10-26"')}
						${felt('country', 'Land', v('country'), 'placeholder="USA, UK, Norge"')}
						${felt('region', 'Region', v('region'), 'placeholder="A, B, Regionfri"')}
						${felt('years', 'År / periode', v('years'), 'placeholder="1958–1964"')}
						${felt('cert', 'Aldersgrense', v('cert'), 'placeholder="18"')}
						${felt('catalog', 'Katalognummer', v('catalog'), 'placeholder="RAD212UHDLE, CC1072"')}
						${felt('limited', 'Opplag', v('limited'), 'placeholder="Limited Edition of 5000 copies"')}
					</div>
					<label class="block text-sm text-slate-400">Farge<select data-f="color" class="${feltKlasse}">${['', 'Farge', 'Svart-hvitt', 'Farge og svart-hvitt'].map((c) => `<option value="${c}" ${(e?.color || '') === c ? 'selected' : ''}>${c || 'Ikke valgt'}</option>`).join('')}</select></label>
					${opt.box ? '' : tekstFelt('description', 'Omtale', v('description'), 3, 'Teksten fra utgiveren om utgaven')}
					${tekstFelt('specs', 'Bilde og lyd', v('specs'), 3, 'Dolby Vision, HDR10, DTS-HD MA 5.1, norsk tekst …')}
					${tekstFelt('extras', 'Ekstramateriale', v('extras'), opt.box ? 8 : 3, 'Én ting per linje')}
					${felt('note', 'Merknad', m.tekst)}
				</div>
			</details>
			<div class="flex flex-wrap items-center gap-4">
				<button type="button" data-sk-lagre class="rounded-lg bg-emerald-600 font-semibold px-4 min-h-[40px]">Lagre</button>
				<button type="button" data-sk-avbryt class="text-slate-400 underline min-h-[40px]">Avbryt</button>
				${e ? `<button type="button" data-sk-slett class="ml-auto text-sm text-red-300 underline min-h-[40px]">${ik('trash-2')} ${e.films ? 'Slett box setet' : 'Slett utgaven'}</button>` : ''}
			</div>
			<p data-sk-feil class="text-red-400 text-sm hidden"></p>
		</div>`;
	const startFilmer = e?.films?.length ? e.films.map((f) => ({ id: f.library_id, title: f.title, year: f.year })) : opt.films;
	const velger = filmVelger(slot.querySelector('[data-sk-filmer]'), { owner: opt.owner, films: startFilmer, format: () => [...valgt][0] || 'Blu-ray' });
	const feil = slot.querySelector('[data-sk-feil]');
	const vis = (t) => ((feil.textContent = t), feil.classList.remove('hidden'));
	slot.onclick = async (ev) => {
		ev.stopPropagation();
		const fb = ev.target.closest('[data-fmt-knapp]');
		if (fb) {
			const f = fb.dataset.fmtKnapp;
			valgt.has(f) ? valgt.delete(f) : valgt.add(f);
			fb.outerHTML = fmtKnapp(f, valgt.has(f));
			return;
		}
		const sv = ev.target.closest('[data-ses-valg]');
		if (sv) {
			const n = Number(sv.dataset.sesValg);
			valgteSes.has(n) ? valgteSes.delete(n) : valgteSes.add(n);
			sv.outerHTML = sesKnapp(n);
			const navn = slot.querySelector('[data-f="edition"]');
			if (navn && (!navn.value.trim() || navn.value === autoNavn)) navn.value = autoNavn = sesongNavn([...valgteSes]);
			return;
		}
		if (ev.target.closest('[data-sk-avbryt]')) return (slot.innerHTML = '');
		const slett = ev.target.closest('[data-sk-slett]');
		if (slett) {
			if (slett.dataset.sure !== '1') return (slett.dataset.sure = '1'), (slett.textContent = 'Trykk igjen for å slette');
			try {
				await api(`/api/library/editions/${await utgaveId(e)}`, { method: 'DELETE' });
				(opt.onDeleted || opt.onDone)();
			} catch (err) {
				slett.textContent = err.message;
			}
			return;
		}
		const lagre = ev.target.closest('[data-sk-lagre]');
		if (!lagre) return;
		if (!valgt.size) return vis('Velg minst ett format.');
		const body = { format: [...valgt].join('|') };
		slot.querySelectorAll('[data-f]').forEach((el) => (body[el.dataset.f] = el.value));
		body.semi = !!slot.querySelector('[data-semi]')?.checked; // punkt 501
		const lenke = String(body.lenke || '').trim();
		delete body.lenke;
		// Endrede sesonger og et eget navn («Steelbook»): sesongene legges bak navnet, så de ikke blir borte
		const sesTekst = sesongNavn([...valgteSes]);
		const endret = [...valgteSes].sort().join() !== [...fraFør].sort().join();
		if (serie && sesTekst && endret && String(body.edition || '').trim() && !String(body.edition).includes(sesTekst)) body.edition = `${String(body.edition).trim()} – ${sesTekst}`;
		else if (serie && sesTekst && !String(body.edition || '').trim()) body.edition = sesTekst;
		if (lenke && !/^https:\/\//i.test(lenke)) return vis('Butikklenken må begynne med https://');
		body.note = [body.note, ...m.andre.map((u) => `Kilde: ${u}`), lenke && `Kilde: ${lenke}`].filter(Boolean).join('\n');
		const films = velger.films();
		const ids = films.map((f) => f.id);
		const før = startFilmer.map((f) => f.id).join(',');
		if (films.length > 1 && !String(body.edition).trim()) return vis('Skriv navnet på box setet.');
		lagre.disabled = true;
		try {
			let eid;
			if (e) {
				eid = await utgaveId(e);
				await api(`/api/library/editions/${eid}`, { method: 'PUT', body: JSON.stringify(body) });
			} else {
				const libId = ids.includes(opt.libId) ? opt.libId : ids[0];
				eid = (await api(`/api/library/${libId}/editions`, { method: 'POST', body: JSON.stringify(body) })).id;
			}
			// Filmene: hele listen sendes; er filmen utgaven står under tatt ut, flytter serveren box setet (punkt 433)
			if (ids.join(',') !== før || (!e && films.length > 1)) await api(`/api/library/editions/${eid}/films`, { method: 'PUT', body: JSON.stringify({ library_ids: ids, all: true }) });
			if (lenke && lenke !== m.lenke) {
				lagre.textContent = 'Henter tekst og bilder …';
				const r = await api(`/api/library/editions/${eid}/shop`, { method: 'POST', body: JSON.stringify({ url: lenke }) }).catch((err) => ({ errors: [err.message] }));
				if (r.errors?.length) alertLite(`Lagret, men noe kunne ikke hentes fra lenken: ${r.errors.join('; ')}`);
			}
			opt.onDone(eid);
		} catch (err) {
			lagre.disabled = false;
			vis(err.message);
		}
	};
	slot.querySelector('input')?.focus();
}

// ---------- Velg filmer (box set) ----------
// Liste med nummer, ↑ for å flytte opp og × for å ta ut, og søk i biblioteket. Finnes ikke filmen der, kan eieren søke hos
// TMDB og legge den i biblioteket med samme format (punkt 433). opt: { owner, films, format(), onChange(films) }.
function filmVelger(el, opt) {
	let films = opt.films.map((f) => ({ ...f }));
	const egen = opt.owner === myLibrary;
	el.innerHTML = `
		<ol data-fv-liste class="space-y-1"></ol>
		<input data-fv-q placeholder="Søk i biblioteket for å legge til en film" autocomplete="off" class="${feltKlasse}">
		<div data-fv-treff class="mt-1 space-y-1"></div>`;
	const liste = el.querySelector('[data-fv-liste]');
	const treff = el.querySelector('[data-fv-treff]');
	const q = el.querySelector('[data-fv-q]');
	const tegn = () => {
		liste.innerHTML = films
			.map(
				(f, i) =>
					`<li class="flex items-center gap-1 text-slate-100"><span class="w-5 shrink-0 text-right text-slate-400">${i + 1}</span><span class="min-w-0 flex-1 truncate px-1">${esc(f.title || 'Denne filmen')} ${f.year ? `(${esc(f.year)})` : ''}</span>${i ? `<button type="button" data-fv-opp="${i}" class="px-2 min-h-[40px] text-slate-400 hover:text-white" aria-label="Flytt opp">${ik('chevron-up')}</button>` : ''}${films.length > 1 ? `<button type="button" data-fv-ut="${i}" class="px-2 min-h-[40px] text-slate-400 hover:text-white" aria-label="Ta ut">${ik('x')}</button>` : ''}</li>`,
			)
			.join('');
		opt.onChange?.(films);
	};
	const leggTil = (f) => {
		if (!films.some((x) => x.id === f.id)) films.push(f);
		q.value = '';
		treff.innerHTML = '';
		tegn();
	};
	let timer;
	q.addEventListener('input', () => {
		clearTimeout(timer);
		const s = q.value.trim();
		if (s.length < 2) return (treff.innerHTML = '');
		timer = setTimeout(async () => {
			try {
				const { results } = await api(`/api/library?owner=${encodeURIComponent(opt.owner)}&q=${encodeURIComponent(s)}&limit=8&count=0`);
				treff.innerHTML =
					results
						.filter((r) => !films.some((f) => f.id === r.id))
						.map((r) => `<button type="button" data-fv-lib="${r.id}" data-t="${esc(r.tmdb_title || r.title)}" data-y="${esc(r.year || '')}" class="block w-full text-left rounded-lg border border-slate-700 px-3 min-h-[40px] text-slate-100">${ik('plus')} ${esc(r.tmdb_title || r.title)} ${r.year ? `(${esc(r.year)})` : ''} <span class="text-xs text-slate-500">${esc(String(r.formats || '').split('|').map(fmtLabel).join(' · '))}</span></button>`)
						.join('') + (egen ? `<button type="button" data-fv-tmdb class="block w-full text-left rounded-lg px-3 min-h-[40px] text-sm text-sky-300 underline">Finnes ikke i biblioteket? Søk hos TMDB etter «${esc(s)}»</button>` : '');
			} catch {}
		}, 250);
	});
	el.addEventListener('click', async (ev) => {
		const b = ev.target.closest('button');
		if (!b || !el.contains(b)) return;
		ev.stopPropagation();
		if (b.dataset.fvOpp) {
			const i = Number(b.dataset.fvOpp);
			[films[i - 1], films[i]] = [films[i], films[i - 1]];
			return tegn();
		}
		if (b.dataset.fvUt) {
			films.splice(Number(b.dataset.fvUt), 1);
			return tegn();
		}
		if (b.dataset.fvLib) return leggTil({ id: Number(b.dataset.fvLib), title: b.dataset.t, year: b.dataset.y });
		if (b.hasAttribute('data-fv-tmdb')) {
			treff.innerHTML = '<p class="text-sm text-slate-400">Søker hos TMDB …</p>';
			try {
				const { results } = await api(`/api/search?q=${encodeURIComponent(q.value.trim())}&kinds=movie`);
				treff.innerHTML =
					results
						.slice(0, 8)
						.map((r) => `<button type="button" data-fv-ny="${r.id}" data-t="${esc(r.title)}" data-y="${esc(r.year || '')}" class="block w-full text-left rounded-lg border border-slate-700 px-3 min-h-[40px] text-slate-100">${ik('plus')} ${esc(r.title)} ${r.year ? `(${esc(r.year)})` : ''} <span class="text-xs text-slate-500">legg i biblioteket</span></button>`)
						.join('') || '<p class="text-sm text-slate-400">Ingen treff hos TMDB.</p>';
			} catch (err) {
				treff.innerHTML = `<p class="text-sm text-red-400">${esc(err.message)}</p>`;
			}
			return;
		}
		if (b.dataset.fvNy) {
			b.disabled = true;
			b.textContent = 'Legger i biblioteket …';
			try {
				const r = await api('/api/admin/library/add', { method: 'POST', body: JSON.stringify({ tmdb_id: Number(b.dataset.fvNy), media_type: 'movie', formats: [opt.format()] }) });
				leggTil({ id: r.library_id, title: r.title, year: r.year });
			} catch (err) {
				b.textContent = err.message;
			}
		}
	});
	tegn();
	return { films: () => films };
}

// Etter endring: formatene i biblioteket kan ha endret seg, så merket og Bibliotek tegnes på nytt
function editionsChanged() {
	if (typeof bildeVer !== 'undefined') bildeVer = Date.now(); // ny forside vises i Bibliotek (punkt 456)
	if (typeof currentModalMovie !== 'undefined' && currentModalMovie) {
		const mt = currentModalMovie.media_type === 'tv' ? 'tv' : 'movie';
		refreshLibBadge(currentModalMovie, mt);
	}
	if (!$('#tab-library').classList.contains('hidden')) loadLibrary(true);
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
			: (r.format ? [r.format] : fmts).map((f) => `<button type="button" data-lr="${r.id}" data-lr-fmt="${esc(f)}" class="min-h-[40px] rounded-lg border border-slate-700 px-3 text-sm text-slate-200 hover:text-white">${ik('plus')} ${esc(f)}</button>`).join('');
		return `<div class="rounded-lg border border-slate-700 bg-slate-900 p-2 flex gap-3">
			${r.image ? `<img src="${esc(r.image)}" alt="" loading="lazy" class="h-16 w-12 shrink-0 rounded-sm object-cover">` : ''}
			<div class="min-w-0 flex-1"><div class="text-sm font-semibold">${esc(r.label)}</div>
				<div class="text-xs text-slate-400">${esc(r.title)}${info ? ` · ${info}` : ''}</div>
				${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener" class="text-xs text-slate-400 underline">Se hos labelen</a>` : ''}
				<div class="mt-2 flex flex-wrap items-center gap-2">${btns}</div></div></div>`;
	};
	const tom = d.catalog_size
		? '<p class="text-sm text-slate-400">Fant ingen utgivelser av filmen i katalogen. Har du en butikklenke, velg «Fra butikklenke» under «Legg til utgave».</p>'
		: '<p class="text-sm text-slate-400">Labelkatalogen er ikke hentet ennå. Den fylles i nattjobben, eller av admin med «Hent labelkatalogen».</p>';
	slot.innerHTML = `
		<div class="rounded-lg border border-slate-700 bg-slate-800 p-3 space-y-2">
			<div class="flex items-center"><div class="font-semibold text-sm">Utgivelser fra labels</div><button type="button" data-lr-close class="ml-auto text-slate-400 underline min-h-[40px]">Lukk</button></div>
			${d.releases.length ? `<p class="text-xs text-slate-400">Trykk på formatet du har.</p>${d.releases.map(line).join('')}` : tom}
			<p data-lr-msg class="text-sm hidden"></p>
			<p class="text-xs text-slate-500">Criterion-listen er fra Wikipedia (CC BY-SA), de andre fra labelenes egne nettbutikker.</p>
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

// Bilder av utgaven (punkt 358): forside, bakside og andre. Trykk på et bilde for å se det stort. «Hent fra lenke» er
// erstattet av feltet «Butikklenke» i skjemaet (punkt 433).
const IMG_LABEL = { front: 'Forside', back: 'Bakside', other: 'Annet' };

function editionImages(e, canEdit) {
	const imgs = e.images || [];
	if (!imgs.length && !canEdit) return '';
	const has = (k) => imgs.some((i) => i.kind === k);
	const upBtn = (kind, label) =>
		`<button type="button" data-img-up="${e.id}" data-fmt="${esc(e.format)}" data-kind="${kind}" class="min-h-[40px] rounded-lg border border-slate-700 px-3 text-sm text-slate-300 hover:text-white">${ik('camera')} ${label}</button>`;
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
			${canEdit ? `<div class="mt-1 flex flex-wrap gap-2">${upBtn('front', has('front') ? 'Ny forside' : 'Forside')}${upBtn('back', has('back') ? 'Ny bakside' : 'Bakside')}${upBtn('other', 'Annet bilde')}</div>` : ''}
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
