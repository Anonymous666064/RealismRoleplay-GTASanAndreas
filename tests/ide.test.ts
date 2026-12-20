import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { readIdeAssociations, mergeIdeAssociations } from '../src/assets/ide';
test('IDE associations preserve source IDs and names across supported sections and ignore unrelated records', () => {
  const records = readIdeAssociations('\uFEFF# diagnostic\r\nobjs\r\n100, Building, Shared, 200, 0 # comment\r\nend\r\n2dfx\ninvalid association data\nend\nhier\n101 tree foliage\nend');
  expect(records).toEqual([{ id: 100, model: 'Building', dictionary: 'Shared', section: 'objs', drawDistance: 200, flags: 0 }, { id: 101, model: 'tree', dictionary: 'foliage', section: 'hier' }]);
  expect(mergeIdeAssociations(records).get('building')?.dictionary).toBe('Shared');
});
test('IDE conflicts reject ambiguous dictionary selection but allow repeated equivalent associations', () => {
  const a = readIdeAssociations('objs\n1 House Shared 100 0\nend');
  expect(mergeIdeAssociations([...a, ...readIdeAssociations('tobj\n2 house SHARED 100 0 6 18\nend')]).size).toBe(1);
  expect(() => mergeIdeAssociations([...a, ...readIdeAssociations('objs\n2 house Different 100 0\nend')])).toThrow('Conflicting IDE');
});
test('IDE association reader rejects malformed identifiers, names and excessive input', () => {
  for (const row of ['-1 house txd', '1e2 house txd', '65536 house txd', '1 ../house txd', '1 house']) expect(() => readIdeAssociations(`objs\n${row}\nend`)).toThrow();
  expect(() => readIdeAssociations(' '.repeat(4 * 1024 * 1024 + 1))).toThrow('limit');
});

test('texture-parent definitions form child-first chains and reject cycles or conflicts', async () => {
  const { readIdeParents, mergeIdeParents, textureDictionaryChain } = await import('../src/assets/ide');
  const links = readIdeParents('objs\n1 model child 100 0\nend\ntxdp\nChild, Parent # comment\nparent Root\nend');
  expect(textureDictionaryChain('CHILD', mergeIdeParents(links))).toEqual(['child', 'parent', 'root']);
  expect(() => mergeIdeParents([...links, ['root', 'child']])).toThrow('Cyclic');
  expect(() => mergeIdeParents([...links, ['child', 'other']])).toThrow('Conflicting');
  expect(() => readIdeParents('txdp\nchild ../parent\nend')).toThrow('Invalid');
  expect(() => textureDictionaryChain('0', new Map(Array.from({ length: 32 }, (_, i) => [String(i), String(i + 1)])))).toThrow('32 dictionaries');
});


test('object visibility reads modern and legacy layouts using the first draw distance', () => {
  const records=readIdeAssociations('objs\n1 a txd 250 256\n2 b txd 2 100 300 -1\nend\ntobj\n3 c txd 1 150 4 20 6\nend');
  expect(records[0]).toMatchObject({drawDistance:250,flags:256});
  expect(records[1]).toMatchObject({drawDistance:100,flags:4294967295});
  expect(records[2]).toMatchObject({drawDistance:150,flags:4,timeOn:20,timeOff:6});
  for(const row of ['1 a txd NaN 0','1 a txd 1 -2 0','1 a txd 200 4294967296','1 a txd 2 100 0']) expect(()=>readIdeAssociations(`objs\n${row}\nend`)).toThrow();
  expect(()=>readIdeAssociations('tobj\n1 a txd 100 0 25 0\nend')).toThrow('hours');
});

test('five-field legacy type-one records retain flags from the native initial scan', () => {
  const records=readIdeAssociations('objs\n1489 DYN_SALE_POST BREAK_STREET2 1 0\n1490 sample dict 1 32\nend');
  expect(records.map(r=>[r.drawDistance,r.flags])).toEqual([[0,0],[32,32]]);
  expect(()=>readIdeAssociations('objs\n1 sample dict 2 0\nend')).toThrow('visibility');
});

test('weapon and animated-object IDE records keep the named animation block', () => {
 const weapons=readIdeAssociations(readFileSync('public/play/world/files/data/default.ide','utf8'));
 expect(weapons.find(record=>record.id===346)).toMatchObject({model:'colt45',section:'weap',animationBlock:'colt45'});
 expect(weapons.find(record=>record.id===325)?.animationBlock).toBeUndefined();
 const [animated]=readIdeAssociations('anim\n16778 des_ufosign des_ufoinn CountN2 150 0\nend');
 expect(animated.animationBlock).toBe('countn2');
 expect(()=>readIdeAssociations('weap\n346 colt45 colt45 ../ped 1 30 0\nend')).toThrow('animation block');
});

test('interior IDE effects attach to their model and preserve the authored room layout', () => {
 const records=readIdeAssociations(readFileSync('public/play/world/files/ide/interior/gen_intb.ide','utf8'));
 const rooms=records.find(record=>record.id===14756)?.interiorRooms;
 expect(rooms?.map(room=>[room.groupId,room.type])).toEqual([[-1,2],[-1,4]]);
 expect(rooms?.[0]).toMatchObject({position:[Math.fround(-1.8988),Math.fround(-5.81881),Math.fround(-0.0196533)],
  width:9,depth:7,height:4,rotation:-180,door:6,seed:0,status:25,
  doorRanges:[[4,7],[-1,-1],[-1,-1]],windowRanges:[[-1,-1],[4,8],[-1,-1]],
  exclusions:[[-1,-1,-1,-1],[-1,-1,-1,-1],[-1,-1,-1,-1]]});
 expect(records.find(record=>record.id===14757)?.interiorRooms).toBeUndefined();
});
