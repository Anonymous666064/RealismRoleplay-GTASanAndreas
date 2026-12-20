"""Isolate the longitudinal coasting and brake impulse in ProcessBikeWheel.
Supply forward speed and adhesion after time scaling. Add --slip for the
combined slip, braking and traction cases in bike-slip.json.
Usage: python bike-brake-reference.py PATH_TO_PINNED_BINARY > tests/fixtures/bike-brake.json
"""
import json
import struct
import sys
from unicorn import UC_HOOK_CODE
from unicorn.arm64_const import (UC_ARM64_REG_PC, UC_ARM64_REG_LR, UC_ARM64_REG_X0,
                                 UC_ARM64_REG_X19, UC_ARM64_REG_X24, UC_ARM64_REG_X25,
                                 UC_ARM64_REG_X27, UC_ARM64_REG_S9, UC_ARM64_REG_S10,
                                 UC_ARM64_REG_S11, UC_ARM64_REG_S12, UC_ARM64_REG_S13,
                                 UC_ARM64_REG_S8, UC_ARM64_REG_S0, UC_ARM64_REG_W8, UC_ARM64_REG_W9,
                                 UC_ARM64_REG_X3, UC_ARM64_REG_X23, UC_ARM64_REG_X29)
from bike_reference import bits, digest, machine, map_code, read, write

for start, size in [(0x477000, 4096), (0x58c000, 0x7000), (0x242000, 0x4000)]:
    map_code(start, size)
bike, handling, state = 0x20000000, 0x20001000, 0x20002000
machine.mem_map(bike, 3 * 4096)
machine.mem_map(0x100aac000, 4096)
machine.mem_map(0x1008eb000, 4096)
write(0x1008eb70c, 'f', .9)
write(bike + 0x4a8, 'Q', handling)
write(handling + 0xa4, 'f', .9)
machine.reg_write(UC_ARM64_REG_X19, bike)
machine.reg_write(UC_ARM64_REG_X24, 2)
machine.reg_write(UC_ARM64_REG_X25, 0x100aac000)
machine.reg_write(UC_ARM64_REG_X27, state)


def pad(uc, address, size, user):
    uc.reg_write(UC_ARM64_REG_X0, 1 if address == 0x100242cac else pressure)
    uc.reg_write(UC_ARM64_REG_PC, uc.reg_read(UC_ARM64_REG_LR))


for target in [0x100242cac, 0x1002459ac]:
    machine.hook_add(UC_HOOK_CODE, pad, begin=target, end=target)


def frame(speed, gas=0, brake=0, limit=.006, mass=100, bicycle=True, accelerate=0, driver=True,
          sideSpeed=0, thrust=0, skidding=False):
    global pressure
    data = locals().copy()
    if not slip:
        for key in ('sideSpeed', 'thrust', 'skidding'):
            del data[key]
    pressure = accelerate
    write(bike + 0x5a0, 'Q', int(driver))
    write(bike + 0x608, 'f', gas)
    write(bike + 0x734, 'II', 9, 10 if bicycle else 9)
    write(handling + 4, 'f', mass)
    driving = int(not brake and thrust != 0)
    write(0x100aacdc3, 'BBB', int(skidding), int(brake != 0), driving)
    # A level, straight wheel in native Z-up. Start after the grip limit
    # and the longitudinal speed have been resolved. No burst-tyre noise.
    write(bike + 0x800, 'fff', sideSpeed, speed, 0)
    write(bike + 0x810, 'fff', 1, 0, 0)
    write(bike + 0x820 + 0x1c, 'H', 0)
    machine.reg_write(UC_ARM64_REG_X3, bike + 0x800)
    machine.reg_write(UC_ARM64_REG_X23, bike + 0x810)
    machine.reg_write(UC_ARM64_REG_X29, bike + 0x820)
    machine.reg_write(UC_ARM64_REG_W8, driving)
    machine.reg_write(UC_ARM64_REG_W9, 1)
    machine.reg_write(UC_ARM64_REG_S9, bits(thrust))
    write(state, 'I', 0)
    for reg, value in [(UC_ARM64_REG_S8, 1), (UC_ARM64_REG_S10, brake),
                       (UC_ARM64_REG_S11, limit), (UC_ARM64_REG_S12, speed), (UC_ARM64_REG_S13, 0)]:
        machine.reg_write(reg, bits(value))
    machine.emu_start(0x1004779dc, 0x100477cf8, count=120)
    assert machine.reg_read(UC_ARM64_REG_PC) == 0x100477cf8
    return dict(**({'side': read(UC_ARM64_REG_S0)} if slip else {}), input=data, impulse=read(UC_ARM64_REG_S9), state=struct.unpack('<I', machine.mem_read(state, 4))[0])


slip = '--slip' in sys.argv
rows = []
if slip:
    for speed, side in [(-.1, .02), (0, -.015), (.08, .002), (.16, -.008), (.24, .08), (.24, -.08)]:
        for limit, skid in [(.006, False), (.0045, False), (.0054, True)]:
            for brake, thrust in [(0, 0), (.003, 0), (20000, 0), (0, .0012), (0, -.002)]:
                rows.append(frame(speed, gas=int(bool(thrust)), brake=brake, limit=limit,
                                  sideSpeed=side, thrust=thrust, skidding=skid))
else:
    for speed in [-.2, -.1, -.09999, -.003, 0, .004, .0051, .09999, .1, .2]:
        rows.extend([frame(speed), frame(speed, accelerate=255), frame(speed, driver=False, accelerate=255),
                     frame(speed, brake=20000, gas=1), frame(speed, brake=.001), frame(speed, brake=.007),
                     frame(speed, bicycle=False, mass=500), frame(speed, bicycle=False, mass=350)])
print('{"sha256":"' + digest + '","frames":[')
print(',\n'.join(json.dumps(row, separators=(',', ':')) for row in rows))
print(']}')
