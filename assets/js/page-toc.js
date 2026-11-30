(() => {
  const toc = document.querySelector('.page-toc');
  if (!toc) return;

  const links = [...toc.querySelectorAll('[data-toc-link]')];
  const items = links
    .map((link) => {
      const selector = link.dataset.tocTarget || link.getAttribute('href');
      const target = selector ? document.querySelector(selector) : null;
      return target ? { link, target } : null;
    })
    .filter(Boolean);
  if (!items.length) return;

  let active;
  let selectedScrollY;
  const setActive = (item) => {
    if (item === active) return;
    active = item;
    items.forEach(({ link, target }) => {
      const isCurrent = link === item.link;
      link.classList.toggle('active', isCurrent);
      target.toggleAttribute('data-toc-current', isCurrent);
      if (isCurrent) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  };

  const update = () => {
    if (window.scrollY === selectedScrollY) return;
    selectedScrollY = undefined;

    const viewport = document.scrollingElement;
    const maxScrollY = viewport.scrollHeight - viewport.clientHeight;
    if (maxScrollY > 0 && window.scrollY >= maxScrollY - 1) {
      setActive(items[items.length - 1]);
      return;
    }

    let current = items[0];
    items.forEach((item) => {
      const offset = parseFloat(window.getComputedStyle(item.target).scrollMarginTop) || 0;
      if (item.target.getBoundingClientRect().top <= offset + 1) current = item;
    });
    setActive(current);
  };

  const jumpTo = (item) => {
    item.target.scrollIntoView({ behavior: 'instant', block: 'start' });
    selectedScrollY = window.scrollY;
    setActive(item);
  };

  items.forEach((item) => {
    const { link } = item;
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      history.replaceState(null, '', link.getAttribute('href'));
      jumpTo(item);
    });
  });

  const syncHash = () => {
    const item = items.find(({ link }) => link.getAttribute('href') === window.location.hash);
    if (item) jumpTo(item);
    else update();
  };

  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(() => {
      update();
      ticking = false;
    });
  }, { passive: true });

  window.addEventListener('hashchange', syncHash);
  syncHash();
})();
