// Oppdiktede filmer, personer og data til skjermbildene i Hjelp (scripts/hjelpebilder/bilder.mjs).
// Ingen ekte samling eller ekte brukere vises: titlene, plakatene og navnene er laget her.

// Sjanger-id-er fra TMDB (src/felles/tmdb.ts), så appen oversetter dem til sine 14 sjangre
export const FILMER = [
	{ id: 900001, title: 'Fjordlys', year: 2019, genres: [18], regi: 'Ingrid Holm', farge: ['#1f4e5f', '#e8b04a'], motiv: 'fjell', imdb: 7.8, runtime: 112, format: '4K UHD|Blu-ray', label: 'Nordisk Arkiv' },
	{ id: 900002, title: 'Nattog til Bodø', year: 2008, genres: [80, 53], regi: 'Per Aune', farge: ['#14161f', '#c2372f'], motiv: 'tog', imdb: 7.2, runtime: 98, format: 'Blu-ray', label: 'Polar Film' },
	{ id: 900003, title: 'Den siste sommeren', year: 1987, genres: [18, 10749], regi: 'Marit Lunde', farge: ['#f0c27b', '#4b1248'], motiv: 'sol', imdb: 7.5, runtime: 104, format: 'DVD', label: 'Fjord Classics' },
	{ id: 900004, title: 'Måneskinnsbyen', year: 2015, genres: [878], regi: 'Jonas Berg', farge: ['#0b1d3a', '#6fd3ff'], motiv: 'by', imdb: 6.9, runtime: 121, format: '4K UHD', label: 'Polar Film' },
	{ id: 900005, title: 'Kaptein Sild', year: 2021, genres: [16, 10751], regi: 'Siv Dahl', farge: ['#2a9d8f', '#ffd166'], motiv: 'bolger', imdb: 7.0, runtime: 84, format: 'Blu-ray', label: 'Nordisk Arkiv' },
	{ id: 900006, title: 'Stormvarsel', year: 1994, genres: [28, 12], regi: 'Per Aune', farge: ['#3d405b', '#e07a5f'], motiv: 'bolger', imdb: 6.6, runtime: 109, format: 'Blu-ray|Fil', label: 'Polar Film' },
	{ id: 900007, title: 'Lyset over Lofoten', year: 2012, genres: [99], regi: 'Anders Vik', farge: ['#0f3d3e', '#9be7c4'], motiv: 'nordlys', imdb: 8.1, runtime: 76, format: 'Fil', label: '' },
	{ id: 900008, title: 'Hotell Polarstjernen', year: 1999, genres: [35], regi: 'Marit Lunde', farge: ['#f4a261', '#264653'], motiv: 'stjerne', imdb: 7.3, runtime: 95, format: 'DVD', label: 'Fjord Classics' },
	{ id: 900009, title: 'Huset ved havet', year: 2003, genres: [27], regi: 'Jonas Berg', farge: ['#101418', '#8d99ae'], motiv: 'hus', imdb: 6.4, runtime: 92, format: 'Blu-ray', label: 'Skumring' },
	{ id: 900010, title: 'Revolverkongen', year: 1966, genres: [37], regi: 'Arne Sand', farge: ['#d4a373', '#5a2e0e'], motiv: 'sol', imdb: 7.6, runtime: 118, format: 'Blu-ray', label: 'Fjord Classics' },
	{ id: 900011, title: 'Jazz i Kristiania', year: 1975, genres: [10402, 18], regi: 'Ingrid Holm', farge: ['#2b2d42', '#ef233c'], motiv: 'by', imdb: 7.9, runtime: 101, format: 'Blu-ray', label: 'Nordisk Arkiv' },
	{ id: 900012, title: 'Snøblind', year: 2017, genres: [80, 9648], regi: 'Anders Vik', farge: ['#e9f1f7', '#274c77'], motiv: 'fjell', imdb: 7.1, runtime: 107, format: '4K UHD|Blu-ray', label: 'Polar Film' },
	{ id: 900013, title: 'Ekspedisjon Nordpol', year: 1955, genres: [36, 12], regi: 'Arne Sand', farge: ['#adb5bd', '#212529'], motiv: 'fjell', imdb: 7.4, runtime: 99, format: 'DVD', label: 'Fjord Classics' },
	{ id: 900014, title: 'Bølgedrømmer', year: 2023, genres: [10749, 35], regi: 'Siv Dahl', farge: ['#ffafcc', '#3a86ff'], motiv: 'bolger', imdb: 6.8, runtime: 97, format: 'Fil', label: '' },
	{ id: 900015, title: 'Vinterhavn', year: 2010, genres: [18], regi: 'Ingrid Holm', farge: ['#33415c', '#f8f9fa'], motiv: 'hus', imdb: 7.7, runtime: 115, format: 'Blu-ray', label: 'Nordisk Arkiv' },
	{ id: 900016, title: 'Kodenavn Ravn', year: 1981, genres: [53, 28], regi: 'Per Aune', farge: ['#1b263b', '#e0e1dd'], motiv: 'stjerne', imdb: 7.0, runtime: 103, format: 'DVD|Blu-ray', label: 'Skumring' },
]

