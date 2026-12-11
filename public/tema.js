// Lyst eller mørkt utseende, satt før siden tegnes (egen fil fra punkt 161, så sikkerhetsregelen (CSP) ikke trenger å
// tillate skript inne i index.html).
// Lyst utseende er standard; «mork» gir det gamle mørke utseendet (se lys.css). Settes før siden tegnes.
try { if (localStorage.getItem('filmtips_utseende') !== 'mork') document.documentElement.classList.add('lys'); } catch { document.documentElement.classList.add('lys'); }
