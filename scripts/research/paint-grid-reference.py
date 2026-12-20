"""Run the mobile paint grid routine with the workspace palette and two boundary cases."""
from pathlib import Path
import sys,hashlib,struct,re
from unicorn import Uc,UC_ARCH_ARM64,UC_MODE_ARM
from unicorn.arm64_const import *
f=Path(sys.argv[1]).read_bytes()
if hashlib.sha256(f).hexdigest()!='9bc5884cc0f671ad426b2d8143ec3db3a88c78ab756685ed4352af7a08471e78':
 raise ValueError('Not the pinned iOS reference')
off=next(struct.unpack_from('>I',f,8+i*20+8)[0] for i in range(struct.unpack_from('>I',f,4)[0]) if struct.unpack_from('>I',f,8+i*20)[0]==0x0100000c)
def mem(addr,n):
 return f[off+addr-0x100000000:off+addr+n-0x100000000]
u=Uc(UC_ARCH_ARM64,UC_MODE_ARM)
for page in [0x1002b5000,0x100375000,0x1005ac000]:
 u.mem_map(page,4096);u.mem_write(page,mem(page,4096))
for page in [0x10080f000,0x100847000,0x20000000,0x20001000]:
 u.mem_map(page,4096)
u.mem_write(0x1005ac870,struct.pack('<Q',0x20001000))
u.mem_write(0x10080ff68,struct.pack('<Q',0x20001200))
rows=[]
for line in Path('public/play/world/files/vehicles/carcols.dat').read_text('latin-1').splitlines():
 t=line.split('#')[0].replace(',',' ').strip()
 if not t or t=='col':continue
 if t=='end':break
 rgb=[0,0,0]
 for i in range(3):
  m=re.match(r'^\s*([+-]?\d+)',t)
  if not m:break
  rgb[i]=int(m.group(1))&255
  t=t[m.end():]
 rows.append(rgb)
assert len(rows)==127
for name,colors in [('stock',rows),('threshold',[[0,0,0],[14,14,14],[15,0,0],[29,0,0],[30,0,0]]),('solid',[[50,50,50]]*128)]:
 data=b''.join(bytes([*r,255]) for r in colors)
 u.mem_write(0x100847ca0,data.ljust(512,b'\0'))
 u.reg_write(UC_ARM64_REG_SP,0x20000f00);u.reg_write(UC_ARM64_REG_LR,0x20000000)
 u.reg_write(UC_ARM64_REG_X0,0);u.emu_start(0x1002b5104,0x20000000,count=15000000)
 assert u.reg_read(UC_ARM64_REG_PC)==0x20000000
 ids=u.mem_read(0x20001200,64)
 print(name,hashlib.sha256(ids).hexdigest())
