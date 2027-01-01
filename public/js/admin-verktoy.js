// Lagre fil, sikkerhetskopi, gjenoppretting og admin-verktøy for biblioteket (medvirkende, filminfo, fyll inn, kryssjekk, CLZ- og Plex-import).
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.

/* ---------- Lagre fil (også i hjemskjerm-appen på iPhone) ---------- */
// I appen lagt til på hjemskjermen åpner iOS en vanlig nedlasting i en forhåndsvisning uten
// lukkeknapp, og brukeren blir sittende fast. Der bruker vi delingsarket (navigator.share) i stedet.
const isStandalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
async function saveFile(blob, name) {
	const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
	if (isStandalone() && navigator.canShare?.({ files: [file] })) {
		try {
			await navigator.share({ files: [file] });
			return;
		} catch (err) {
			if (err.name === 'AbortError') return; // brukeren lukket delingsarket
			// Safari krever et ferskt trykk når hentingen tok tid: vis en knapp som deler ved trykk
			if (err.name === 'NotAllowedError') return shareButton(file);
		}
	}
	const a = document.createElement('a');
	a.href = URL.createObjectURL(blob);
	a.download = name;
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function shareButton(file) {
	document.getElementById('share-file')?.remove();
	const b = document.createElement('button');
	b.id = 'share-file';
	b.className = 'fixed bottom-5 left-4 right-4 z-50 rounded-full bg-amber-400 px-4 py-3 text-base font-semibold text-slate-900 shadow-lg';
	b.innerHTML = `${ik('share')} Lagre eller del ${esc(file.name)}`;
	b.addEventListener('click', () => {
		b.remove();
		navigator.share({ files: [file] }).catch(() => {});
	});
	document.body.append(b);
	setTimeout(() => b.remove(), 60000);
}

// «Last ned mitt bibliotek»: hentes med fetch slik at iPhone-appen kan bruke delingsarket
$('#lib-export').addEventListener('click', async (e) => {
	e.preventDefault();
	const a = e.currentTarget;
	const label = a.textContent;
	try {
		a.textContent = 'Henter …';
		const res = await fetch('/api/library/export');
		if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Noe gikk galt');
		const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] || 'filmtip-bibliotek.csv';
		await saveFile(await res.blob(), name);
	} catch (err) {
		alert(err.message);
	} finally {
		a.textContent = label;
	}
});

/* ---------- Sikkerhetskopi (admin) ---------- */
// Laster ned en fersk kopi (alle tabeller unntatt PIN-er) og viser de nattlige kopiene i skyen (R2)
$('#backup').addEventListener('click', async () => {
	const status = $('#import-status');
	try {
		status.textContent = 'Lager sikkerhetskopi…';
		const res = await fetch('/api/admin/backup');
		if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Noe gikk galt');
		const blob = await res.blob();
		await saveFile(blob, `filmtip-sikkerhetskopi-${new Date().toLocaleDateString('sv-SE')}.json`);
		status.textContent = '';
		const { results } = await api('/api/admin/backups').catch(() => ({ results: [] }));
		alert(
			`Sikkerhetskopien er lastet ned (${Math.round(blob.size / 1024)} kB). Legg den gjerne i Google Drive eller på PC-en.` +
				(results.length ? `\n\nNattlige kopier i skyen: ${results.length}, siste ${results[0].key.replace('natt/', '').replace('.json', '')}.` : '\n\nIngen nattlige kopier i skyen ennå (den første lages i natt).'),
		);
	} catch (err) {
		status.textContent = '';
		alert('Sikkerhetskopi feilet: ' + err.message);
	}
});

