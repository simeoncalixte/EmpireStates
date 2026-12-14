/**
 * Minimal entity-component system.
 *
 * - An entity is just a number.
 * - A component store maps entities to one kind of data (Transform, ResourceNode...).
 * - Systems are plain functions that query entities with certain components each step.
 *
 * This keeps game objects as data rather than deep class hierarchies, which scales
 * to hundreds of villagers and makes it easy to move simulation into a Web Worker
 * later. If profiling ever shows this is a bottleneck, it can be swapped for a
 * struct-of-arrays ECS (e.g. bitECS) behind the same idea.
 */
export type Entity = number;

export class ComponentStore<T> {
  private readonly data = new Map<Entity, T>();

  constructor(readonly name: string) {}

  set(entity: Entity, value: T): T {
    this.data.set(entity, value);
    return value;
  }

  get(entity: Entity): T | undefined {
    return this.data.get(entity);
  }

  has(entity: Entity): boolean {
    return this.data.has(entity);
  }

  remove(entity: Entity): void {
    this.data.delete(entity);
  }

  get size(): number {
    return this.data.size;
  }

  entities(): IterableIterator<Entity> {
    return this.data.keys();
  }

  entries(): IterableIterator<[Entity, T]> {
    return this.data.entries();
  }
}

export class World {
  private nextId: Entity = 1;
  private readonly alive = new Set<Entity>();
  private readonly stores: ComponentStore<unknown>[] = [];

  createEntity(): Entity {
    const id = this.nextId++;
    this.alive.add(id);
    return id;
  }

  destroyEntity(entity: Entity): void {
    if (!this.alive.delete(entity)) return;
    for (const store of this.stores) store.remove(entity);
  }

  isAlive(entity: Entity): boolean {
    return this.alive.has(entity);
  }

  get entityCount(): number {
    return this.alive.size;
  }

  /** Create a component store owned by this world (cleaned up when entities are destroyed). */
  createStore<T>(name: string): ComponentStore<T> {
    const store = new ComponentStore<T>(name);
    this.stores.push(store as ComponentStore<unknown>);
    return store;
  }

  /**
   * Iterate entities that have every given component.
   * Put the smallest store first; it drives the iteration.
   */
  *query(first: ComponentStore<unknown>, ...rest: ComponentStore<unknown>[]): Generator<Entity> {
    for (const entity of first.entities()) {
      if (rest.every((store) => store.has(entity))) yield entity;
    }
  }
}

/** A system runs once per fixed simulation step. */
export type System = (world: World, dt: number) => void;
