"""Explore additional animation, input and exhaustion boundaries using the existing pinned emulators."""
import json
from pathlib import Path
from random import Random
import runpy
import sys

binary, output = map(Path, sys.argv[1:])
output.mkdir(exist_ok=True, parents=True)


def controller(name):
    script = Path(__file__).with_name('emulate-' + name + '.py')
    sys.argv = [str(script), '--binary', str(binary), '--output', str(output / (name + '.json'))]
    return runpy.run_path(str(script))['run']


sprint = controller('player-sprint')
pedal = controller('bmx-pedal-control')
rng = Random(355)
pick = rng.choice


def flag():
    return bool(rng.getrandbits(1))


energy = [-150, -149.999, -149, -1, 0, .01, 1, 449.99, 450]
speed = [0, .01, 1, 4, 4.99, 5, 5.001, 5.5, 6, 6.0001, 8, 10]
steps = [0.5, 50/60, 1, 50/30, 2, 3]
buttons = [(False, False), (False, True), (True, False), (True, True)]
with (output / 'boundaries.jsonl').open('w') as stream:
    for n in range(6000):
        held, pressed = pick(buttons)
        values = (pick(energy), pick(speed))
        step = pick(steps)
        x, y = pick([(0, 0), (0, 128), (1, 0), (42, 17), (127, 127)])
        ground = sprint(n % 4, *values, step, held, pressed, x, y, flag(), flag(), flag(), flag())
        bike = pedal(*values, pick([0, 1, 64, 127, 128, 254, 255]), held, pressed,
                     pick([0, .000099, -.0001, .01, -.35]), pick([-1, 0, .1, 1]),
                     pick([0, .2, 1]), pick([None, 0, .5, .5001, 1]), flag(), False,
                     pick([0, .1, .4, 4.9, 5.0001, 8]), step, flag(), flag(), flag())
        ground.pop('external')
        bike.pop('cycling')
        stream.write(json.dumps([ground, bike]) + '\n')

# A single controller tick after the separate gas/brake calculation.
# The handbrake flag itself is outside this calculation.
with (output / 'directed.jsonl').open('w') as stream:
    for name, energy_in, pressure, held, steer, gas in [
        ('both', 450, 255, True, 0, 0),
        ('forward', 450, 255, True, 0, 1),
        ('tired', -150, 255, True, 0, 1),
        ('turn', 450, 255, True, .01, 1),
        ('shift', 450, 0, True, 0, 0),
        ('reverse', 450, 0, False, 0, -1),
    ]:
        case = pedal(energy_in, 0, pressure, held, held, steer, gas,
                     acceleratePressed=pressure > 0, ts=50 / 60)
        case.pop('cycling')
        stream.write(json.dumps([None, case, name]) + '\n')
