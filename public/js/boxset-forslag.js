// Forslag til box set (punkt 435, CLZ-eksporten 2026-12-27). To kilder: settene i CLZ-filen som nettopp ble importert
// (feltet Box Set), og box set i andre biblioteker der du har minst to av filmene (Importer ▾ → «Box set-forslag…»).
// Du krysser av for settene du har og trykker «Lagre valgte». Ingenting lagres uten det. «Ikke foreslå» huskes på
// serveren (boxset_svar), så du ikke blir spurt igjen. Etter CLZ-importen vises også filmer der CLZ og Filmtip har ulik
// IMDb-id. I ditt eget bibliotek spør et kort øverst om ett sett om gangen (Ja, legg inn / Nei / Senere).

const bsf = { list: [], ulik: [], busy: false, kilde: 'andre' };
const bsfSvar = (key, svar) => api('/api/library/boxset-forslag/svar', { method: 'POST', body: JSON.stringify({ key, svar }) }).catch(() => {});
// Lagrer ett forslag som box set (eller gjør om et gammelt CLZ-box set som står som egen film)
async function bsfLagre(f) {
	if (f.collection_id) await api(`/api/library/${f.collection_id}/to-boxset`, { method: 'POST', body: JSON.stringify({ library_ids: f.library_ids }) });
	else
		await api(`/api/library/${f.library_ids[0]}/boxset`, {
			method: 'POST',
			body: JSON.stringify({ edition: f.name, label: f.label || '', format: f.format, library_ids: f.library_ids }),
		});
	await bsfSvar(f.key, 'ja');
}

function visBoxsetForslag(list, opt = {}) {
	bsf.list = list || [];
	bsf.ulik = opt.ulik || [];
	bsf.kilde = opt.kilde || 'andre';
	$('#bsf-status').textContent = '';
	bsfDraw(true);
	$('#bsf-modal').classList.remove('hidden');
}

async function openBoxsetForslag() {
	$('#import-menu')?.removeAttribute('open');
	$('#bsf-list').innerHTML = '<p class="text-sm text-slate-400">Ser etter box set …</p>';
	$('#bsf-modal').classList.remove('hidden');
	try {
		const r = await api('/api/library/boxset-forslag');
		visBoxsetForslag(r.forslag, { kilde: 'andre' });
	} catch (err) {
		$('#bsf-list').innerHTML = `<p class="text-sm text-red-400">${esc(err.message)}</p>`;
	}
}
const closeBoxsetForslag = () => $('#bsf-modal').classList.add('hidden');