/* ---------- Gjenoppretting fra sikkerhetskopi (admin) ---------- */
const RESTORE_LABEL = {
	library: 'Bibliotek', covers: 'Egne cover', recommendations: 'Anbefalinger', rec_comments: 'Kommentarer (anbefalinger)', film_comments: 'Kommentarer (filmer)', ratings: 'Karakterer',
	seen_films: 'Sett', viewings: 'Visninger', film_lists: 'Lister', film_list_items: 'Filmer i lister', film_list_members: 'Samarbeid om lister',
	movie_nights: 'Filmkvelder', wishes: 'Ønsker (filmkveld)', wish_votes: 'Stemmer (filmkveld)', night_rsvps: 'Påmeldinger (filmkveld)', night_invites: 'Inviterte (filmkveld)', watchlist: 'Vil se',
	library_people: 'Medvirkende (bibliotek)',
	// Punkt 370: resten av tabellene i kopien kan også legges tilbake
	library_editions: 'Utgaver', edition_films: 'Filmer i box set', import_fix: 'Rettede treff (import)', genre_edits: 'Rettede sjangre', film_tags: 'Tagger',
	genre_rules: 'Sjangerregler', user_access: 'Tilgang per bruker', app_users: 'Brukere lagt til i Admin', buy_wishes: 'Kjøpeønsker', loans: 'Utlån', boxset_katalog: 'Box set-liste fra CLZ', boxset_svar: 'Svar på box set-forslag', sesong_uten_disk: 'Sesonger ikke utgitt på disk', prove_svar: 'Svar på «Ting å prøve»', ref_tekster: 'Tekster i Referanselister', stat_goals: 'Årsmål (statistikk)', follows: 'Personer man følger', notices: 'Varsler om nytt',
};
let restoreData = null;
let restoreBusy = false;
function closeRestore() {
	if (restoreBusy) return;
	$('#restore-modal').classList.add('hidden');
	restoreData = null;
}
$('#restore').addEventListener('click', () => $('#restore-file').click());
$('#restore-file').addEventListener('change', async (e) => {
	const file = e.target.files[0];
	e.target.value = '';
	if (!file) return;
	try {
		const data = JSON.parse(await file.text());
		if (data?.app !== 'filmtips' || !data.tables) throw new Error('Dette er ikke en sikkerhetskopi fra Filmtip.');
		restoreData = data;
		const when = data.created ? new Date(data.created).toLocaleString('nb-NO') : 'ukjent tidspunkt';
		$('#restore-info').textContent = `${file.name} · tatt ${when}`;
		// Advarsel (punkt 165): gjenoppretting gjelder alle brukerne. Vis bibliotekene per eier i kopien og nå.
		await loadOwners().catch(() => {});
		const inCopy = {};
		for (const r of data.tables.library || []) inCopy[r.owner || 'Hallgeir'] = (inCopy[r.owner || 'Hallgeir'] || 0) + 1;
		const now = Object.fromEntries(libOwners.map((o) => [o.owner, o.n]));
		const fmtBy = (by) => Object.entries(by).sort((a, b) => ownersFirst(a[0], b[0])).map(([o, n]) => `${esc(ownerIni(o))} ${n.toLocaleString('nb-NO')}`).join(' · ') || 'ingen';
		$('#restore-tables').innerHTML =
			`<div class="mb-2 rounded-lg bg-red-900/40 p-2 text-sm text-red-200">${ik('triangle-alert')} Gjenoppretting legger tilbake tabellene for <b>alle brukerne</b>, ikke bare deg. Det andre har lagt inn etter at kopien ble tatt, forsvinner.<br>Bibliotek i kopien: ${fmtBy(inCopy)}<br>Bibliotek nå: ${fmtBy(now)}</div>` +
			Object.keys(RESTORE_LABEL)
				.filter((t) => Array.isArray(data.tables[t]))
				.map((t) => `<label class="flex items-center gap-2"><input type="checkbox" data-restore-table="${t}" /> ${esc(RESTORE_LABEL[t])} <span class="text-slate-400">(${data.tables[t].length} ${data.tables[t].length === 1 ? 'rad' : 'rader'})</span></label>`)
				.join('');
		$('#restore-confirm').value = '';
		$('#restore-status').textContent = '';
		$('#restore-go').disabled = true;
		$('#restore-modal').classList.remove('hidden');
	} catch (err) {
		alert('Kunne ikke lese filen: ' + err.message);
	}
});
const restoreReady = () => ($('#restore-go').disabled = restoreBusy || $('#restore-confirm').value.trim() !== 'GJENOPPRETT' || !$('#restore-tables input:checked'));
$('#restore-confirm').addEventListener('input', restoreReady);
$('#restore-tables').addEventListener('change', restoreReady);
$('#restore-cancel').addEventListener('click', closeRestore);
$('#restore-go').addEventListener('click', async () => {
	const tables = [...document.querySelectorAll('#restore-tables input:checked')].map((i) => i.dataset.restoreTable);
	if (!restoreData || !tables.length) return;
	const st = $('#restore-status');
	restoreBusy = true;
	restoreReady();
	try {
		st.className = 'text-sm text-slate-300';
		st.textContent = 'Tar en ny sikkerhetskopi først…';
		const { safety } = await api('/api/admin/restore/start', { method: 'POST', body: '{}' });
		for (const t of tables) {
			const rows = restoreData.tables[t];
			const size = t === 'covers' ? 10 : 200; // cover er store (bilder)
			for (let i = 0; i === 0 || i < rows.length; i += size) {
				st.textContent = `${RESTORE_LABEL[t]}: ${Math.min(i + size, rows.length)} / ${rows.length}`;
				const body = JSON.stringify({ table: t, clear: i === 0, rows: rows.slice(i, i + size) });
				try {
					await api('/api/admin/restore/table', { method: 'POST', body });
				} catch {
					await api('/api/admin/restore/table', { method: 'POST', body }); // ett nytt forsøk
				}
			}
		}
		st.className = 'text-sm text-emerald-300';
		st.textContent = `✓ Ferdig. Kopien fra før gjenopprettingen ligger i skyen som ${safety}.`;
		restoreBusy = false;
		$('#restore-confirm').value = '';
		restoreReady();
		if (tables.includes('library') && !tables.includes('library_people'))
			alert('Biblioteket er gjenopprettet. Trykk «Hent medvirkende» for å hente skuespillere og annet på nytt hvis noe mangler.');
	} catch (err) {
		restoreBusy = false;
		restoreReady();
		st.className = 'text-sm text-red-400';
		st.textContent = 'Stoppet: ' + err.message + ' Kjør gjenopprettingen på nytt med samme fil.';
	}
});

/* ---------- Hent medvirkende til biblioteket (admin) ---------- */
// Fyller tabellen library_people (regi, foto, manus, skuespillere) fra TMDB, 8 filmer om gangen. Kan avbrytes og kjøres videre senere.
$('#fill-people').addEventListener('click', async () => {
	if (!confirm('Hente medvirkende (skuespillere, foto, manus og regi) fra TMDB for filmene i biblioteket? Første gang tar det 15–20 minutter. Siden må stå åpen; du kan fortsette senere der den slapp.')) return;
	const status = $('#import-status');
	let films = 0;
	let people = 0;
	let failed = 0;
	try {
		for (;;) {
			let r;
			try {
				r = await api('/api/admin/library/people', { method: 'POST', body: '{}' });
			} catch {
				r = await api('/api/admin/library/people', { method: 'POST', body: '{}' }); // ett nytt forsøk
			}
			films += r.films;
			people += r.people;
			failed += r.failed;
			status.textContent = `Henter medvirkende… ${films} filmer ferdig, ${r.left} igjen`;
			if (!r.films || !r.left) break;
		}
		// Søkenøkler (navn og titler uten aksenter og tegn) for rader som mangler dem; første gang ca. 120 000 rader
		for (let i = 0; i < 200; i++) {
			const k = await api('/api/admin/library/keys', { method: 'POST', body: '{}' });
			status.textContent = `Lager søkenøkler… ${k.left} igjen`;
			if (!k.done || !k.left) break;
		}
		status.textContent = '';
		alert(`Ferdig. ${films} filmer, ${people} medvirkende lagret.${failed ? `\n${failed} filmer kunne ikke hentes fra TMDB.` : ''}`);
	} catch (err) {
		status.textContent = '';
		alert('Stoppet: ' + err.message + '\nTrykk «Hent medvirkende» igjen for å fortsette der den slapp.');
	}
});

