// Injects the shared top bar, app sub-nav and footer. Import it from any page at any depth:
//   <script type="module" src="../../shared/nav.js"></script>
// Page needs <header id="fl-nav"></header>, <main id="main"> and <footer id="fl-footer"></footer> (created if missing).
import { SITE } from './sitemap.js';
import { url, esc, getTheme, setTheme, initTheme, codeBlocks, $, $$ } from './ui.js';
import { reveal, counters } from './motion.js';

initTheme();
const here = location.pathname.replace(/index\.html$/, '');
const path = (h) => new URL(h, url('./')).pathname.replace(/index\.html$/, '');
const isHere = (h) => path(h) === here;
const inApp = (a) => here.startsWith(path(a.href));
const cur = (h) => (isHere(h) ? ' aria-current="page"' : '');
const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/></svg>';
const GH = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5a11.5 11.5 0 00-3.6 22.4c.6.1.8-.2.8-.6v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.1.1 1.7 1.2 1.7 1.2 1 1.8 2.7 1.3 3.4 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11 11 0 015.8 0c2.200-1.500 3.200-1.200 3.200-1.200.6 1.600.2 2.800.1 3.100.8.800 1.200 1.800 1.200 3.100 0 4.400-2.700 5.400-5.300 5.700.4.400.8 1.100.8 2.200v3.200c0 .4.2.700.8.600A11.500 11.500 0 0012 .5z"/></svg>';

function nav() {
  const app = SITE.apps.find(inApp);
  if (app) document.documentElement.dataset.app ||= app.id;
  const apps = SITE.apps.map((a) => `<a href="${url(a.href)}"${inApp(a) ? ' aria-current="page"' : ''}><b>${esc(a.label)}</b><small>${esc(a.blurb)}</small></a>`).join('');
  const links = SITE.links.map((l) => `<a href="${url(l.href)}"${cur(l.href)}>${esc(l.label)}</a>`).join('');
  const sub = app && app.pages.filter((p) => p.ready).length > 1
    ? `<div class="fl-subnav"><nav class="wrap" aria-label="${esc(app.label)} pages">${app.pages.filter((p) => p.ready).map((p) => `<a href="${url(p.href)}"${cur(p.href)}>${esc(p.label)}</a>`).join('')}</nav></div>` : '';
  let host = $('#fl-nav');
  if (!host) { host = document.createElement('header'); host.id = 'fl-nav'; document.body.prepend(host); }
  host.innerHTML = `<div class="fl-nav"><div class="wrap">
    <a class="fl-brand" href="${url('./')}" aria-label="FlowLedger home"><img src="${url('shared/logo.svg')}" alt="" width="30" height="30"><span><b>Flow</b><span>Ledger</span></span></a>
    <nav class="fl-links" id="fl-links" aria-label="Main">
      <div class="fl-dd"><button type="button" class="fl-menu-btn" aria-expanded="false" aria-haspopup="true">Apps <span class="chev" aria-hidden="true">&#9662;</span></button><div class="fl-dd-panel">${apps}</div></div>
      ${links}
    </nav>
    <div class="fl-actions">
      <a class="icon-btn" href="${SITE.repo}" aria-label="FlowLedger on GitHub" rel="noopener">${GH}</a>
      <button type="button" class="icon-btn" id="fl-theme" aria-label="Toggle dark and light theme"></button>
      <button type="button" class="icon-btn fl-burger" id="fl-burger" aria-label="Menu" aria-expanded="false" aria-controls="fl-links"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
    </div></div></div>${sub}`;
  const bar = $('.fl-nav', host), dd = $('.fl-dd', host), ddBtn = $('.fl-menu-btn', host), burger = $('#fl-burger', host), tbtn = $('#fl-theme', host);
  const paintTheme = () => { const t = getTheme(); tbtn.innerHTML = t === 'dark' ? SUN : MOON; tbtn.setAttribute('aria-pressed', String(t === 'light')); tbtn.title = t === 'dark' ? 'Switch to light' : 'Switch to dark'; };
  paintTheme();
  tbtn.addEventListener('click', () => { setTheme(getTheme() === 'dark' ? 'light' : 'dark'); paintTheme(); });
  ddBtn.addEventListener('click', () => { const o = dd.classList.toggle('open'); ddBtn.setAttribute('aria-expanded', String(o)); });
  burger.addEventListener('click', () => { const o = bar.classList.toggle('open'); burger.setAttribute('aria-expanded', String(o)); });
  document.addEventListener('click', (e) => { if (!dd.contains(e.target)) { dd.classList.remove('open'); ddBtn.setAttribute('aria-expanded', 'false'); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { dd.classList.remove('open'); bar.classList.remove('open'); ddBtn.setAttribute('aria-expanded', 'false'); } });
}

function footer() {
  let host = $('#fl-footer');
  if (!host) { host = document.createElement('footer'); host.id = 'fl-footer'; document.body.append(host); }
  host.className = 'fl-footer';
  host.innerHTML = `<div class="wrap"><div class="cols">
    <div><a class="fl-brand" href="${url('./')}"><img src="${url('shared/logo.svg')}" alt="" width="30" height="30"><span><b>Flow</b><span>Ledger</span></span></a>
      <p style="margin-top:12px;max-width:26rem">Every unit accounted for. Exactly. A zero-dependency core, two apps and an MCP server, built with Kiro for Kiroween 2026.</p></div>
    <div><h4>Apps</h4>${SITE.apps.map((a) => `<a href="${url(a.href)}">${esc(a.label)}</a>`).join('')}</div>
    <div><h4>Explore</h4>${SITE.links.map((l) => `<a href="${url(l.href)}">${esc(l.label)}</a>`).join('')}</div>
    <div><h4>Project</h4>${SITE.footer.filter((l) => !SITE.links.some((x) => x.href === l.href)).map((l) => `<a href="${url(l.href)}">${esc(l.label)}</a>`).join('')}<a href="${SITE.repo}" rel="noopener">GitHub</a><a href="${SITE.repo}/blob/submission/LICENSE" rel="noopener">MIT license</a></div>
  </div><div class="fine"><span>&copy; 2026 FlowLedger. Core frozen at tag <code>core-v1</code>.</span><span>Zero dependencies. No tracking. No network calls.</span></div></div>`;
}

function skip() {
  if ($('.skip')) return;
  const a = document.createElement('a'); a.className = 'skip'; a.href = '#main'; a.textContent = 'Skip to content'; document.body.prepend(a);
  const m = $('main'); if (m && !m.id) m.id = 'main'; if (m) m.tabIndex = -1;
}

nav(); footer(); skip(); codeBlocks(); reveal(); counters();
export { nav, footer };
