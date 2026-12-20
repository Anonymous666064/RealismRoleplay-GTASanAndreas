"""Measure iOS CBmx::LaunchBunnyHopCB up to the first force calculation.
Uses Unicorn 2.1.4 and a supplied reference. Includes the actual mode-6 call.
"""
import argparse
import hashlib
import json
from pathlib import Path
import struct
from unicorn import Uc, UC_ARCH_ARM64, UC_MODE_ARM
from unicorn.arm64_const import *

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--binary',required=True,type=Path)
parser.add_argument('--output',required=True,type=Path)
args=parser.parse_args()
b=args.binary.read_bytes()
sha256=hashlib.sha256(b).hexdigest()
if len(b)!=14226544 or sha256!='9bc5884cc0f671ad426b2d8143ec3db3a88c78ab756685ed4352af7a08471e78':
 raise ValueError('The binary is not the pinned iOS reference.')
if struct.unpack_from('>I',b)[0]!=0xcafebabe:raise ValueError('Not a universal Mach-O.')
n=struct.unpack_from('>I',b,4)[0]
off=next(struct.unpack_from('>I',b,8+i*20+8)[0] for i in range(n) if struct.unpack_from('>I',b,8+i*20)[0]==0x100000c)
if struct.unpack_from('<I',b,off)[0]!=0xfeedfacf:raise ValueError('No arm64 Mach-O slice.')
at=off+32
segments=[]
for _ in range(struct.unpack_from('<I',b,off+16)[0]):
 cmd,size=struct.unpack_from('<II',b,at)
 if cmd==0x19:
  vm,vmsz,fo,fsz=struct.unpack_from('<QQQQ',b,at+24)
  segments.append((vm,fo,fsz))
 at+=size
def data(addr,n):
 vm,fo,fsz=next(s for s in segments if s[0]<=addr<s[0]+s[2])
 return b[off+fo+addr-vm:off+fo+addr-vm+n]

uc=Uc(UC_ARCH_ARM64,UC_MODE_ARM)
for page in [0x10045a000,0x100266000,0x10058c000,0x10058f000,0x100590000]:
 uc.mem_map(page,0x1000);uc.mem_write(page,data(page,0x1000))
bike=0x20000000
uc.mem_map(bike,0x10000)
uc.mem_map(0x1007bd000,0x2000)
uc.mem_map(0x10071d000,0x1000)

def sample(charge,fat,skill,player=True,huge=False):
 uc.mem_write(bike+0x5a,bytes([0 if player else 8]))
 uc.mem_write(bike+0xa18,struct.pack('<f',charge))
 uc.mem_write(bike+0x920,struct.pack('<ffff',0,.25,4,0))
 uc.mem_write(0x1007bd9e4+21*4,struct.pack('<f',fat))
 uc.mem_write(0x1007bdb2c+(230-120)*4,struct.pack('<i',skill))
 uc.mem_write(0x10071d788+0x39,bytes([int(huge)]))
 uc.reg_write(UC_ARM64_REG_SP,bike+0xe000)
 uc.reg_write(UC_ARM64_REG_X1,bike)
 uc.emu_start(0x10045a2e0,0x10045a378,count=200)
 if uc.reg_read(UC_ARM64_REG_PC)!=0x10045a378:raise RuntimeError('No launch')
 power=struct.unpack('<f',struct.pack('<I',uc.reg_read(UC_ARM64_REG_S8)))[0]
 return dict(charge=charge,fat=fat,cyclingSkill=skill,player=player,huge=huge,power=power)

rows=[sample(*case) for case in [
 (0,200,0),(12.5,200,0),(25,200,0),(25,0,0),(25,1000,0),(25,200,1000),
 (25,1000,1000),(25,0,1000),(30,450,321),(19.16667,788.8036,130),
 (12.5,1000,500,False),(25,0,1000,False,True),(19.16667,788.8036,130,True,True),
]]
args.output.write_text(json.dumps(dict(sha256=sha256,samples=rows),indent=2)+'\n')
