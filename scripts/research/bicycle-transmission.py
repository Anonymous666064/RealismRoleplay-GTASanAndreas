"""Capture the bike gearbox with the game's prepared bicycle handling records.

Run from the repository root with the pinned mobile executable as argument.
The caller supplies the same null inertia pointers as CBike at 0x100452864.
"""
import json
import subprocess

from unicorn.arm64_const import (UC_ARM64_REG_X0, UC_ARM64_REG_SP, UC_ARM64_REG_LR,
                                 UC_ARM64_REG_PC, UC_ARM64_REG_S0)
from bike_reference import machine, map_code, read, write

# Share the handling parser and gear thresholds. Only the mobile function
# computes the expected drive increment and the resulting gear.
records = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', """
import {readFileSync} from 'node:fs';
import {withSources} from './scripts/port/ts.mjs';
await withSources(async load=>{
 const {readHandling}=await load('/src/assets/handling.ts');
 const {prepareHandling}=await load('/src/simulation/nativeHandling.ts');
 const {records}=readHandling(readFileSync('public/play/world/files/vehicles/handling.cfg','utf8'));
 console.log(JSON.stringify(records.flatMap((row,id)=>
  ['BMX','CHOPPERB','MTB'].includes(row.name)?[prepareHandling(row,id)]:[])));
});
"""]))

for page in [0x475000, 0x590000, 0x654000]:
    map_code(page, 4096)
box = 0x20000000
for page in [0x100aac000, 0x1007c4000, box]:
    machine.mem_map(page, 4096)
gas, gear, delay, speed = (box + offset for offset in [0x100, 0x110, 0x120, 0x130])
for i, value in enumerate([box, gas, gear, delay, speed, 0, 0, 1]):
    machine.reg_write(UC_ARM64_REG_X0 + i, value)
machine.reg_write(UC_ARM64_REG_SP, box + 0xf00)
end = 0x10047597c
machine.reg_write(UC_ARM64_REG_LR, end)

# Starting gear, forward velocity, pedal pressure, native time step.
cases = [
    (1, 0, 1, 50/60), (1, 0, 6/255, 50/60), (1, .15, .5, 50/60),
    (1, .28, 1, 1), (1, .395, 1, 50/60), (4, 0, 1, 1),
    (1, -.023, -1, 50/60), (0, .01, 1, 50/30), (3, .52, 1, .5),
]
for record in records:
    values = record['values']
    for i, row in enumerate(record['gears']):
        write(box + 12*i, 'fff', row['maxVelocity'], row['changeUpVelocity'], row['changeDownVelocity'])
    write(box + 0x4a, 'B', values['gears'])
    write(box + 0x4c, 'Ifffff', values['handlingFlags'], values['engineAcceleration'], values['engineInertia'],
          values['maxVelocity'], record['maxFlatVelocity'], record['maxReverseVelocity'])
    for previous, velocity, throttle, dt in cases:
        write(gear, 'B', previous)
        write(gas, 'f', throttle)
        write(speed, 'f', velocity)
        write(0x1007c44a0, 'f', dt)
        machine.emu_start(0x100475608, end, count=1200)
        assert machine.reg_read(UC_ARM64_REG_PC) == end
        print(record['name'], previous, velocity, throttle, dt, '->',
              machine.mem_read(gear, 1)[0], read(UC_ARM64_REG_S0))
