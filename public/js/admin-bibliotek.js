// Admin: legg til film med strekkode og Rett match.
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.

/* ---------- Legg til film med strekkode (admin) ---------- */
// Leseren er den samme som i Samler (punkt 427, cd-samling PR #99): BarcodeDetector der nettleseren har den
// (Chrome/Android), ellers ZXing (iPhone/Safari) med TRY_HARDER via decodeWithState, bare utsnittet i rammen,
// annenhver gang med en annen binarisering, kamera i 1920×1080 med kontinuerlig fokus og litt zoom, og
// kontroll av siste siffer slik at feillesinger forkastes. Før punkt 427 ble html5-qrcode brukt.
let scanStop = null;
let addSel = null;
let addFormats = new Set();
let addTimer;
let addBoksInfo = null; // navn, label og år for «Legg til alle som bokssett» (punkt 613); velg: avkrysning (punkt 615)
let boksForslag = null; // «Gjør om til bokssett» for en strekkode som står på én film (punkt 616)
let addBoksValgt = new Set(); // filmene som er krysset av når boksen er et forslag fra navnet (punkt 615)
const boksNokkel = (m) => `${m.media_type}:${m.id}`;
let addBoks = null; // filmene i en boks fra «Norske filmer på disk» (punkt 480): blir stående til alle er valgt
let addUtgave = null; // utgaven skanningen fant (serien hos Biblioteksentralen, punkt 470), legges inn med filmen
let addLabel = null; // labelen fra strekkoden (labelkatalogen eller serien hos Biblioteksentralen, punkt 470)
let addFormatGuess = null; // formatet produktnavnet antyder («Blu-ray», «4K»), forhåndsvalgt når en film velges

function addError(msg) {
	$('#add-error').textContent = msg || '';
	$('#add-error').classList.toggle('hidden', !msg);
}

// Kontrollsiffer for EAN-8, UPC-A (12) og EAN-13
function validEan(input) {
	const code = String(input || '').replace(/\D/g, '');
	if (![8, 12, 13].includes(code.length)) return false;
	const digits = code.split('').map(Number);
	const check = digits.pop();
	let sum = 0;
	digits.reverse().forEach((n, i) => (sum += n * (i % 2 === 0 ? 3 : 1)));
	return (10 - (sum % 10)) % 10 === check;
}

// UPC-E (8 siffer, på noen amerikanske utgivelser) utvidet til UPC-A (12 siffer), som oppslagstjenestene bruker
function expandUpcE(input) {
	const c = String(input || '').replace(/\D/g, '');
	if (c.length !== 8 || !/^[01]/.test(c)) return '';
	const [ns, d1, d2, d3, d4, d5, d6, chk] = c;
	let body;
	if ('012'.includes(d6)) body = `${d1}${d2}${d6}0000${d3}${d4}${d5}`;
	else if (d6 === '3') body = `${d1}${d2}${d3}00000${d4}${d5}`;
	else if (d6 === '4') body = `${d1}${d2}${d3}${d4}00000${d5}`;
	else body = `${d1}${d2}${d3}${d4}${d5}0000${d6}`;
	const a = `${ns}${body}${chk}`;
	return validEan(a) ? a : '';
}

// Det kameraet leste, som gyldig EAN/UPC-A, eller '' (feillesing)
function scannedCode(raw, upce = false) {
	const c = String(raw || '').replace(/\D/g, '');
	if (upce) return expandUpcE(c);
	return validEan(c) ? c : '';
}

// Utsnittet av videobildet som ligger i rammen (med litt luft rundt). Videoen vises med object-fit: cover.
function frameCrop(vw, vh, bw, bh) {
	if (!vw || !vh) return null;
	if (!bw || !bh) {
		bw = vw;
		bh = vh;
	}
	const s = Math.max(bw / vw, bh / vh);
	const visW = bw / s;
	const visH = bh / s;
	const x = (vw - visW) / 2 + visW * 0.04;
	const y = (vh - visH) / 2 + visH * 0.14;
	return { x: Math.round(x), y: Math.round(y), w: Math.round(visW * 0.92), h: Math.round(visH * 0.72) };
}