export const PERSONER = [
	{ id: 800001, name: 'Ingrid Holm', job: 'Directing' },
	{ id: 800002, name: 'Per Aune', job: 'Directing' },
	{ id: 800003, name: 'Marit Lunde', job: 'Directing' },
	{ id: 800004, name: 'Jonas Berg', job: 'Directing' },
	{ id: 800005, name: 'Siv Dahl', job: 'Directing' },
	{ id: 800006, name: 'Anders Vik', job: 'Directing' },
	{ id: 800007, name: 'Arne Sand', job: 'Directing' },
	{ id: 800011, name: 'Lars Strand', job: 'Acting' },
	{ id: 800012, name: 'Eva Moe', job: 'Acting' },
	{ id: 800013, name: 'Tor Hagen', job: 'Acting' },
	{ id: 800014, name: 'Nora Lie', job: 'Acting' },
]

export const TJENESTER = [
	{ provider_id: 8, provider_name: 'Netflix', farge: '#e50914' },
	{ provider_id: 2089, provider_name: 'NRK TV', farge: '#0b3d91' },
	{ provider_id: 76, provider_name: 'Viaplay', farge: '#2b1a5e' },
	{ provider_id: 337, provider_name: 'Disney Plus', farge: '#113ccf' },
	{ provider_id: 1899, provider_name: 'Max', farge: '#002be7' },
	{ provider_id: 119, provider_name: 'Amazon Prime Video', farge: '#00a8e1' },
]

export const slug = (t) =>
	t
		.toLowerCase()
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/ø/g, 'o')
		.replace(/æ/g, 'ae')
		.replace(/å/g, 'a')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
export const plakatSti = (f) => `/demo-${slug(f.title)}.jpg`
export const finnFilm = (id) => FILMER.find((f) => f.id === Number(id))