/* ---------- Hent filminfo (admin, punkt 180 og 195) ---------- */
// Sjanger, regissør, spilletid, land, språk og TMDB-snitt fra TMDB til tabellen film_info, 40 filmer om gangen, for alle filmer
// i Sett, Vil se, lister og biblioteket (fra punkt 219). Gjør nedtrekkene over listene og statistikken komplette. Kan avbrytes og kjøres videre senere.
$('#fill-info').addEventListener('click', async () => {
	if (!confirm('Hente sjanger, regissør, spilletid, land, språk og TMDB-snitt fra TMDB for filmene i Sett, Vil se, lister og biblioteket? Første gang etter at biblioteket ble tatt med kan det ta 10–30 minutter. Siden må stå åpen; du kan fortsette senere der den slapp.')) return;
	const status = $('#import-status');
	let films = 0;
	let failed = 0;
	try {
		for (;;) {
			let r;
			try {
				r = await api('/api/admin/film-info', { method: 'POST', body: '{}' });
			} catch {
				r = await api('/api/admin/film-info', { method: 'POST', body: '{}' }); // ett nytt forsøk
			}
			films += r.films;
			failed += r.failed;
			status.textContent = `Henter filminfo… ${films} filmer ferdig, ${r.left} igjen`;
			if (!r.films || !r.left) break;
		}
		status.textContent = '';
		alert(`Ferdig. ${films} filmer hentet.${failed ? `\n${failed} filmer kunne ikke hentes fra TMDB.` : ''}`);
	} catch (err) {
		status.textContent = '';
		alert('Stoppet: ' + err.message + '\nTrykk «Hent filminfo» igjen for å fortsette der den slapp.');
	}
});

/* ---------- Manglende plakater i listene (admin, punkt 583) ---------- */
// Filmer i listene med TMDB-id men uten plakat (mest festivallistene) får plakaten fra TMDB. 25 filmer per kall.
$('#fill-posters').addEventListener('click', async () => {
	if (!confirm('Hente plakater fra TMDB for filmene i listene som står uten plakat? Det rører bare filmer uten plakat og tar noen minutter. Siden må stå åpen.')) return;
	const status = $('#import-status');
	let etter = 0;
	let fylt = 0;
	const uten = [];
	const feilet = [];
	try {
		for (;;) {
			let r;
			try {
				r = await api('/api/admin/plakater/hent', { method: 'POST', body: JSON.stringify({ etter }) });
			} catch {
				r = await api('/api/admin/plakater/hent', { method: 'POST', body: JSON.stringify({ etter }) }); // ett nytt forsøk
			}
			fylt += r.fylt;
			uten.push(...r.uten);
			feilet.push(...(r.feilet || []));
			etter = r.etter;
			status.textContent = `Henter plakater… ${fylt} funnet, ${r.igjen} filmer igjen`;
			if (!r.sjekket || !r.igjen) break;
		}
		status.textContent = '';
		alert(`Ferdig. ${fylt} filmer fikk plakat.${uten.length ? `\n${uten.length} filmer har ingen plakat hos TMDB. Last opp en selv med «Last opp plakat» i filmvinduet.` : ''}${feilet.length ? `\n${feilet.length} filmer fikk ikke svar fra TMDB. Trykk «Hent plakater» igjen om litt.` : ''}`);
		if (typeof listId !== 'undefined' && listId) openList(listId);
	} catch (err) {
		status.textContent = '';
		alert('Stoppet: ' + err.message + '\nTrykk «Hent plakater» igjen for å prøve på nytt.');
	}
});

/* ---------- IMDb-karakterer (admin, punkt 295) ---------- */
// Skjer av seg selv hver natt (800 nye IMDb-id-er per natt). Knappen henter IMDb-id for alle filmer som mangler, 40 om gangen,
// og leser så IMDbs datasett med en gang.
$('#fill-imdb').addEventListener('click', async () => {
	const st = await api('/api/admin/imdb').catch(() => null);
	const sist = st?.fetched_at ? `Sist hentet: ${st.fetched_at} (UTC), ${st.ratings} karakterer lagret, ${st.ids} filmer med IMDb-id.` : 'Ikke hentet ennå.';
	if (!confirm(`IMDb-karakterer hentes av seg selv hver natt. ${sist}\n\nHente IMDb-id for filmene som mangler og lese IMDbs datasett nå? Første gang kan det ta 10–20 minutter. Siden må stå åpen.`)) return;
	const status = $('#import-status');
	let done = 0;
	try {
		for (;;) {
			let r;
			try {
				r = await api('/api/admin/imdb/ids', { method: 'POST', body: '{}' });
			} catch {
				r = await api('/api/admin/imdb/ids', { method: 'POST', body: '{}' }); // ett nytt forsøk
			}
			done += r.done;
			status.textContent = `Henter IMDb-id… ${done} ferdig, ${r.left} igjen`;
			if (!r.done || !r.left) break;
		}
		status.textContent = 'Leser IMDbs datasett…';
		const r = await api('/api/admin/imdb/refresh', { method: 'POST', body: '{}' });
		status.textContent = '';
		imdbCache.clear();
		alert(`Ferdig. ${r.rows} IMDb-karakterer lagret (${r.wanted} filmer med IMDb-id i appen).`);
	} catch (err) {
		status.textContent = '';
		alert('Stoppet: ' + err.message + '\nTrykk «IMDb-karakterer» igjen for å fortsette der den slapp.');
	}
});

