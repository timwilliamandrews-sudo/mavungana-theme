/* Fly line product pages: picks out the selected variant's density in the depth panel (snippets/mav-line-depth-panel.liquid).
   Warehouse fires variant:changed on the document when the shopper picks a variant. */
(() => {
  if (customElements.get('mav-line-depth')) return;

  class MavLineDepth extends HTMLElement {
    connectedCallback() {
      try { this.variants = JSON.parse(this.querySelector('script[type="application/json"]').textContent); } catch (error) { this.variants = {}; }
      this.onVariant = (event) => {
        const id = event.detail?.variant?.id;
        if (id && id in this.variants && this.variants[id]) this.show(this.variants[id]);
      };
      document.addEventListener('variant:changed', this.onVariant);
    }

    disconnectedCallback() {
      document.removeEventListener('variant:changed', this.onVariant);
    }

    show(kinds) {
      this.querySelectorAll('[data-density]').forEach((node) => {
        node.classList.toggle('is-hit', kinds.includes(`|${node.dataset.density}|`));
      });
    }
  }

  customElements.define('mav-line-depth', MavLineDepth);
})();
