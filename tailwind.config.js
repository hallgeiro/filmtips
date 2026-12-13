// Tailwind bygges til public/tailwind.css med `npm run css` (punkt 158), i stedet for Play CDN i nettleseren.
// Kjør `npm run css` etter endringer i klasser i public/index.html eller public/js/; GitHub-sjekken «Tester» feiler
// hvis filen ikke er oppdatert.
/** @type {import('tailwindcss').Config} */
export default {
	content: ['./public/index.html', './public/js/*.js', './public/chat.js'],
	theme: { extend: {} },
	plugins: [],
}
