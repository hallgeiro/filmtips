// Søk i Hjelp (punkt 424): viser bare temaene som inneholder ordene, og åpner «Mer om …» der treffet står.
// Egen fil fordi sikkerhetsregelen (CSP) ikke tillater skript inne i hjelp.html. Samme kode i Samler.
(() => {
	const felt = document.getElementById('hjelp-sok');
	if (!felt) return;
	const temaer = [...document.querySelectorAll('.tema')];
	const ruter = document.querySelector('.ruter');
	const ingen = document.getElementById('hjelp-ingen');
	const norm = (s) => s.toLowerCase().normalize('NFC');
	const filtrer = () => {
		const ord = norm(felt.value).split(/\s+/).filter(Boolean);
		let n = 0;
		for (const t of temaer) {
			const tekst = norm(t.textContent);
			const treff = ord.every((o) => tekst.includes(o));
			t.hidden = ord.length > 0 && !treff;
			if (treff) n++;
			// Står treffet bare i «Mer om …», åpnes den
			const mer = t.querySelector('details.mer');
			if (mer && ord.length && treff) {
				const utenfor = norm([...t.querySelectorAll('.tema-tekst > :not(details)')].map((e) => e.textContent).join(' ') + t.querySelector('h2').textContent);
				mer.open = !ord.every((o) => utenfor.includes(o));
			}
		}
		if (ruter) ruter.hidden = ord.length > 0;
		ingen.hidden = !ord.length || n > 0;
	};
	felt.addEventListener('input', filtrer);
	// Lenke til et tema (#utlan) åpner «Mer om …» bare når ankeret står inni den
	const visAnker = () => {
		const el = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
		const mer = el?.closest('details.mer');
		if (mer) mer.open = true;
	};
	addEventListener('hashchange', visAnker);
	visAnker();
})();
