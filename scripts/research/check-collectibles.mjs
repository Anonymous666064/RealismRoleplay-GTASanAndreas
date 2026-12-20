// Check the --recheck browser profiles and print a compact, reviewable record.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (path) => JSON.parse(readFileSync('artifacts/gameplay-audit/rechecks/' + path, 'utf8'));
const results = {};
function profile(name) {
  const { samples, errors } = read(name + '/trace.json');
  assert.deepEqual(errors, [], name);
  for (const row of samples) {
    for (const key of ['errors', 'faults', 'gaveUp']) assert.equal(row[key]?.length ?? 0, 0, name);
    if (row.item) {
      const { dupes, count, total, stat, statTotal } = row.item;
      assert.equal(dupes, 0, name);
      assert.deepEqual([count, total, statTotal], [stat, 50, 50], name + ' ' + row.label);
    }
  }
  const index = new Map(samples.map((row) => [row.label, row]));
  return (label) => {
    assert.ok(index.has(label), name + ' missing ' + label);
    return index.get(label);
  };
}
for (const kind of ['horseshoe', 'oyster']) {
  const path = 'pickup-checkpoint-' + kind;
  const tour = profile(path + '-tour');
  for (let n = 1; n <= 50; n++) {
    const { item, progress } = tour('location ' + n);
    assert.equal(item.count, n);
    assert.equal(item.cash, 498 + n * 100 + (n === 50 ? 100000 : 0));
    if (n < 50) assert.equal(progress, 3);
    if (kind === 'horseshoe') assert.equal(item.luck, n * 20);
  }
  const summary = (get, labels) => labels.map((label) => {
    const { item, progress } = get(label);
    const { count, stat, statTotal, cash, luck, award } = item;
    return { label, count, stat, statTotal, cash, luck, award, progress };
  });
  const loads = ['load 1 settled', 'load 2 settled'];
  for (const label of ['end settled', ...loads]) {
    const { item, progress } = tour(label);
    assert.deepEqual([item.count, item.cash, item.award, progress], [50, 105498, 1, 4]);
  }
  results[kind] = { tour: summary(tour, ['location 1', 'half settled', 'location 49', 'location 50', 'end settled', ...loads]) };
  for (const fresh of [true, false]) {
    const get = profile(path + (fresh ? '-fresh' : ''));
    const rows = summary(get, ['visit', 'repeat', ...loads]);
    for (const { count, cash, progress } of rows) {
      assert.deepEqual([count, cash, progress], fresh ? [1, 598, 3] : [50, 100598, 4]);
    }
    results[kind][fresh ? 'firstSite' : 'lastSite'] = rows;
  }
}
for (const name of ['tag-checkpoint-paint', 'pickup-checkpoint-snapshot']) {
  const get = profile(name);
  results[name] = [name.includes('paint') ? 'paint settled' : 'seed settled', 'load 1 settled', 'load 2 settled'].map((label) => {
    const { progress, passes, respect, tagged, flag, item } = get(label);
    const count = item?.count ?? tagged, award = item?.award ?? flag;
    assert.deepEqual([progress, passes, respect, count, award], [4, 3, 9, item ? 50 : 100, 1]);
    return { label, progress, passes, respect, count, award };
  });
}
const street = profile('street-pickup');
assert.deepEqual(street('start').summary.armour, [47, 0]);
assert.deepEqual(street('start').summary.info, [4, 0]);
results.armour = ['first', 'second', 'third'].map((label) => street(label).armour);
assert.deepEqual(results.armour, [100, 0, 0]);
const station = profile('street-pickup-disc');
results.station = ['start', 'first wait', 'loaded inside', 'revisit', 'second wait'].map((label) => {
  const { done, control, here, help } = station(label);
  return { label, done, control, help, enabled: here.filter((r) => !r.disabled).length };
});
for (const { done, control, enabled } of results.station.slice(1)) assert.deepEqual([done, control, enabled], [1, true, 0]);
results.stationPrompts = [...new Set(read('street-pickup-disc/trace.json').samples.filter((r) => !r.control && r.help).map((r) => r.help))];
results.history = read('reports.json');
assert.deepEqual(results.history.observations.map((row) => row.firstReads), [
  [true, false, false], [true, false, false], [false, false, false], [true, true, false],
]);
console.log(JSON.stringify(results, null, 2));
