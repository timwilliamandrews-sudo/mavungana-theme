/*
  In-store kiosk (layout/kiosk.liquid, sections/kiosk-attract.liquid, sections/kiosk-home.liquid).

  Two modes, one file:
  - On /pages/kiosk (the kiosk layout): attract screen, screens, sheets, "My list" from the real cart,
    counter ticket, QR codes, idle timer, link guard, periodic reload. Sets sessionStorage kiosk=1.
  - On normal store pages, loaded by snippets/kiosk-mode.liquid only when sessionStorage kiosk=1:
    "Back to kiosk" button, link guard and the same idle timer. Without the flag it is never loaded.
*/
(() => {
  if (window.kioskLoaded) return;
  window.kioskLoaded = true;

  const FLAG = 'kiosk';
  const CFG = 'kioskCfg';
  const designMode = !!(window.Shopify && window.Shopify.designMode);

  const DEFAULTS = {
    idleSeconds: 75,
    warnSeconds: 15,
    slideSeconds: 6,
    reloadHours: 3,
    kioskUrl: '/pages/kiosk',
    moneyFormat: 'R {{amount}}',
    domain: location.host,
    labels: {
      idleHeading: 'Still there?',
      idleText: "We'll clear your list and start over in",
      idleButton: "I'm still here",
      backToKiosk: 'Back to kiosk',
      blocked: 'That link opens outside our shop. Ask a guide if you need it.',
      added: 'Added to your list',
      already: 'Already on your list',
      addError: "Sorry, we couldn't add that. Ask a guide for help.",
      listTitle: 'My list',
      listLede: '',
      emptyTitle: 'Your list is empty',
      emptyText: 'Tap the plus on anything you like.',
      emptyButton: 'Start browsing',
      total: 'Total',
      less: 'One less',
      more: 'One more',
      pay: 'Pay at the counter',
      phone: 'Send to my phone',
      phoneHeading: 'Send to my phone',
      phoneText: '',
      phoneQrTitle: 'Scan me',
      phoneQrText: '',
      ticketLabel: 'Your list number',
      ticketText: '',
      ticketDone: 'Done',
      close: 'Close',
    },
  };

  const ICON = {
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    tick: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
    bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 7h12l-1 13H7z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>',
  };

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const routes = () => window.routes || {};
  const cartPath = (name) => `${(routes().cartUrl || '/cart').replace(/\/$/, '')}/${name}.js`;

  const readJSON = (text, fallback) => {
    try { return JSON.parse(text); } catch (e) { return fallback; }
  };
  const session = {
    get: (k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) { /* private mode */ } },
    clearAllButFlag: () => { try { sessionStorage.clear(); sessionStorage.setItem(FLAG, '1'); } catch (e) { /* ignore */ } },
  };

  /* ---------- Config ---------- */
  function loadConfig(onKiosk) {
    const cfg = { ...DEFAULTS, labels: { ...DEFAULTS.labels } };
    if (onKiosk) {
      document.querySelectorAll('script[data-kiosk-config]').forEach((el) => {
        const part = readJSON(el.textContent, {});
        Object.assign(cfg.labels, part.labels || {});
        delete part.labels;
        Object.assign(cfg, part);
      });
      Object.assign(cfg, window.kioskShop || {});
    } else {
      const saved = readJSON(session.get(CFG), null);
      if (saved) {
        Object.assign(cfg.labels, saved.labels || {});
        Object.assign(cfg, { ...saved, labels: cfg.labels });
      }
    }
    return cfg;
  }

  /* ---------- Money ---------- */
  function money(cents, format) {
    const n = (Number(cents) || 0) / 100;
    const group = (v, dec, thou, decSep) => {
      const [i, f] = v.toFixed(dec).split('.');
      return i.replace(/\B(?=(\d{3})+(?!\d))/g, thou) + (f ? decSep + f : '');
    };
    const fmt = format || DEFAULTS.moneyFormat;
    return fmt.replace(/\{\{\s*(\w+)\s*\}\}/, (m, key) => {
      switch (key) {
        case 'amount_no_decimals': return group(n, 0, ',', '.');
        case 'amount_with_comma_separator': return group(n, 2, '.', ',');
        case 'amount_no_decimals_with_comma_separator': return group(n, 0, '.', ',');
        case 'amount_with_apostrophe_separator': return group(n, 2, "'", '.');
        case 'amount_no_decimals_with_space_separator': return group(n, 0, ' ', ',');
        case 'amount_with_space_separator': return group(n, 2, ' ', ',');
        case 'amount_with_period_and_space_separator': return group(n, 2, ' ', '.');
        default: return group(n, 2, ',', '.');
      }
    }).replace(/<[^>]*>/g, '');
  }

  /* ---------- Toast ---------- */
  let toastTimer;
  function toast(message) {
    clearTimeout(toastTimer);
    document.querySelector('.k-toast')?.remove();
    const el = document.createElement('div');
    el.className = 'k-toast';
    el.setAttribute('role', 'status');
    el.textContent = message;
    document.body.appendChild(el);
    toastTimer = setTimeout(() => el.remove(), 2200);
  }

  /* ---------- Reset: empty cart, forget the session (apart from kiosk=1), back to the attract screen ---------- */
  async function resetKiosk(cfg) {
    try {
      await fetch(routes().cartClearUrl ? `${routes().cartClearUrl}.js` : cartPath('clear'), {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: '{}',
      });
    } catch (e) { /* still reset the screen */ }
    session.clearAllButFlag();
    const url = new URL(cfg.kioskUrl || DEFAULTS.kioskUrl, location.origin);
    url.hash = '';
    location.replace(url.href);
  }

  /* ---------- Idle timer (kiosk page and store pages) ---------- */
  function idleTimer(cfg, isActive) {
    let idleT;
    let countT;
    let overlay = null;

    const clear = () => {
      clearTimeout(idleT);
      clearInterval(countT);
      overlay?.remove();
      overlay = null;
    };
    const warn = () => {
      let n = Math.max(1, Number(cfg.warnSeconds) || DEFAULTS.warnSeconds);
      overlay = document.createElement('div');
      overlay.className = 'k-idle';
      overlay.setAttribute('role', 'alertdialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.innerHTML = `<div class="k-idle__box"><h2>${esc(cfg.labels.idleHeading)}</h2><p>${esc(cfg.labels.idleText)}</p>
        <div class="k-idle__count" aria-live="assertive">${n}</div>
        <button class="k-go" type="button">${esc(cfg.labels.idleButton)}</button></div>`;
      document.body.appendChild(overlay);
      const count = overlay.querySelector('.k-idle__count');
      overlay.querySelector('button').addEventListener('click', (e) => { e.stopPropagation(); poke(true); });
      countT = setInterval(() => {
        n -= 1;
        count.textContent = n;
        if (n <= 0) { clear(); resetKiosk(cfg); }
      }, 1000);
    };
    const poke = (force) => {
      if (overlay && !force) return; // only the button dismisses the countdown
      clear();
      if (!isActive()) return;
      idleT = setTimeout(warn, Math.max(5, Number(cfg.idleSeconds) || DEFAULTS.idleSeconds) * 1000);
    };
    ['pointerdown', 'touchstart', 'keydown', 'wheel'].forEach((ev) => document.addEventListener(ev, () => poke(false), { capture: true, passive: true }));
    document.addEventListener('scroll', () => poke(false), { capture: true, passive: true });
    poke(false);
    return { poke, stop: clear };
  }

  /* ---------- Link guard: keep shoppers inside the shop ---------- */
  function guardLinks(cfg) {
    const allowed = (url) => (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === location.origin;
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a || e.defaultPrevented) return;
      const raw = a.getAttribute('href');
      if (!raw || raw.startsWith('#') || raw.startsWith('javascript:')) return;
      let url;
      try { url = new URL(a.href, location.href); } catch (err) { return; }
      if (!allowed(url)) {
        e.preventDefault();
        e.stopPropagation();
        toast(cfg.labels.blocked);
        return;
      }
      const target = (a.getAttribute('target') || '').toLowerCase();
      if (target && target !== '_self') {
        e.preventDefault();
        location.href = url.href;
      }
    }, true);
    const open = window.open;
    window.open = function (u, ...rest) {
      if (u == null || u === '') return open.call(window, u, ...rest);
      let url;
      try { url = new URL(u, location.href); } catch (err) { return null; }
      if (allowed(url)) location.href = url.href; else toast(cfg.labels.blocked);
      return null;
    };
    const retarget = () => document.querySelectorAll('form[target]:not([target="_self"])').forEach((f) => f.setAttribute('target', '_self'));
    retarget();
    document.addEventListener('submit', retarget, true);
  }

  /* ---------- QR codes (assets/kiosk-qrcode.js, MIT, Kazuhiko Arase) ---------- */
  function qrSvg(text) {
    if (typeof window.qrcode !== 'function' || !text) return '';
    const q = window.qrcode(0, 'M');
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#16211D"/></svg>`;
  }
  const drawQrs = (root) => root.querySelectorAll('[data-qr]').forEach((el) => { el.innerHTML = qrSvg(el.dataset.qr); });

  /* =================================================================== */
  /* Store pages in kiosk mode                                            */
  /* =================================================================== */
  function storeMode() {
    const cfg = loadConfig(false);
    const btn = document.createElement('a');
    btn.className = 'k-backbtn';
    btn.href = `${cfg.kioskUrl || DEFAULTS.kioskUrl}#home`;
    btn.innerHTML = `${ICON.back}<span>${esc(cfg.labels.backToKiosk)}</span>`;
    document.body.appendChild(btn);
    guardLinks(cfg);
    idleTimer(cfg, () => true);
  }

  /* =================================================================== */
  /* The kiosk page                                                       */
  /* =================================================================== */
  function kioskMode() {
    const cfg = loadConfig(true);
    cfg.kioskUrl = location.pathname + location.search; // the URL this iPad opened, e.g. /pages/kiosk
    const app = document.querySelector('[data-kiosk-app]');
    const attract = document.querySelector('[data-kiosk-attract]');
    const layer = document.getElementById('k-layer');
    const main = document.getElementById('k-main');
    const countEl = document.querySelector('[data-kiosk-count]');
    const listEl = document.querySelector('[data-kiosk-list]');
    const ticketEl = document.querySelector('[data-kiosk-ticket]');
    const loadedAt = Date.now();
    let cart = null;

    if (!designMode) {
      session.set(FLAG, '1');
      session.set(CFG, JSON.stringify({
        idleSeconds: cfg.idleSeconds, warnSeconds: cfg.warnSeconds, kioskUrl: cfg.kioskUrl, labels: cfg.labels,
      }));
    }

    /* Touch hygiene: no pinch zoom, no long-press menu. */
    ['gesturestart', 'gesturechange'].forEach((ev) => document.addEventListener(ev, (e) => e.preventDefault(), { passive: false }));
    document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
    document.addEventListener('contextmenu', (e) => e.preventDefault());

    /* ---------- Screens ---------- */
    const attractShowing = () => attract && !attract.hidden;
    function show(name) {
      const target = app.querySelector(`.k-screen[data-screen="${name}"]`) ? name : 'home';
      closeSheet();
      app.querySelectorAll('.k-screen').forEach((s) => { s.hidden = s.dataset.screen !== target; });
      if (main) main.scrollTop = 0;
      if (target === 'list') renderList();
    }

    /* ---------- Attract ---------- */
    let slideT;
    let slideI = 0;
    const slides = attract ? [...attract.querySelectorAll('.k-slide')] : [];
    const bars = attract ? [...attract.querySelectorAll('.k-bars i')] : [];
    function setSlide(i) {
      slideI = i;
      slides.forEach((s, n) => s.classList.toggle('is-on', n === i));
      attract.querySelectorAll('.k-photo').forEach((ph, n) => ph.classList.toggle('is-on', n === i));
      attract.classList.toggle('has-photo', slides[i]?.dataset.hasPhoto === '1');
      bars.forEach((b, n) => b.classList.toggle('is-on', n === i));
    }
    function showAttract() {
      if (!attract) return;
      closeSheet();
      attract.hidden = false;
      setSlide(0);
      clearInterval(slideT);
      if (slides.length > 1) slideT = setInterval(() => setSlide((slideI + 1) % slides.length), Math.max(3, Number(cfg.slideSeconds) || 6) * 1000);
    }
    function hideAttract() {
      if (!attract) return;
      attract.hidden = true;
      clearInterval(slideT);
    }
    function follow(link) {
      if (!link) { show('home'); return; }
      if (link.startsWith('#')) { show(link.slice(1)); return; }
      let url;
      try { url = new URL(link, location.href); } catch (e) { show('home'); return; }
      if (url.origin === location.origin) location.href = url.href; else { show('home'); toast(cfg.labels.blocked); }
    }
    attract?.addEventListener('click', () => {
      const link = slides[slideI]?.dataset.link || '';
      hideAttract();
      follow(link.trim());
      idle.poke(true);
    });

    /* ---------- Sheets ---------- */
    function openSheet(html) {
      layer.innerHTML = `<div class="k-veil" data-veil><div class="k-sheet" role="dialog" aria-modal="true">
        <button class="k-sheet__x" data-close type="button" aria-label="${esc(cfg.labels.close)}">${ICON.x}</button>${html}</div></div>`;
      drawQrs(layer);
      layer.querySelector('.k-sheet__x')?.focus({ preventScroll: true });
    }
    function openTemplate(id) {
      const tpl = document.getElementById(`k-sheet-${id}`);
      if (tpl) openSheet(tpl.innerHTML);
    }
    function closeSheet() { if (layer) layer.innerHTML = ''; }

    /* ---------- Cart ---------- */
    async function getCart() {
      const res = await fetch(`${(routes().cartUrl || '/cart').replace(/\/$/, '')}.js`, { headers: { Accept: 'application/json' }, cache: 'no-store' });
      cart = await res.json();
      updateCount();
      return cart;
    }
    function updateCount(bump) {
      if (!countEl || !cart) return;
      countEl.textContent = cart.item_count;
      if (bump) { countEl.classList.remove('is-bump'); void countEl.offsetWidth; countEl.classList.add('is-bump'); }
      const inCart = new Set(cart.items.map((i) => String(i.variant_id)));
      document.querySelectorAll('[data-add]').forEach((b) => {
        const on = inCart.has(b.dataset.add);
        if (b.classList.contains('is-on') !== on) {
          b.classList.toggle('is-on', on);
          b.innerHTML = (on ? ICON.tick : ICON.plus) + b.innerHTML.replace(/^<svg[\s\S]*?<\/svg>/, '');
        }
      });
    }
    async function addVariant(button) {
      if (button.classList.contains('is-on')) { toast(cfg.labels.already); return; }
      if (button.classList.contains('is-busy')) return;
      button.classList.add('is-busy');
      try {
        const res = await fetch(`${routes().cartAddUrl || '/cart/add'}.js`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ items: [{ id: Number(button.dataset.add), quantity: 1 }] }),
        });
        if (!res.ok) throw new Error('add failed');
        await getCart();
        updateCount(true);
        toast(cfg.labels.added);
      } catch (e) {
        toast(cfg.labels.addError);
      } finally {
        button.classList.remove('is-busy');
      }
    }
    async function changeLine(line, quantity) {
      const res = await fetch(`${routes().cartChangeUrl || '/cart/change'}.js`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ line, quantity }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.items)) {
        cart = data;
        updateCount(false);
      } else {
        // e.g. 422 "You can't add more ... to the cart" when stock runs out
        toast(data.description || data.message || cfg.labels.addError);
        await getCart();
      }
      renderList();
    }
    const imgUrl = (src, w) => {
      if (!src) return '';
      try { const u = new URL(src, location.href); u.searchParams.set('width', w); return u.href; } catch (e) { return src; }
    };
    const variantText = (item) => (item.variant_title && !/^default title$/i.test(item.variant_title) ? item.variant_title : '');

    /* ---------- My list ---------- */
    async function renderList() {
      if (!listEl) return;
      if (!cart) { try { await getCart(); } catch (e) { return; } }
      const L = cfg.labels;
      if (!cart.items.length) {
        listEl.innerHTML = `<div class="k-empty">${ICON.bag}<h1 class="k-title">${esc(L.emptyTitle)}</h1><p>${esc(L.emptyText)}</p>
          <button class="k-go" data-go="home" type="button">${esc(L.emptyButton)}</button></div>`;
        return;
      }
      const rows = cart.items.map((item, i) => `
        <div class="k-lrow">
          <span class="k-lrow__pic">${item.image ? `<img src="${esc(imgUrl(item.image, 200))}" alt="" loading="lazy">` : ''}</span>
          <span><h3>${esc(item.product_title)}</h3>${variantText(item) ? `<span class="k-meta">${esc(variantText(item))}</span>` : ''}</span>
          <span class="k-price">${esc(money(item.final_line_price, cfg.moneyFormat))}</span>
          <span class="k-qty">
            <button data-line="${i + 1}" data-qty="${item.quantity - 1}" aria-label="${esc(L.less)}: ${esc(item.product_title)}" type="button">−</button>
            <span>${item.quantity}</span>
            <button data-line="${i + 1}" data-qty="${item.quantity + 1}" aria-label="${esc(L.more)}: ${esc(item.product_title)}" type="button">+</button>
          </span>
        </div>`).join('');
      listEl.innerHTML = `<h1 class="k-title">${esc(L.listTitle)}</h1>${L.listLede ? `<p class="k-lede">${esc(L.listLede)}</p>` : ''}
        <div class="k-list"><div>${rows}</div>
          <div class="k-sum">
            <div class="k-sum__line k-sum__line--tot"><span>${esc(L.total)}</span><span>${esc(money(cart.total_price, cfg.moneyFormat))}</span></div>
            <button class="k-go" data-kiosk-pay type="button">${esc(L.pay)}</button>
            <button class="k-go k-go--alt" data-kiosk-phone type="button">${esc(L.phone)}</button>
          </div></div>`;
    }

    function permalink() {
      const qty = new Map();
      cart.items.forEach((i) => qty.set(i.variant_id, (qty.get(i.variant_id) || 0) + i.quantity));
      const host = cfg.domain || location.host;
      return `https://${host}/cart/${[...qty].map(([id, q]) => `${id}:${q}`).join(',')}`;
    }

    async function payAtCounter() {
      await getCart();
      if (!cart.items.length) { renderList(); return; }
      const L = cfg.labels;
      const num = `A${10 + Math.floor(Math.random() * 90)}`;
      const lines = cart.items.map((item) => `
        <div class="k-ticket__line"><b>${item.quantity} ×</b>
          <span>${esc(item.product_title)}${variantText(item) ? `<small>${esc(variantText(item))}</small>` : ''}${item.sku ? `<small>${esc(item.sku)}</small>` : ''}</span>
          <b>${esc(money(item.final_line_price, cfg.moneyFormat))}</b></div>`).join('');
      ticketEl.innerHTML = `<div class="k-ticket"><p style="margin:0">${esc(L.ticketLabel)}</p><div class="k-ticket__num">${num}</div>
        ${L.ticketText ? `<p>${esc(L.ticketText)}</p>` : ''}
        <div class="k-ticket__lines">${lines}
          <div class="k-ticket__line"><span></span><b>${esc(L.total)}</b><b>${esc(money(cart.total_price, cfg.moneyFormat))}</b></div></div>
        <button class="k-go" data-kiosk-reset type="button">${esc(L.ticketDone)}</button></div>`;
      show('ticket');
    }

    async function sendToPhone() {
      await getCart();
      if (!cart.items.length) return;
      const L = cfg.labels;
      openSheet(`<div class="k-sheet__in k-sheet__in--top"><h2 class="k-sheet__h">${esc(L.phoneHeading)}</h2>
        ${L.phoneText ? `<p class="k-lede">${esc(L.phoneText)}</p>` : ''}
        <div class="k-qr k-qr--big"><span class="k-qr__code" data-qr="${esc(permalink())}"></span>
        <p><b>${esc(L.phoneQrTitle)}</b>${esc(L.phoneQrText)}</p></div></div>`);
    }

    /* ---------- Taps ---------- */
    document.addEventListener('click', (e) => {
      const t = e.target.closest('button, [data-veil]');
      if (!t) return;
      if (t.hasAttribute('data-veil')) { if (e.target === t) closeSheet(); return; }
      const d = t.dataset;
      if (t.hasAttribute('data-close')) { closeSheet(); return; }
      if (d.go) { show(d.go); return; }
      if (d.sheet) { openTemplate(d.sheet); return; }
      if (d.add) { addVariant(t); return; }
      if (d.cat !== undefined) {
        app.querySelectorAll('[data-cat]').forEach((c) => c.setAttribute('aria-pressed', String(c === t)));
        app.querySelectorAll('[data-screen="kit"] .k-card').forEach((card) => { card.hidden = d.cat !== '' && card.dataset.type !== d.cat; });
        return;
      }
      if (d.line) {
        app.querySelectorAll('[data-line]').forEach((b) => { b.disabled = true; });
        changeLine(Number(d.line), Math.max(0, Number(d.qty))).catch(() => renderList());
        return;
      }
      if (t.hasAttribute('data-kiosk-pay')) { payAtCounter(); return; }
      if (t.hasAttribute('data-kiosk-phone')) { sendToPhone(); return; }
      if (t.hasAttribute('data-kiosk-reset')) { resetKiosk(cfg); }
    });

    guardLinks(cfg);
    const idle = designMode ? { poke() {}, stop() {} } : idleTimer(cfg, () => !attractShowing());

    /* ---------- Start: attract screen, or a screen named in the hash (e.g. "Back to kiosk" uses #home) ---------- */
    const start = location.hash.replace('#', '');
    if (start && ['home', 'trips', 'kit', 'list'].includes(start)) {
      hideAttract();
      show(start);
      history.replaceState(null, '', location.pathname + location.search);
      idle.poke(true);
    } else {
      show('home');
      showAttract();
    }
    getCart().catch(() => {});
    window.addEventListener('pageshow', (e) => { if (e.persisted) getCart().catch(() => {}); });

    /* Reload every few hours, only while nobody is using it, so new trips and kit show up. */
    if (!designMode) {
      setInterval(() => {
        const hours = Math.max(1, Number(cfg.reloadHours) || 3);
        if (attractShowing() && Date.now() - loadedAt > hours * 3600 * 1000) location.reload();
      }, 60 * 1000);
    }

    /* Theme editor: show the attract screen while it's selected, the app otherwise. */
    if (designMode) {
      document.addEventListener('shopify:section:select', (e) => {
        if (e.target.querySelector('[data-kiosk-attract]')) showAttract(); else hideAttract();
      });
      document.addEventListener('shopify:block:select', (e) => {
        const slide = e.target.closest('.k-slide');
        if (slide) { showAttract(); clearInterval(slideT); setSlide(slides.indexOf(slide)); }
      });
    }
  }

  const boot = () => {
    if (document.querySelector('[data-kiosk-app]')) kioskMode();
    else if (session.get(FLAG) === '1') storeMode();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
