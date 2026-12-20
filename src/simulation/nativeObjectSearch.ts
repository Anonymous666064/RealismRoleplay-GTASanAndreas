type Point = { x: number; y: number; z: number };
export type ObjectSectorBounds = { minX: number; minY: number; maxX: number; maxY: number };

export interface ObjectSearchPlacement {
  key: string;
  kind: 'building' | 'object' | 'dummy' | 'lod';
  position: Point;
  bounds?: ObjectSectorBounds;
  /** Only IDE tag buildings have a record in the persistent paint table. */
  tagKey?: string;
}

const f = Math.fround;

export function nativePlanarDistanceSquared(a: Point, b: Point) {
  const dx = f(f(a.x) - f(b.x)), dy = f(f(a.y) - f(b.y));
  return f(f(dx * dx) + f(dy * dy));
}

export function nativeDistanceFromPlanar(planar: number, aZ: number, bZ: number) {
  const dz = f(f(aZ) - f(bZ));
  return f(Math.sqrt(f(planar + f(dz * dz))));
}

export function nativeWithinObjectRange(position: Point, point: Point, radius: number) {
  const dz = f(f(position.z) - f(point.z)), r = f(radius);
  return f(nativePlanarDistanceSquared(position, point) + f(dz * dz)) <= f(r * r);
}

const listOrder = { building: 0, object: 1, dummy: 2, lod: 0 };
const worldSector = (n: number) => Math.floor(f(f(n / 50) + 60));
const lodSector = (n: number) => Math.trunc(f(f(n / 200) + 15));

/** CPhysical occupies all repeat-sector lists touched by its collision sphere. CWorld's
 * 120×120 scan reuses these lists every 16 sectors. */
export function repeatObjectSectorSearch(point: Point, radius: number, last = false) {
  return repeatSectorSearch({
    minX:f(f(point.x)-f(radius)),minY:f(f(point.y)-f(radius)),
    maxX:f(f(point.x)+f(radius)),maxY:f(f(point.y)+f(radius)),
  },last);
}

export function repeatSectorSearch(rect:ObjectSectorBounds,last=false){
  // FindObjectToSteal clamps its scan, while other callers still visit the wrapped repeat lists.
  const lower=(n:number)=>last?Math.max(0,worldSector(n)):worldSector(n);
  const upper=(n:number)=>last?Math.min(119,worldSector(n)):worldSector(n);
  const minX=lower(rect.minX),maxX=upper(rect.maxX),minY=lower(rect.minY),maxY=upper(rect.maxY);
  const sector = (min: number, max: number, from: number, to: number) => {
    if (last) {
      const distance = (to - max) & 15;
      return distance <= to - from ? max : max - (16 - distance);
    }
    const distance = (min - from) & 15;
    return distance <= to - from ? min : min + (16 - distance);
  };
  return (position: Point, bounds?: ObjectSectorBounds) => {
    const x = sector(minX, maxX, worldSector(f(bounds?.minX ?? position.x)), worldSector(f(bounds?.maxX ?? position.x)));
    const y = sector(minY, maxY, worldSector(f(bounds?.minY ?? position.y)), worldSector(f(bounds?.maxY ?? position.y)));
    if (x < minX || x > maxX || y < minY || y > maxY) return undefined;
    return { x, y };
  };
}

/** FindObjectsInRange for population: ordinary buildings and repeat-sector objects,
 * inclusive in 3D, with non-attractor entities consuming the same 512 slots. */
export function populationAttractorOwners(placements: Iterable<ObjectSearchPlacement>, point: Point, radius: number) {
  return objectsInRange(placements, point, radius, 512, true).map(p => p.key);
}

/** CWorld::FindObjectsInRange. Visit each placement in its first intersecting sector,
 * newest first within a list. Apply the result limit before any caller-specific filtering. */
