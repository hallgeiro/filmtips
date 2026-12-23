/* ---------- Chat mellom brukerne (punkt 187) ----------
 * Ett felles chatrom i sanntid via WebSocket (/api/chat → Durable Object ChatRoom i src/chat.ts).
 * Forbindelsen åpnes når navnet er bekreftet med PIN og holdes åpen mens appen er åpen, så «Pålogget» viser hvem som er
 * inne i appen, og Chat-fanen får en prikk ved nye meldinger. Bruker $, esc, ik, me, identity, isAdmin, setTab,
 * openMovie, closeModal og currentModalMovie fra public/js/ (lastes før denne filen).
 */
const chat = {
	ws: null,
	user: null, // navnet forbindelsen gjelder
	msgs: [], // eldst først
	more: false,
	online: [],
	typing: new Map(), // navn → tidsavbrudd
	film: null, // film som skal deles med neste melding
	retry: 0,
	retryTimer: null,
	pingTimer: null,
	lastTyping: 0,
	loadingOlder: false,
};
const chatSeenKey = () => `filmtips_chat_sett_${chat.user || ''}`;
const chatOpen = () => !$('#tab-chat').classList.contains('hidden');

// Kalles fra refreshConfig() i public/js/innlogging.js når navnet er kjent eller endret
function chatStart() {
	const who = kan('chat') ? identity || null : null; // uten Chat (punkt 263): ingen tilkobling
	if (who === chat.user && chat.ws) return;
	chatStop();
	chat.user = who;
	chat.msgs = [];
	chat.online = [];
	renderChat();
	if (who) chatConnect();
}

function chatStop() {
	clearTimeout(chat.retryTimer);
	clearInterval(chat.pingTimer);
	const ws = chat.ws;
	chat.ws = null;
	if (ws) {
		ws.onclose = null;
		try {
			ws.close();
		} catch {}
	}
}

function chatConnect() {
	clearTimeout(chat.retryTimer);
	if (!chat.user || (chat.ws && chat.ws.readyState <= 1)) return;
	const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/chat`);
	chat.ws = ws;
	renderChatStatus();
	ws.onopen = () => {
		chat.retry = 0;
		clearInterval(chat.pingTimer);
		chat.pingTimer = setInterval(() => ws.readyState === 1 && ws.send('{"type":"ping"}'), 30000);
		renderChatStatus();
	};
	ws.onmessage = (e) => {
		let m;
		try {
			m = JSON.parse(e.data);
		} catch {
			return;
		}
		chatEvent(m);
	};
	ws.onclose = () => {
		clearInterval(chat.pingTimer);
		if (chat.ws !== ws) return;
		chat.ws = null;
		chat.online = [];
		renderChatOnline();
		renderChatStatus();
		// Ny tilkobling med økende ventetid (1, 2, 4 … 30 s); straks når appen kommer i forgrunnen igjen
		const wait = Math.min(30000, 1000 * 2 ** chat.retry++);
		chat.retryTimer = setTimeout(chatConnect, wait);
	};
}

document.addEventListener('visibilitychange', () => {
	if (document.visibilityState === 'visible' && chat.user && !chat.ws) chatConnect();
});
$('#logout').addEventListener('click', () => {
	chatStop();
	chat.user = null;
});

function chatEvent(m) {
	if (m.type === 'hello') {
		chat.msgs = m.history;
		chat.more = m.more;
		chat.online = m.online;
		renderChat(true);
		fitChat();
	} else if (m.type === 'msg') {
		if (chat.msgs.some((x) => x.id === m.m.id)) return;
		chat.msgs.push(m.m);
		clearTyping(m.m.user);
		const atBottom = chatAtBottom();
		renderChatList();
		if (atBottom || m.m.user === chat.user) chatScrollBottom();
		fitChat();
		if (chatOpen() && !document.hidden) chatMarkSeen();
		renderChatDot();
	} else if (m.type === 'older') {
		const box = $('#chat-list');
		const before = box.scrollHeight;
		chat.msgs = [...m.list, ...chat.msgs];
		chat.more = m.more;
		chat.loadingOlder = false;
		renderChatList();
		box.scrollTop += box.scrollHeight - before; // bli stående der man var
	} else if (m.type === 'online') {
		chat.online = m.users;
		renderChatOnline();
	} else if (m.type === 'typing') {
		clearTimeout(chat.typing.get(m.user));
		chat.typing.set(m.user, setTimeout(() => clearTyping(m.user), 4500));
		renderChatTyping();
	} else if (m.type === 'deleted') {
		chat.msgs = chat.msgs.filter((x) => x.id !== m.id);
		renderChatList();
		fitChat();
	} else if (m.type === 'error') {
		alert(m.error);
	}
}

function clearTyping(user) {
	clearTimeout(chat.typing.get(user));
	if (chat.typing.delete(user)) renderChatTyping();
}

/* ---------- Visning ---------- */
const chatTime = (iso) => new Date(iso).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' });
function chatDay(iso) {
	const d = new Date(iso);
	const today = new Date();
	const yday = new Date(Date.now() - 864e5);
	if (d.toDateString() === today.toDateString()) return 'I dag';
	if (d.toDateString() === yday.toDateString()) return 'I går';
	return d.toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) });
}
// Tekst med lenker (bare http/https) og linjeskift
const chatText = (s) =>
	esc(s).replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer" class="underline break-all">${u}</a>`);

