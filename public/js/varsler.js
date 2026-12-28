// Varsler om nytt (punkt 421): bjellen øverst, listen over varsler og «Følg» på personsidene.
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.
// Varslene lages av nattjobben (src/felles/varsler.ts): nye utgaver av filmer på «Vil se» og i kjøpeønskene, og nye
// filmer fra personer du følger. Bare dine egne varsler vises.

let noticeUnread = 0;
let lastNoticeCheck = 0;
let followRoles = { director: 'regissør', actor: 'skuespiller', writer: 'manusforfatter', photo: 'fotograf' };

function renderBell() {
	const b = $('#notice-bell');
	if (!b) return;
	b.classList.toggle('hidden', !me);
	const n = $('#notice-count');
	n.textContent = noticeUnread > 99 ? '99+' : String(noticeUnread);
	n.classList.toggle('hidden', !noticeUnread);
	b.setAttribute('aria-label', noticeUnread ? `Varsler: ${noticeUnread} nye` : 'Varsler');
}

async function checkNotices() {
	lastNoticeCheck = Date.now();
	if (!me) return renderBell();
	try {
		noticeUnread = (await api('/api/notices?count=1')).unread || 0;
	} catch {
		noticeUnread = 0;
	}
	renderBell();
}

function noticeRow(n) {
	const movie = n.tmdb_id ? esc(JSON.stringify({ id: n.tmdb_id, media_type: n.media_type || 'movie', title: n.title, year: n.year, poster_path: n.poster_path })) : '';
	const icon = n.kind === 'film' ? 'clapperboard' : n.kind === 'sesong' ? 'tv' : n.kind === 'kopi' ? 'triangle-alert' : 'disc-3';
	return `
		<li class="varsel-rad flex gap-3 border-b border-slate-700 py-3 last:border-0 ${n.read_at ? '' : 'varsel-ny'}">
			<button type="button" ${movie ? `data-notice-movie='${movie}'` : 'disabled'} class="h-20 w-14 shrink-0 overflow-hidden rounded bg-slate-700" aria-label="Åpne ${esc(n.title)}">
				${n.poster_path ? `<img src="${posterSrc(n.poster_path, 'w154')}" alt="" class="h-full w-full object-cover" loading="lazy" />` : ''}
			</button>
			<div class="min-w-0 flex-1">
				<div class="font-semibold leading-tight">${ik(icon)} ${esc(n.title)}${n.year ? ` <span class="font-normal text-slate-400">(${esc(n.year)})</span>` : ''}</div>
				<div class="mt-0.5 text-sm text-slate-300">${esc(n.detail || '')}</div>
				<div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
					<span>${esc(fmtDate(n.created_at))}</span>
					${n.url ? `<a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer" class="text-amber-300 underline">Se utgaven</a>` : ''}
				</div>
			</div>
			<button type="button" data-notice-del="${n.id}" class="knapp-ik knapp-lav shrink-0 text-slate-400" aria-label="Fjern varselet" title="Fjern">${ik('x')}</button>
		</li>`;
}

async function openNotices() {
	$('#modal').classList.remove('hidden');
	document.body.classList.add('overflow-hidden');
	filmFromDirector = false;
	currentModalMovie = null;
	$('#modal-body').parentElement.scrollTop = 0;
	$('#modal-body').innerHTML = `<p class="text-sm text-slate-400">Henter varslene…</p>`;
	try {
		const [{ notices }, { follows }] = await Promise.all([api('/api/notices'), api('/api/follows')]);
		$('#modal-body').innerHTML = `
			<h2 class="pr-10 text-xl font-bold">${ik('bell')} Varsler</h2>
			<p class="mt-1 text-sm text-slate-400">Nye utgaver av filmer på Vil se og i kjøpeønskene dine, nye filmer fra dem du følger, og nye sesonger av serier du har i biblioteket. Sjekkes hver morgen.</p>
			<div id="push-panel"></div>
			${notices.length ? `<ul class="mt-3">${notices.map(noticeRow).join('')}</ul>` : `<p class="mt-4 rounded-xl border border-slate-700 p-4 text-sm text-slate-400">Ingen varsler ennå. Legg filmer på Vil se eller i kjøpeønskene, eller trykk «Følg» på en regissør.</p>`}
			<h3 class="mt-6 text-base font-semibold">Du følger</h3>
			${
				follows.length
					? `<ul class="mt-2 flex flex-wrap gap-2">${follows
							.map(
								(f) => `<li class="flex items-center gap-1 rounded-full bg-slate-800 py-1 pl-3 pr-1 text-sm">
									<button type="button" data-director="${esc(f.name)}" data-person-id="${f.person_id}" data-role="${esc(f.role)}" class="hover:underline">${esc(f.name)}</button>
									<span class="text-xs text-slate-500">${esc(followRoles[f.role] || '')}</span>
									<button type="button" data-unfollow="${f.person_id}" class="knapp-ik knapp-lav text-slate-400" aria-label="Slutt å følge ${esc(f.name)}" title="Slutt å følge">${ik('x')}</button>
								</li>`,
							)
							.join('')}</ul>`
					: `<p class="mt-1 text-sm text-slate-400">Ingen ennå. Åpne en regissør (trykk på navnet i et filmvindu) og trykk «Følg».</p>`
			}`;
		renderPushPanel($('#push-panel')); // varsler på telefonen (punkt 422), public/js/push.js
		if (notices.some((n) => !n.read_at)) {
			await api('/api/notices/read', { method: 'POST', body: JSON.stringify({ all: true }) }).catch(() => {});
			noticeUnread = 0;
			renderBell();
		}
	} catch (err) {
		$('#modal-body').innerHTML = `<p class="pr-10 text-sm text-red-400">${esc(err.message)}</p>`;
	}
}

$('#notice-bell')?.addEventListener('click', openNotices);

$('#modal-body').addEventListener('click', async (e) => {
	const mv = e.target.closest('[data-notice-movie]');
	if (mv) {
		try {
			openMovie(JSON.parse(mv.dataset.noticeMovie));
		} catch {}
		return;
	}
	const del = e.target.closest('[data-notice-del]');
	if (del) {
		await api(`/api/notices/${del.dataset.noticeDel}`, { method: 'DELETE' }).catch(() => {});
		del.closest('li')?.remove();
		return;
	}
	const un = e.target.closest('[data-unfollow]');
	if (un) {
		await api('/api/follows', { method: 'POST', body: JSON.stringify({ person_id: Number(un.dataset.unfollow), follow: false }) }).catch(() => {});
		un.closest('li')?.remove();
		return;
	}
	const fb = e.target.closest('[data-follow]');
	if (fb) {
		const p = dirState.data?.person;
		if (!p) return;
		const on = fb.dataset.follow !== '1';
		fb.disabled = true;
		try {
			const role = dirState.role === 'all' ? 'director' : dirState.role;
			const r = await api('/api/follows', { method: 'POST', body: JSON.stringify({ person_id: p.id, name: p.name, profile_path: p.profile_path, role, follow: on }) });
			dirFollowing = on;
			renderFollowButton();
			if (r.notices) {
				noticeUnread += r.notices;
				renderBell();
				flash(`${r.notices} ${r.notices === 1 ? 'kommende film' : 'kommende filmer'} lagt i Varsler`);
			}
		} catch (err) {
			flash(err.message);
		} finally {
			fb.disabled = false;
		}
	}
});

// «Følg» på personsiden: plassen står i renderDirector (#dir-follow), og fylles her
let dirFollowing = false;
let dirFollowFor = 0;
function renderFollowButton() {
	const slot = $('#dir-follow');
	if (!slot || !me) return;
	const p = dirState.data?.person;
	if (!p || p.id !== dirFollowFor) return;
	slot.innerHTML = `<button type="button" data-follow="${dirFollowing ? '1' : '0'}" class="mt-2 rounded-full px-3 py-1 text-xs ${dirFollowing ? 'bg-amber-400 text-slate-900' : 'bg-slate-800 text-slate-300 hover:text-white'}" title="${dirFollowing ? 'Slutt å følge' : 'Få varsel når det kommer en ny film'}">${ik(dirFollowing ? 'check' : 'bell')} ${dirFollowing ? 'Følger' : 'Følg'}</button>`;
}
async function loadFollowButton() {
	const p = dirState.data?.person;
	if (!p?.id || !me) return;
	if (dirFollowFor !== p.id) {
		dirFollowFor = p.id;
		dirFollowing = false;
		try {
			dirFollowing = (await api(`/api/follows?person_id=${encodeURIComponent(p.id)}`)).follows.length > 0;
		} catch {}
	}
	renderFollowButton();
}

// Kort melding nederst (samme felt som importstatus)
function flash(text) {
	const el = $('#import-status');
	if (!el) return;
	el.textContent = text;
	setTimeout(() => el.textContent === text && (el.textContent = ''), 4000);
}

document.addEventListener('visibilitychange', () => {
	if (document.visibilityState === 'visible' && me && Date.now() - lastNoticeCheck > 5 * 60000) checkNotices();
});
