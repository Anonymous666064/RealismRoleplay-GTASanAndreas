import type { ObjectSearchPlacement } from '../simulation/nativeObjectSearch';
import { sourcePlacementKey } from './sceneWindowPlan';
import { nativePlacementMatrix } from './placement';
import type { ScenePart } from './scene';

export const PERMANENT_OBJECT_RECORD_SIZE = 13;
export const PERMANENT_OBJECT_KINDS = ['building', 'dummy', 'lod'] as const;
export interface PermanentObjectSource {
  name: string;
  /** Model ID, kind, native origin, native XY bounds and IPL quaternion for each text IPL row. */
  records: Float32Array<ArrayBuffer>;
}

type Slot = { source: number; row: number };

/** Text IPL entities stay in the reference world while their render and collision assets stream. */
export class PermanentObjectPlacements {
  private readonly byModel = new Map<number, Slot[]>();
  private readonly sources = new Map<string, number>();

  constructor(readonly datasetIdentity: string, private readonly data: readonly PermanentObjectSource[]) {
    data.forEach(({ name, records }, source) => {
      this.sources.set(name.toLowerCase(), source);
      for (let row = 0; row < records.length / PERMANENT_OBJECT_RECORD_SIZE; row++) {
        this.add(records[row * PERMANENT_OBJECT_RECORD_SIZE], { source, row });
      }
    });
  }

  /** Apply a checkpoint row only to the original building in the installed dataset's text IPL. */
  restoreBuilding(sourceName: string, row: number, originalId: number, replacement: ScenePart) {
    const source = this.sources.get(sourceName.toLowerCase()), replacementId = replacement.definition?.id;
    if (source === undefined || replacementId === undefined) return false;
    const { records } = this.data[source], offset = row * PERMANENT_OBJECT_RECORD_SIZE;
    if (records[offset] !== originalId || records[offset + 1] !== 0) return false;
    const x = records[offset + 2], y = records[offset + 3], z = records[offset + 4];
    const extent = replacement.collision?.bounds ?? replacement.visibilityBounds?.bounds;
    let bounds = { minX: x, minY: y, maxX: x, maxY: y };
    if (extent) {
      const rotation: [number, number, number, number] = [records[offset + 9], records[offset + 10], records[offset + 11], records[offset + 12]];
      const m = nativePlacementMatrix({ position: [x, y, z], rotation }).elements;
      const [minX, minY, minZ] = extent.min, [maxX, maxY, maxZ] = extent.max;
      const corners = [[minX, minY, minZ], [maxX, maxY, maxZ], [maxX, minY, minZ], [minX, maxY, maxZ]];
      const xs = corners.map(([a, b, c]) => m[0] * a + m[4] * b + m[8] * c + x);
      const ys = corners.map(([a, b, c]) => m[1] * a + m[5] * b + m[9] * c + y);
      bounds = { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
    }
    this.replaceModel(sourceName, row, replacementId, bounds);
    return true;
  }

  private add(modelId: number, slot: Slot) {
    const list = this.byModel.get(modelId);
    if (list) list.push(slot);
    else this.byModel.set(modelId, [slot]);
  }

  *candidates(modelId: number, region?: { x: number; y: number; radius: number }): Iterable<ObjectSearchPlacement> {
    const f = Math.fround;
    const x = f(region?.x ?? 0), y = f(region?.y ?? 0), radius = f(region?.radius ?? Infinity);
    for (const { source, row } of this.byModel.get(modelId) ?? []) {
      const { name, records } = this.data[source], offset = row * PERMANENT_OBJECT_RECORD_SIZE;
      const px = records[offset + 2], py = records[offset + 3];
      if (Math.abs(f(px - x)) >= radius || Math.abs(f(py - y)) >= radius) continue;
      yield {
        key: sourcePlacementKey(this.datasetIdentity, name, 'text', row),
        kind: PERMANENT_OBJECT_KINDS[records[offset + 1]],
        position: { x: px, y: py, z: records[offset + 4] },
        bounds: { minX: records[offset + 5], minY: records[offset + 6], maxX: records[offset + 7], maxY: records[offset + 8] },
      };
    }
  }

  /** Keep a committed model swap on the same entity when its terrain window leaves. */
  replaceModel(sourceName: string, row: number, modelId: number, bounds?: ObjectSearchPlacement['bounds']) {
    const source = this.sources.get(sourceName.toLowerCase());
    if (source === undefined) return;
    const { records } = this.data[source], offset = row * PERMANENT_OBJECT_RECORD_SIZE;
    if (offset < 0 || offset >= records.length) return;
    const previous = records[offset];
    if (previous !== modelId) {
      const old = this.byModel.get(previous)!;
      const index = old.findIndex(slot => slot.source === source && slot.row === row);
      const [slot] = old.splice(index, 1);
      if (!old.length) this.byModel.delete(previous);
      records[offset] = modelId;
      this.add(modelId, slot);
      this.byModel.get(modelId)!.sort((a, b) => a.source - b.source || a.row - b.row);
    }
    if (bounds) records.set([bounds.minX, bounds.minY, bounds.maxX, bounds.maxY], offset + 5);
  }
}
