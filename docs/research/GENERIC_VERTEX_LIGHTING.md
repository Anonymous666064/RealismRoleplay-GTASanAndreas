# Generic native vertex lighting

The generic native material now evaluates ambient, diffuse and prelight at each vertex, clamps RGB there, and interpolates the result across the triangle. Texture and material modulation follow interpolation. Previously the material used Three.js's fragment Lambert lighting and clamped after interpolating prelight. These differ on coarse meshes even when the light colors and geometry are identical.

The reference is [librw's generic vertex shader](https://github.com/aap/librw/blob/18532c2e13efbc1aa43f0b00b4459831f9414de0/src/gl/shaders/default.vert), which accumulates prelight, ambient and dynamic light, clamps the vertex color, then applies material color. This is the generic path; it does not justify adding clamping to the separate SkyGFX building shader.

The adapter uses Three.js's current light uniforms and directional, sun, point, spot, hemisphere and probe helpers. Native ambient and contact multipliers remain explicit shared uniforms. Skinning and morph transforms occur before vertex lighting. Alpha handling remains separate and retains the existing rejection/blending behavior. Material and texture coefficients remain in the fragment modulation, which commutes with interpolation for a constant material coefficient. The resulting varying uses ordinary perspective-correct interpolation.

## Validation

A GPU test renders one large triangle with a deliberately saturated first vertex. At its sampled pixel, that vertex's barycentric weight is 0.244140625. With 0.2 ambient and prelight values 1, 0, 0, the expected clamped-vertex result is about 101/255; fragment clamping would instead produce about 113/255. A second pass uses differing normals to distinguish interpolated vertex lighting (62/255) from normalized fragment lighting. The test also compiles point and spot paths and checks a nonzero contribution. All assertions read rendered pixels, not shader strings.

Existing GPU checks cover player alpha, actual packaged vegetation ambient response and its absent-normal directional suppression. The walking check exercises the skinned native character and visible procedural models. Unit and production smoke suites also pass.

## Interior characters and point lights

In the iOS executable, doorway arrival writes the destination area to `0x1007ab488`.
The entity colour setter at `0x10039db04` uses that value to apply a per-channel
ambient minimum of 0.2 in interiors, after scaling the entity's ambient colour.
The browser applies the minimum to pedestrians, vehicles and eligible script
objects.

The frame pool accepts up to 32 point lights and fades each source near its camera
limit of radius plus 15 units. When an entity is drawn, the iOS routine at
`0x100383978` takes the square of `1 - distance / radius` for in-range sources,
using the entity's origin for distance and direction. It supplies the resulting
colours to the strongest two directional slots outdoors or three indoors. The
browser supplies these directions and colours as instance-owned uniforms, with
vertex-normal shading before saturation. The square curve and slot limits were
checked in the iOS package. The reversed PC routine is useful for identifying the
functions and uses a different falloff. [PC point-light implementation](https://raw.githubusercontent.com/gta-reversed/gta-reversed/4281f82d8af83e14935ac84a69dfd1ceebb9f256/source/game_sa/PointLights.cpp)

The iOS object setup routine at `0x10025b43c` checks the entity's lighting flag.
Streamed objects set it when the first atomic uses an ordinary pipeline. The
building detector at `0x1004a71e0` checks the two building pipeline IDs, the
prelit and building geometry flags, or the presence of day and night prelight.
Weapon models also enable entity lighting. Automobiles keep their sampled
collision brightness in the ambient, directional and reflection calculations.

The San Fierro burglary kitchen has five light effects in the streamed house
model. The playtest checks that CJ and the microwave receive the blue room light
with a zero ambient timecycle row. It checks the counter's fixture lighting and
exercises pickup, exit, loading, re-entry and payout. The Greenwood WebGL test
checks the colour contribution, per-vehicle ownership, source removal and
scorched rendering. The generic WebGL test checks the pixel contribution and
removal of nearby lights.

## Directional and darkening sources

Type 1 multiplies the point intensity by
`max(0, 2 * (-0.5 - dot))`, using the direction from the entity to the source for
the dot product. The source owner bypasses this cone. The iOS vehicle routine at
`0x100485948` adds a white 20-unit cone from the vehicle's origin when a front
lamp works. A driven vehicle braking with a working rear lamp adds a 10-unit red
cone facing backward, four units behind the vehicle. Engine and lamp state gate
the directional sources. The projected road pools use their existing geometry.

`ProcessLightsForEntity` registers a zero-RGB light effect with a nonzero range
as type 2 at `0x100377328`. Each such source multiplies the normal-lighting
factor by `distance / radius`. Overlapping sources multiply their factors
together. The factor scales ambient, the primary directional light and vehicle
reflection intensity. The indoor ambient floor still applies after scaling.
Local directional lights keep their own strengths.

Native captures check the cone at the centre, at half strength and at its edge,
including the owner exception. They also check darkening from the centre to the
edge and where volumes overlap. The Greenwood test exercises the darkening
on rendered pixels and the headlight playtest checks the registered source as
the time of day and damaged lamps change.

## Contact brightness on props, motorcycles and boats

In the iOS object pre-render path at `0x1002d89fc`, ordinary objects decode the
initial packed contact light `0x48` at half strength. The captured values are
`0.2666666806` by day and `0.1333333403` by night. Physical attachments retain
their last brightness, including the constructor's value of 1 if attached
before the first draw. The hold task poses an object in the ped's hand without
assigning the physical attachment, so that object updates with the time of day.

Motorcycles keep the returned collision-light byte from each of the four
suspension lines and average them in line order. A missed contact retains its
byte. The same brightness drives headlight status under dark covered areas.
The landing geometry supplies both material and brightness from one cast per
line. Boats use the constant `0.5` at iOS `0x10045b26c` before adding the mean
world ambient to their contact and reflection multiplier.

## Train contact lighting

The iOS train path at `0x100472718` through `0x10047291c` probes building
collision from one unit above each selected node down to `-1000`. It caches a
successful packed light byte per node and uses `0x48` on a miss. The carriage
interpolates the decoded brightness between the nodes at its rail distance
plus its bounding-box length. The browser samples those nodes during train
simulation and applies the result to ambient, directional and reflection
lighting.

The cache is shared by all carriages and trains on the loaded tracks. Misses
are queried once per simulation batch and can resolve when collision streams
in. An iOS capture at a segment fraction of `0.35` measured `0.353333354`
with one node missing, `0.223333359` when it loaded at quarter night blend,
and `0.113333330` at full night with both node values cached.

## Aircraft contact lighting

The iOS helicopter and fixed-wing vtables both use the automobile collision
path at `0x10044af70`. A closer hit writes its lighting byte at
`0x10044b1dc`. A vehicle hit copies the other vehicle's same wheel slot at
`0x10044b260`. A miss retains the prior byte, initialized to `0x48`.
Retracted gear still receives line hits before suspension forces are
disabled. The vehicle pre-render path averages the four decoded bytes at
`0x10047645c`, in front-left, rear-left, front-right, rear-right order.

The browser uses those suspension lines for lighting while keeping its
existing landing colliders and flight forces. The physics queries read the
same packed light metadata as ground vehicles. Coincident lines share a
query, reducing 84 wheel slots across the 21 supported aircraft to 75
unique lines. Active rendering uses the averaged brightness for ambient,
the primary directional light and the material's reflections.

An iOS capture with the gear retracted supplied three contacts and one miss.
It measured `0.291666687` in daylight, `0.275000036` at quarter night blend
and `0.225000009` at full night. A subsequent contact inherited another
vehicle's byte at the missing wheel and gave `0.260416687` at quarter night
blend. Browser fixtures compare those values on a fixed-wing aircraft and a
helicopter.

## Seated character contact lighting

The iOS pedestrian pre-render path at `0x10032b418` copies the vehicle's
decoded contact brightness when the ped's in-vehicle bit is set and the
vehicle pointer is valid. A reference capture with vehicle brightness
`0.203` copied that value into the seated ped. The same branch preserved the
ped's previous `0.31` when the bit was clear or the vehicle pointer was null.

The browser uses the actual seat assignment to light the player and NPCs.
Door animations can use vehicle-relative coordinates while the character is
entering or leaving. Only the assignment determines whether vehicle lighting
updates. A scripted attachment to the outside of a vehicle keeps its own
lighting state. The player retains the last seated brightness during an
airborne exit and blends toward the floor brightness after landing. The
timecycle post-effect uses the same brightness as the player's model.

The occupant pass reads a shared brightness once per vehicle per frame,
then applies point lights at each character's position. It reuses the
vehicle's existing contact samples without additional physics queries.
A browser render with identical riders changed only the left rider's pixels
when its vehicle's brightness was raised to the right vehicle's value.

## Pedestrian ground-contact lighting

The iOS collision path at `0x100327cb8` writes the decoded contact directly
for NPCs. For the player it blends the previous brightness with a weight of
`0.1 × timeStep`, where one timestep unit is one fiftieth of a second.
With a previous brightness of `0.31` and packed surface light `0x2c`, the
captured player value was `0.318999976` after one daylight timestep and
`0.310333341` after half a timestep at quarter night blend. The NPC value
at the same quarter night blend was `0.316666692`. The browser tests compare
these values at float32 precision.

The browser reuses the player's ground-material query and applies the blend
on each accepted physics step. A visible, supported NPC samples its ground
with a bounded ray at most once per 30 Hz game frame. An absent support hit
preserves the previous brightness. The enclosing physics still selects foot
support with the browser's character controller. Standing on a known vehicle
uses that vehicle's decoded contact brightness.
One live Grove session recorded 720 probes for eight NPCs over 180 physics
steps, all within the 90 scheduled lighting frames and with no duplicate
actor probes within a frame.

A live browser fixture uses adjacent floor panels with packed light bytes
`0x00` and `0xff`. It compares the first player update with the native blend
and checks that a walking actor updates directly to `0.5` across the seam.

## Remaining differences

A separate object flag can refresh its packed byte from a vertical collision
query. The reference probe verified this branch and its miss handling. The
current browser mission objects use the initialized byte.

Point-light fog primitives, brightness settings, vertex precision, native
color quantization and matched retail screenshots remain incomplete.
