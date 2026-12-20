import {gxtText, gxtHudText} from '../assets/gxt';
import {statNameKey} from './nativeStatUpdate';

// CHud::Draw swaps the radar for the player's vital statistics. Use the
// persistent attributes here, not the sprint energy and breath countdowns.
const ATTRIBUTES = [
  [64, 'Total respect'], [22, 'Stamina'], [23, 'Muscle'],
  [21, 'Fat'], [25, 'Sex appeal'], [225, 'Lung capacity'],
] as const;

export class VitalStats {
  private readonly panel = document.createElement('div');
  private readonly rows = ATTRIBUTES.map(([stat, fallback]) => {
    const label = document.createElement('span');
    const bar = document.createElement('div');
    const fill = document.createElement('i');
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '1000');
    bar.append(fill);
    this.panel.append(label, bar);
    return {stat, fallback, label, bar, fill, value: -1};
  });

  constructor(private readonly root: HTMLElement) {
    this.panel.className = 'vital-stats';
    this.panel.setAttribute('role', 'group');
    this.panel.setAttribute('aria-label', 'Vital stats');
    this.panel.hidden = true;
    root.append(this.panel);
  }

  show(stats?: {get(stat: number): number}) {
    if (this.panel.hidden !== !stats) {
      this.panel.hidden = !stats;
      this.root.classList.toggle('show-vitals', !!stats);
      if (stats) for (const row of this.rows) {
        const name = gxtHudText(gxtText(statNameKey(row.stat), row.fallback));
        row.label.textContent = name;
        row.bar.setAttribute('aria-label', name);
      }
    }
    if (!stats) return;
    for (const row of this.rows) {
      const value = Math.min(1000, Math.max(0, Math.round(stats.get(row.stat))));
      if (value === row.value) continue;
      row.value = value;
      row.bar.setAttribute('aria-valuenow', String(value));
      row.fill.style.width = value / 10 + '%';
    }
  }
}
