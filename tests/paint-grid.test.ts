import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { carPaintGrid, carPaintRgb, readCarColors } from '../src/assets/carColors';

test('all 64 shop indices match the mobile grid routine on the shipped palette',()=>{
 const {palette}=readCarColors(readFileSync('public/play/world/files/vehicles/carcols.dat','latin1'));
 const grid=carPaintGrid(palette);
 expect(grid).toHaveLength(64);
 // SHA-256 of the menu's first 64 bytes after running 0x1002b5104.
 expect(createHash('sha256').update(Uint8Array.from(grid)).digest('hex')).toBe('160bb382fcc3daff9af3bebd6f1076bdeab1c6cfda86cb1771042f69b9ecc89a');
 expect(carPaintRgb(palette,grid[63])).toEqual([0,0,0]);
 expect(carPaintRgb(palette,128)).toBeUndefined();
 expect(carPaintRgb(palette,-1)).toBeUndefined();
});

test('shades 14 units apart merge, 15 apart stay, and a depleted palette uses slot 127',()=>{
 const {palette}=readCarColors('col\n0,0,0\n14,14,14\n15,0,0\n29,0,0\n30,0,0\nend');
 expect(carPaintGrid(palette)).toEqual([0,2,4,...Array(61).fill(127)]);
});
