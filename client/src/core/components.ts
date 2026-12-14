import type { Vector3 } from 'three';
import type { BuildingType } from '@empire/shared';
import type { World } from './ecs';

/** Where an entity is in the world. */
export interface Transform {
  position: Vector3;
  /** Rotation around the vertical axis, in radians. */
  rotationY: number;
  scale: number;
}

export interface Building {
  type: BuildingType;
  /** Player slot that owns the building. */
  owner: number;
}

/**
 * All component stores, created once per World. Add new components here.
 *
 * Trees, rocks and bushes are not entities: a large map has hundreds of
 * thousands, so they live in the typed arrays of world/ResourceField.
 */
export function createComponentStores(world: World) {
  return {
    transform: world.createStore<Transform>('transform'),
    building: world.createStore<Building>('building'),
  };
}

export type Components = ReturnType<typeof createComponentStores>;