function chatFilmCard(f, mine) {
	const year = f.year ? ` (${esc(f.year)})` : '';
	return `<button type="button" data-chat-film='${esc(JSON.stringify(f))}' class="mt-1 flex w-full max-w-xs items-center gap-3 rounded-lg ${mine ? 'chat-film-mine' : 'bg-slate-900/60'} p-2 text-left">
		<span class="block w-12 shrink-0 aspect-[2/3] bg-slate-700 overflow-hidden">${posterTag(f.poster_path, f.title, 'w92')}</span>
		<span class="min-w-0"><span class="block font-semibold leading-tight">${esc(f.title)}${year}</span><span class="block text-xs opacity-75">${f.media_type === 'tv' ? 'TV-serie' : 'Film'} · trykk for å åpne</span></span>
	</button>`;
}

function renderChatList() {
	const box = $('#chat-list');
	if (!chat.user) {
		box.innerHTML = '<p class="p-4 text-sm text-slate-400">Velg navnet ditt øverst for å bruke chatten.</p>';
		return;
	}
	let html = chat.more ? `<div class="text-center py-2"><button type="button" id="chat-older" class="text-sm text-amber-300 hover:underline">${chat.loadingOlder ? 'Henter …' : 'Vis eldre meldinger'}</button></div>` : '';
	if (!chat.msgs.length) html += '<p class="p-4 text-sm text-slate-400">Ingen meldinger ennå. Skriv den første!</p>';
	let day = '';
	let prev = null;
	for (const m of chat.msgs) {
		const d = chatDay(m.at);
		if (d !== day) {
			html += `<div class="my-3 text-center text-xs text-slate-500">${esc(d)}</div>`;
			day = d;
			prev = null;
		}
		const mine = m.user === chat.user;
		const samePerson = prev && prev.user === m.user && new Date(m.at) - new Date(prev.at) < 5 * 60e3;
		const del = mine || isAdmin ? ` <button type="button" data-chat-del="${m.id}" class="ml-1 underline hover:opacity-100">Slett</button>` : '';
		html += `<div class="flex ${mine ? 'justify-end' : 'justify-start'} ${samePerson ? 'mt-0.5' : 'mt-2'}">
			<div class="max-w-[85%] min-w-0">
				${!mine && !samePerson ? `<div class="px-1 text-xs text-slate-400">${esc(m.user)}</div>` : ''}
				<div class="rounded-2xl px-3 py-2 ${mine ? 'bg-amber-400 text-slate-900 rounded-br-md' : 'bg-slate-800 text-slate-100 rounded-bl-md'}">
					${m.text ? `<div class="whitespace-pre-wrap break-words text-sm">${chatText(m.text)}</div>` : ''}
					${m.film ? chatFilmCard(m.film, mine) : ''}
					<div class="mt-0.5 text-[10px] opacity-60 ${mine ? 'text-right' : ''}">${chatTime(m.at)}${del}</div>
				</div>
			</div>
		</div>`;
		prev = m;
	}
	box.innerHTML = html;
}

function renderChatOnline() {
	const el = $('#chat-online');
	if (!chat.user) return (el.innerHTML = '');
	el.innerHTML = chat.online.length
		? `<span class="text-slate-500">Pålogget nå:</span> ${chat.online.map((u) => `<span class="inline-flex items-center gap-1"><span class="inline-block w-2 h-2 rounded-full bg-emerald-400"></span>${esc(u)}${u === chat.user ? ' (deg)' : ''}</span>`).join(' ')}`
		: '';
}

function renderChatTyping() {
	const names = [...chat.typing.keys()].filter((u) => u !== chat.user);
	$('#chat-typing').textContent = !names.length ? '' : names.length === 1 ? `${names[0]} skriver …` : `${names.slice(0, -1).join(', ')} og ${names.at(-1)} skriver …`;
}

function renderChatStatus() {
	const ok = chat.ws && chat.ws.readyState === 1;
	$('#chat-status').textContent = !chat.user ? '' : ok ? '' : chat.ws ? 'Kobler til …' : 'Frakoblet. Prøver igjen …';
	$('#chat-send').disabled = !ok;
	$('#chat-text').disabled = !chat.user;
}

