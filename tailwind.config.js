// Tailwind bygges til public/tailwind.css med `npm run css` (punkt 158), i stedet for Play CDN i nettleseren.
// Kjør `npm run css` etter endringer i klasser i public/index.html eller public/js/; GitHub-sjekken «Tester» feiler
// hvis filen ikke er oppdatert.
//
// Fargevariabler (punkt 236): fargene som skifter mellom mørkt og lyst utseende peker på CSS-variabler i
// public/lys.css i stedet for faste verdier. Hver bruk (bakgrunn, tekst, kant, ring) har sin egen variabel, fordi
// samme Tailwind-farge brukes ulikt i lyst utseende (bg-amber-400 er en svart knapp, text-amber-400 er oransje).
// Bare fargene som brukes i appen og skifter med utseendet står her; resten er Tailwinds vanlige farger.
const v = (navn) => `rgb(var(--${navn}) / <alpha-value>)`

/** @type {import('tailwindcss').Config} */
export default {
	content: ['./public/index.html', './public/hjelp.html', './public/js/*.js', './public/chat.js'],
	theme: {
		extend: {
			backgroundColor: {
				slate: { 600: v('flate-dempet'), 700: v('flate-felt'), 800: v('flate-kort'), 900: v('flate-bunn') },
				amber: { 300: v('aksent-knapp-hover'), 400: v('aksent-knapp') },
			},
			textColor: {
				slate: { 100: v('tekst-sterk'), 200: v('tekst'), 300: v('tekst-2'), 400: v('tekst-dempet'), 500: v('tekst-svak') },
				amber: { 200: v('aksent-tekst-hover'), 300: v('aksent-tekst-lys'), 400: v('aksent-tekst') },
				red: { 300: v('tekst-rod-lys'), 400: v('tekst-rod') },
				emerald: { 300: v('tekst-gronn') },
				sky: { 400: v('tekst-bla') },
			},
			// divide-* følger borderColor
			borderColor: {
				slate: { 700: v('kant'), 800: v('kant-svak') },
				amber: { 400: v('aksent-ring') },
			},
			ringColor: {
				slate: { 700: v('kant') },
				amber: { 400: v('aksent-ring') },
			},
		},
	},
	plugins: [],
}
