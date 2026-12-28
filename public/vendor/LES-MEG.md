# Kopierte biblioteker

- `zxing-0.21.3.min.js`: strekkodeleseren i «Legg til film» på iPhone/Safari (punkt 427, samme bibliotek og versjon
  som i Samler). Der nettleseren har `BarcodeDetector` (Chrome/Android), brukes den, og fila lastes ikke.
  Hentet 2026-12-23 fra npm-pakken `@zxing/library@0.21.3` (fila `umd/index.min.js`, Apache-2.0, se `zxing-LICENSE.txt`).
  SHA-256: `d7cc8f69dd70bdcf3ac00c9ae572bf2acb9f4132ba379c72df842e4db918652d`.
  Ny versjon: `npm pack @zxing/library@<versjon>`, kopier fila hit med versjonen i navnet, og rett navnet i
  `public/js/admin-bibliotek.js` og `e2e/nettleser.mjs`.
- Før punkt 427 lå `html5-qrcode-2.3.8.min.js` her (punkt 407); den er fjernet.
- `fonter/oswald-700.woff2`: skriften i omslagene i stil med 1940-tallsplakater (punkt 497). Oswald Bold, latin-utvalget fra
  Google Fonts (hentet 2026-12-28 fra fonts.gstatic.com, v57), SIL Open Font License 1.1, se `fonter/OFL.txt`.
  SHA-256: `49553ea7141424ca253e9eb8909338d77a7c4af4b327ca434048ee8f058b9c2a`.