let zxingPromise = null;
function loadZXing() {
	if (window.ZXing) return Promise.resolve(true);
	if (!zxingPromise) {
		zxingPromise = new Promise((resolve) => {
			const el = document.createElement('script');
			el.src = '/vendor/zxing-0.21.3.min.js';
			el.onload = () => resolve(!!window.ZXing);
			el.onerror = () => {
				zxingPromise = null;
				resolve(false);
			};
			document.head.appendChild(el);
		});
	}
	return zxingPromise;
}

async function makeDetector() {
	if ('BarcodeDetector' in window) {
		try {
			const supported = await window.BarcodeDetector.getSupportedFormats();
			const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e'].filter((f) => supported.includes(f));
			if (formats.length) {
				const d = new window.BarcodeDetector({ formats });
				return async (video) => {
					const r = await d.detect(video);
					return r[0] ? scannedCode(r[0].rawValue, r[0].format === 'upc_e') : '';
				};
			}
		} catch {} // prøv ZXing
	}
	if (!(await loadZXing())) return null;
	const Z = window.ZXing;
	const hints = new Map();
	hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]);
	hints.set(Z.DecodeHintType.TRY_HARDER, true);
	const reader = new Z.MultiFormatReader();
	reader.setHints(hints);
	const canvas = document.createElement('canvas');
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	let n = 0;
	return async (video) => {
		const c = frameCrop(video.videoWidth, video.videoHeight, video.clientWidth, video.clientHeight);
		if (!c || c.w < 10 || c.h < 10) return '';
		canvas.width = c.w;
		canvas.height = c.h;
		ctx.drawImage(video, c.x, c.y, c.w, c.h, 0, 0, c.w, c.h);
		const Bin = n++ % 2 ? Z.GlobalHistogramBinarizer : Z.HybridBinarizer;
		try {
			const res = reader.decodeWithState(new Z.BinaryBitmap(new Bin(new Z.HTMLCanvasElementLuminanceSource(canvas))));
			return scannedCode(res.getText(), res.getBarcodeFormat() === Z.BarcodeFormat.UPC_E);
		} catch {
			return '';
		} finally {
			reader.reset();
		}
	};
}

// Fokus og litt zoom når telefonen støtter det: da kan strekkoden holdes 15–20 cm unna, der kameraet klarer å fokusere
async function tuneCamera(stream) {
	const track = stream && stream.getVideoTracks()[0];
	if (!track || !track.getCapabilities) return;
	let cap = {};
	try {
		cap = track.getCapabilities() || {};
	} catch {
		return;
	}
	const adv = {};
	if (Array.isArray(cap.focusMode) && cap.focusMode.includes('continuous')) adv.focusMode = 'continuous';
	if (cap.zoom && cap.zoom.max >= 1.5) adv.zoom = Math.max(cap.zoom.min || 1, Math.min(cap.zoom.max, 1.8));
	if (Object.keys(adv).length) {
		try {
			await track.applyConstraints({ advanced: [adv] });
		} catch {}
	}
}

async function stopScan() {
	if (scanStop) scanStop();
	scanStop = null;
	$('#scan-box').classList.add('hidden');
	$('#scan-hint').textContent = '';
}

async function startScan() {
	addError('');
	await stopScan();
	if (!navigator.mediaDevices?.getUserMedia) return addError('Kameraet er ikke tilgjengelig her. Skriv inn strekkoden manuelt.');
	const video = $('#scan-video');
	const hint = $('#scan-hint');
	let stream = null;
	let stopped = false;
	let timer = null;
	scanStop = () => {
		stopped = true;
		clearTimeout(timer);
		if (stream) stream.getTracks().forEach((t) => t.stop());
		stream = null;
		video.srcObject = null;
	};
	$('#scan-box').classList.remove('hidden');
	hint.textContent = 'Starter kamera …';
	try {
		stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
	} catch (err) {
		await stopScan();
		return addError(/Permission|NotAllowed/i.test(String(err?.name || err?.message)) ? 'Kameratilgang ble avslått. Skriv inn strekkoden manuelt.' : 'Kunne ikke starte kameraet: ' + (err?.message || err));
	}
	if (stopped) return stream.getTracks().forEach((t) => t.stop());
	video.srcObject = stream;
	try {
		await video.play();
	} catch {}
	await tuneCamera(stream);
	const detect = await makeDetector();
	if (stopped) return;
	if (!detect) {
		await stopScan();
		return addError('Skanneren er ikke tilgjengelig i denne nettleseren. Skriv inn strekkoden manuelt.');
	}
	hint.textContent = 'Hold strekkoden inne i rammen, ca. 15–20 cm unna.';
	const startet = Date.now();
	let hjulpet = false;
	const tick = async () => {
		if (stopped) return;
		let code = '';
		try {
			code = await detect(video);
		} catch {}
		if (stopped) return;
		if (code) {
			if (navigator.vibrate) navigator.vibrate(60);
			await stopScan();
			$('#add-code').value = code;
			lookupBarcode(code);
			return;
		}
		if (!hjulpet && Date.now() - startet > 8000) {
			hjulpet = true; // hjelp etter 8 sekunder uten treff
			hint.textContent = 'Finner ikke strekkoden ennå. Hold den rett og stille, flytt litt lenger unna, og unngå gjenskinn fra lampen. Eller skriv inn sifrene under.';
		}
		timer = setTimeout(tick, 200);
	};
	tick();
}

