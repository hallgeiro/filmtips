// Lyst eller mørkt utseende, satt før siden tegnes (egen fil fra punkt 161, så sikkerhetsregelen (CSP) ikke trenger å
// tillate skript inne i index.html).
// Lyst utseende er standard; «mork» gir det gamle mørke utseendet (se lys.css). Settes før siden tegnes.
try { if (localStorage.getItem('filmtips_utseende') !== 'mork') document.documentElement.classList.add('lys'); } catch { document.documentElement.classList.add('lys'); }

// Blank side etter oppdatering (punkt 454, eieren 2026-12-28, iPhone og iPad): ved omlasting husker Safari hvor langt
// ned siden var rullet, og venter med å rulle dit til siden er lang nok. Appen starter i Søk (kort side), så Safari
// rullet først da Bibliotek ble fylt, langt forbi innholdet, og siden ble stående blank til man rullet selv. Appen
// bestemmer selv hvor siden står (ny fane øverst, tilbake-knappen øverst), så nettleseren skal ikke huske det.
try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch {}
