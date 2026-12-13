// Kommentarer på anbefalinger og på filmer.
// Del av appen (punkt 210): vanlige skriptfiler som lastes i rekkefølge fra index.html og deler globale navn.

/* ---------- Kommentarer på anbefalinger ---------- */
// extra: valgfri knapp til høyre på samme linje (f.eks. «Slett» i Anbefalinger)
function commentStrip(r, extra = '') {
	const n = Number(r.comment_count) || 0;
	return `<div data-thread-wrap class="mt-1 px-1">
		<div class="flex items-center justify-between gap-3"><button data-thread-toggle="${r.id}" class="text-xs text-slate-400 hover:text-amber-300">${commentLabel(n)}</button>${extra}</div>
		<div data-thread="${r.id}" class="hidden mt-2 space-y-2"></div>
	</div>`;
}

const commentLabel = (n) => `${ik('message-circle')} ${n ? `${n} ${n === 1 ? 'kommentar' : 'kommentarer'}` : 'Kommenter'}`;

async function loadThread(recId, box) {
	box.innerHTML = '<div class="text-xs text-slate-500">Henter…</div>';
	try {
		const { results } = await api(`/api/recommendations/${recId}/comments`);
		box.innerHTML =
			results
				.map(
					(cm) => `<div class="bg-slate-900 rounded-lg px-3 py-2 text-sm">
						<div class="text-xs text-slate-400">${esc(cm.username)} · ${fmtDate(cm.created_at)}${cm.username === me || isAdmin ? ` <button data-cm-del="${cm.id}" class="ml-2 text-red-400 hover:underline">Slett</button>` : ''}</div>
						<p class="text-slate-200 break-words whitespace-pre-line">${esc(cm.body)}</p>
					</div>`,
				)
				.join('') +
			`<form data-cm-form="${recId}" class="flex gap-2">
				<input maxlength="500" placeholder="Skriv en kommentar…" autocomplete="off"
					class="flex-1 min-w-0 rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400" />
				<button class="rounded-lg bg-amber-400 text-slate-900 text-sm font-semibold px-3">Send</button>
			</form>`;
		for (const t of document.querySelectorAll(`[data-thread-toggle="${recId}"]`)) t.innerHTML = commentLabel(results.length);
	} catch (err) {
		box.innerHTML = `<div class="text-xs text-red-400">${esc(err.message)}</div>`;
	}
}

// Klikk på åpne/lukk og slett. Returnerer true hvis klikket var for kommentarer.
async function threadClick(e) {
	const tog = e.target.closest('[data-thread-toggle]');
	if (tog) {
		// Kommentarfeltet ligger i samme `data-thread-wrap` som knappen (knappen står i en egen linje sammen med «Slett»)
		const box = (tog.closest('[data-thread-wrap]') ?? tog.parentElement).querySelector('[data-thread]');
		const hiddenNow = box.classList.toggle('hidden');
		if (!hiddenNow) await loadThread(tog.dataset.threadToggle, box);
		return true;
	}
	const del = e.target.closest('[data-cm-del]');
	if (del) {
		if (!confirm('Slette kommentaren?')) return true;
		const box = del.closest('[data-thread]');
		try {
			await api(`/api/comments/${del.dataset.cmDel}`, { method: 'DELETE' });
			await loadThread(box.dataset.thread, box);
		} catch (err) {
			alert(err.message);
		}
		return true;
	}
	return false;
}

async function threadSubmit(e) {
	const form = e.target.closest('[data-cm-form]');
	if (!form) return;
	e.preventDefault();
	const box = form.closest('[data-thread]');
	const input = form.querySelector('input');
	const body = input.value.trim();
	if (!body) return;
	if (!me) return alert('Velg navnet ditt først.');
	try {
		await api(`/api/recommendations/${form.dataset.cmForm}/comments`, { method: 'POST', body: JSON.stringify({ username: me, body }) });
		await loadThread(box.dataset.thread, box);
	} catch (err) {
		alert(err.message);
	}
}

/* ---------- Kommentarer på filmen, uten anbefaling (punkt 173) ---------- */
function initFilmComments(movie, mt) {
	const box = $('#film-comments');
	if (!box) return;
	const key = `${mt}:${movie.id}`;
	const load = async () => {
		try {
			const { results } = await api(`/api/film-comments?tmdb_id=${movie.id}&media_type=${mt}`);
			if (box.dataset.for !== key || !box.isConnected) return;
			box.innerHTML =
				results
					.map(
						(cm) => `<div class="bg-slate-900 rounded-lg px-3 py-2">
							<div class="text-xs text-slate-400">${esc(cm.username)} · ${fmtDate(cm.created_at)}${cm.username === me || isAdmin ? ` <button type="button" data-fc-del="${cm.id}" class="ml-2 text-red-400 hover:underline">Slett</button>` : ''}</div>
							<p class="text-slate-200 break-words whitespace-pre-line">${esc(cm.body)}</p>
						</div>`,
					)
					.join('') +
				(me
					? `<form data-fc-form class="flex gap-2">
						<textarea rows="2" maxlength="1000" placeholder="Skriv en kommentar…"
							class="flex-1 min-w-0 rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"></textarea>
						<button class="self-end rounded-lg bg-amber-400 text-slate-900 text-sm font-semibold px-3 py-2">Send</button>
					</form>`
					: '<p class="text-xs text-slate-500">Velg navnet ditt for å skrive en kommentar.</p>');
		} catch (err) {
			if (box.dataset.for === key) box.innerHTML = `<div class="text-xs text-red-400">${esc(err.message)}</div>`;
		}
	};
	box.addEventListener('submit', async (e) => {
		const form = e.target.closest('[data-fc-form]');
		if (!form) return;
		e.preventDefault();
		const input = form.querySelector('textarea');
		const body = input.value.trim();
		if (!body) return;
		const btn = form.querySelector('button');
		btn.disabled = true;
		try {
			await api('/api/film-comments', { method: 'POST', body: JSON.stringify({ tmdb_id: movie.id, media_type: mt, username: me, body }) });
			await load();
		} catch (err) {
			btn.disabled = false;
			alert(err.message);
		}
	});
	box.addEventListener('click', async (e) => {
		const del = e.target.closest('[data-fc-del]');
		if (!del) return;
		if (!confirm('Slette kommentaren?')) return;
		try {
			await api(`/api/film-comments/${del.dataset.fcDel}`, { method: 'DELETE' });
			await load();
		} catch (err) {
			alert(err.message);
		}
	});
	load();
}
