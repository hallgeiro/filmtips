/* ---------- «Ting å prøve» i Admin (punkt 509) ----------
   Nyheter som ikke er bekreftet. «Virker» flytter tingen ned under «Bekreftet», «Feil» ber om en kort merknad.
   Svarene lagres på serveren (PUT /api/admin/prove/:id), så de følger eieren på alle enheter. */
let proveSjekket = false;
let proveTing = [];

function proveKnappTekst() {
	const åpne = proveTing.filter((t) => t.svar !== 'virker').length;
	$('#prove-count').textContent = åpne ? String(åpne) : '';
	$('#prove-count').classList.toggle('hidden', !åpne);
}

async function hentProve() {
	({ ting: proveTing } = await api('/api/admin/prove'));
	proveKnappTekst();
}

// Antallet på knappen hentes én gang per innlasting når admin er på (kalles fra renderAdmin i innlogging.js)
async function sjekkProve() {
	if (!isAdmin || proveSjekket) return;
	proveSjekket = true;
	await hentProve().catch(() => null);
}

function proveRad(t) {
	const merke = t.svar === 'virker' ? `<span class="prove-merke prove-ok">${ik('check')} Virker</span>`
		: t.svar === 'feil' ? `<span class="prove-merke prove-feil">${ik('x')} Feil</span>` : '';
	return `<li class="prove-rad" data-prove="${esc(t.id)}">
		<div class="flex flex-wrap items-baseline gap-x-2"><strong class="text-slate-100">${esc(t.tittel)}</strong>
			<span class="text-xs text-slate-500">punkt ${esc(t.punkt)} · ${esc(fmtDate(t.dato + ' 00:00:00'))}</span>${merke}</div>
		<p class="mt-1 text-slate-300">${esc(t.prove)}</p>
		${t.svar === 'feil' && t.merknad ? `<p class="mt-1 text-rose-400">«${esc(t.merknad)}»</p>` : ''}
		<div class="mt-2 flex flex-wrap gap-2">
			${t.svar !== 'virker' ? `<button type="button" data-prove-svar="virker" class="rounded-lg border border-slate-700 px-3 text-sm text-slate-200 hover:text-white min-h-[44px]">${ik('check')} Virker</button>` : ''}
			${t.svar !== 'feil' ? `<button type="button" data-prove-svar="feil" class="rounded-lg border border-slate-700 px-3 text-sm text-slate-200 hover:text-white min-h-[44px]">${ik('x')} Feil</button>` : ''}
			${t.svar ? `<button type="button" data-prove-svar="" class="rounded-lg px-3 text-sm text-slate-400 hover:text-white min-h-[44px]">Angre</button>` : ''}
		</div>
	</li>`;
}

function renderProve() {
	const åpne = proveTing.filter((t) => t.svar !== 'virker');
	const ok = proveTing.filter((t) => t.svar === 'virker');
	// Feil først, så det som ikke er prøvd
	åpne.sort((a, b) => (b.svar === 'feil') - (a.svar === 'feil'));
	$('#prove-box').innerHTML = `<div class="prove-boks">
		<p class="text-slate-400">${åpne.length ? `${åpne.length} ${åpne.length === 1 ? 'ting' : 'ting'} venter på at du prøver ${åpne.length === 1 ? 'den' : 'dem'}. Trykk «Virker» eller «Feil».` : 'Alt er prøvd. Takk!'}</p>
		<ul class="mt-2 flex flex-col gap-3">${åpne.map(proveRad).join('')}</ul>
		${ok.length ? `<details class="mt-3"><summary class="cursor-pointer text-slate-400">Bekreftet (${ok.length})</summary><ul class="mt-2 flex flex-col gap-3">${ok.map(proveRad).join('')}</ul></details>` : ''}
	</div>`;
}

$('#show-prove').addEventListener('click', async () => {
	const boks = $('#prove-box');
	if (boks.classList.toggle('hidden')) return;
	boks.textContent = 'Henter …';
	try {
		await hentProve();
		renderProve();
	} catch (e) {
		boks.textContent = e.message;
	}
});

$('#prove-box').addEventListener('click', async (e) => {
	const knapp = e.target.closest('[data-prove-svar]');
	if (!knapp) return;
	const id = knapp.closest('[data-prove]').dataset.prove;
	const svar = knapp.dataset.proveSvar || null;
	let merknad = null;
	if (svar === 'feil') {
		merknad = prompt('Hva var feil? (kan stå tomt)', '');
		if (merknad === null) return;
	}
	knapp.disabled = true;
	try {
		await api(`/api/admin/prove/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ svar, merknad }) });
		await hentProve();
		renderProve();
	} catch (err) {
		alert(err.message);
		knapp.disabled = false;
	}
});
