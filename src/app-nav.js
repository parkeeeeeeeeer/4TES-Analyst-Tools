/* Dynamic navigation for launch_portal.py. Falls back to known pages for direct file viewing. */

(() => {

  'use strict';

  const fallbackPages = [
    { path: 'RAM_Test_Planner.html', title: 'RAM Test Planner', description: 'Reliability, availability, and maintainability test-planning simulator.' },

    { path: 'Sky_Track.html', title: 'SCAR Sky Track', description: 'Telemetry pipeline and antenna sky-track visualization.' },

    { path: 'DOE_Tool.html', title: 'DOE Power Sizing', description: 'DOE statistical sizing and D-optimal factorial power analysis.' }

  ];

  const rootPath = new URL('.', document.baseURI).pathname;

  const normalize = (path) => path.replace(/^\/+/, '').replace(/\\/g, '/');

  const current = normalize(decodeURIComponent(location.pathname).replace(rootPath, '')) || 'index.html';

  const esc = (value) => String(value).replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));

 

  function navMarkup(pages) {

    const items = pages.filter(p => normalize(p.path) !== 'index.html');

    return items.map(page => {

      const path = normalize(page.path);

      const active = path === current || (current === '' && path === 'index.html');

      return `<a href="${encodeURI(path)}"${active ? ' aria-current="page"' : ''}>${esc(page.title)}</a>`;

    }).join('');

  }

  function injectShell(pages) {

    if (document.querySelector('.portal-bar')) return;

    const shell = document.createElement('div');

    shell.className = 'portal-shell';

    shell.innerHTML = `<a class="portal-skip" href="#portal-main">Skip to main content</a><header class="portal-bar" role="banner"><a class="portal-brand" href="index.html">4 TES Tool Suite</a><button class="portal-menu-toggle" type="button" aria-expanded="false" aria-controls="portal-links">Menu</button><nav id="portal-links" class="portal-links" aria-label="Tool suite navigation">${navMarkup(pages)}</nav></header><span id="portal-main" class="portal-main-anchor" tabindex="-1"></span>`;

    document.body.insertBefore(shell, document.body.firstChild);

    const button = shell.querySelector('.portal-menu-toggle');

    const links = shell.querySelector('.portal-links');

    button.addEventListener('click', () => {

      const open = links.classList.toggle('is-open');

      button.setAttribute('aria-expanded', String(open));

    });

  }

  async function getPages() {

    try {

      const response = await fetch('api/pages', { cache: 'no-store' });

      if (!response.ok) throw new Error('Page index unavailable');

      const payload = await response.json();

      return Array.isArray(payload.pages) ? payload.pages : fallbackPages;

    } catch (_) { return fallbackPages; }

  }

  window.portalGetPages = getPages;

  document.addEventListener('DOMContentLoaded', async () => injectShell(await getPages()));

})();