/* ---------- Labelkatalogen (admin, punkt 423 og 468) ---------- */
// Leses av seg selv om natten. Vinduet viser hver label med antall utgivelser og strekkoder, og henter én eller alle nå.
async function renderLabels(melding = '') {
	const box = $('#labels-box');
	box.innerHTML = '<div class="mt-2 rounded-lg border border-slate-700 p-3 text-sm text-slate-400">Henter …</div>';
	try {
		const { kilder } = await api('/api/admin/labels');
		const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-200 hover:text-white';
		const dato = (t) => (t ? new Date(t.replace(' ', 'T') + 'Z').toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }) : 'aldri');
		box.innerHTML = `
			<div class="mt-2 rounded-lg border border-slate-700 p-3 text-sm text-slate-300 space-y-3">
				<div class="flex items-baseline justify-between gap-2"><b class="text-slate-100">Labelkatalogen</b><button type="button" data-lb-close class="px-2 text-slate-500 hover:text-white" aria-label="Lukk">✕</button></div>
				<p class="text-xs text-slate-500">Leses av seg selv om natten. Strekkodene hentes 200 per label hver natt; «Hent» tar 150 med en gang.</p>
				${melding ? `<p class="text-xs text-slate-300">${esc(melding)}</p>` : ''}
				${kilder
					.map(
						(k) => `<div class="flex flex-wrap items-center justify-between gap-2">
					<div class="min-w-0"><div class="font-semibold text-slate-100">${esc(k.navn)}</div>
					<div class="text-xs text-slate-500">${k.utgivelser} utgivelser · lest ${dato(k.sist)}${k.strekkoder ? ` · strekkode på ${k.med_kode} (${k.sjekket} av ${k.utgivelser} sjekket)` : ' · ingen strekkoder hos kilden'}</div></div>
					<button type="button" data-lb-run="${esc(k.id)}" class="${btn}">Hent</button>
				</div>`,
					)
					.join('')}
				<button type="button" data-lb-run="" class="rounded-lg bg-amber-400 px-3 py-1.5 font-semibold text-slate-900">Hent alle</button>
			</div>`;
	} catch (err) {
		box.innerHTML = `<div class="mt-2 rounded-lg border border-slate-700 p-3 text-sm text-red-300">${esc(err.message)}</div>`;
	}
}
$('#fill-labels').addEventListener('click', () => {
	const box = $('#labels-box');
	box.classList.toggle('hidden');
	if (!box.classList.contains('hidden')) renderLabels();
});
$('#labels-box').addEventListener('click', async (e) => {
	if (e.target.closest('[data-lb-close]')) return $('#labels-box').classList.add('hidden');
	const b = e.target.closest('[data-lb-run]');
	if (!b) return;
	const kilde = b.dataset.lbRun;
	$('#labels-box').querySelectorAll('[data-lb-run]').forEach((x) => (x.disabled = true));
	b.textContent = kilde ? 'Henter …' : 'Henter alle (opptil et par minutter) …';
	try {
		const r = await api('/api/admin/labels/run', { method: 'POST', body: JSON.stringify(kilde ? { kilde } : {}) });
		renderLabels(Object.entries(r).map(([k, v]) => `${k}: ${v}`).join(' · '));
	} catch (err) {
		renderLabels('Stoppet: ' + err.message);
	}
});

/* ---------- Fyll inn manglende opplysninger (admin) ---------- */
// Titler med TMDB-treff som mangler år, regissør, spilletid eller plakat (f.eks. Plex-filer som fikk treff senere)
$('#fill-missing').addEventListener('click', async () => {
	if (!confirm('Fylle inn manglende år, regissør, spilletid og plakat fra TMDB for titlene i ditt bibliotek som har treff? Det som allerede står, endres ikke.')) return;
	const status = $('#import-status');
	let after = 0;
	let checked = 0;
	let filled = 0;
	try {
		for (;;) {
			status.textContent = `Fyller inn… (${checked} sjekket, ${filled} oppdatert)`;
			let r;
			try {
				r = await api('/api/admin/library/fill', { method: 'POST', body: JSON.stringify({ after_id: after }) });
			} catch {
				r = await api('/api/admin/library/fill', { method: 'POST', body: JSON.stringify({ after_id: after }) }); // ett nytt forsøk
			}
			checked += r.checked;
			filled += r.filled;
			after = r.last_id;
			if (!r.more) break;
		}
		status.textContent = '';
		alert(`Ferdig. ${checked} titler sjekket, ${filled} fikk nye opplysninger.${checked > filled ? '\nResten mangler opplysningene hos TMDB også (f.eks. TV-serier uten regissør).' : ''}`);
		if (!$('#tab-library').classList.contains('hidden')) loadLibrary(true);
	} catch (err) {
		status.textContent = '';
		alert('Feilet: ' + err.message);
	}
});

/* ---------- Match på nytt (admin) ---------- */
$('#rematch').addEventListener('click', async () => {
	if (!confirm('Kryssjekke titler uten treff og usikre treff i ditt bibliotek (regissør, alternative titler, OMDb og Wikidata)? Det tar flere minutter. Ikke lukk siden underveis.')) return;
	const status = $('#import-status');
	const tot = { exact: 0, fuzzy: 0, tv: 0, collection: 0, none: 0 };
	let after = 0;
	let done = 0;
	try {
		for (;;) {
			let r;
			try {
				r = await api('/api/admin/library/rematch', { method: 'POST', body: JSON.stringify({ after_id: after }) });
			} catch {
				r = await api('/api/admin/library/rematch', { method: 'POST', body: JSON.stringify({ after_id: after }) }); // ett nytt forsøk
			}
			if (!r.processed) break;
			for (const k of Object.keys(tot)) tot[k] += r[k];
			done += r.processed;
			after = r.last_id;
			status.textContent = `Matcher på nytt… ${done} sjekket, ${r.remaining} igjen`;
			if (!r.remaining) break;
		}
		status.textContent = '';
		alert(`Ferdig: ${done} sjekket.\nBekreftet eller nye treff: ${tot.exact}\nNye usikre treff: ${tot.fuzzy}\nMerket som samling: ${tot.collection}\nUendret: ${tot.none}`);
		if (!$('#tab-library').classList.contains('hidden')) loadLibrary(true);
	} catch (err) {
		status.textContent = '';
		alert('Matching feilet: ' + err.message);
	}
});

