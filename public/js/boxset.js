// Box set som egen enhet (punkt 368). Eieren 2026-12-15: «box set må være sin egen enhet der Insect Woman er en av flere
// filmer». Box set-raden i Bibliotek og «Åpne box set» i filmvinduet åpner dette vinduet: forsiden som hovedbilde, navn,
// label, format, plater, EAN, bildene og filmene i rekkefølge (trykk åpner filmen). Bruker samme #modal som filmvinduet.
// Avhenger av utgaver.js (editionImages, shrinkForEdition, IMG_LABEL) og filmvindu.js (openMovie, closeModal).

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
		const d = await api(`/api/library/boxset/${encodeURIComponent(eid)}`);
		if (currentBoxSet !== Number(eid) || $('#modal').classList.contains('hidden')) return;
		renderBoxSet(d);
	} catch (err) {
		$('#modal-body').innerHTML = `<p class="text-red-300 text-sm">${esc(err.message)}</p>`;
	}
}

function renderBoxSet({ boxset: e, owner, can_edit }) {
	const imgs = e.images || [];
	const front = imgs.find((i) => i.kind === 'front');
	const name = e.edition || e.label || 'Box set';
	const meta = [
		e.discs ? `${e.discs} ${e.discs === 1 ? 'plate' : 'plater'}` : '',
		e.country,
		e.region ? `Region ${e.region}` : '',
		e.color,
		e.released,
		e.barcode ? `EAN ${e.barcode}` : '',
	]
		.filter(Boolean)
		.map(esc)
		.join(' · ');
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
					? `<a href="${esc(front.url)}" target="_blank" rel="noopener"><img src="${esc(front.url)}" alt="Forside" class="w-full h-auto"></a>`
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
		<h3 class="mt-5 text-sm font-semibold text-slate-300">Filmene</h3>
		<ol class="mt-1">${films.map(filmItem).join('')}</ol>
		<div id="box-images">${editionImages(e, can_edit)}</div>
		${block('Bilde og lyd', e.specs)}
		${block('Ekstramateriale', e.extras)}
		${e.note ? `<p class="text-sm text-slate-400 mt-2">${esc(e.note)}</p>` : ''}
		${
			can_edit
				? `<p class="mt-4 text-xs text-slate-500">Navn, label, plater og filmer endres under Utgaver i filmvinduet til en av filmene (blyanten ved box setet).</p>`
				: ''
		}`;
	$('#modal-body').onclick = async (ev) => {
		const fb = ev.target.closest('[data-box-film]');
		if (fb) {
			const f = films[Number(fb.dataset.boxFilm)];
			if (f) (boxReturn = e.id), openMovie({ id: f.tmdb_id, title: f.title, year: f.year, media_type: f.media_type, poster_path: f.poster_path });
			return;
		}
		const up = ev.target.closest('[data-img-up]');
		if (up && can_edit) {
			const inp = document.createElement('input');
			inp.type = 'file';
			inp.accept = 'image/*';
			inp.onchange = async () => {
				const file = inp.files?.[0];
				if (!file) return;
				up.textContent = 'Laster opp…';
				try {
					const blob = await shrinkForEdition(file);
					const res = await fetch(`/api/library/editions/${e.id}/images?kind=${encodeURIComponent(up.dataset.kind)}`, { method: 'POST', headers: { 'content-type': blob.type }, body: blob });
					const data = await res.json().catch(() => ({}));
					if (!res.ok) throw new Error(data.error || 'Noe gikk galt');
					boxSetChanged(e.id);
				} catch (err) {
					up.textContent = err.message;
				}
			};
			inp.click();
			return;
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
