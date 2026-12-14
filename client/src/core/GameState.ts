import {
  RESOURCE_TYPES,
  STARTING_RESOURCES,
  type ResourceAmounts,
  type ResourceCost,
  type ResourceType,
} from '@empire/shared';

/**
 * Shared, game-wide numbers: the stockpile, population and the clock.
 * Both views (overhead and first person) read and change the same GameState,
 * so resources gathered either way end up in one place.
 */
export class GameState {
  readonly resources: ResourceAmounts = { ...STARTING_RESOURCES };
  population = 0;
  housingCapacity = 0;
  /** Number of fixed simulation steps since the game started. */
  tick = 0;
  /** Simulated seconds since the game started. */
  elapsed = 0;

  private readonly listeners = new Set<() => void>();

  add(type: ResourceType, amount: number): void {
    this.resources[type] = Math.max(0, this.resources[type] + amount);
    this.emitChange();
  }

  canAfford(cost: ResourceCost): boolean {
    return RESOURCE_TYPES.every((type) => this.resources[type] >= (cost[type] ?? 0));
  }

  /** Spend the cost if affordable. Returns false (and spends nothing) otherwise. */
  spend(cost: ResourceCost): boolean {
    if (!this.canAfford(cost)) return false;
    for (const type of RESOURCE_TYPES) this.resources[type] -= cost[type] ?? 0;
    this.emitChange();
    return true;
  }

  /** Subscribe to stockpile/population changes. Returns an unsubscribe function. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emitChange(): void {
    for (const listener of this.listeners) listener();
  }
}
