// Sample the game clock rather than wall time. A scripted skip can clear
// before the next sample, so check duration as well as the skip flag.
const opening = [
  ['PROLOG1', 6, 706, 20000],
  ['PROLOG3', 11, 708, 77000],
  ['INTRO1A', 5, 703, 96000],
  ['INTRO1B', 6, 704, 76000],
];

export function storyWatch() {
  const seen = [];
  function record(row) {
    if (row.faults.length || row.abandoned.length || row.skipped.length || row.sceneSkipped)
      throw Error('Story interrupted at ' + row.ms + ' ms');
    if (row.loadProblem) throw Error('Story load failed: ' + row.loadProblem);
    if (!row.scene) return;
    let sample = seen.at(-1);
    if (!sample || sample.name !== row.scene) {
      sample = { name: row.scene, time: 0, audio: false };
      seen.push(sample);
    }
    if (row.sceneTime < sample.time) throw Error('Repeated scene ' + row.scene);
    sample.time = row.sceneTime;
    const expected = opening[seen.length - 1];
    if (expected?.[0] !== row.scene) throw Error('Unexpected opening scene ' + row.scene);
    if (row.sceneTime > 1000 && row.cast !== expected[1]) throw Error('Incomplete cast for ' + row.scene);
    if (row.audio && row.track === expected[2]) sample.audio = true;
  }
  function verify(count) {
    if (seen.length !== count) throw Error('Incomplete opening ' + JSON.stringify(seen));
    for (const [i, sample] of seen.entries()) {
      if (!sample.audio || sample.time < opening[i][3])
        throw Error('Incomplete playback ' + JSON.stringify(sample));
    }
    console.log('Story playback', seen);
  }
  return { record, verify };
}
