import type { Vector3 } from 'three';
import type { BuildingType, ResourceType } from '@empire/shared';
import type { World } from './ecs';

/** Where an entity is in the world. */
export interface Transform {
  position: Vector3;
  /** Rotation around the vertical axis, in radians. */
  rotationY: number;
  scale: number;
}

/** Something that can be gathered: a tree, rock, or berry bush. */
export interface ResourceNode {
  type: ResourceType;
  /** Amount left before it's used up. */
  amount: number;
  /** Which instance in the shared InstancedMesh draws this node. */
  instanceIndex: number;
}

export interface Building {
  type: BuildingType;
}

/** All component stores, created once per World. Add new components here. */
export function createComponentStores(world: World) {
  return {
    transform: world.createStore<Transform>('transform'),
    resourceNode: world.createStore<ResourceNode>('resourceNode'),
    building: world.createStore<Building>('building'),
  };
}

export type Components = ReturnType<typeof createComponentStores>;
