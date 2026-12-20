import { requireAsset } from './binary';
import { validPlacementNamespace } from './scenePlacements';
import type { ScenePart } from './scene';
/** LinkLods uses the camera's load-time LOD multiplier (native default 1).
 * Regional/timecycle low-LOD scaling is a separate render setting. Preserve the
 * native float comparison: a decimal just above 300 can round back to 300. */
export function isDistanceBigBuilding(drawDistance: number | undefined) {
  return drawDistance !== undefined && Number.isFinite(drawDistance) && Math.fround(drawDistance) > 300;
}
/** Native big buildings keep visuals/bounds but do not participate in collision. */
export function planSceneCollision(parts: ScenePart[]) {
  requireAsset(parts.reduce((n, part) => n + part.placements.length, 0) <= 4096, 'Scene exceeds the placement limits.');
  const key = (ref: { namespace: string; index: number }) => `${ref.namespace}:${ref.index}`;
  const nodes = new Map<string, { part: number; placement: number; target?: string }>();
  parts.forEach((part, partIndex) => {
    if (!part.sourceRefs) return;
    requireAsset(part.sourceRefs.length === part.placements.length, 'Scene placement references must match their instances.');
    part.sourceRefs.forEach((ref, placement) => {
      requireAsset(validPlacementNamespace(ref.namespace) && Number.isSafeInteger(ref.index) && ref.index >= 0, 'Invalid scene placement reference.');
      const id = key(ref); requireAsset(!nodes.has(id), `Duplicate scene placement reference ${id}.`);
      if (ref.lodTarget) requireAsset(validPlacementNamespace(ref.lodTarget.namespace) && Number.isSafeInteger(ref.lodTarget.index) && ref.lodTarget.index >= 0 && ref.lodTarget.index === part.placements[placement].lodIndex, 'Invalid scene LOD target.');
      nodes.set(id, { part: partIndex, placement, target: ref.lodTarget ? key(ref.lodTarget) : undefined });
    });
  });
  const targets = new Set<string>(), complete = new Set<string>();
  for (const id of nodes.keys()) {
    const path = new Set<string>(); let current: string | undefined = id;
    while (current && nodes.has(current) && !complete.has(current)) {
      requireAsset(!path.has(current), `Cyclic scene LOD link at ${current}.`); path.add(current);
      const target: string | undefined = nodes.get(current)!.target;
      if (target && nodes.has(target)) targets.add(target);
      current = target;
    }
    path.forEach(value => complete.add(value));
  }
  const indices = parts.map(part => part.placements.map((_,i)=>i).filter(i =>
    !isDistanceBigBuilding(part.definition?.drawDistance) && (!part.sourceRefs || !targets.has(key(part.sourceRefs[i])))));
  const placements=parts.map((part,i)=>indices[i].map(index=>part.placements[index]));
  return { nodes, indices, placements, lodTargets: targets.size, missing: parts.flatMap((part,i) => placements[i].length && !part.collision ? [part.name] : []) };
}
export type SceneCollisionPlan = ReturnType<typeof planSceneCollision>;
