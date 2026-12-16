/* Finder and results for templates/collection.fly-rods.json, collection.fly-reels.json and collection.fly-lines.json.
   <mav-rod-results> swaps the filter bar and grid through the Section Rendering API.
   <mav-rod-finder> turns answers into real Shopify filter params and asks the results to apply them. */
(() => {
  if (customElements.get('mav-rod-results')) return;

  /* The order answers are combined in, for both finders. */
  const ORDER = ['tempo', 'application', 'species', 'destination', 'weight', 'water', 'power', 'depth'];
  const GUIDE_PARAM = 'guide';
  const WEIGHT_PARAM = 'wt';
  const GUIDE_FILTERS = [
    'filter.p.m.custom.custom_line_weight',
    'filter.p.m.custom.custom_rod_length',
    'filter.p.m.custom.custom_rod_action',
    'filter.p.m.custom.custom_pieces',
    'filter.p.m.custom.reel_water',
    'filter.p.m.custom.reel_stopping_power',
    'filter.p.m.custom.reel_drag_type',
    'filter.p.m.custom.line_water',
    'filter.p.m.custom.line_coating',
    'filter.p.m.custom.line_density',
    'filter.p.m.custom.line_taper'
  ];
  /* A destination's own weights and lengths replace earlier answers: it says what works on that water. */
  const DESTINATION_FILTERS = [
    'filter.p.m.custom.custom_line_weight',
    'filter.p.m.custom.custom_rod_length'
  ];

  class MavRodResults extends HTMLElement {
    connectedCallback() {
      this.addEventListener('click', this.onClick.bind(this));
      this.addEventListener('change', this.onChange.bind(this));
      this.addEventListener('toggle', this.onToggle.bind(this), true);

      this.onDocumentClick = (event) => { if (!event.target.closest('.mav-rf-pill')) this.closePops(); };
      this.onKeydown = (event) => { if (event.key === 'Escape') this.closePops(); };
      this.onPopstate = () => this.load(new URL(window.location.href), false);
      this.onApply = (event) => this.applyGuide(event.detail);
      document.addEventListener('click', this.onDocumentClick);
      document.addEventListener('keydown', this.onKeydown);
      document.addEventListener('mav-rod:apply', this.onApply);
      window.addEventListener('popstate', this.onPopstate);
    }

    disconnectedCallback() {
      document.removeEventListener('click', this.onDocumentClick);
      document.removeEventListener('keydown', this.onKeydown);
      document.removeEventListener('mav-rod:apply', this.onApply);
      window.removeEventListener('popstate', this.onPopstate);
    }

    closePops(except) {
      this.querySelectorAll('.mav-rf-pill[open]').forEach((pill) => { if (pill !== except) pill.open = false; });
    }

    onToggle(event) {
      if (event.target.matches?.('.mav-rf-pill') && event.target.open) this.closePops(event.target);
    }

    onClick(event) {
      const target = event.target.closest('a, button');
      if (!target) return;

      if (target.matches('[data-pop-close]')) {
        this.closePops();
      } else if (target.matches('[data-clear-param]')) {
        const url = new URL(window.location.href);
        url.searchParams.delete(target.dataset.clearParam);
        url.searchParams.delete('page');
        this.load(url, true);
      } else if (target.matches('[data-rod-link], .pagination a')) {
        event.preventDefault();
        const url = new URL(target.href);
        const current = new URL(window.location.href);
        if (target.matches('[data-clear-all]')) {
          document.dispatchEvent(new CustomEvent('mav-rod:reset'));
        } else if (current.searchParams.has(GUIDE_PARAM)) {
          url.searchParams.set(GUIDE_PARAM, current.searchParams.get(GUIDE_PARAM));
        }
        this.load(url, true);
      }
    }

    onChange(event) {
      if (!event.target.matches('[data-sort]')) return;
      const url = new URL(window.location.href);
      url.searchParams.set('sort_by', event.target.value);
      url.searchParams.delete('page');
      this.load(url, true);
    }

    applyGuide({ sets, guide }) {
      const url = new URL(window.location.href);
      GUIDE_FILTERS.forEach((param) => url.searchParams.delete(param));
      url.searchParams.delete('page');
      url.searchParams.delete(WEIGHT_PARAM);
      sets.forEach((set) => set.values.forEach((value) => url.searchParams.append(set.param, value.v)));
      if (guide) url.searchParams.set(GUIDE_PARAM, guide);
      else url.searchParams.delete(GUIDE_PARAM);
      this.load(url, true);
    }

    async load(url, push) {
      this.controller?.abort();
      this.controller = new AbortController();
      const fetchUrl = new URL(url);
      fetchUrl.searchParams.set('section_id', this.getAttribute('section-id'));
      const openParam = this.querySelector('.mav-rf-pill[open]')?.dataset.param;

      if (push) window.history.pushState({}, '', url.toString());
      document.dispatchEvent(new CustomEvent('theme:loading:start'));

      try {
        const response = await fetch(fetchUrl, { signal: this.controller.signal });
        if (!response.ok) throw new Error(String(response.status));
        const html = new DOMParser().parseFromString(await response.text(), 'text/html');
        const next = html.querySelector('[data-rod-dynamic]');
        const current = this.querySelector('[data-rod-dynamic]');
        current.innerHTML = next.innerHTML;
        current.dataset.count = next.dataset.count;
        if (openParam) {
          const pill = [...this.querySelectorAll('.mav-rf-pill')].find((item) => item.dataset.param === openParam);
          if (pill) pill.open = true;
        }
        document.dispatchEvent(new CustomEvent('mav-rod:updated', { detail: { count: next.dataset.count, url } }));
        document.dispatchEvent(new CustomEvent('theme:loading:end'));
      } catch (error) {
        if (error.name === 'AbortError') return;
        window.location.href = url.toString();
      }
    }
  }

  class MavRodFinder extends HTMLElement {
    connectedCallback() {
      this.tabs = [...this.querySelectorAll('[data-step-tab]')];
      this.panels = [...this.querySelectorAll('[data-step-panel]')];
      this.options = new Map();
      this.querySelectorAll('[data-option]').forEach((button) => {
        const set = this.parseSet(button.dataset.set);
        this.options.set(button.dataset.option, {
          button, key: button.dataset.key, label: button.dataset.label, set,
          backing: button.dataset.backing, minWeight: Number(button.dataset.minWeight) || 0
        });
        this.renderChips(button.dataset.option, set);
      });
      this.answers = {};
      this.current = 0;
      this.restore();

      this.addEventListener('click', this.onClick.bind(this));
      this.addEventListener('mouseover', this.onHover.bind(this));
      this.addEventListener('mouseleave', () => this.showAdvice());

      this.onUpdated = (event) => this.afterUpdate(event.detail.count);
      this.onReset = () => { this.answers = {}; this.sync(); };
      this.onPopstate = () => { this.restore(); };
      document.addEventListener('mav-rod:updated', this.onUpdated);
      document.addEventListener('mav-rod:reset', this.onReset);
      window.addEventListener('popstate', this.onPopstate);

      this.goTo(0);
      this.classList.add('is-ready');
      this.preselectWeight();
    }

    disconnectedCallback() {
      document.removeEventListener('mav-rod:updated', this.onUpdated);
      document.removeEventListener('mav-rod:reset', this.onReset);
      window.removeEventListener('popstate', this.onPopstate);
    }

    parseSet(raw) {
      try { return JSON.parse(raw); } catch (error) { return []; }
    }

    restore() {
      this.answers = {};
      const guide = new URLSearchParams(window.location.search).get(GUIDE_PARAM) || '';
      guide.split('.').forEach((handle) => {
        const option = this.options.get(handle);
        if (option) this.answers[option.key] = handle;
      });
      this.sync();
    }

    /* A link from a rod page can answer the reel finder's first step: ?wt=8 */
    preselectWeight() {
      const handle = `wt-${new URLSearchParams(window.location.search).get(WEIGHT_PARAM)}`;
      if (this.answers.weight || !this.options.has(handle)) return;
      this.answers.weight = handle;
      this.apply();
    }

    onClick(event) {
      const target = event.target.closest('button, a');
      if (!target) return;

      if (target.matches('[data-option]')) {
        const { key, option } = target.dataset;
        if (this.answers[key] === option) delete this.answers[key];
        else this.answers[key] = option;
        this.apply();
      } else if (target.matches('[data-step-tab]')) {
        this.goTo(this.tabs.indexOf(target), true);
      } else if (target.matches('[data-step-back]')) {
        this.goTo(this.current - 1, true);
      } else if (target.matches('[data-step-next]')) {
        if (this.current < this.tabs.length - 1) this.goTo(this.current + 1, true);
        else document.getElementById('mav-rod-results')?.scrollIntoView({ behavior: 'smooth' });
      } else if (target.matches('[data-finder-reset]')) {
        this.answers = {};
        this.goTo(0, true);
        this.apply();
      }
    }

    onHover(event) {
      const button = event.target.closest('[data-option]');
      if (button) this.showAdvice(button.dataset.option);
    }

    goTo(index, reveal) {
      this.current = Math.max(0, Math.min(index, this.tabs.length - 1));
      this.tabs.forEach((tab, position) => {
        if (position === this.current) tab.setAttribute('aria-current', 'step');
        else tab.removeAttribute('aria-current');
        tab.classList.toggle('is-past', position < this.current);
      });
      this.panels.forEach((panel, position) => panel.classList.toggle('is-active', position === this.current));
      const back = this.panels[this.current]?.querySelector('[data-step-back]');
      if (back) back.hidden = this.current === 0;
      this.showAdvice();

      /* On a long phone panel the next step starts off screen, so bring the progress band back into view. */
      const steps = this.querySelector('.mav-rf-steps');
      if (reveal && steps && steps.getBoundingClientRect().top < 0) steps.scrollIntoView({ behavior: 'smooth' });
    }

    /* Intersect each filter across answers. If two answers share no value, the later answer wins.
       The exception is DESTINATION_FILTERS, where a destination always wins; the note only shows on a real clash. */
    compute() {
      const sets = new Map();
      const notes = [];
      ORDER.forEach((key) => {
        const option = this.options.get(this.answers[key]);
        if (!option) return;
        option.set.forEach((set) => {
          const existing = sets.get(set.param);
          if (!existing) {
            sets.set(set.param, { ...set });
            return;
          }
          const wanted = set.values.map((value) => value.v);
          const shared = existing.values.filter((value) => wanted.includes(value.v));
          if (shared.length && key === 'destination' && DESTINATION_FILTERS.includes(set.param)) {
            sets.set(set.param, { ...set });
          } else if (shared.length) {
            existing.values = shared;
          } else {
            const template = this.dataset.noteTemplate || '';
            notes.push(template.replaceAll('[answer]', option.label).replaceAll('[filter]', set.name.toLowerCase()));
            sets.set(set.param, { ...set });
          }
        });
      });
      const rod = this.options.get(this.answers.weight);
      const fish = this.options.get(this.answers.power || this.answers.depth);
      if (rod && fish && parseInt(rod.label, 10) < fish.minWeight && this.dataset.lightNote) {
        notes.push(this.dataset.lightNote.replaceAll('[weight]', parseInt(rod.label, 10)).replaceAll('[fish]', fish.label));
      }
      return { sets: [...sets.values()], notes };
    }

    guideValue() {
      return ORDER.map((key) => this.answers[key]).filter(Boolean).join('.');
    }

    apply() {
      this.sync();
      document.dispatchEvent(new CustomEvent('mav-rod:apply', { detail: { sets: this.computed.sets, guide: this.guideValue() } }));
    }

    /* Bring buttons, tabs, advice and the brief in line with the current answers. */
    sync() {
      this.computed = this.compute();
      this.leadGroups();
      this.options.forEach((option, handle) => {
        option.button.setAttribute('aria-pressed', String(this.answers[option.key] === handle));
      });
      this.tabs.forEach((tab, position) => {
        const answered = [...this.panels[position].querySelectorAll('[data-option][aria-pressed="true"]')].map((button) => button.dataset.label);
        tab.classList.toggle('is-done', answered.length > 0);
        this.panels[position].classList.toggle('has-answer', answered.length > 0);
        const answer = tab.querySelector('[data-step-answer]');
        answer.textContent = answered.join(' · ') || answer.dataset.empty;
      });
      this.querySelectorAll('[data-notes]').forEach((slot) => {
        slot.replaceChildren(...this.computed.notes.map((text) => {
          const note = document.createElement('p');
          note.className = 'mav-rf-note';
          note.textContent = text;
          return note;
        }));
      });
      this.showAdvice();
      this.afterUpdate(document.querySelector('[data-rod-dynamic]')?.dataset.count);
    }

    /* Where a step asks for it, the group matching the water answer goes first (Saltwater after a salt answer). */
    leadGroups() {
      const lead = this.options.get(this.answers.water)?.button.closest('[data-group]')?.dataset.group;
      this.querySelectorAll('[data-lead-group]').forEach((panel) => {
        panel.groups ||= [...panel.querySelectorAll('[data-group]')];
        const nav = panel.querySelector('.mav-rf-panel__nav');
        [...panel.groups]
          .sort((a, b) => (b.dataset.group === lead) - (a.dataset.group === lead))
          .forEach((group) => nav.before(group));
      });
    }

    /* Show the hovered answer, else the step's last chosen answer, else the step's intro. */
    showAdvice(hovered) {
      const panel = this.panels[this.current];
      if (!panel) return;
      const chosen = [...panel.querySelectorAll('[data-option][aria-pressed="true"]')].pop()?.dataset.option;
      const inPanel = hovered && panel.querySelector(`[data-advice="${CSS.escape(hovered)}"]`);
      const show = inPanel ? hovered : (chosen || '');
      panel.querySelectorAll('[data-advice]').forEach((node) => { node.hidden = node.dataset.advice !== show; });
    }

    renderChips(handle, set) {
      const slot = this.querySelector(`[data-advice="${CSS.escape(handle)}"] [data-advice-sets]`);
      if (!slot) return;
      if (!set.length) { slot.hidden = true; return; }
      const label = document.createElement('p');
      label.className = 'mav-rf-advice__eyebrow';
      label.textContent = slot.dataset.setsLabel;
      const chips = document.createElement('div');
      chips.className = 'mav-rf-setchips';
      set.forEach((item) => {
        const chip = document.createElement('span');
        chip.className = 'mav-rf-setchip';
        const name = document.createElement('b');
        name.textContent = `${item.name} `;
        chip.append(name, this.summarise(item.values));
        chips.append(chip);
      });
      slot.append(label, chips);
    }

    summarise(values) {
      const labels = values.map((value) => value.l);
      return labels.length > 2 ? `${labels[0]} – ${labels[labels.length - 1]}` : labels.join(', ');
    }

    afterUpdate(count) {
      this.querySelectorAll('[data-match-count]').forEach((node) => { if (count !== undefined) node.textContent = count; });
      this.querySelectorAll('[data-match-bar]').forEach((bar) => {
        if (count !== undefined && Number(bar.dataset.total) > 0) bar.style.width = `${(Number(count) / Number(bar.dataset.total)) * 100}%`;
      });
      this.renderBrief(count);
      this.markGuideValues();
    }

    renderBrief(count) {
      const brief = this.querySelector('[data-brief]');
      const chosen = ORDER.map((key) => this.options.get(this.answers[key])).filter(Boolean);
      brief.hidden = chosen.length === 0;
      if (!chosen.length) return;

      this.querySelector('[data-brief-spec]').textContent = this.computed.sets
        .map((set) => `${set.name}: ${this.summarise(set.values)}`).join(' · ');

      const why = chosen.map((option) => {
        const item = document.createElement('li');
        const name = document.createElement('b');
        name.textContent = `${option.label}: `;
        const advice = this.querySelector(`[data-advice="${CSS.escape(option.button.dataset.option)}"] [data-advice-text]`);
        item.append(name, advice ? advice.textContent : '');
        return item;
      });
      const backing = chosen.map((option) => option.backing).filter(Boolean).pop();
      if (backing && this.dataset.backingTemplate) {
        const item = document.createElement('li');
        item.textContent = this.dataset.backingTemplate.replaceAll('[backing]', backing);
        why.push(item);
      }
      this.querySelector('[data-brief-why]').replaceChildren(...why);

      const link = this.querySelector('[data-brief-link]');
      link.textContent = (link.dataset.template || '').replaceAll('[count]', count ?? '');
    }

    /* Mark the filter values the finder chose, so shoppers can tell them from their own. */
    markGuideValues() {
      const chosen = new Set();
      this.computed.sets.forEach((set) => set.values.forEach((value) => chosen.add(`${set.param}|${value.v}`)));
      let marked = false;
      document.querySelectorAll('[data-filter-value]').forEach((node) => {
        const isGuide = chosen.has(`${node.dataset.param}|${node.dataset.value}`);
        node.classList.toggle('is-guide', isGuide);
        if (isGuide && node.matches('.mav-rf-chip')) marked = true;
      });
      document.querySelectorAll('[data-guide-legend]').forEach((node) => { node.hidden = !marked; });
    }
  }

  customElements.define('mav-rod-results', MavRodResults);
  customElements.define('mav-rod-finder', MavRodFinder);
})();