/* ---------- Import fra CLZ (admin) ---------- */
function parseCSV(text) {
	const rows = [];
	let row = [], field = '', q = false;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (q) {
			if (ch === '"') {
				if (text[i + 1] === '"') (field += '"', i++);
				else q = false;
			} else field += ch;
		} else if (ch === '"') q = true;
		else if (ch === ',') (row.push(field), (field = ''));
		else if (ch === '\n' || ch === '\r') {
			if (ch === '\r' && text[i + 1] === '\n') i++;
			row.push(field);
			field = '';
			if (row.some((x) => x !== '')) rows.push(row);
			row = [];
		} else field += ch;
	}
	if (field !== '' || row.length) (row.push(field), rows.push(row));
	return rows;
}

const FORMAT_MAP = { 'blu-ray disc': 'Blu-ray', '4k uhd': '4K UHD', dvd: 'DVD' };
const normFormat = (f) => FORMAT_MAP[f.trim().toLowerCase()] || (/^files?\b/i.test(f.trim()) ? 'Digital' : f.trim());

// Punkt 435: flere felt fra CLZ (eksporten 2026-12-27): strekkode, IMDb-lenke, label fra Title Extension og Tags,
// originaltittel og utgavedetaljer. Feltene er valgfrie; en eldre eksport med bare de gamle feltene virker som før.
function groupClz(rows) {
	const head = rows[0].map((h) => h.trim());
	const col = (n) => head.indexOf(n);
	const c = {
		t: col('Title'), y: col('Release Date'), g: col('Genres'), r: col('Runtime'), d: col('Director'), f: col('Format'), s: col('Distributor'), a: col('Added Date'),
		bc: col('Barcode'), im: col('IMDb Url'), tv: col('Is TV Series'), te: col('Title Extension'), tg: col('Tags'), ot: col('Original Title'),
		ed: col('Edition'), pk: col('Packaging'), nd: col('Nr Discs'), er: col('Edition Release Date'), ex: col('Extras'), bs: col('Box Set'),
	};
	if (c.t < 0 || c.f < 0) throw new Error('Fant ikke kolonnene Title og Format. Er dette en CLZ-eksport?');
	const v = (r, i) => (i < 0 ? '' : (r[i] ?? '').trim());
	const map = new Map();
	const boxes = new Map();
	for (const r of rows.slice(1)) {
		const title = v(r, c.t);
		if (!title) continue;
		const year = Number((v(r, c.y).match(/\d{4}/) || [0])[0]) || 0;
		const key = `${title}\u0000${year}`;
		const item = map.get(key) || {
			title, year, formats: new Set(), genres: r[c.g], runtime: r[c.r], director: r[c.d], dist: new Set(), added_date: r[c.a],
			barcode: '', imdb: '', tv: false, title_ext: '', tags: '', original_title: '', edition: '', packaging: '', discs: '', released: '', extras: '',
		};
		const fmts = v(r, c.f).split('|').map((f) => f.trim()).filter(Boolean);
		for (const f of fmts) item.formats.add(normFormat(f));
		if (v(r, c.s)) item.dist.add(v(r, c.s));
		for (const [k, i] of [['barcode', c.bc], ['imdb', c.im], ['title_ext', c.te], ['tags', c.tg], ['original_title', c.ot], ['edition', c.ed], ['packaging', c.pk], ['discs', c.nd], ['released', c.er], ['extras', c.ex]])
			if (!item[k] && v(r, i)) item[k] = v(r, i);
		if (v(r, c.tv) === '1') item.tv = true;
		map.set(key, item);
		const bs = v(r, c.bs);
		if (bs) {
			const b = boxes.get(bs) || { name: bs, formats: new Set(), distributor: '', title_ext: '', tags: '', films: [] };
			for (const f of fmts) b.formats.add(normFormat(f));
			for (const [k, i] of [['distributor', c.s], ['title_ext', c.te], ['tags', c.tg]]) if (!b[k] && v(r, i)) b[k] = v(r, i);
			if (!b.films.some((f) => f.title === title && f.year === year)) b.films.push({ title, year, imdb: v(r, c.im) });
			boxes.set(bs, b);
		}
	}
	const items = [...map.values()]
		.filter((i) => i.formats.size)
		.map(({ formats, dist, ...i }) => ({ ...i, formats: [...formats].sort().join('|'), distributor: [...dist].join(' / ') }));
	const sets = [...boxes.values()].map((b) => ({ ...b, format: [...b.formats].join('|'), formats: undefined }));
	return { items, sets };
}

