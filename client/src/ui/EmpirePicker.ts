import { EMPIRES, EMPIRE_REGIONS, ERAS, getEmpire, type EmpireId } from '@empire/shared';
import { esc } from './html';

const eraLabel = (id: string) => ERAS.find((e) => e.id === id)?.label ?? id;
/** "Bronze Age", "Medieval era", "Iron Age"... */
const eraName = (id: string) => {
  const label = eraLabel(id);
  return label.endsWith('Age') ? label : `${label} era`;
};

/**
 * Searchable list of the 50 playable empires, grouped by region, with a
 * detail card for the selected one.
 */
export class EmpirePicker {
  readonly el = document.createElement('div');
  private selected: EmpireId;

  constructor(selected: EmpireId, private readonly onChange: (id: EmpireId) => void) {
    this.selected = selected;
    this.el.className = 'empire-picker';
    this.el.innerHTML = `
      <label class="field-label" for="empire-search">Empire</label>
      <input id="empire-search" class="input" type="search" placeholder="Search 50 empires…" autocomplete="off" />
      <div class="empire-list" role="listbox" aria-label="Empires">
        ${EMPIRE_REGIONS.map(
          (region) => `
          <div class="empire-group" data-region="${esc(region)}">
            <div class="empire-region">${esc(region)}</div>
            ${EMPIRES.filter((e) => e.region === region)
              .map(
                (e) => `<button type="button" class="empire-option" role="option" data-empire="${e.id}"
                  data-search="${esc(`${e.name} ${e.homeland} ${e.region}`.toLowerCase())}">
                  <span>${esc(e.name)}</span><small>${esc(e.period)}</small>
                </button>`,
              )
              .join('')}
          </div>`,
        ).join('')}
      </div>
      <div class="empire-detail"></div>`;

    const search = this.el.querySelector<HTMLInputElement>('#empire-search')!;
    search.addEventListener('input', () => this.filter(search.value));
    this.el.querySelector('.empire-list')!.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLElement>('[data-empire]');
      if (button) this.select(button.dataset.empire as EmpireId);
    });
    this.render();
    // Bring the selected empire into view once the picker is on screen.
    requestAnimationFrame(() => this.el.querySelector('.empire-option.selected')?.scrollIntoView({ block: 'center' }));
  }

  get value(): EmpireId {
    return this.selected;
  }

  private select(id: EmpireId): void {
    this.selected = id;
    this.render();
    this.onChange(id);
  }

  private filter(query: string): void {
    const q = query.trim().toLowerCase();
    for (const group of this.el.querySelectorAll<HTMLElement>('.empire-group')) {
      let any = false;
      for (const option of group.querySelectorAll<HTMLElement>('.empire-option')) {
        const match = !q || (option.dataset.search ?? '').includes(q);
        option.hidden = !match;
        any ||= match;
      }
      group.hidden = !any;
    }
  }

  private render(): void {
    for (const option of this.el.querySelectorAll<HTMLElement>('.empire-option')) {
      const on = option.dataset.empire === this.selected;
      option.classList.toggle('selected', on);
      option.setAttribute('aria-selected', String(on));
    }
    const e = getEmpire(this.selected);
    this.el.querySelector('.empire-detail')!.innerHTML = `
      <div class="empire-name">${esc(e.name)}</div>
      <dl>
        <dt>Homeland</dt><dd>${esc(e.homeland)}</dd>
        <dt>Historical span</dt><dd>${esc(e.period)}</dd>
        <dt>Emerges in</dt><dd>${esc(eraLabel(e.identityEra))}</dd>
      </dl>
      <p>You begin in the Paleolithic as the earliest peoples of ${esc(e.homeland)},
        and take on the ${esc(e.name)}'s own identity in the ${esc(eraName(e.identityEra))}.</p>`;
  }
}