function resetAddPick() {
	addSel = null;
	addFormats = new Set();
	$('#add-pick').classList.add('hidden');
}

function renderAddResults(results) {
	// Boks (punkt 613): «Legg til alle» øverst så hele boksen blir ett bokssett
	const erBoks = addBoks && addBoksInfo && results === addBoks && results.length > 1;
	const velg = erBoks && addBoksInfo.velg;
	// Forslag fra navnet (punkt 615): trykk krysser av, knappen legger de avkryssede til som ett bokssett
	const alle = !erBoks
		? ''
		: velg
			? `<p class="text-xs text-slate-400">Kryss av filmene som er i boksen (fra ${esc(addBoksInfo.kilde || 'TMDB')}).</p><button class="add-alle w-full rounded-lg bg-emerald-600 py-3 px-3 font-semibold hover:bg-emerald-500 disabled:opacity-50" ${addBoksValgt.size ? '' : 'disabled'}>${ik('package')} Legg til ${addBoksValgt.size} valgte som bokssett</button>`
			: `<button class="add-alle w-full rounded-lg bg-emerald-600 py-3 px-3 font-semibold hover:bg-emerald-500">${ik('package')} Legg til alle ${results.length} som bokssett</button>`;
	$('#add-results').innerHTML = alle + results
		.map(
			(m) => `
		<button data-add='${esc(JSON.stringify({ id: m.id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path }))}'
			class="add-pick w-full flex gap-3 text-left bg-slate-900 rounded-lg p-2 hover:ring-2 hover:ring-amber-400 ${velg && addBoksValgt.has(boksNokkel(m)) ? 'ring-2 ring-emerald-500' : ''}">
			${velg ? `<span class="shrink-0 self-center text-lg ${addBoksValgt.has(boksNokkel(m)) ? 'text-emerald-400' : 'text-slate-600'}" aria-hidden="true">${addBoksValgt.has(boksNokkel(m)) ? '☑' : '☐'}</span>` : ''}
			<div class="w-12 shrink-0 self-start aspect-[2/3] bg-slate-700 overflow-hidden">${posterTag(m.poster_path, m.title, 'w92')}</div>
			<div class="min-w-0">
				<div class="text-sm font-medium">${esc(m.title)} <span class="text-slate-400">${esc(m.year ?? '')}${m.media_type === 'tv' ? ' · TV' : ''}</span></div>
				${m.original_title && m.original_title !== m.title ? `<div class="text-xs text-slate-500">${esc(m.original_title)}</div>` : ''}
				<div class="text-xs text-slate-400 line-clamp-2">${esc(m.overview ?? '')}</div>
			</div>
		</button>`,
		)
		.join('');
}

function renderAddFormats() {
	$('#add-formats').innerHTML = FORMAT_FILTERS.map(
		(f) =>
			`<button data-fmt="${esc(f)}" class="rounded-full px-3 py-2 text-sm ${addFormats.has(f) ? 'bg-amber-400 text-slate-900 font-semibold' : 'bg-slate-900 border border-slate-700 text-slate-300'}">${f === 'Digital' ? `${ik('hard-drive')} Fil (digital)` : f}</button>`,
	).join('');
}