$('#import-clz').addEventListener('click', () => $('#clz-file').click());
$('#clz-file').addEventListener('change', async (e) => {
	const file = e.target.files[0];
	e.target.value = '';
	if (!file) return;
	const status = $('#import-status');
	try {
		const { items, sets } = groupClz(parseCSV((await file.text()).replace(/^﻿/, '')));
		if (!confirm(`Importere ${items.length} filmer fra ${file.name}? Dette tar noen minutter. Ikke lukk siden underveis.`)) return;
		const tot = { exact: 0, fuzzy: 0, none: 0, skipped: 0, detaljer: 0, merged: 0, skipped_box: 0 };
		const ulik = [];
		for (let i = 0; i < items.length; i += 8) {
			status.textContent = `Importerer ${Math.min(i + 8, items.length)} / ${items.length}…`;
			const batch = items.slice(i, i + 8);
			let res;
			try {
				res = await api('/api/admin/library/import', { method: 'POST', body: JSON.stringify({ items: batch }) });
			} catch {
				res = await api('/api/admin/library/import', { method: 'POST', body: JSON.stringify({ items: batch }) }); // ett nytt forsøk
			}
			for (const k of Object.keys(tot)) tot[k] += res[k] || 0;
			ulik.push(...(res.ulik || []));
		}
		// Box set i filen (punkt 435): forslag som brukeren godkjenner i boxset-forslag.js
		let forslag = [];
		for (let i = 0; i < sets.length; i += 40) {
			status.textContent = `Ser etter box set ${Math.min(i + 40, sets.length)} / ${sets.length}…`;
			const r = await api('/api/library/boxset-forslag/clz', { method: 'POST', body: JSON.stringify({ sets: sets.slice(i, i + 40) }) }).catch(() => ({ forslag: [] }));
			forslag = forslag.concat(r.forslag || []);
		}
		status.textContent = '';
		alert(
			`Ferdig: ${items.length} filmer.\nMatchet: ${tot.exact}\nUsikre treff: ${tot.fuzzy}\nIkke funnet i TMDB: ${tot.none}\nAllerede matchet (hoppet over): ${tot.skipped}` +
				(tot.detaljer ? `\nUtgaver med nye detaljer: ${tot.detaljer}` : '') +
				(tot.merged ? `\nFunnet med annen tittel (format lagt til): ${tot.merged}` : '') +
				(tot.skipped_box ? `\nBox set som finnes fra før (hoppet over): ${tot.skipped_box}` : '') +
				(forslag.length ? `\n\nFant ${forslag.length} box set i filen som ikke er lagt inn. De vises nå, så du kan velge.` : '') +
				(ulik.length ? `\n\n${ulik.length} filmer har ulik IMDb-id i CLZ og Filmtip. Listen vises nå.` : ''),
		);
		if (!$('#tab-library').classList.contains('hidden')) loadLibrary(true);
		if (forslag.length || ulik.length) visBoxsetForslag(forslag, { ulik, kilde: 'clz' });
	} catch (err) {
		status.textContent = '';
		alert('Import feilet: ' + err.message);
	}
});

/* ---------- Plex-import (admin) ---------- */
// Leser XML fra Plex (`/library/sections/<nr>/all?includeGuids=1`) i nettleseren. Bare titler, år, TMDB-/IMDb-id,
// spilletid, regissør og dato sendes til serveren (aldri noe Plex-token).
function parsePlex(text) {
	const doc = new DOMParser().parseFromString(text, 'application/xml');
	if (doc.querySelector('parsererror')) throw new Error('Filen er ikke gyldig XML. Lagre siden fra Plex som XML (Ctrl+S) og prøv igjen.');
	const videos = [...doc.querySelectorAll('Video')].filter((v) => (v.getAttribute('type') || 'movie') === 'movie');
	if (!videos.length) throw new Error('Fant ingen filmer i filen. Er det filmbiblioteket (type «movie») du har lagret?');
	const seen = new Set();
	const items = [];
	for (const v of videos) {
		const guids = [...v.querySelectorAll('Guid')].map((g) => g.getAttribute('id') || '');
		const tmdb = Number((guids.find((g) => g.startsWith('tmdb://')) || '').slice(7)) || 0;
		const imdb = (guids.find((g) => g.startsWith('imdb://')) || '').slice(7);
		const title = (v.getAttribute('title') || '').trim();
		const year = Number(v.getAttribute('year')) || 0;
		const key = tmdb ? `t${tmdb}` : `${title.toLowerCase()}\u0000${year}`;
		if (!title || seen.has(key)) continue;
		seen.add(key);
		const added = Number(v.getAttribute('addedAt')) || 0;
		items.push({
			title,
			year,
			tmdb_id: tmdb || null,
			imdb: imdb || null,
			runtime: Math.round((Number(v.getAttribute('duration')) || 0) / 60000) || null,
			director: [...v.querySelectorAll('Director')].map((d) => d.getAttribute('tag')).filter(Boolean).join(' | ') || null,
			added_date: added ? new Date(added * 1000).toISOString().slice(0, 10) : null,
		});
	}
	return { items, videos: videos.length };
}

// Sammenlign med biblioteket: hva finnes fra før (med eller uten Fil), og hva blir nytt
function plexPreview(items, lib) {
	const byTmdb = new Map();
	const byTitle = new Map();
	for (const r of lib) {
		if (r.tmdb_id && r.media_type === 'movie') byTmdb.set(r.tmdb_id, r);
		for (const t of [r.title, r.tmdb_title]) if (t) byTitle.set(`${t.toLowerCase()}\u0000${r.year}`, r);
	}
	const p = { hasFile: [], addFile: [], newWithId: [], newNoId: [] };
	for (const i of items) {
		const row = (i.tmdb_id && byTmdb.get(i.tmdb_id)) || byTitle.get(`${i.title.toLowerCase()}\u0000${i.year}`);
		if (row) (String(row.formats).split('|').includes('Digital') ? p.hasFile : p.addFile).push(i);
		else (i.tmdb_id ? p.newWithId : p.newNoId).push(i);
	}
	return p;
}