// `first`: første visning (CLZ-sett der alle filmene finnes, er krysset av); ellers beholdes avkrysningene
function bsfDraw(first = false) {
	const kilde = bsf.kilde;
	const checked = new Set([...document.querySelectorAll('[data-bsf]:checked')].map((el) => el.dataset.key));
	const intro =
		kilde === 'clz'
			? 'Box set fra CLZ-filen som ikke er lagt inn ennå. Kryss av for dem du vil lagre.'
			: 'Box set i andre biblioteker der du har minst to av filmene. Kryss av for dem du eier.';
	const rows = bsf.list
		.map((f, i) => {
			const all = f.library_ids.length === f.total;
			const meta = [f.label, f.format.replace('|', ' + '), `${f.library_ids.length} av ${f.total} filmer`, f.from ? `fra ${f.from}` : ''].filter(Boolean).map(esc).join(' · ');
			return `<li class="rounded-xl bg-slate-900/60 p-3">
				<label class="flex items-start gap-3 min-h-[44px]">
					<input type="checkbox" data-bsf="${i}" data-key="${esc(f.key)}" class="mt-1 h-5 w-5 shrink-0" ${(first ? kilde === 'clz' && all : checked.has(f.key)) ? 'checked' : ''} />
					<span class="min-w-0"><span class="font-semibold">${esc(f.name)}</span><br /><span class="text-sm text-slate-400">${meta}</span>
					${f.collection_id ? '<br /><span class="text-sm text-amber-300">Står i dag som egen film. Den gjøres om til et box set.</span>' : ''}</span>
				</label>
				<details class="mt-1 text-sm text-slate-400"><summary class="cursor-pointer min-h-[32px]">Filmene</summary>
					<p>${f.films.map((x) => esc(x.year ? `${x.title} (${x.year})` : x.title)).join(', ')}</p>
					${f.missing.length ? `<p class="mt-1">Ikke i biblioteket ditt: ${f.missing.map(esc).join(', ')}</p>` : ''}
				</details>
				<button type="button" data-bsf-skjul="${i}" class="mt-1 text-sm text-slate-400 underline min-h-[32px]">Ikke foreslå dette igjen</button>
			</li>`;
		})
		.join('');
	const ulik = bsf.ulik.length
		? `<h3 class="mt-4 font-semibold">Ulik IMDb-id i CLZ og Filmtip (${bsf.ulik.length})</h3>
			<p class="text-sm text-slate-400">Noen ganger er det CLZ som tar feil, andre ganger treffet i Filmtip. Rett treffet i filmvinduet hvis Filmtip tar feil.</p>
			<ul class="mt-2 space-y-1 text-sm">${bsf.ulik
				.map(
					(u) =>
						`<li>${esc(u.year ? `${u.title} (${u.year})` : u.title)}: <a class="underline" target="_blank" rel="noopener" href="https://www.imdb.com/title/${esc(u.clz)}/">CLZ</a> · <a class="underline" target="_blank" rel="noopener" href="https://www.imdb.com/title/${esc(u.app)}/">Filmtip</a></li>`,
				)
				.join('')}</ul>`
		: '';
	$('#bsf-list').innerHTML =
		(bsf.list.length ? `<p class="text-sm text-slate-400">${intro}</p><ul class="space-y-2">${rows}</ul>` : '<p class="text-sm text-slate-400">Ingen nye forslag til box set.</p>') + ulik;
	$('#bsf-save').classList.toggle('hidden', !bsf.list.length);
	bsfCount();
}

function bsfCount() {
	const n = document.querySelectorAll('[data-bsf]:checked').length;
	$('#bsf-save').textContent = n ? `Lagre valgte (${n})` : 'Lagre valgte';
	$('#bsf-save').disabled = !n || bsf.busy;
}

async function bsfSave() {
	if (bsf.busy) return;
	const valgt = [...document.querySelectorAll('[data-bsf]:checked')].map((el) => bsf.list[Number(el.dataset.bsf)]);
	if (!valgt.length) return;
	bsf.busy = true;
	bsfCount();
	const feil = [];
	let ok = 0;
	for (const [n, f] of valgt.entries()) {
		$('#bsf-status').textContent = `Lagrer ${n + 1} / ${valgt.length} …`;
		try {
			await bsfLagre(f);
			ok++;
		} catch (err) {
			feil.push(`${f.name}: ${err.message}`);
		}
	}
	bsf.busy = false;
	$('#bsf-status').textContent = `${ok} box set lagret.` + (feil.length ? ` Feil: ${feil.join('; ')}` : '');
	const lagret = new Set(valgt.filter((f) => !feil.some((x) => x.startsWith(f.name + ':'))).map((f) => f.key));
	bsf.list = bsf.list.filter((f) => !lagret.has(f.key));
	bsfDraw();
	bsfKort.list = null; // kortet i Bibliotek henter forslagene på nytt
	if (typeof loadLibrary === 'function' && !$('#tab-library').classList.contains('hidden')) loadLibrary(true);
}