function renderChatFilm() {
	const f = chat.film;
	$('#chat-film').innerHTML = f
		? `<div class="mb-2 flex items-center gap-3 rounded-lg bg-slate-800 p-2 text-sm">
			<span class="block w-8 shrink-0 aspect-[2/3] bg-slate-700 overflow-hidden">${posterTag(f.poster_path, f.title, 'w92')}</span>
			<span class="min-w-0 flex-1">Del <b>${esc(f.title)}</b>${f.year ? ` (${esc(f.year)})` : ''}</span>
			<button type="button" id="chat-film-x" class="px-2 text-slate-400 hover:text-white" aria-label="Ikke del filmen"><svg class="ik" aria-hidden="true"><use href="/ikoner.svg#x"></use></svg></button>
		</div>`
		: '';
}

function renderChatDot() {
	const last = [...chat.msgs].reverse().find((m) => m.user !== chat.user);
	let seen = 0;
	try {
		seen = Number(localStorage.getItem(chatSeenKey()) || 0);
	} catch {}
	$('#chat-dot').classList.toggle('hidden', !last || last.id <= seen || (chatOpen() && !document.hidden));
}

function chatMarkSeen() {
	const last = chat.msgs.at(-1);
	if (!last) return;
	try {
		localStorage.setItem(chatSeenKey(), String(last.id));
	} catch {}
	renderChatDot();
}

function renderChat(scroll = false) {
	renderChatList();
	renderChatOnline();
	renderChatTyping();
	renderChatStatus();
	renderChatFilm();
	if (scroll) chatScrollBottom();
	if (chatOpen()) chatMarkSeen();
	else renderChatDot();
}

const chatAtBottom = () => {
	const b = $('#chat-list');
	return b.scrollHeight - b.scrollTop - b.clientHeight < 80;
};
const chatScrollBottom = () => {
	const b = $('#chat-list');
	b.scrollTop = b.scrollHeight;
};

// Meldingslisten fyller skjermen ned til skrivefeltet (og fanelinjen nederst på mobil).
// Punkt 219: Når skrivefeltet ikke har fokus, er tastaturet nede, og da brukes hele vinduet (innerHeight).
// visualViewport brukes bare mens man skriver (mindre når tastaturet er oppe). iOS gir ofte
// mellomverdier mens tastaturet glir eller appen hentes fram igjen, så fitChat() måler på nytt
// litt senere, og etter hver ny melding, slik at en feil høyde aldri blir stående.
// Punkt 428: Etter designrundene (stor sidetittel, høyere fanelinje) ble det for lite plass over
// tastaturet på iPhone. Punkt 429: å regne ut høyden fra listens plass på siden holdt ikke på ekte
// iPhone (iOS ruller siden når tastaturet kommer, og listen vokste bak tastaturet). Mens man skriver
// på mobil (body.chat-skriver) legges chatten derfor som et fast lag over nøyaktig det synlige området
// over tastaturet (visualViewport: offsetTop og height, i CSS-variablene --chat-topp og --chat-hoyde).
// Listen fyller resten med flex, så ingen høyde regnes ut fra sidens rulling. Se public/ikoner.css.
const chatTyping = () => document.activeElement === $('#chat-text') && !!window.visualViewport;
function sizeChat() {
	if (!chatOpen()) return;
	const box = $('#chat-list');
	const typing = chatTyping();
	document.body.classList.toggle('chat-skriver', typing);
	const vv = window.visualViewport;
	if (typing && getComputedStyle($('#tab-chat')).position === 'fixed') {
		const st = document.documentElement.style;
		st.setProperty('--chat-topp', `${Math.max(0, Math.round(vv.offsetTop))}px`);
		st.setProperty('--chat-hoyde', `${Math.round(vv.height)}px`);
		return;
	}
	const nav = document.querySelector('nav[role="tablist"]');
	const navFast = getComputedStyle(nav).position === 'fixed' && getComputedStyle(nav).display !== 'none';
	const navH = navFast ? nav.offsetHeight : 0;
	const below = $('#chat-bottom').offsetHeight + navH + 12;
	const viewBottom = typing ? vv.offsetTop + vv.height : window.innerHeight || document.documentElement.clientHeight;
	const h = Math.max(160, Math.round(viewBottom - box.getBoundingClientRect().top - below));
	if (box.style.height !== `${h}px`) box.style.height = `${h}px`;
}
// Mål nå, i neste bilde og etter at iOS er ferdig med animasjonen. Står man nederst, blir man der.
let chatFitTimer = 0;
function fitChat(now = true) {
	if (!chatOpen()) return;
	const run = () => {
		if (!chatOpen()) return;
		const bottom = chatAtBottom();
		sizeChat();
		if (bottom) chatScrollBottom();
	};
	if (now) {
		run();
		requestAnimationFrame(run);
	}
	clearTimeout(chatFitTimer);
	chatFitTimer = setTimeout(run, 400);
}
window.addEventListener('resize', () => fitChat());
window.addEventListener('scroll', () => fitChat(false), { passive: true });
window.addEventListener('pageshow', () => fitChat());
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && fitChat());
window.visualViewport?.addEventListener('resize', () => fitChat());
window.visualViewport?.addEventListener('scroll', () => fitChat(chatTyping()));
$('#chat-text').addEventListener('focus', () => fitChat());
// Litt ventetid før fanelinjen kommer tilbake, så et trykk på Send (som gir fokus tilbake) ikke får siden til å hoppe
$('#chat-text').addEventListener('blur', () =>
	setTimeout(() => {
		if (chatTyping()) return;
		document.body.classList.remove('chat-skriver');
		fitChat();
	}, 150),
);
// Trykk på Send skal ikke ta fokus fra skrivefeltet (da ville tastaturet gå ned og opp igjen)
$('#chat-send').addEventListener('mousedown', (e) => e.preventDefault());

