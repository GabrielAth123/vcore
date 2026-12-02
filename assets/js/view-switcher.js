(() => {
  const root = document.documentElement;
  const phone = matchMedia('(max-width: 767px), (max-height: 500px) and (pointer: coarse)');
  const viewport = document.querySelector('meta[name="viewport"]');
  const standardViewport = 'width=device-width, initial-scale=1';
  const header = document.getElementById('site-header');
  const classicSwitch = document.querySelector('[data-view="app"]');
  const menu = document.getElementById('hamburger-btn');
  const bar = document.querySelector('.app-bar');
  const hero = document.getElementById('hero');
  const contact = document.getElementById('contact');
  const quick = document.getElementById('quick-services');
  const navLinks = bar.querySelectorAll('a[href^="#"]');
  const consentLabel = document.querySelector('label[for="gdpr-acceptance"]');
  const originalWrap = consentLabel.style.whiteSpace;
  let preference;
  let spy;

  try {
    preference = localStorage.getItem('vcore-view');
  } catch {
    preference = 'classic';
  }

  function highlight() {
    // Header height plus the scroll padding used for anchor jumps.
    const boundary = header.offsetHeight + 16;
    let target = hero;
    if (quick.getBoundingClientRect().top <= boundary) target = quick;
    if (contact.getBoundingClientRect().top <= boundary) target = contact;
    for (const link of navLinks) {
      if (link.hash === '#' + target.id) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  }

  function observeSections() {
    spy?.disconnect();
    const bottom = Math.max(0, root.clientHeight - header.offsetHeight - 2);
    spy = new IntersectionObserver(highlight, {
      rootMargin: '-' + header.offsetHeight + 'px 0px -' + bottom + 'px 0px'
    });
    // Observe the strip immediately below the header, including jumps over a section.
    for (const section of document.querySelectorAll('main section, #quick-services, #footer')) {
      spy.observe(section);
    }
    highlight();
  }

  function syncView() {
    const app = phone.matches && preference !== 'classic';
    const classic = phone.matches && !app;
    root.classList.toggle('view-app', app);
    root.classList.toggle('view-classic', classic);
    classicSwitch.hidden = !classic;
    const content = app ? standardViewport + ', viewport-fit=cover' : standardViewport;
    if (viewport.content !== content) viewport.content = content;

    if (app && !spy) {
      header.style.removeProperty('transform');
      document.querySelector('.hero-bg').style.removeProperty('transform');
      document.querySelectorAll('.service-card').forEach(card => card.style.removeProperty('transform'));
      consentLabel.style.whiteSpace = 'normal';
      observeSections();
      window.addEventListener('resize', observeSections);
    } else if (!app && spy) {
      spy.disconnect();
      spy = null;
      consentLabel.style.whiteSpace = originalWrap;
      window.removeEventListener('resize', observeSections);
    }
  }

  function setExpanded(button, expanded) {
    button.setAttribute('aria-expanded', String(expanded));
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('button') ||
      event.target.closest('.service-card')?.querySelector('.service-toggle');
    if (!button) return;

    if (button.dataset.view && phone.matches) {
      const top = window.scrollY;
      if (menu.getAttribute('aria-expanded') === 'true') menu.click();
      preference = button.dataset.view;
      try {
        localStorage.setItem('vcore-view', preference);
      } catch { /* Keep the explicit choice for this page visit. */ }
      syncView();
      const next = button.closest('#mobile-nav') ? menu :
        document.querySelector('#footer [data-view="' + (preference === 'app' ? 'classic' : 'app') + '"]');
      next.focus({ preventScroll: true });
      window.scrollTo({ top, behavior: 'instant' });
      return;
    }

    if (!root.classList.contains('view-app')) return;
    if (button.dataset.service) {
      const message = document.getElementById('message');
      if (!message.value) message.value = 'Service: ' + button.dataset.service + '.';
      contact.scrollIntoView({ block: 'start' });
      document.getElementById('name').focus({ preventScroll: true });
      return;
    }

    const expand = button.getAttribute('aria-expanded') === 'false';
    if (button.matches('.quick-card > button')) {
      for (const toggle of quick.querySelectorAll('.quick-card > button')) {
        const open = toggle === button && expand;
        setExpanded(toggle, open);
        document.getElementById(toggle.getAttribute('aria-controls')).hidden = !open;
      }
    } else if (button.classList.contains('service-toggle')) {
      setExpanded(button, expand);
    } else if (button.classList.contains('section-toggle')) {
      setExpanded(button, expand);
      button.closest('section').classList.toggle('details-open', expand);
      button.textContent = expand ? 'Show less' : 'Read more';
    }
  });

  syncView();
  phone.addEventListener('change', syncView);
  window.addEventListener('orientationchange', syncView);
})();