/* ---------- Sjangre → tagger (admin, punkt 258) ---------- */
// Flytt en sjanger som egentlig er en tagg (f.eks. «Criterion», et selskap) til taggene, eller fjern den («Foreign»).
// Regelen gjelder alle filmer nå og ved senere CLZ-import og TMDB-henting.
async function renderGenreRules() {
	const box = $('#genre-rules-box');
	box.innerHTML = '<p class="mt-2 text-sm text-slate-400">Henter…</p>';
	try {
		const [r, g] = await Promise.all([api('/api/admin/genre-rules'), api('/api/genres?raw=1')]);
		const done = new Set(r.rules.map((x) => x.genre.toLowerCase()));
		const count = new Map(g.genres.map((x) => [x.name.toLowerCase(), x.n]));
		const todo = r.suggestions.filter((s) => !done.has(s.genre.toLowerCase()) && count.has(s.genre.toLowerCase()));
		const what = (x) => (x.tag ? `→ tagg «${esc(x.tag)}»` : '→ fjernet');
		const btn = 'rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-200 hover:text-white';
		box.innerHTML = `
			<div class="mt-2 rounded-lg border border-slate-700 p-3 text-sm text-slate-300 space-y-3">
				<div class="flex items-baseline justify-between gap-2"><b class="text-slate-100">Sjangre → tagger</b><button type="button" data-gr-close class="px-2 text-slate-500 hover:text-white" aria-label="Lukk">✕</button></div>
				<p class="text-xs text-slate-500">Flytter sjangeren på alle filmer, også ved senere CLZ-import og TMDB-henting. Filmer uten TMDB-treff får ikke taggen (de mister bare sjangeren).</p>
				${
					todo.length
						? `<div><div class="mb-1 font-semibold">Forslag</div>${todo.map((s) => `<div>${esc(rawGenreName(s.genre))} (${count.get(s.genre.toLowerCase())}) ${what(s)}</div>`).join('')}<button type="button" data-gr-all class="mt-2 rounded-lg bg-amber-400 px-3 py-1.5 font-semibold text-slate-900">Bruk alle forslagene</button></div>`
						: ''
				}
				<form data-gr-form class="flex flex-wrap items-center gap-2">
					<select name="genre" class="min-w-0 rounded-lg bg-slate-800 border border-slate-700 px-2 py-1.5">${g.genres
						.map((x) => ({ ...x, label: rawGenreName(x.name) }))
						.sort((a, b) => a.label.localeCompare(b.label, 'nb'))
						.map((x) => `<option value="${esc(x.name)}">${esc(x.label)} (${x.n})</option>`)
						.join('')}</select>
					<input name="tag" maxlength="40" placeholder="Taggnavn (tomt = samme som sjangeren)" class="min-w-0 flex-1 rounded-lg bg-slate-900 border border-slate-700 px-2 py-1.5" />
					<button class="${btn}">Flytt til tagg</button>
					<button type="button" data-gr-remove class="${btn}">Fjern sjangeren</button>
				</form>
				${
					r.rules.length
						? `<div><div class="mb-1 font-semibold">Flyttet</div>${r.rules.map((x) => `<div class="flex items-center justify-between gap-2"><span>${esc(rawGenreName(x.genre))} ${what(x)}</span><button type="button" data-gr-forget="${esc(x.genre)}" class="text-xs text-slate-500 hover:text-white" title="Nye importer beholder sjangeren igjen; filmene som er endret, får den ikke tilbake">Glem regel</button></div>`).join('')}</div>`
						: ''
				}
			</div>`;
		const form = box.querySelector('[data-gr-form]');
		form.addEventListener('submit', async (e) => {
			e.preventDefault();
			const genre = form.elements.genre.value;
			const tag = form.elements.tag.value.trim() || genre;
			if (!confirm(`Flytte sjangeren «${rawGenreName(genre)}» til taggen «${tag}» på alle filmer?`)) return;
			await moveGenres([{ genre, tag }]);
		});
		box.querySelector('[data-gr-remove]').addEventListener('click', async () => {
			const genre = form.elements.genre.value;
			if (!confirm(`Fjerne sjangeren «${rawGenreName(genre)}» fra alle filmer, uten tagg?`)) return;
			await moveGenres([{ genre, tag: null }]);
		});
		box.querySelector('[data-gr-all]')?.addEventListener('click', async () => {
			if (!confirm(`Bruke forslagene?\n\n${todo.map((s) => `${rawGenreName(s.genre)} ${s.tag ? `→ ${s.tag}` : '→ fjernes'}`).join('\n')}`)) return;
			await moveGenres(todo);
		});
	} catch (err) {
		box.innerHTML = `<p class="mt-2 text-sm text-red-400">${esc(err.message)}</p>`;
	}
}
async function moveGenres(list) {
	const status = $('#import-status');
	let rows = 0;
	try {
		for (const [i, x] of list.entries()) {
			status.textContent = `Flytter ${rawGenreName(x.genre)} (${i + 1} av ${list.length})…`;
			rows += (await api('/api/admin/genre-rules', { method: 'POST', body: JSON.stringify(x) })).rows;
		}
		status.textContent = '';
		allGenresCache = null;
		allTagsCache = null;
		alert(`Ferdig. ${rows} endringer i biblioteket og filminfo.`);
	} catch (err) {
		status.textContent = '';
		alert('Stoppet: ' + err.message);
	}
	renderGenreRules();
}
$('#genre-rules').addEventListener('click', () => {
	const box = $('#genre-rules-box');
	box.classList.toggle('hidden');
	if (!box.classList.contains('hidden')) renderGenreRules();
});
$('#genre-rules-box').addEventListener('click', async (e) => {
	if (e.target.closest('[data-gr-close]')) return $('#genre-rules-box').classList.add('hidden');
	const f = e.target.closest('[data-gr-forget]');
	if (!f) return;
	await api(`/api/admin/genre-rules?genre=${encodeURIComponent(f.dataset.grForget)}`, { method: 'DELETE' });
	renderGenreRules();
});

