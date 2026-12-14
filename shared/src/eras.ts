/**
 * The historical eras every civilization moves through, in order.
 * Dates are approximate and global; each empire's tree sets its own timing,
 * since the same transitions happened at different times in different regions.
 */
export const ERAS = [
  { id: 'paleolithic', label: 'Paleolithic', period: 'before c. 10,000 BCE' },
  { id: 'neolithic', label: 'Neolithic', period: 'c. 10,000–3,300 BCE' },
  { id: 'bronze', label: 'Bronze Age', period: 'c. 3,300–1,200 BCE' },
  { id: 'iron', label: 'Iron Age', period: 'c. 1,200–500 BCE' },
  { id: 'classical', label: 'Classical', period: 'c. 500 BCE–500 CE' },
  { id: 'medieval', label: 'Medieval', period: 'c. 500–1500' },
  { id: 'earlyModern', label: 'Early Modern', period: 'c. 1500–1750' },
  { id: 'industrial', label: 'Industrial', period: 'c. 1750–1900' },
  { id: 'modern', label: 'Modern', period: 'c. 1900–1990' },
  { id: 'information', label: 'Information', period: 'c. 1990–present' },
  { id: 'future', label: 'Future', period: 'speculative' },
] as const;

export type EraId = (typeof ERAS)[number]['id'];

export const ERA_IDS: readonly EraId[] = ERAS.map((era) => era.id);

/** Position of an era in history: 0 = Paleolithic. */
export function eraIndex(id: EraId): number {
  return ERA_IDS.indexOf(id);
}
