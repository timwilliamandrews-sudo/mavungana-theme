/* Mavungana destination must-haves: group filters, size/colour choice, "Add to kit" and the spare
   spool matched to the chosen setup. Selected items go to the kit bar via window.MavKit.setExtras()
   (from mav-setups.js), which re-emits "mav:kit:change" on document. */
(() => {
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

  class MavKitItems {
    constructor(root) {
      this.root = root;
      this.config = JSON.parse(root.querySelector('[data-kit-config]').textContent);
      this.items = [...root.querySelectorAll('[data-kit-item]')]
        .map((el) => ({
          el,
          data: JSON.parse(el.querySelector('[data-kit-json]').textContent),
          on: el.dataset.preselected === 'true'
        }))
        .filter((item) => item.data.variants.length > 0);
      this.spoolEl = root.querySelector('[data-kit-spool]');
      this.spool = null;
      this.spoolOn = false;
      this.kitName = '';

      root.querySelectorAll('[data-kit-toggle]').forEach((b) => { b.hidden = false; });
      const filters = root.querySelector('[data-kit-filters]');
      if (filters) filters.hidden = false;

      root.addEventListener('click', (event) => this.onClick(event));
      root.addEventListener('change', (event) => {
        if (event.target.matches('[data-kit-variant]')) this.render(true);
      });
      document.addEventListener('mav:kit:change', (event) => this.onKitChange(event.detail));

      if (window.MavKit) this.onKitChange(window.MavKit.get());
      this.render(true);
    }

    variantOf(item) {
      const select = item.el.querySelector('[data-kit-variant]');
      const id = select ? Number(select.value) : item.data.locked;
      return item.data.variants.find((v) => v.id === id) || item.data.variants.find((v) => v.available) || item.data.variants[0];
    }

    onClick(event) {
      const filter = event.target.closest('[data-filter]');
      if (filter) {
        this.root.querySelectorAll('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', b === filter));
        const value = filter.dataset.filter;
        this.root.querySelectorAll('[data-kit-item], [data-kit-spool]').forEach((el) => {
          el.classList.toggle('is-filtered', Boolean(value) && el.dataset.group !== value);
        });
        return;
      }
      const toggle = event.target.closest('[data-kit-toggle]');
      if (!toggle) return;
      if (toggle.closest('[data-kit-spool]')) {
        this.spoolOn = !this.spoolOn;
      } else {
        const item = this.items.find((i) => i.el.contains(toggle));
        item.on = !item.on;
      }
      this.render(true);
    }

    onKitChange(kit) {
      if (!kit) return;
      const forEl = this.root.querySelector('[data-kit-for]');
      const weight = kit.weight ? ` ${this.config.weightPrefix}${kit.weight}` : '';
      this.kitName = kit.name;
      if (forEl) {
        forEl.hidden = false;
        forEl.querySelector('[data-kit-for-name]').textContent = `${kit.name}${weight}`;
      }
      const spool = kit.spareSpool || null;
      const spoolChanged = (spool && spool.id) !== (this.spool && this.spool.id);
      this.spool = spool;
      const ids = (list) => (list || []).map((i) => i.id).join(',');
      if (spoolChanged || ids(this.selected()) !== ids(kit.extras)) this.render(true);
    }

    render(push) {
      this.items.forEach((item) => {
        const variant = this.variantOf(item);
        const button = item.el.querySelector('[data-kit-toggle]');
        if (!variant.available) item.on = false;
        item.el.classList.toggle('is-on', item.on);
        button.disabled = !variant.available;
        button.setAttribute('aria-pressed', item.on);
        item.el.querySelector('[data-kit-price]').textContent = variant.available
          ? formatMoney(variant.price, this.config.moneyFormat)
          : this.config.soldOut;
        const link = item.el.querySelector('.mav-item__title a');
        if (link && variant.url) link.href = variant.url;
      });

      if (this.spoolEl) {
        const spool = this.spool;
        this.spoolEl.hidden = !spool;
        if (spool) {
          if (!spool.available) this.spoolOn = false;
          this.spoolEl.classList.toggle('is-on', this.spoolOn);
          const title = this.spoolEl.querySelector('[data-kit-spool-title]');
          title.textContent = spool.title;
          title.href = spool.url;
          this.spoolEl.querySelector('[data-kit-spool-fits]').textContent = (this.config.spoolFits || '').replace('[setup]', this.kitName);
          this.spoolEl.querySelector('[data-kit-price]').textContent = spool.available
            ? formatMoney(spool.price, this.config.moneyFormat)
            : this.config.soldOut;
          const button = this.spoolEl.querySelector('[data-kit-toggle]');
          button.disabled = !spool.available;
          button.setAttribute('aria-pressed', this.spoolOn);
        }
      }

      if (push && window.MavKit) window.MavKit.setExtras(this.selected());
    }

    selected() {
      const list = this.items.filter((i) => i.on).map((i) => {
        const v = this.variantOf(i);
        const title = v.title === 'Default Title' ? i.data.title : `${i.data.title} – ${v.title}`;
        return { id: v.id, title, price: v.price, available: v.available, url: v.url };
      });
      if (this.spool && this.spoolOn) list.push(this.spool);
      return list;
    }
  }

  const init = () => document.querySelectorAll('[data-mav-kit]').forEach((root) => {
    if (!root.mavKit) root.mavKit = new MavKitItems(root);
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  document.addEventListener('shopify:section:load', init);
})();
