"""Shared ARM64 setup for the local CBike and CVehicle frame probes."""
import hashlib
import struct
import sys
from pathlib import Path
from unicorn import Uc, UC_ARCH_ARM64, UC_MODE_ARM

binary = Path(sys.argv[1]).read_bytes()
digest = hashlib.sha256(binary).hexdigest()
if digest != '9bc5884cc0f671ad426b2d8143ec3db3a88c78ab756685ed4352af7a08471e78':
    raise ValueError('Expected the pinned mobile executable')
off = next(struct.unpack_from('>I', binary, 16 + 20 * i)[0]
           for i in range(struct.unpack_from('>I', binary, 4)[0])
           if struct.unpack_from('>I', binary, 8 + 20 * i)[0] == 0x100000c)
machine = Uc(UC_ARCH_ARM64, UC_MODE_ARM)


def map_code(start, size):
    machine.mem_map(0x100000000 + start, size)
    machine.mem_write(0x100000000 + start, binary[off + start:off + start + size])


def bits(x):
    return struct.unpack('<I', struct.pack('<f', x))[0]


def read(reg):
    return struct.unpack('<f', struct.pack('<I', machine.reg_read(reg)))[0]


def write(address, fmt, *values):
    machine.mem_write(address, struct.pack('<' + fmt, *values))