// Kalles fra setTab() i public/js/sok.js
function chatTab(tab) {
	const on = tab === 'chat';
	document.querySelector('#app > footer, #app footer')?.classList.toggle('hidden', on);
	if (!on) {
		document.body.classList.remove('chat-skriver');
		return renderChatDot();
	}
	if (chat.user && !chat.ws) chatConnect();
	requestAnimationFrame(() => {
		sizeChat();
		chatScrollBottom();
		fitChat(false);
	});
	chatMarkSeen();
}

/* ---------- Skrive og sende ---------- */
function chatSend() {
	const ta = $('#chat-text');
	const text = ta.value.trim();
	if ((!text && !chat.film) || !chat.ws || chat.ws.readyState !== 1) return;
	chat.ws.send(JSON.stringify({ type: 'msg', text, film: chat.film }));
	ta.value = '';
	chat.film = null;
	chat.lastTyping = 0;
	renderChatFilm();
	growChatText();
	ta.focus();
}

function growChatText() {
	const ta = $('#chat-text');
	ta.style.height = 'auto';
	ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`;
	sizeChat();
}

$('#chat-form').addEventListener('submit', (e) => {
	e.preventDefault();
	chatSend();
});
$('#chat-text').addEventListener('keydown', (e) => {
	// Enter sender, Shift+Enter gir ny linje (ikke mens et ord settes sammen, f.eks. på japansk tastatur)
	if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
		e.preventDefault();
		chatSend();
	}
});
$('#chat-text').addEventListener('input', () => {
	growChatText();
	const now = Date.now();
	if ($('#chat-text').value.trim() && now - chat.lastTyping > 3000 && chat.ws?.readyState === 1) {
		chat.lastTyping = now;
		chat.ws.send('{"type":"typing"}');
	}
});

document.addEventListener('click', (e) => {
	const older = e.target.closest('#chat-older');
	if (older && chat.ws?.readyState === 1 && !chat.loadingOlder && chat.msgs.length) {
		chat.loadingOlder = true;
		older.textContent = 'Henter …';
		chat.ws.send(JSON.stringify({ type: 'older', before: chat.msgs[0].id }));
		return;
	}
	const del = e.target.closest('[data-chat-del]');
	if (del) {
		if (confirm('Slette meldingen?') && chat.ws?.readyState === 1) chat.ws.send(JSON.stringify({ type: 'del', id: Number(del.dataset.chatDel) }));
		return;
	}
	const film = e.target.closest('[data-chat-film]');
	if (film) {
		try {
			openMovie(JSON.parse(film.dataset.chatFilm));
		} catch {}
		return;
	}
	if (e.target.closest('#chat-film-x')) {
		chat.film = null;
		renderChatFilm();
		sizeChat();
		return;
	}
	// «Del i chat» i filmvinduet: lukk vinduet, gå til Chat med filmen klar i skrivefeltet
	if (e.target.closest('#share-chat')) {
		const m = currentModalMovie;
		if (!m) return;
		if (!identity) return alert('Velg navnet ditt øverst for å bruke chatten.');
		chat.film = { id: m.id, media_type: m.media_type === 'tv' ? 'tv' : 'movie', title: m.title, year: m.year ? String(m.year) : null, poster_path: m.poster_path || null };
		closeModal(true);
		setTab('chat');
		renderChatFilm();
		requestAnimationFrame(() => {
			sizeChat();
			chatScrollBottom();
			$('#chat-text').focus();
		});
	}
});

renderChat();