/* ---------- Tilgang per bruker (admin, punkt 263) ---------- */
// Kryss av hvilke deler hver bruker ser. Søk og filmvinduet er alltid med, og admin ser alltid alt. Lagres med en gang.
// Serveren sperrer også delene som er slått av (403), og uten Bibliotek fjernes bibliotekmerkene fra svarene.
async function renderAccess() {
	const box = $('#access-box');
	box.innerHTML = '<p class="mt-2 text-sm text-slate-400">Henter…</p>';
	try {
		const { areas, users: navn, blocked: off } = await api('/api/admin/access');
		box.innerHTML = `
			<div class="mt-2 rounded-lg border border-slate-700 p-3 text-sm text-slate-300">
				<div class="flex items-baseline justify-between gap-2"><b class="text-slate-100">Tilgang per bruker</b><button type="button" data-ac-close class="px-2 text-slate-500 hover:text-white" aria-label="Lukk">✕</button></div>
				<p class="mt-1 text-xs text-slate-500">Fjern krysset for det en bruker ikke skal se. Søk og filmvinduet er alltid med, og admin ser alt. Lagres med en gang; brukeren ser endringen neste gang appen lastes.</p>
				<div class="mt-2 overflow-x-auto" data-no-swipe>
					<table class="text-sm">
						<thead><tr><th class="py-1 pr-3 text-left font-semibold">Navn</th>${areas.map((a) => `<th class="px-2 py-1 text-center text-xs font-semibold">${esc(a.label)}</th>`).join('')}</tr></thead>
						<tbody>${navn
							.map(
								(u) => `<tr class="border-t border-slate-800"><td class="py-1 pr-3 whitespace-nowrap">${esc(u)}</td>${areas
									.map(
										(a) =>
											`<td class="px-2 text-center"><label class="inline-flex min-h-[44px] min-w-[44px] items-center justify-center cursor-pointer"><input type="checkbox" data-ac-user="${esc(u)}" value="${a.key}" ${(off[u] ?? []).includes(a.key) ? '' : 'checked'} aria-label="${esc(u)}: ${esc(a.label)}" class="h-4 w-4 accent-amber-400" /></label></td>`,
									)
									.join('')}</tr>`,
							)
							.join('')}</tbody>
					</table>
				</div>
				<p data-ac-status class="mt-1 text-xs text-slate-500"></p>
				<form data-ac-new class="mt-3 border-t border-slate-700 pt-3">
					<b class="text-slate-100">Ny bruker</b>
					<p class="mt-1 text-xs text-slate-500">Personen velger navnet på innloggingssiden og lager PIN selv første gang. Navn kan ikke endres eller slettes senere.</p>
					<div class="mt-2 flex flex-wrap items-center gap-2">
						<input name="username" required maxlength="30" placeholder="Navn" autocomplete="off" class="min-w-0 flex-1 rounded-lg bg-slate-900 border border-slate-700 px-2 py-1.5" />
						<input name="initials" maxlength="4" placeholder="Initialer" autocomplete="off" class="w-24 rounded-lg bg-slate-900 border border-slate-700 px-2 py-1.5 uppercase" />
					</div>
					<div class="mt-2 flex flex-wrap gap-x-3">${areas.map((a) => `<label class="inline-flex min-h-[44px] items-center gap-1.5 cursor-pointer"><input type="checkbox" name="area" value="${a.key}" checked class="h-4 w-4 accent-amber-400" />${esc(a.label)}</label>`).join('')}</div>
					<button class="mt-1 rounded-lg bg-amber-400 px-4 min-h-[44px] font-semibold text-slate-900">${ik('plus')} Legg til bruker</button>
					<p data-ac-new-status class="mt-1 text-xs text-slate-500"></p>
				</form>
			</div>`;
		const form = box.querySelector('[data-ac-new]');
		form.addEventListener('submit', async (e) => {
			e.preventDefault();
			const status = form.querySelector('[data-ac-new-status]');
			const boxes = [...form.querySelectorAll('[name=area]')];
			try {
				const r = await api('/api/admin/users', {
					method: 'POST',
					body: JSON.stringify({ username: form.elements.username.value, initials: form.elements.initials.value, blocked: boxes.filter((b) => !b.checked).map((b) => b.value) }),
				});
				await refreshConfig();
				await renderAccess();
				$('#access-box').querySelector('[data-ac-status]').textContent = `${r.username} er lagt til. Personen velger navnet på innloggingssiden og lager PIN.`;
			} catch (err) {
				status.textContent = err.message;
			}
		});
	} catch (err) {
		box.innerHTML = `<p class="mt-2 text-sm text-red-400">${esc(err.message)}</p>`;
	}
}
$('#access').addEventListener('click', () => {
	const box = $('#access-box');
	box.classList.toggle('hidden');
	if (!box.classList.contains('hidden')) renderAccess();
});
$('#access-box').addEventListener('click', (e) => {
	if (e.target.closest('[data-ac-close]')) $('#access-box').classList.add('hidden');
});
$('#access-box').addEventListener('change', async (e) => {
	const cb = e.target.closest('[data-ac-user]');
	if (!cb) return;
	const name = cb.dataset.acUser;
	const boxes = [...$('#access-box').querySelectorAll('[data-ac-user]')].filter((b) => b.dataset.acUser === name);
	const status = $('#access-box').querySelector('[data-ac-status]');
	try {
		const r = await api('/api/admin/access', { method: 'PUT', body: JSON.stringify({ username: name, blocked: boxes.filter((b) => !b.checked).map((b) => b.value) }) });
		status.textContent = `Lagret for ${name}: ${r.blocked.length ? `uten ${r.blocked.length} ${r.blocked.length === 1 ? 'del' : 'deler'}` : 'full tilgang'}.`;
		await refreshConfig(); // filmkveld-invitasjonene følger med
	} catch (err) {
		cb.checked = !cb.checked;
		status.textContent = err.message;
	}
});
