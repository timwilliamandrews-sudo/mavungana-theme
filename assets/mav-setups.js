/* Mavungana destination setups: weight/pack choice, chosen setup, kit bar and "Add kit to cart".
   Cards are rendered server-side; this only updates them. No bundle discounts: items are added at
   their normal prices. Other sections (e.g. must-haves) can listen for "mav:kit:change" on document
   and add items to the kit with window.MavKit.setExtras(items). */
(() => {
  const PACK_KEYS = {
    rod: ['rod'],
    rodreel: ['rod', 'reel'],
    setup: ['rod', 'reel', 'line', 'backing', 'leader'],
    trip: ['rod', 'reel', 'line', 'backing', 'leader']
  };

  function formatMoney(cents, format) {
    const fmt = (value, decimals, thousands = ',', decimal = '.') => {
      const [whole, frac] = (value / 100).toFixed(decimals).split('.');
      return whole.replace(/\B(?=(\d{3})+(?!\d))/g, thousands) + (frac ? decimal + frac : '');
    };
    return (format || '{{amount}}').replace(/\{\{\s*(\w+)\s*\}\}/, (_, key) => {
      switch (key) {
        case 'amount_no_decimals': return fmt(cents, 0);
        case 'amount_with_comma_separator': return fmt(cents, 2, '.', ',');
        case 'amount_no_decimals_with_comma_separator': return fmt(cents, 0, '.');
        case 'amount_with_apostrophe_separator': return fmt(cents, 2, "'");
        case 'amount_no_decimals_with_space_separator': return fmt(cents, 0, ' ');
        case 'amount_with_space_separator': return fmt(cents, 2, ' ', ',');
        default: return fmt(cents, 2);
      }
    });
  }

  class MavSetups {
    constructor(root) {
      this.root = root;
      this.config = JSON.parse(root.querySelector('[data-setups-config]').textContent);
      this.cards = [...root.querySelectorAll('[data-setup]')];
      this.data = {};
      this.cards.forEach((card) => {
        this.data[card.dataset.setup] = JSON.parse(card.querySelector('[data-setup-json]').textContent);
      });
      this.extras = [];
      this.kitbar = root.querySelector('[data-kitbar]');

      root.addEventListener('click', (event) => this.onClick(event));
      if (this.kitbar) {
        this.kitbar.hidden = false;
        this.kitbar.querySelector('[data-kit-add]').addEventListener('click', () => this.addToCart());
        this.reserveSpace();
        window.addEventListener('resize', () => this.reserveSpace());
      }

      window.MavKit = {
        get: () => this.kit(),
        setExtras: (items) => { this.extras = items || []; this.renderKit(); }
      };
      this.renderKit();
    }

    get activeCard() {
      return this.cards.find((card) => card.classList.contains('is-active')) || this.cards[0];
    }

    selection(card) {
      const data = this.data[card.dataset.setup];
      const weight = data.weights.find((w) => String(w.weight) === card.dataset.weight) || data.weights[0];
      const pack = card.dataset.pack;
      const items = weight ? PACK_KEYS[pack].map((key) => weight[key]).filter(Boolean) : [];
      if (pack === 'trip') items.push(...data.extras.filter(Boolean));
      return { data, weight, pack, items };
    }

    onClick(event) {
      const button = event.target.closest('[data-act]');
      if (!button) return;
      const card = button.closest('[data-setup]');
      if (button.dataset.act === 'weight') card.dataset.weight = button.dataset.value;
      if (button.dataset.act === 'pack') card.dataset.pack = button.dataset.value;
      this.cards.forEach((c) => c.classList.toggle('is-active', c === card));
      this.cards.forEach((c) => this.renderCard(c));
      this.renderKit();
    }

    renderCard(card) {
      const { weight, pack, items } = this.selection(card);
      const active = card.classList.contains('is-active');

      card.querySelectorAll('[data-act="weight"]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.value === card.dataset.weight));
      card.querySelectorAll('[data-act="pack"]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.value === pack));
      card.querySelector('[data-act="choose"]').setAttribute('aria-pressed', active);

      const list = card.querySelector('[data-box]');
      list.replaceChildren(...items.map((item) => {
        const li = document.createElement('li');
        if (!item.available) li.className = 'is-sold-out';
        const name = document.createElement('span');
        const link = document.createElement('a');
        link.href = item.url;
        link.textContent = item.title;
        name.append('1 × ', link);
        const price = document.createElement('span');
        price.className = 'mav-mono';
        price.textContent = item.available ? formatMoney(item.price, this.config.moneyFormat) : this.config.soldOut;
        li.append(name, price);
        return li;
      }));

      card.querySelector('[data-total]').textContent = formatMoney(this.total(items), this.config.moneyFormat);
      const rodLink = card.querySelector('[data-rod-link]');
      if (rodLink && weight && weight.rod) rodLink.href = weight.rod.url;
    }

    total(items) {
      return items.filter((i) => i.available).reduce((sum, i) => sum + i.price, 0);
    }

    kit() {
      const card = this.activeCard;
      if (!card) return null;
      const { data, weight, pack, items } = this.selection(card);
      return { setup: data.handle, name: data.name, weight: weight && weight.weight, pack, items, spareSpool: (weight && weight.spare_spool) || null, line: (weight && weight.line) || null, reel: (weight && weight.reel) || null, extras: this.extras };
    }

    renderKit() {
      const kit = this.kit();
      document.dispatchEvent(new CustomEvent('mav:kit:change', { detail: kit }));
      if (!this.kitbar || !kit) return;

      const all = kit.items.concat(this.extras).filter((i) => i.available);
      const summary = this.kitbar.querySelector('[data-kit-summary]');
      const label = document.createElement('b');
      label.textContent = `${this.config.kitLabel}: `;
      const weightText = kit.weight ? ` ${this.config.weightPrefix}${kit.weight}` : '';
      summary.replaceChildren(label, `${kit.name}${weightText}, ${this.config.packs[kit.pack]}`);
      if (this.extras.length) summary.append(` + ${this.extras.length} ${this.config.extrasLabel || ''}`.trimEnd());

      this.kitbar.querySelector('[data-kit-total]').textContent = formatMoney(this.total(all), this.config.moneyFormat);
      this.kitbar.querySelector('[data-kit-add]').disabled = all.length === 0;
    }

    reserveSpace() {
      document.body.style.paddingBottom = `${this.kitbar.offsetHeight}px`;
    }

    async addToCart() {
      const kit = this.kit();
      const items = kit.items.concat(this.extras).filter((i) => i.available).map((i) => ({ id: i.id, quantity: 1 }));
      if (!items.length) return;

      const button = this.kitbar.querySelector('[data-kit-add]');
      const status = this.kitbar.querySelector('[data-kit-status]');
      button.disabled = true;
      status.hidden = true;

      try {
        const response = await fetch(`${(window.routes && window.routes.cartAddUrl) || '/cart/add'}.js`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ items })
        });
        if (!response.ok) throw new Error(String(response.status));
        status.textContent = this.config.added;
        button.dispatchEvent(new CustomEvent('product:added', {
          bubbles: true,
          detail: { button, variant: null, quantity: items.length, productAdded: true }
        }));
      } catch (error) {
        status.textContent = this.config.error;
      } finally {
        status.hidden = false;
        button.disabled = false;
        this.reserveSpace();
      }
    }
  }

  const init = () => document.querySelectorAll('[data-mav-setups]').forEach((root) => {
    if (!root.mavSetups) root.mavSetups = new MavSetups(root);
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  document.addEventListener('shopify:section:load', init);
})();