async function lookupBarcode(code, sjekkBoks = false) {
	code = String(code).replace(/\D/g, '');
	addError('');
	resetAddPick();
	addFormatGuess = null;
	addLabel = null;
	addUtgave = null;
	addBoks = null;
	addBoksInfo = null;
	boksForslag = null;
	$('#add-results').innerHTML = '';
	if (code.length < 8 || code.length > 14) return addError('Strekkoden må være 8–14 siffer.');
	$('#add-status').textContent = 'Slår opp…';
	try {
		const r = await api('/api/admin/barcode/' + code + (sjekkBoks ? '?boks=1' : ''));
		if (r.own?.boxset) {
			const bs = r.own.boxset;
			$('#add-status').innerHTML = `Allerede i biblioteket som bokssettet «${esc(bs.name || 'uten navn')}» med ${bs.films.length} filmer: ${bs.films.map((f) => esc(f.title)).join(', ')}. <button class="underline text-amber-400" data-apne-boks="${bs.id}">Åpne bokssettet</button> for å endre filmene.`;
			return;
		}
		if (r.own && r.boks_forslag) {
			// Strekkoden står på én film, men er trolig en boks (punkt 616)
			boksForslag = r.boks_forslag;
			$('#add-status').innerHTML = `Strekkoden står på ${esc(r.own.title)}${r.own.year ? ` (${esc(r.own.year)})` : ''} i biblioteket ditt, men er trolig boksen «${esc(boksForslag.navn)}» (fra ${esc(boksForslag.kilde)}). <button class="underline text-amber-400" data-gjor-boks>Gjør om til bokssett</button>`;
			return;
		}
		if (r.own) {
			// Oppslagstjenestene spørres bare når man trykker «Er det en boks?» (punkt 616), så vanlige skanninger er raske
			const sjekk = sjekkBoks ? ' Fant ingen boks med denne strekkoden.' : ` <button class="underline text-amber-400" data-sjekk-boks="${esc(code)}">Er det en boks?</button>`;
			$('#add-status').innerHTML = `Allerede i biblioteket: ${esc(r.own.title)}${r.own.year ? ` (${esc(r.own.year)})` : ''} – ${esc(r.own.formats.split('|').join(' · '))}. Søk på tittel for å legge til et annet format.${sjekk}`;
			return;
		}
		addFormatGuess = r.format_guess || null;
		addLabel = r.label || null;
		addUtgave = r.utgave || null;
		if (r.known) {
			$('#add-status').textContent = `Strekkoden er kjent fra et bibliotek i Filmtip: ${r.known.title}${r.known.year ? ` (${r.known.year})` : ''}. Trykk på filmen for å legge den til:`;
			renderAddResults(r.results);
		} else if (r.boks) {
			addBoks = r.results;
			addBoksInfo = { navn: r.product_title, label: r.boks_label || null, year: r.boks_year || null, velg: !!r.boks_velg, kilde: r.source };
			addBoksValgt = new Set();
			$('#add-status').textContent = r.boks_velg
				? `Strekkoden er trolig en boks: «${r.product_title}». Vi vet ikke hvilke filmer den har, så her er forslag fra ${r.source}.`
				: `Strekkoden er en boks: «${r.product_title}» med ${r.boks} filmer (fra ${r.source}). Legg til alle som ett bokssett, eller trykk på hver film du vil legge til:`;
			renderAddResults(addBoks);
		} else if (r.product_title) {
			$('#add-status').textContent = `Strekkoden gir: «${r.product_title}»${r.director ? `, regi ${r.director}` : ''}${r.source ? ` (fra ${r.source})` : ''}${r.label && r.label !== r.source ? `, label ${r.label}` : ''}. Velg riktig film:`;
			$('#add-q').value = r.clean_title || '';
			renderAddResults(r.results);
			if (!r.results.length) $('#add-status').textContent += ' (ingen treff i TMDB, prøv å søke selv)';
		} else {
			$('#add-status').textContent = r.note || 'Ingen treff. Søk på tittel i stedet.';
			$('#add-q').focus();
		}
	} catch (err) {
		$('#add-status').textContent = '';
		addError(err.message);
	}
}

