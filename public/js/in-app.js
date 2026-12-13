// Run in the head, before anything is drawn: in one of the port's own apps (desktop/, android/) the page opens on
// the game itself, and its start page is never shown (css/site.css, html.in-app). Each app adds
// GirlfriendOfSteel2App/<its version> to the name its browser gives; site.js reads the same for the modules.
if (/\bGirlfriendOfSteel2App\//.test(navigator.userAgent)) document.documentElement.classList.add('in-app');
