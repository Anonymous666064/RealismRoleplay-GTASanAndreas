"""Replay positive food stat increments using the existing verified ARM64 reader."""
import json
from pathlib import Path
import runpy
import struct
import sys

from unicorn import Uc, UC_ARCH_ARM64, UC_MODE_ARM, UC_HOOK_CODE
from unicorn.arm64_const import (
    UC_ARM64_REG_W0, UC_ARM64_REG_W1, UC_ARM64_REG_S0,
    UC_ARM64_REG_SP, UC_ARM64_REG_LR, UC_ARM64_REG_PC,
)

binary, output = map(Path, sys.argv[1:])
output.mkdir(exist_ok=True, parents=True)
reader = Path(__file__).with_name('emulate-body-exercise.py')
sys.argv = [str(reader), '--binary', str(binary), '--output', str(output / 'body.json')]
source = runpy.run_path(str(reader))
uc = Uc(UC_ARCH_ARM64, UC_MODE_ARM)
for page in [0x100260000, 0x1002b0000, 0x10058c000, 0x100593000, 0x10064a000]:
    uc.mem_map(page, 0x1000)
    uc.mem_write(page, source['data'](page, 0x1000))
uc.mem_map(0x1007bd000, 0x2000)
uc.mem_map(0x1007c4000, 0x1000)
uc.mem_map(0x20000000, 0x10000)
uc.mem_write(0x1007bdea8, struct.pack('<59f', *source['values']))
info, ped, stats, counter = 0x1007c4640, 0x20000000, 0x1007bd9e4, 0x1007bea38
uc.mem_write(info, struct.pack('<Q', ped))
uc.mem_write(info + 0x18b, bytes([100]))
uc.mem_write(0x10064a04c, bytes([1]))
messages = []


def feedback(cpu, address, size, user_data):
    if address == 0x1002b0620:
        messages.append(cpu.reg_read(UC_ARM64_REG_W1))
    elif address != 0x100260300:
        return
    cpu.reg_write(UC_ARM64_REG_PC, cpu.reg_read(UC_ARM64_REG_LR))


uc.hook_add(UC_HOOK_CODE, feedback)


def read(fmt, address):
    return struct.unpack('<' + fmt, uc.mem_read(address, struct.calcsize('<' + fmt)))[0]


def trial(health, stat, amount, count=1, renew=False, hours=47, credit=0):
    case = dict(health=health, stat=stat, amount=amount, count=count, renew=renew, hours=hours, credit=credit)
    messages.clear()
    uc.mem_write(stats + 21 * 4, struct.pack('<4f', 200, 100, 50, 569))
    uc.mem_write(info + 0x180, struct.pack('<H', hours))
    uc.mem_write(counter, struct.pack('<I', credit))
    ticks = []
    for i in range(1, count + 1):
        if i == 1 or renew:
            uc.mem_write(ped + 0x6ac, struct.pack('<f', health))
        uc.reg_write(UC_ARM64_REG_W0, stat)
        uc.reg_write(UC_ARM64_REG_S0, struct.unpack('<I', struct.pack('<f', amount))[0])
        uc.reg_write(UC_ARM64_REG_SP, 0x2000e000)
        uc.reg_write(UC_ARM64_REG_LR, 0x2000f000)
        uc.emu_start(0x100260964, 0x2000f000, count=3000)
        if uc.reg_read(UC_ARM64_REG_PC) != 0x2000f000:
            raise RuntimeError('Increment did not return')
        if i in (1, 2, 3, 24, 25, 26, 49, 50, 51, count):
            ticks.append(dict(step=i, health=read('f', ped + 0x6ac), hours=read('H', info + 0x180),
                              fat=read('f', stats + 21 * 4), healthStat=read('f', stats + 24 * 4),
                              credit=read('I', counter), messages=messages.copy()))
    return {'input': case, 'ticks': ticks}


profiles = {
    'chicken': trial(50, 245, 20),
    'high': trial(50, 245, 70),
    'direct': trial(100, 245, 20, 51),
    'regular': trial(50, 245, 40, 26),
    'healthy': trial(50, 335, 40, 26),
    'threshold': trial(50, 245, 40, 26, True),
    'balanced': trial(50, 335, 40, 26, True),
    'fractional': trial(60.75, 245, 40, 26, True),
    'equal': trial(50, 245, 50, credit=950),
    'above': trial(50, 245, 50, credit=951),
    'excess': trial(80, 245, 70, credit=980),
    'partial': trial(20, 245, 20, hours=28),
    'odd': trial(20, 335, 15, hours=28),
    'almost': trial(99.75, 245, 20),
    'subpoint': trial(51.25, 335, 14.75, hours=29),
    'fullHealthy': trial(100, 335, 40),
    'multiple': trial(50, 245, 40, 53, True),
    'overMax': trial(111.75, 245, 20),
    'large': trial(0, 245, 120),
    'empty': trial(25, 245, 0),
}
assert profiles['above']['ticks'][0]['messages'] == [24]
assert profiles['equal']['ticks'][0]['credit'] == 1000
assert profiles['excess']['ticks'][0]['credit'] == 1000
result = dict(sha256=source['sha256'], entry='0x100260964', limit=source['values'][58],
              increase=source['values'][11], profiles=profiles)
(output / 'food.json').write_text(json.dumps(result, indent=2) + '\n')