$('#bsf-close').addEventListener('click', closeBoxsetForslag);
$('#bsf-modal').addEventListener('click', (e) => e.target.id === 'bsf-modal' && closeBoxsetForslag());
$('#bsf-save').addEventListener('click', bsfSave);
$('#import-boxset').addEventListener('click', openBoxsetForslag);
$('#bsf-list').addEventListener('change', (e) => e.target.matches('[data-bsf]') && bsfCount());
$('#bsf-list').addEventListener('click', (e) => {
	const b = e.target.closest('[data-bsf-skjul]');
	if (!b) return;
	const f = bsf.list[Number(b.dataset.bsfSkjul)];
	bsfSvar(f.key, 'nei');
	bsf.list = bsf.list.filter((x) => x !== f);
	bsfDraw();
});

// ---------- Kortet i Bibliotek: ett forslag om gangen ----------
// Vises øverst i ditt eget bibliotek når det finnes forslag. «Senere» skjuler kortet til appen åpnes på nytt.
const bsfKort = { list: null, henter: null, senere: false };
async function visBsfKort() {
	const el = $('#bsf-kort');
	if (!el) return;
	if (!canEditLib() || bsfKort.senere) return el.classList.add('hidden');
	if (!bsfKort.list) {
		bsfKort.henter ??= api('/api/library/boxset-forslag')
			.then((r) => (bsfKort.list = r.forslag || []))
			.catch(() => (bsfKort.list = []))
			.finally(() => (bsfKort.henter = null));
		await bsfKort.henter;
	}
	const f = bsfKort.list[0];
	if (!f || !canEditLib()) return el.classList.add('hidden');
	// Kort tekst: høyst fire titler, og bare antallet som mangler
	const films = f.films.slice(0, 4).map((x) => esc(x.title)).join(', ') + (f.films.length > 4 ? ` og ${f.films.length - 4} til` : '');
	el.innerHTML = `
		<p class="text-xs uppercase tracking-wide text-slate-400">${ik('disc-3')} Box set-forslag${bsfKort.list.length > 1 ? ` · ${bsfKort.list.length} igjen` : ''}</p>
		<p class="mt-1 font-semibold">Har du box setet «${esc(f.name)}»?</p>
		<p class="text-sm text-slate-400">${[f.label, f.format.replace('|', ' + ')].filter(Boolean).map(esc).join(' · ')}. Du har ${f.library_ids.length} av ${f.total} filmer: ${films}.</p>
		<div class="mt-2 flex flex-wrap gap-2">
			<button type="button" data-bsk="ja" class="min-h-[44px] rounded-lg bg-emerald-600 px-4 font-semibold hover:bg-emerald-500">Ja, legg inn</button>
			<button type="button" data-bsk="nei" class="min-h-[44px] rounded-lg border border-slate-700 px-4">Nei</button>
			<button type="button" data-bsk="senere" class="min-h-[44px] rounded-lg px-3 text-slate-400">Senere</button>
			${bsfKort.list.length > 1 ? '<button type="button" data-bsk="alle" class="min-h-[44px] rounded-lg px-3 text-slate-400 underline">Se alle</button>' : ''}
		</div>
		<p class="bsk-status text-sm text-slate-400"></p>`;
	el.classList.remove('hidden');
}
$('#bsf-kort')?.addEventListener('click', async (e) => {
	const b = e.target.closest('[data-bsk]');
	if (!b || !bsfKort.list?.length) return;
	const f = bsfKort.list[0];
	const valg = b.dataset.bsk;
	if (valg === 'senere') return (bsfKort.senere = true), visBsfKort();
	if (valg === 'alle') return visBoxsetForslag(bsfKort.list, { kilde: 'andre' });
	b.disabled = true;
	try {
		if (valg === 'ja') await bsfLagre(f);
		else await bsfSvar(f.key, 'nei');
		bsfKort.list.shift();
		visBsfKort();
		if (valg === 'ja') loadLibrary(true);
	} catch (err) {
		b.disabled = false;
		$('#bsf-kort .bsk-status').textContent = err.message;
	}
});