async function searchAdd() {
	const q = $('#add-q').value.trim();
	if (q.length < 2) return;
	$('#add-status').textContent = 'Søker…';
	addBoks = null;
	addBoksInfo = null;
	if (!$('#add-code').value.trim()) (addFormatGuess = null), (addLabel = null), (addUtgave = null);
	try {
		const { results } = await api('/api/search?type=multi&q=' + encodeURIComponent(q));
		$('#add-status').textContent = results.length ? 'Velg riktig film:' : 'Ingen treff.';
		renderAddResults(results);
	} catch (err) {
		$('#add-status').textContent = '';
		addError(err.message);
	}
}

function openAdd() {
	addError('');
	$('#add-code').value = '';
	$('#add-q').value = '';
	$('#add-status').textContent = '';
	$('#add-results').innerHTML = '';
	resetAddPick();
	$('#add-modal').classList.remove('hidden');
}

async function closeAdd() {
	await stopScan();
	$('#add-modal').classList.add('hidden');
}

$('#lib-add').addEventListener('click', openAdd);
$('#add-close').addEventListener('click', closeAdd);
$('#add-modal').addEventListener('click', (e) => e.target.id === 'add-modal' && closeAdd());
$('#add-scan').addEventListener('click', startScan);
$('#scan-stop').addEventListener('click', stopScan);
$('#add-lookup').addEventListener('click', () => lookupBarcode($('#add-code').value));
$('#add-code').addEventListener('keydown', (e) => e.key === 'Enter' && lookupBarcode($('#add-code').value));
$('#add-q').addEventListener('input', () => {
	clearTimeout(addTimer);
	addTimer = setTimeout(searchAdd, 400);
});
$('#add-status').addEventListener('click', (e) => {
	if (e.target.closest('[data-gjor-boks]') && boksForslag) {
		const f = boksForslag;
		addBoks = f.films;
		addBoksInfo = { navn: f.navn, label: f.label || null, year: null, velg: f.velg, kilde: f.kilde };
		addFormatGuess = f.format || null;
		// Filmen strekkoden står på er krysset av fra før; resten krysser man av selv
		addBoksValgt = new Set(f.velg && f.own_tmdb_id ? [`movie:${f.own_tmdb_id}`] : []);
		$('#add-status').textContent = f.velg ? `Kryss av filmene som er i «${f.navn}».` : `«${f.navn}» med ${f.films.length} filmer. Filmene du har fra før, får boksen som utgave.`;
		renderAddResults(addBoks);
		return;
	}
	const sb = e.target.closest('[data-sjekk-boks]');
	if (sb) return lookupBarcode(sb.dataset.sjekkBoks, true);
	const b = e.target.closest('[data-apne-boks]');
	if (b) closeAdd().then(() => openBoxSet(Number(b.dataset.apneBoks)));
});
$('#add-results').addEventListener('click', (e) => {
	if (e.target.closest('.add-alle')) {
		addSel = { alle: true };
		addFormats = new Set(addFormatGuess ? [addFormatGuess] : []);
		$('#add-picked').textContent = `Hele boksen: «${addBoksInfo.navn}» (${valgteIBoksen().length} filmer) som ett bokssett`;
		renderAddFormats();
		$('#add-pick').classList.remove('hidden');
		$('#add-pick').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
		return;
	}
	const b = e.target.closest('.add-pick');
	if (!b) return;
	if (addBoks && addBoksInfo?.velg) {
		const k = boksNokkel(JSON.parse(b.dataset.add));
		addBoksValgt.has(k) ? addBoksValgt.delete(k) : addBoksValgt.add(k);
		renderAddResults(addBoks);
		return;
	}
	addSel = JSON.parse(b.dataset.add);
	addFormats = new Set(addFormatGuess ? [addFormatGuess] : lib.format === 'Digital' ? ['Digital'] : []); // formatet fra strekkoden, eller Fil når bare Fil er valgt
	$('#add-picked').textContent = `${addSel.title}${addSel.year ? ` (${addSel.year})` : ''}`;
	renderAddFormats();
	$('#add-pick').classList.remove('hidden');
	$('#add-pick').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
});
$('#add-formats').addEventListener('click', (e) => {
	const b = e.target.closest('button');
	if (!b) return;
	addFormats.has(b.dataset.fmt) ? addFormats.delete(b.dataset.fmt) : addFormats.add(b.dataset.fmt);
	renderAddFormats();
});
$('#add-save').addEventListener('click', async () => {
	if (!addSel) return;
	if (!addFormats.size) return addError('Velg minst ett format.');
	addError('');
	if (addSel.alle) return leggTilHeleBoksen();
	try {
		const r = await api('/api/admin/library/add', {
			method: 'POST',
			body: JSON.stringify({ tmdb_id: addSel.id, media_type: addSel.media_type, formats: [...addFormats], barcode: $('#add-code').value, label: $('#add-code').value.trim() ? addLabel : null, utgave: $('#add-code').value.trim() ? addUtgave : null }),
		});
		const ferdig = `✓ ${r.existed ? 'Oppdatert' : 'Lagt til'}: ${r.title}${r.year ? ` (${r.year})` : ''} – ${r.formats.split('|').join(' · ')}.`;
		// Boks: de andre filmene blir stående, med samme strekkode og format
		addBoks = addBoks && addBoks.filter((m) => !(m.id === addSel.id && m.media_type === addSel.media_type));
		if (addBoks && addBoks.length) {
			$('#add-status').textContent = `${ferdig} ${addBoks.length} filmer igjen i boksen. Trykk på neste, eller skann en ny strekkode.`;
			renderAddResults(addBoks);
			resetAddPick();
			if (!$('#tab-library').classList.contains('hidden')) loadLibrary(true);
			return;
		}
		addBoks = null;
		$('#add-status').textContent = `${ferdig} Klar for neste film.`;
		$('#add-code').value = '';
		addFormatGuess = null;
		addLabel = null;
		addUtgave = null;
		$('#add-q').value = '';
		$('#add-results').innerHTML = '';
		resetAddPick();
		if (!$('#tab-library').classList.contains('hidden')) loadLibrary(true);
	} catch (err) {
		addError(err.message);
	}
});

