import { beforeAll, expect, test } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { BoxGeometry, Group, Matrix4, Mesh, Scene, Vector3 } from 'three';
import { FLYING, FlyingComponents } from '../src/simulation/flyingComponents';
import { configureVehicleCollider, VEHICLE_COLLISION_GROUPS } from '../src/simulation/solverGroups';

beforeAll(async () => {
  await RAPIER.init();
});

test('a loose bumper lands on the road without catching a vehicle or supporting a wheel', () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const debris = new FlyingComponents(world, new Scene());
  const geometry = new BoxGeometry(2, 0.4, 0.5);
  try {
    const floor = world.createCollider(RAPIER.ColliderDesc.cuboid(10, 0.5, 10).setTranslation(0, -0.5, 0));
    const object = new Group();
    object.add(new Mesh(geometry));
    const bumper = debris.spawn({ object, matrixWorld: new Matrix4().makeTranslation(0, 1, 0) }, FLYING.bumper, {
      position: { x: 0, y: 1, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      angularVelocity: { x: 0, y: 0, z: 0 },
      up: new Vector3(0, 1, 0),
      wrecked: false,
    })!;
    for (let i = 0; i < 90; i++) world.step();
    expect(bumper.translation().y).toBeCloseTo(0.2, 1);
    const ray = new RAPIER.Ray({ x: 0, y: 1, z: 0 }, { x: 0, y: -1, z: 0 });
    expect(world.castRay(ray, 2, true)?.collider.handle).toBe(bumper.collider(0).handle);
    expect(world.castRay(ray, 2, true, undefined, VEHICLE_COLLISION_GROUPS)?.collider.handle).toBe(floor.handle);
    const bike = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0.25, 2).setLinvel(0, 0, -4),
    );
    const wheel = world.createCollider(
      RAPIER.ColliderDesc.ball(0.25).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min),
      bike,
    );
    configureVehicleCollider(wheel);
    const touched = new Set<number>();
    for (let i = 0; i < 60; i++) {
      world.step();
      world.contactPairsWith(wheel, (other) => touched.add(other.handle));
    }
    expect(touched).toEqual(new Set([floor.handle]));
    expect(bike.translation().z).toBeLessThan(-1.9);
  } finally {
    debris.dispose();
    geometry.dispose();
    world.free();
  }
});
