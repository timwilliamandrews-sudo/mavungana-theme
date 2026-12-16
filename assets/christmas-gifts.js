/* Christmas gift page (gift-series, gift-fillers, gift-vouchers sections).
   Everything is rendered server-side; this only switches what is shown and adds to the cart.
   Adding uses /cart/add.js, then fires the theme's "product:added" event so Warehouse refreshes
   the cart count and opens the mini-cart, as it does for its own add-to-cart buttons. */
(() => {
  // Several sections include this script; run it once.
  if (window.xgGiftsLoaded) return;
  window.xgGiftsLoaded = true;

  const PACKAGE_SIZE = { rod: 1, combo: 2, outfit: 3 };
  const cartAddUrl = () => `${(window.routes && window.routes.cartAddUrl) || '/cart/add'}.js`;
  const readConfig = (root, selector) => {
    const el = root.querySelector(selector);
    try { return el ? JSON.parse(el.textContent) : {}; } catch (e) { return {}; }
  };

  async function addToCart(body, isJson) {
    const response = await fetch(cartAddUrl(), {
      method: 'POST',
      headers: isJson ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
      body: isJson ? JSON.stringify(body) : body
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.description || data.message || String(response.status));
      error.userMessage = data.description || '';
      throw error;
    }
    return data;
  }

  function announceAdded(button, quantity) {
    button.dispatchEvent(new CustomEvent('product:added', {
      bubbles: true,
      detail: { button, variant: null, quantity, productAdded: true }
    }));
  }

  function showStatus(el, message, isError) {
    if (!el) return;
    el.textContent = message;
    el.classList.toggle('is-error', !!isError);
    el.hidden = !message;
  }

  /* ---------- Series ---------- */
  class GiftSeries {
    constructor(root) {
      this.root = root;
      this.config = readConfig(root, '[data-xg-series-config]');
      this.setup = root.dataset.setup || '1';
      this.pkg = root.dataset.package || 'combo';
      this.tiers = [...root.querySelectorAll('[data-xg-tier]')].map((tier) => ({
        el: tier,
        totals: readConfig(tier, '[data-xg-totals]')
      }));

      root.addEventListener('click', (event) => {
        const setup = event.target.closest('[data-xg-setup]');
        const pkg = event.target.closest('[data-xg-package]');
        const add = event.target.closest('[data-xg-add-combo]');
        if (setup) { this.setup = setup.dataset.xgSetup; this.render(); }
        else if (pkg) { this.pkg = pkg.dataset.xgPackage; this.render(); }
        else if (add) this.add(add);
      });
    }

    render() {
      const size = PACKAGE_SIZE[this.pkg] || 2;
      this.root.querySelectorAll('[data-xg-setup]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.xgSetup === this.setup)));
      this.root.querySelectorAll('[data-xg-package]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.xgPackage === this.pkg)));

      this.tiers.forEach(({ el, totals }) => {
        el.querySelectorAll('.xg-kit').forEach((list) => {
          list.hidden = list.dataset.setup !== this.setup;
          list.querySelectorAll('li[data-index]').forEach((li) => li.classList.toggle('is-off', Number(li.dataset.index) > size));
        });
        const data = totals[this.setup] || {};
        const total = el.querySelector('[data-xg-total]');
        if (total && data[`${this.pkg}Total`] !== undefined) total.textContent = data[`${this.pkg}Total`];
        const button = el.querySelector('[data-xg-add-combo]');
        if (button) {
          button.textContent = (this.config.add && this.config.add[this.pkg]) || button.textContent;
          button.disabled = !data[this.pkg];
        }
        showStatus(el.querySelector('[data-xg-status]'), '');
      });
    }

    async add(button) {
      const tier = button.closest('[data-xg-tier]');
      const size = PACKAGE_SIZE[this.pkg] || 2;
      const list = tier.querySelector(`.xg-kit[data-setup="${this.setup}"]`);
      const items = [...list.querySelectorAll('li[data-variant]')]
        .filter((li) => Number(li.dataset.index) <= size)
        .map((li) => ({ id: Number(li.dataset.variant), quantity: 1 }));
      if (!items.length) return;

      const status = tier.querySelector('[data-xg-status]');
      button.disabled = true;
      showStatus(status, '');
      try {
        await addToCart({ items }, true);
        announceAdded(button, items.length);
        showStatus(status, this.config.added || '');
      } catch (error) {
        showStatus(status, error.userMessage || this.config.error || error.message, true);
      } finally {
        button.disabled = false;
      }
    }
  }

  /* ---------- Stocking fillers ---------- */
  class GiftFillers {
    constructor(root) {
      this.root = root;
      this.config = readConfig(root, '[data-xg-fillers-config]');
      root.addEventListener('click', (event) => {
        const tab = event.target.closest('[data-xg-type]');
        const add = event.target.closest('[data-xg-quick-add]');
        if (tab) this.filter(tab.dataset.xgType);
        else if (add) this.add(add);
      });
    }

    filter(type) {
      this.root.querySelectorAll('[data-xg-type]').forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.xgType === type)));
      this.root.querySelectorAll('.xg-fcard').forEach((card) => { card.hidden = type !== '' && card.dataset.type !== type; });
    }

    async add(button) {
      const status = this.root.querySelector('[data-xg-status]');
      const label = button.innerHTML;
      button.disabled = true;
      showStatus(status, '');
      try {
        await addToCart({ items: [{ id: Number(button.dataset.xgQuickAdd), quantity: 1 }] }, true);
        announceAdded(button, 1);
        button.classList.add('is-added');
        button.textContent = this.config.added || button.textContent;
        setTimeout(() => { button.classList.remove('is-added'); button.innerHTML = label; }, 1600);
      } catch (error) {
        showStatus(status, error.userMessage || this.config.error || error.message, true);
      } finally {
        button.disabled = false;
      }
    }
  }

  /* ---------- Vouchers ---------- */
  class GiftVouchers {
    constructor(root) {
      this.root = root;
      this.form = root.querySelector('[data-xg-voucher-form]');
      if (!this.form) return;
      this.config = readConfig(root, '[data-xg-vouchers-config]');
      this.toggle = this.form.querySelector('[data-xg-recipient-toggle]');
      this.name = this.form.querySelector('[data-xg-recipient-name]');
      this.message = this.form.querySelector('[data-xg-recipient-message]');
      this.to = root.querySelector('[data-xg-preview-to]');
      this.previewMessage = root.querySelector('[data-xg-preview-message]');

      root.addEventListener('click', (event) => {
        const amount = event.target.closest('[data-xg-amount]');
        const delivery = event.target.closest('[data-xg-delivery]');
        if (amount) this.chooseAmount(amount);
        else if (delivery) this.chooseDelivery(delivery);
      });
      this.form.addEventListener('input', () => this.preview());
      this.form.addEventListener('submit', (event) => { event.preventDefault(); this.add(); });
      this.preview();
    }

    chooseAmount(button) {
      this.root.querySelectorAll('[data-xg-amount]').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      this.form.querySelector('[data-xg-voucher-id]').value = button.dataset.xgAmount;
      this.root.querySelectorAll('[data-xg-preview-amount]').forEach((el) => { el.textContent = button.dataset.amount; });
      this.form.querySelector('[data-xg-voucher-add]').disabled = false;
    }

    chooseDelivery(button) {
      const toRecipient = button.dataset.xgDelivery === 'email';
      this.root.querySelectorAll('[data-xg-delivery]').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      // The theme's <gift-card-recipient> listens for "change" and disables/hides the fields.
      this.toggle.checked = toRecipient;
      this.toggle.dispatchEvent(new Event('change', { bubbles: true }));
      this.preview();
    }

    preview() {
      const toRecipient = this.toggle.checked;
      const name = toRecipient && this.name ? this.name.value.trim() : '';
      this.to.textContent = name ? `${this.to.dataset.prefix} ${name}`.trim() : this.to.dataset.fallback;
      if (this.previewMessage && this.message) this.previewMessage.textContent = toRecipient ? this.message.value : '';
    }

    async add() {
      const status = this.form.querySelector('[data-xg-status]');
      const button = this.form.querySelector('[data-xg-voucher-add]');
      if (!this.form.reportValidity()) return;

      button.disabled = true;
      showStatus(status, '');
      try {
        await addToCart(new FormData(this.form), false);
        announceAdded(button, 1);
        showStatus(status, this.config.added || '');
      } catch (error) {
        showStatus(status, error.userMessage || this.config.error || error.message, true);
      } finally {
        button.disabled = false;
      }
    }
  }

  const init = () => {
    document.querySelectorAll('[data-xg-series]').forEach((el) => { if (!el.xgSeries) el.xgSeries = new GiftSeries(el); });
    document.querySelectorAll('[data-xg-fillers]').forEach((el) => { if (!el.xgFillers) el.xgFillers = new GiftFillers(el); });
    document.querySelectorAll('[data-xg-vouchers]').forEach((el) => { if (!el.xgVouchers) el.xgVouchers = new GiftVouchers(el); });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  document.addEventListener('shopify:section:load', init);
})();