// Filmene som skal i boksen: alle, eller de avkryssede når boksen er et forslag fra navnet (punkt 615)
const valgteIBoksen = () => (addBoksInfo?.velg ? addBoks.filter((m) => addBoksValgt.has(boksNokkel(m))) : addBoks);

// Hele boksen som ett bokssett (punkt 613): alle filmene legges til, og boksen blir én utgave med filmene i
async function leggTilHeleBoksen() {
	const knapp = $('#add-save');
	knapp.disabled = true;
	$('#add-status').textContent = `Legger til ${valgteIBoksen().length} filmer …`;
	try {
		const r = await api('/api/admin/library/add-boks', {
			method: 'POST',
			body: JSON.stringify({
				films: valgteIBoksen().map((m) => ({ id: m.id, media_type: m.media_type })),
				formats: [...addFormats],
				barcode: $('#add-code').value,
				navn: addBoksInfo.navn,
				label: addBoksInfo.label,
				year: addBoksInfo.year,
			}),
		});
		const nye = r.films.filter((f) => !f.existed).length;
		$('#add-status').textContent =
			`✓ Bokssettet «${addBoksInfo.navn}» er lagt til med ${r.films.length} filmer (${nye} nye, ${r.films.length - nye} fantes fra før og fikk boksen som utgave).` +
			(r.feil?.length ? ` ${r.feil.length} filmer kunne ikke legges til: ${r.feil.join(', ')}.` : '') +
			' Klar for neste strekkode.';
		addBoks = null;
		addBoksInfo = null;
		$('#add-code').value = '';
		addFormatGuess = null;
		addLabel = null;
		addUtgave = null;
		$('#add-q').value = '';
		$('#add-results').innerHTML = '';
		resetAddPick();
		if (!$('#tab-library').classList.contains('hidden')) loadLibrary(true);
	} catch (err) {
		$('#add-status').textContent = '';
		addError(err.message);
	} finally {
		knapp.disabled = false;
	}
}

/* ---------- Rett match (admin) ---------- */
let fixTarget = null;
let fixTimer;

function closeFix() {
	$('#fix-modal').classList.add('hidden');
	fixTarget = null;
}

