import type { ImgEntry } from './img';

export const WORKSHOP_ARCHIVE_LIMIT = 200;

type IndexedEntry = { entry: ImgEntry; index: number; name: string };

/** Index names once per local archive. Select values remain the original directory indexes. */
export class WorkshopArchive {
  private readonly byExtension = new Map<string, IndexedEntry[]>();
  private readonly byName = new Map<string, number>();

  constructor(entries: readonly ImgEntry[]) {
    entries.forEach((entry, index) => {
      const name = entry.name.toLowerCase();
      const dot = name.lastIndexOf('.');
      if (dot < 0) return;
      this.byName.set(name, index);
      const extension = name.slice(dot);
      const indexed = { entry, index, name };
      const group = this.byExtension.get(extension);
      if (group) group.push(indexed);
      else this.byExtension.set(extension, [indexed]);
    });
  }

  find(name: string) { return this.byName.get(name.toLowerCase()); }
  count(extension: string) { return this.byExtension.get(extension)?.length ?? 0; }

  search(extension: string, value: string, selected?: number) {
    const query = value.toLowerCase();
    const entries = this.byExtension.get(extension) ?? [];
    if (!query) {
      const matches = entries.slice(0, WORKSHOP_ARCHIVE_LIMIT);
      if (selected !== undefined && selected > (matches.at(-1)?.index ?? -1)) {
        const pinned = entries.find(item => item.index === selected);
        if (pinned) matches.push(pinned);
      }
      return { matches, total: entries.length };
    }
    const matches: IndexedEntry[] = [];
    let total = 0;
    for (const item of entries) {
      if (!item.name.includes(query)) continue;
      total++;
      if (matches.length < WORKSHOP_ARCHIVE_LIMIT || item.index === selected) matches.push(item);
    }
    return { matches, total };
  }
}
