"""Exercise CBike::ProcessControl's bank calculation with supplied contact frames.
The right axis is already normalized. The reference calls powf/asinf via imports.
Usage: python bike-lean-reference.py PATH_TO_PINNED_BINARY > tests/fixtures/bike-lean.json
"""
import json
import math
import struct
from unicorn import UC_HOOK_CODE
from bike_reference import bits, digest, machine, map_code, read, write
from unicorn.arm64_const import (UC_ARM64_REG_X0, UC_ARM64_REG_X19, UC_ARM64_REG_SP, UC_ARM64_REG_PC,
                                 UC_ARM64_REG_LR, UC_ARM64_REG_S0, UC_ARM64_REG_S1, UC_ARM64_REG_S9)

for start, size in [(0x453000, 4096), (0x58c000, 0xa000), (0x4ec000, 8192)]:
    map_code(start, size)
machine.mem_map(0x1007c4000, 4096)
bike, handling, stack = 0x20000000, 0x20001000, 0x20002000
machine.mem_map(bike, 3 * 4096)


def imported(uc, address, size, user):
    x = read(UC_ARM64_REG_S0)
    value = math.pow(x, read(UC_ARM64_REG_S1)) if address == 0x1004ed5e0 else math.asin(x)
    uc.reg_write(UC_ARM64_REG_S0, bits(value))
    uc.reg_write(UC_ARM64_REG_PC, uc.reg_read(UC_ARM64_REG_LR))


for target in [0x1004ed5e0, 0x1004eccbc]:
    machine.hook_add(UC_HOOK_CODE, imported, begin=target, end=target)


def frame(previous=0, before=(0, .3, 0), after=(0, .3, 0), right=(1, 0, 0), steer=0,
          maximum=48, decay=.92, step=50/60, still=0, burst=False, mode='ground'):
    inp = locals().copy()
    write(bike + 0x828, 'Q', handling)
    write(handling + 0x14, 'fff', math.sin(math.radians(maximum)), 0, decay)
    write(bike + 0x4a8, 'Q', handling)
    write(handling + 0xa0, 'f', 35)
    write(bike + 0x600, 'f', -steer * math.radians(35))
    write(bike + 0x83c, 'f', previous)
    write(bike + 0x84c, 'B', int(burst))
    write(bike + 0xa08, 'B', 0 if mode == 'air' else 4)
    write(bike + 0x810, 'fff', *right)
    write(stack + 0x20, 'fff', *before)
    write(bike + 0x68, 'fff', *after)
    write(0x1007c44a0, 'f', step)
    machine.reg_write(UC_ARM64_REG_X19, bike)
    machine.reg_write(UC_ARM64_REG_SP, stack)
    # Compute the association 195 contribution directly from the returned association.
    ptr = handling + 0x200
    write(ptr + 0x30, 'f', still)
    machine.reg_write(UC_ARM64_REG_X0, ptr)
    machine.emu_start(0x100453754, 0x100453764, count=8)
    assert machine.reg_read(UC_ARM64_REG_PC) == 0x100453764
    assert abs(read(UC_ARM64_REG_S9) - still * math.pi / 18) < 1e-6
    machine.emu_start(0x1004537c8 if mode == 'empty' else 0x100453824, 0x1004539f0, count=120)
    assert machine.reg_read(UC_ARM64_REG_PC) == 0x1004539f0
    lean, saved = struct.unpack('<ff', machine.mem_read(bike + 0x838, 8))
    assert lean == saved
    return dict(input=inp, lean=lean)


rows = [frame(steer=1), frame(previous=.5, mode='empty'), frame(still=1),
        frame(previous=-.3, still=.4, step=1.5), frame(after=(.004, .29, 0), step=.005),
        frame(before=(.1, .1, 0), after=(.102, .099, .003), right=(.6, 0, .8)),
        frame(before=(.1, .1, 0), after=(.1, .102, 0), right=(0, 1, 0))]
for sign in [-1, 1]:
    for step in [.5, 50/60, 1, 2]:
        for burst in [False, True]:
            rows.append(frame(after=(sign * .04, .3, 0), step=step, burst=burst))
            rows.append(frame(previous=sign * -.7, after=(sign * .001, .3, 0), step=step,
                              burst=burst, maximum=40, decay=.945))
            rows.append(frame(steer=sign, mode='air', step=step, burst=burst))
print('{"sha256":"' + digest + '","frames":[')
print(',\n'.join(json.dumps(row, separators=(',', ':')) for row in rows))
print(']}')
