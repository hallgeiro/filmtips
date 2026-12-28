// Bildevisning som i Samler (eieren 2026-12-15): en stripe med plakaten og bildene av utgavene, prikker under, og stort
// bilde med piler og ✕. Brukes i filmvinduet og i Utgaver (også box set). Bildene i R2 ligger under utgavene
// (`/api/library/edition-images/<utgave>/<navn>`); TMDB-plakaten står først.

// Stort bilde over alt annet. items: [{ src, label }], start: indeksen som vises først.
// Piler og piltaster blar, sveip på mobil, Esc / ✕ / trykk utenfor lukker.
function visBilder(items, start = 0) {
	if (!items.length) return;
	let i = Math.max(0, Math.min(items.length - 1, start));
	const box = document.createElement('div');
	box.className = 'bildevisning';
	box.setAttribute('role', 'dialog');
	box.setAttribute('aria-modal', 'true');
	box.setAttribute('aria-label', 'Bilde');
	box.innerHTML = `<button type="button" class="bv-lukk" aria-label="Lukk" title="Lukk">${ik('x')}</button>
		<div class="bv-scene"><button type="button" class="bv-pil bv-forrige" aria-label="Forrige bilde">‹</button><img alt=""><button type="button" class="bv-pil bv-neste" aria-label="Neste bilde">›</button></div>
		<div class="bv-tekst"></div>`;
	const img = box.querySelector('img');
	const prev = box.querySelector('.bv-forrige');
	const next = box.querySelector('.bv-neste');
	const tekst = box.querySelector('.bv-tekst');
	const show = () => {
		const it = items[i];
		img.src = it.src;
		img.alt = it.label || '';
		tekst.textContent = items.length > 1 ? `${it.label || 'Bilde'} (${i + 1} av ${items.length})` : it.label || '';
		prev.hidden = next.hidden = items.length < 2;
		prev.disabled = i === 0;
		next.disabled = i === items.length - 1;
	};
	const step = (d) => {
		const j = i + d;
		if (j < 0 || j >= items.length) return;
		i = j;
		show();
	};
	const back = document.activeElement;
	const close = () => {
		box.remove();
		document.removeEventListener('keydown', onKey, true);
		back?.focus?.();
	};
	// I fangstfasen, så Esc lukker bildet og ikke filmvinduet under
	const onKey = (e) => {
		if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), close());
		else if (e.key === 'ArrowRight') (e.preventDefault(), step(1));
		else if (e.key === 'ArrowLeft') (e.preventDefault(), step(-1));
	};
	box.addEventListener('click', (e) => {
		e.stopPropagation();
		if (e.target.closest('.bv-lukk')) return close();
		if (e.target === prev) return step(-1);
		if (e.target === next) return step(1);
		if (e.target === box || e.target.classList.contains('bv-scene')) close();
	});
	let x0 = null;
	let y0 = 0;
	box.addEventListener('touchstart', (e) => e.touches.length === 1 && ((x0 = e.touches[0].clientX), (y0 = e.touches[0].clientY)), { passive: true });
	box.addEventListener(
		'touchend',
		(e) => {
			if (x0 === null) return;
			const dx = e.changedTouches[0].clientX - x0;
			const dy = e.changedTouches[0].clientY - y0;
			x0 = null;
			if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
		},
		{ passive: true },
	);
	document.addEventListener('keydown', onKey, true);
	document.body.append(box);
	show();
	box.querySelector('.bv-lukk').focus();
	return { close };
}

// Stripe med bildene (sveip eller prikkene), trykk = stort bilde. slides: [{ src, big, label }] (big = større utgave).
// tom: HTML som vises når det ikke er noen bilder (f.eks. omslaget i stil med gamle plakater, punkt 494); kan byttes med setTom
function bildeStripe(label = 'Bilder', tom = '') {
	const node = document.createElement('div');
	node.className = 'bildestripe';
	node.innerHTML = `<div class="bs-spor" tabindex="0" role="group" aria-label="${esc(label)}"></div><div class="bs-prikker" hidden></div>`;
	const spor = node.querySelector('.bs-spor');
	const prikker = node.querySelector('.bs-prikker');
	let slides = [];
	const at = () => (spor.clientWidth ? Math.round(spor.scrollLeft / spor.clientWidth) : 0);
	const mark = () => {
		const i = at();
		[...prikker.children].forEach((d, j) => {
			d.classList.toggle('on', j === i);
			d.setAttribute('aria-current', String(j === i));
		});
	};
	const go = (i) => spor.scrollTo({ left: i * spor.clientWidth, behavior: 'smooth' });
	spor.addEventListener('scroll', mark, { passive: true });
	spor.addEventListener('keydown', (e) => {
		if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
		e.preventDefault();
		e.stopPropagation();
		go(Math.max(0, Math.min(slides.length - 1, at() + (e.key === 'ArrowRight' ? 1 : -1))));
	});
	spor.addEventListener('click', (e) => {
		const s = e.target.closest('[data-bs]');
		if (s) visBilder(slides.map((x) => ({ src: x.big || x.src, label: x.label })), Number(s.dataset.bs));
	});
	prikker.addEventListener('click', (e) => {
		const d = e.target.closest('[data-prikk]');
		if (d) go(Number(d.dataset.prikk));
	});
	function set(list) {
		const keep = at();
		slides = list.filter((s) => s && s.src);
		spor.innerHTML = slides.length
			? slides.map((s, j) => `<button type="button" class="bs-bilde" data-bs="${j}" aria-label="${esc(s.label || 'Bilde')}: vis stort"><img src="${esc(s.src)}" alt="${esc(s.label || '')}" loading="${j ? 'lazy' : 'eager'}"></button>`).join('')
			: tom || `<div class="bs-tom">${esc(label)}</div>`;
		prikker.hidden = slides.length < 2;
		prikker.innerHTML = slides.length < 2 ? '' : slides.map((s, j) => `<button type="button" class="bs-prikk" data-prikk="${j}" aria-label="${esc(s.label || 'Bilde')} (${j + 1} av ${slides.length})"></button>`).join('');
		spor.scrollLeft = Math.min(keep, Math.max(0, slides.length - 1)) * spor.clientWidth;
		mark();
	}
	let siste = [];
	return {
		node,
		set: (list) => set((siste = list)),
		setTom(html) {
			tom = html;
			set(siste);
		},
	};
}