function openFix(item) {
	fixTarget = item;
	$('#fix-title').textContent = `CLZ: ${item.title}${item.year ? ` (${item.year})` : ''}`;
	$('#fix-q').value = item.title;
	$('#fix-id').value = '';
	$('#fix-error').classList.add('hidden');
	renderFixCover();
	$('#fix-info-title').value = item.shown || item.title || '';
	$('#fix-info-year').value = item.year || '';
	$('#fix-info-director').value = item.director || '';
	$('#fix-info-msg').textContent = '';
	$('#fix-modal').classList.remove('hidden');
	searchFix();
}

// Eget cover: vis nåværende plakat og om den er lastet opp her
function renderFixCover() {
	const pp = fixTarget?.poster_path;
	$('#fix-cover').innerHTML = posterTag(pp, '', 'w92');
	$('#fix-cover-remove').classList.toggle('hidden', !String(pp ?? '').startsWith('/api/cover/'));
}
// Gjør bildet lite i nettleseren (maks 342 px bredt, JPEG) før det sendes
function shrinkImage(file) {
	return new Promise((resolve, reject) => {
		const url = URL.createObjectURL(file);
		const img = new Image();
		img.onload = () => {
			const w = Math.min(342, img.naturalWidth);
			const h = Math.round((img.naturalHeight / img.naturalWidth) * w);
			const cv = document.createElement('canvas');
			cv.width = w;
			cv.height = h;
			cv.getContext('2d').drawImage(img, 0, 0, w, h);
			URL.revokeObjectURL(url);
			resolve(cv.toDataURL('image/jpeg', 0.82));
		};
		img.onerror = () => {
			URL.revokeObjectURL(url);
			reject(new Error('Kunne ikke lese bildet'));
		};
		img.src = url;
	});
}
$('#fix-info').addEventListener('submit', async (e) => {
	e.preventDefault();
	if (!fixTarget) return;
	const msg = $('#fix-info-msg');
	try {
		await api(`/api/admin/library/${fixTarget.id}/info`, {
			method: 'PATCH',
			body: JSON.stringify({ title: $('#fix-info-title').value, year: $('#fix-info-year').value, director: $('#fix-info-director').value }),
		});
		msg.className = 'text-xs text-emerald-300';
		msg.textContent = '✓ Lagret';
		loadLibrary(true);
	} catch (err) {
		msg.className = 'text-xs text-red-400';
		msg.textContent = err.message;
	}
});
$('#fix-cover-upload').addEventListener('click', () => $('#fix-cover-file').click());
$('#fix-cover-file').addEventListener('change', async (e) => {
	const file = e.target.files[0];
	e.target.value = '';
	if (!file || !fixTarget) return;
	try {
		const data = await shrinkImage(file);
		const r = await api(`/api/admin/library/${fixTarget.id}/cover`, { method: 'POST', body: JSON.stringify({ data }) });
		fixTarget.poster_path = r.poster_path;
		renderFixCover();
		loadLibrary(true);
	} catch (err) {
		$('#fix-error').textContent = err.message;
		$('#fix-error').classList.remove('hidden');
	}
});
$('#fix-cover-remove').addEventListener('click', async () => {
	if (!fixTarget || !confirm('Fjerne det opplastede coveret? Plakaten fra TMDB brukes igjen hvis tittelen har treff.')) return;
	try {
		const r = await api(`/api/admin/library/${fixTarget.id}/cover`, { method: 'DELETE' });
		fixTarget.poster_path = r.poster_path;
		renderFixCover();
		loadLibrary(true);
	} catch (err) {
		$('#fix-error').textContent = err.message;
		$('#fix-error').classList.remove('hidden');
	}
});