// Plakat som SVG: to farger, et enkelt motiv og tittelen. Serveres i stedet for image.tmdb.org under fotograferingen.
export function plakat(f) {
	const [a, b] = f.farge
	const motiv = {
		fjell: `<path d="M0 520 L120 360 L190 440 L290 300 L400 450 L500 380 L500 750 L0 750 Z" fill="${b}" opacity=".85"/><path d="M0 600 L160 470 L260 560 L360 480 L500 590 L500 750 L0 750Z" fill="${a}" opacity=".7"/>`,
		tog: `<rect x="0" y="560" width="500" height="10" fill="${b}"/><rect x="60" y="470" width="300" height="80" rx="14" fill="${b}"/><circle cx="420" cy="200" r="60" fill="#f1e3c0" opacity=".9"/>${[0, 1, 2, 3].map((i) => `<rect x="${80 + i * 70}" y="490" width="44" height="26" rx="4" fill="#ffe08a"/>`).join('')}`,
		sol: `<circle cx="250" cy="330" r="130" fill="${b}" opacity=".9"/><rect x="0" y="470" width="500" height="280" fill="${b}" opacity=".35"/>${[0, 1, 2, 3, 4].map((i) => `<rect x="0" y="${490 + i * 30}" width="500" height="8" fill="${a}" opacity=".5"/>`).join('')}`,
		by: `${[...Array(9)].map((_, i) => `<rect x="${i * 56}" y="${380 + ((i * 53) % 150)}" width="48" height="400" fill="${b}" opacity="${0.5 + (i % 3) * 0.2}"/>`).join('')}<circle cx="380" cy="170" r="55" fill="#f8f4e3"/>`,
		bolger: `${[0, 1, 2, 3].map((i) => `<path d="M0 ${430 + i * 70} Q125 ${390 + i * 70} 250 ${430 + i * 70} T500 ${430 + i * 70} L500 750 L0 750Z" fill="${b}" opacity="${0.35 + i * 0.15}"/>`).join('')}<circle cx="120" cy="190" r="50" fill="${b}"/>`,
		nordlys: `<path d="M-20 300 C120 120 260 380 520 160 L520 260 C300 460 140 240 -20 400Z" fill="${b}" opacity=".55"/><path d="M-20 380 C150 250 300 430 520 280 L520 330 C300 500 150 330 -20 450Z" fill="${b}" opacity=".35"/><path d="M0 620 L140 520 L230 580 L350 500 L500 600 L500 750 L0 750Z" fill="#0a1f1f"/>`,
		stjerne: `<polygon points="250,170 285,275 395,275 305,340 340,445 250,380 160,445 195,340 105,275 215,275" fill="${b}"/>${[...Array(14)].map((_, i) => `<circle cx="${(i * 97) % 500}" cy="${60 + ((i * 61) % 300)}" r="3" fill="${b}"/>`).join('')}`,
		hus: `<rect x="160" y="380" width="180" height="150" fill="${b}"/><polygon points="140,385 250,290 360,385" fill="${b}"/><rect x="230" y="450" width="40" height="80" fill="${a}"/><rect x="0" y="530" width="500" height="220" fill="${b}" opacity=".4"/>`,
	}[f.motiv]
	const ord = f.title.toUpperCase().split(' ')
	const linjer = []
	for (const w of ord) {
		const sist = linjer[linjer.length - 1]
		if (sist && (sist + ' ' + w).length <= 12) linjer[linjer.length - 1] = sist + ' ' + w
		else linjer.push(w)
	}
	const tekst = linjer.map((l, i) => `<text x="250" y="${625 + i * 54 - (linjer.length - 1) * 54}" text-anchor="middle" font-family="Inter, DejaVu Sans" font-weight="800" font-size="${l.length > 9 ? 46 : 54}" letter-spacing="2" fill="#fff">${l}</text>`).join('')
	return `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="750" viewBox="0 0 500 750"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}" stop-opacity=".9"/></linearGradient><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".7"/></linearGradient></defs><rect width="500" height="750" fill="url(#g)"/>${motiv}<rect width="500" height="750" fill="url(#s)"/><text x="250" y="60" text-anchor="middle" font-family="Inter, DejaVu Sans" font-size="20" letter-spacing="6" fill="#fff" opacity=".85">${f.regi.toUpperCase()}</text>${tekst}<text x="250" y="715" text-anchor="middle" font-family="Inter, DejaVu Sans" font-size="20" letter-spacing="4" fill="#fff" opacity=".8">${f.year}</text></svg>`
}

// Rundt bilde av en person eller en tjenestelogo
export function portrett(navn, farge = '#6b705c') {
	const init = navn
		.split(' ')
		.map((d) => d[0])
		.join('')
	return `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450" viewBox="0 0 300 450"><rect width="300" height="450" fill="${farge}"/><circle cx="150" cy="170" r="70" fill="#fff" opacity=".35"/><rect x="60" y="260" width="180" height="190" rx="90" fill="#fff" opacity=".35"/><text x="150" y="190" text-anchor="middle" font-family="Inter" font-weight="700" font-size="54" fill="#fff">${init}</text></svg>`
}
export function logo(t) {
	const kort = t.provider_name.replace(' Plus', '+').replace('Amazon Prime Video', 'Prime')
	return `<svg xmlns="http://www.w3.org/2000/svg" width="92" height="92" viewBox="0 0 92 92"><rect width="92" height="92" rx="18" fill="${t.farge}"/><text x="46" y="54" text-anchor="middle" font-family="Inter" font-weight="800" font-size="${kort.length > 6 ? 15 : 20}" fill="#fff">${kort}</text></svg>`
}