export function objectsInRange(placements: Iterable<ObjectSearchPlacement>, point: Point, radius: number, limit: number, includeObjects: boolean) {
  const r = f(radius);
  const minX = worldSector(f(f(point.x) - r)), maxX = worldSector(f(f(point.x) + r));
  const minY = worldSector(f(f(point.y) - r)), maxY = worldSector(f(f(point.y) + r));
  const objectSector = includeObjects ? repeatObjectSectorSearch(point, r) : undefined;
  const matches: { placement: ObjectSearchPlacement; x: number; y: number; kind: number; order: number }[] = [];
  let order = 0;
  for (const placement of placements) {
    const { kind, position, bounds } = placement;
    if (kind !== 'building' && !(includeObjects && kind === 'object')) continue;
    if (!nativeWithinObjectRange(position, point, r)) continue;
    const sector = kind === 'object' ? objectSector?.(position, bounds) : {
      x: Math.max(minX, worldSector(f(bounds?.minX ?? position.x))),
      y: Math.max(minY, worldSector(f(bounds?.minY ?? position.y))),
    };
    if (!sector || sector.x > maxX || sector.y > maxY || kind === 'building' &&
      (worldSector(f(bounds?.maxX ?? position.x)) < minX || worldSector(f(bounds?.maxY ?? position.y)) < minY)) continue;
    matches.push({ placement, ...sector, kind: listOrder[kind], order: order++ });
  }
  matches.sort((a, b) => a.y - b.y || a.x - b.x || a.kind - b.kind || b.order - a.order);
  return matches.slice(0, limit).map(match => match.placement);
}

/** The command reads the first 16 matching entities collected in planar range, then
 * picks the strictly closest in 3D. An LOD search only runs when the first list is empty. */
export function closestObjectInRange<T extends Omit<ObjectSearchPlacement, 'key'>>(
  placements: Iterable<T>, point: Point, radius: number, includeLodFallback: boolean,
): T | undefined {
  const r = f(radius);
  if (!(r > 0) || !Number.isFinite(r)) return undefined;
  const minimumX = f(f(point.x) - r), minimumY = f(f(point.y) - r);
  const maximumX = f(f(point.x) + r), maximumY = f(f(point.y) + r);
  const radiusSquared = f(r * r);
  type Match = { placement: T; sectorX: number; sectorY: number; order: number; planar: number };
  const regular: Match[] = [], lods: Match[] = [];
  let order = 0;
  for (const placement of placements) {
    const lod = placement.kind === 'lod';
    if (lod && !includeLodFallback) continue;
    const planar = nativePlanarDistanceSquared(placement.position, point);
    if (!(planar < radiusSquared)) continue;
    const sector = lod ? lodSector : worldSector;
    const { x, y } = placement.position;
    const { minX, minY, maxX, maxY } = placement.bounds ?? { minX: x, minY: y, maxX: x, maxY: y };
    const sectorX = Math.max(sector(minimumX), sector(f(minX)));
    const sectorY = Math.max(sector(minimumY), sector(f(minY)));
    if (sectorX > Math.min(sector(maximumX), sector(f(maxX))) || sectorY > Math.min(sector(maximumY), sector(f(maxY)))) continue;
    (lod ? lods : regular).push({ placement, sectorX, sectorY, order: order++, planar });
  }

  const matches = regular.length ? regular : lods;
  // The loaded placement order stands in for insertion order in each native list.
  matches.sort((a, b) => a.sectorY - b.sectorY || a.sectorX - b.sectorX ||
    listOrder[a.placement.kind] - listOrder[b.placement.kind] || b.order - a.order);
  let closest: T | undefined, distance = f(r + r);
  for (let i = 0; i < Math.min(16, matches.length); i++) {
    const { placement, planar } = matches[i];
    const nextDistance = nativeDistanceFromPlanar(planar, placement.position.z, point.z);
    if (nextDistance < distance) { closest = placement; distance = nextDistance; }
  }
  return closest;
}
