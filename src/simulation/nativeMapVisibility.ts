export const MAX_SAVED_MAP_VISIBILITY = 20;
type PlacementRow = readonly [sourceName: string, index: number];

export interface SavedMapVisibility {
  datasetIdentity: string;
  hidden: readonly PlacementRow[];
}

function validDataset(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 256;
}

export function readTextPlacementRow(source: unknown, index: unknown): PlacementRow | undefined {
  if (typeof source !== 'string' || source.length > 255 || !/^[^/\\\x00-\x1f]+\.ipl$/i.test(source)) return undefined;
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= 200000) return undefined;
  return [source.toLowerCase(), index];
}

export function permanentTextPlacement(key: string): { datasetIdentity: string; row: PlacementRow } | undefined {
  try {
    const value: unknown = JSON.parse(key);
    if (!Array.isArray(value) || value.length !== 4 || value[2] !== 'text' || !validDataset(value[0])) return undefined;
    const row = readTextPlacementRow(value[1], value[3]);
    if (row) return { datasetIdentity: value[0], row };
  } catch {
    return undefined;
  }
}

export function readSavedMapVisibility(value: unknown): SavedMapVisibility | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { datasetIdentity, hidden } = value as Partial<SavedMapVisibility>;
  if (!validDataset(datasetIdentity) || !Array.isArray(hidden) || hidden.length > MAX_SAVED_MAP_VISIBILITY) return undefined;
  const rows = new Map<string, PlacementRow>();
  for (const entry of hidden) {
    if (!Array.isArray(entry) || entry.length !== 2) return undefined;
    const row = readTextPlacementRow(entry[0], entry[1]);
    if (!row) return undefined;
    rows.set(JSON.stringify(row), row);
  }
  return { datasetIdentity, hidden: [...rows.values()] };
}

/** The iOS script save records at most twenty permanent entities. Live flag edits also reach entities outside this table. */
export class NativeMapVisibility {
  private readonly tracked = new Map<string, Map<string, PlacementRow>>();

  setVisible(key: string, visible: boolean) {
    const placement = permanentTextPlacement(key);
    if (!placement) return;
    const { datasetIdentity, row } = placement;
    const current = this.tracked.get(datasetIdentity);
    if (visible) {
      current?.delete(key);
      if (current?.size === 0) this.tracked.delete(datasetIdentity);
    } else if (current) {
      if (current.size < MAX_SAVED_MAP_VISIBILITY) current.set(key, row);
    } else {
      this.tracked.set(datasetIdentity, new Map([[key, row]]));
    }
  }

  snapshot(datasetIdentity: string): SavedMapVisibility {
    return { datasetIdentity, hidden: [...(this.tracked.get(datasetIdentity)?.values() ?? [])] };
  }
}