async function searchFix() {
	const q = $('#fix-q').value.trim();
	if (q.length < 2) {
		$('#fix-results').innerHTML = '';
		return;
	}
	$('#fix-results').innerHTML = '<p class="text-sm text-slate-400">Søker…</p>';
	try {
		const { results } = await api('/api/search?type=multi&q=' + encodeURIComponent(q));
		$('#fix-results').innerHTML = results.length
			? results
					.map(
						(m) => `
			<button data-pick="${m.id}" data-mt="${m.media_type}" class="fix-pick w-full flex gap-3 text-left bg-slate-900 rounded-lg p-2 hover:ring-2 hover:ring-amber-400">
				<div class="w-12 shrink-0 self-start aspect-[2/3] bg-slate-700 overflow-hidden">${posterTag(m.poster_path, m.title, 'w92')}</div>
				<div class="min-w-0">
					<div class="text-sm font-medium">${esc(m.title)} <span class="text-slate-400">${esc(m.year ?? '')}${m.media_type === 'tv' ? ' · TV' : ''}</span></div>
					${m.original_title && m.original_title !== m.title ? `<div class="text-xs text-slate-500">${esc(m.original_title)}</div>` : ''}
					<div class="text-xs text-slate-400 line-clamp-2">${esc(m.overview)}</div>
				</div>
			</button>`,
					)
					.join('')
			: '<p class="text-sm text-slate-400">Ingen treff. Prøv en annen tittel, eller lim inn TMDB-lenken.</p>';
	} catch (err) {
		$('#fix-results').innerHTML = `<p class="text-sm text-red-400">${esc(err.message)}</p>`;
	}
}

async function applyFix(tmdbId, mt = 'movie') {
	if (!fixTarget) return;
	try {
		await api(`/api/admin/library/${fixTarget.id}`, { method: 'PATCH', body: JSON.stringify({ tmdb_id: tmdbId, media_type: mt }) });
		closeFix();
		loadLibrary(true);
	} catch (err) {
		$('#fix-error').textContent = err.message;
		$('#fix-error').classList.remove('hidden');
	}
}

$('#fix-q').addEventListener('input', () => {
	clearTimeout(fixTimer);
	fixTimer = setTimeout(searchFix, 350);
});
$('#fix-results').addEventListener('click', (e) => {
	const b = e.target.closest('.fix-pick');
	if (b) applyFix(Number(b.dataset.pick), b.dataset.mt);
});
$('#fix-use-id').addEventListener('click', () => {
	const v = $('#fix-id').value.trim();
	if (/tt\d{6,10}/i.test(v)) {
		// IMDb-kode eller -lenke: søk den opp og velg fra listen
		$('#fix-q').value = v.match(/tt\d{6,10}/i)[0];
		$('#fix-id').value = '';
		return searchFix();
	}
	// Episodelenke (…/tv/90705-small-axe/season/1/episode/2): filmen kobles til episoden og blir stående som egen film
	if (/tv\/\d+[^/]*\/season\/\d+\/episode\/\d+/.test(v)) return linkEpisode(v);
	const m = v.match(/(movie|tv)\/(\d+)/) || v.match(/^()(\d+)$/);
	if (!m) {
		$('#fix-error').textContent = 'Fant ikke en TMDB-id. Lim inn en lenke som themoviedb.org/movie/123 eller themoviedb.org/tv/123, en IMDb-kode (tt1234567), eller bare tallet.';
		$('#fix-error').classList.remove('hidden');
		return;
	}
	applyFix(Number(m[2]), m[1] || 'movie');
});
async function linkEpisode(v) {
	if (!fixTarget) return;
	try {
		const r = await api(`/api/admin/library/${fixTarget.id}/episode`, { method: 'POST', body: JSON.stringify({ episode: v }) });
		alert(`Koblet til episoden «${r.name || r.episode}». ${r.people} medvirkende hentet.`);
		closeFix();
		loadLibrary(true);
	} catch (err) {
		$('#fix-error').textContent = err.message;
		$('#fix-error').classList.remove('hidden');
	}
}
$('#fix-clear').addEventListener('click', () => {
	if (confirm('Fjerne TMDB-matchen for denne filmen? Den vises da uten TMDB-plakat (eget cover beholdes).')) applyFix(null);
});
$('#fix-delete').addEventListener('click', async () => {
	if (!fixTarget || !confirm(`Slette «${fixTarget.title}» fra biblioteket? Det kan ikke angres (du kan legge den til igjen).`)) return;
	try {
		await api('/api/admin/library/remove', { method: 'POST', body: JSON.stringify({ id: fixTarget.id }) });
		closeFix();
		loadLibrary(true);
	} catch (err) {
		$('#fix-error').textContent = err.message;
		$('#fix-error').classList.remove('hidden');
	}
});
$('#fix-cancel').addEventListener('click', closeFix);
$('#fix-modal').addEventListener('click', (e) => e.target.id === 'fix-modal' && closeFix());
