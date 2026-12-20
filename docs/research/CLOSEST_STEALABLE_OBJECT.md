# Burglary loot query

`GET_CLOSEST_STEALABLE_OBJECT` (0866) queries live script-managed objects, adopted objects, and uprooted map props. BURGJB
(mission 125) calls it at SCM 2946925 and 2948495 with the point in locals 63–65, radius 5 and
result in local 49. It returns a stable object handle or -1.

## Native evidence

The pinned, hash-verified iOS executable is identified in [AIRCRAFT_WEAPONS.md](AIRCRAFT_WEAPONS.md#source-observations).
Handler `0x1001fd6dc` calls CWorld::FindObjectsInRange (`0x10027332c`, reversed PC `0x564A20`)
with b2D true, a 16-entry buffer, objects enabled and buildings/vehicles/peds/dummies disabled.
It then checks entity type 4 and object flag byte +0x1a5 bit 5 (bIsLiftable).

The iOS range scan admits origins strictly inside the squared horizontal radius (`fcmp`/`b.pl`,
for example at `0x1002734e4`; the corresponding object-list branch repeats this test). All objects
consume buffer entries, including non-liftable ones. The handler then chooses the nearest liftable
origin by float32 3D distance, starting with twice the radius, replacing only on a strict decrease
(`0x1001fd748`–`0x1001fd7b8`). Equal distances preserve the first candidate. Vertical distance can
therefore exceed the supplied radius, provided the planar search admits the object and its 3D
distance is less than twice the radius. No held, visibility, collision, damage or mission-ownership
filter is added. The empty-result path at `0x1001fec70` writes -1.

The object branch at `0x100273660` walks X within Y over 50-unit sectors and indexes the
object list with each sector coordinate modulo 16. It stamps the object's scan code before
the planar-distance test, so an object registered in several lists appears once. World list
nodes insert at the head. An ARM64 execution of the native range scan with prepared list
nodes returned `[3, 2, 1]` with object 3 in the left sector and objects 1 and 2 in the same
right sector. When 16 objects spanned the two sectors, they filled the buffer before the
object registered only in the right sector. With 15 spanning objects, the right-sector object
made the final slot. Objects 800 world units apart in the same repeated list arrived newest first.

The player input uses a second search at `0x100255bb8`. It scans a strict 1.5-unit sphere
centered 0.75 units ahead of the ped, walking the same repeated lists and keeping the last
match. In the prepared same-sector fixture, the older eligible object won even though
the newer one was nearer. The 1000-unit secondary threshold at `0x100255de0` admits every
candidate within that sphere.

## Coverage and checks

The browser derives each candidate's place in the sector scan from its current collision sphere
and retains up to 16 entries before testing the liftable flag. Settled map props stay eligible across
a retained window swap, and an adopted map placement counts once. Inside each list, the browser
uses script object creation order and places uprooted map objects before script creation. It uses the
object's live origin while COL streams. Native collision processing can reinsert moving objects at
the list head. Map dummies promoted by population still lack browser CObject records until they
are uprooted or adopted.

Unit checks cover heights, boundaries, repeated sectors, the buffer, tie order, and adopted
map objects. The browser executes both BURGJB instructions against live records and checks
ties, movement, flag changes, and deletion.

## Burglary interior activation

BURGJB's indoor query at SCM offset 2946444 now reaches the streamed
procedural interior groups. In iOS, handler `0x1001fddac` calls `0x1002c6afc`,
which compares the requested type with the signed byte at offset `0x1a` of
each active interior group.

The room definitions for model 14756 are type-5 `2dfx` rows in
`gen_intb.ide`. The packaged IDE matches the iOS text after normalizing line
endings. The reference DFF for that model has five light effects. Its indoor
definitions come from the separate IDE loader, whose type-5 scan is at
`0x1002ed9fc`. The published IDEs contain 97 such rows for 30 model IDs. Each
row has 38 fields. After model ID, position and effect type, the loader reads
room type, dimensions, rotation, door, seed, group ID and status. It takes
door ranges in left, top, right order and reads the window ranges in the same
order. The final twelve values describe three exclusion rectangles. The group
setup at `0x1002c3860` treats any group containing a lounge, room type 2, as a house
(group type 0). Model 14756's group ID is −1 and includes a lounge and a kitchen.

The scene loader now retains these rows with each model definition. The
browser checks the camera and player against the loaded building's transformed
collision bounds, as the iOS visibility check does at `0x1002c6fcc`. When more
than eight rooms are visible, the selector prioritizes nearby groups and
admits them whole. The browser uses streamed model order for discovery, and
the native scan uses the world sector lists.

## Room setup

The active scene now instantiates the room grid before furnishing. The iOS initializer
at `0x1002bdff0` reserves 900 bytes and indexes tile `(x, y)` as `30*x+y`. Doors mark
status 8, windows mark status 9, and the three exclusion rectangles mark status 11.
Each pass fills eligible empty tiles. The half-open edge ranges mark `x=0`, `y=depth−1`,
and `x=width−1` for the left, top, and right walls in IDE order. Rectangles extending
beyond the room are omitted whole.

The lounge, bedroom, and kitchen routines start with a two-tile-wide reservation at
the main doorway, stored as status 7. The lounge reserves an extra tile on each side
with status 2. The bedroom reserves a second row behind the entrance. The kitchen marks
the available tiles along its inner perimeter with status 3. The routine entries are
`0x1002c4ef8`, `0x1002c1894`, and `0x1002c440c`. Each uses its corresponding furniture
group, whose name and ID are read at `0x1002f3ad8`. An ARM64 run of the pinned executable
with synthetic overlapping doors, windows, and exclusion rectangles supplied the grid
fixtures before the first furniture placement. The browser keeps only the live room
dimensions, retains each grid while its group is active, and releases it on exit.

Furniture coordinates use the room's lower corner as their origin. The iOS spawn routine
at `0x1002c081c` subtracts half the width, depth, and height from local coordinates before
applying the room transform, then accounts for the model's collision base. The streamed
room state exposes the shared coordinate transform.

## Furniture selection and floor placement

The catalog reader accepts the tagged group, subgroup, and item records. The pinned source
has 218 item rows across six groups and 51 subgroups. The published archives contain all 211
distinct models, including the 15 marked as stealable. Variant selection follows the list at
`0x1002bd268`: newest matching variant first, or a uniform roll over items within their
inclusive wealth range. Wealth 255 allows every item. The iOS loader at `0x1002f40fc` derives
actual dimensions from the model's collision bounds, even when the subgroup's declared tile
dimensions differ. It uses the maximum coordinate plus half a tile for fixed furniture and
the full span for liftable furniture. A fractional remainder of at least 0.02 reserves the
next tile. An ARM64 capture verified the dimensions, duplicate variants, random endpoints,
and wealth boundaries using synthetic records.

Floor placement at `0x1002bfb70` checks the measured rectangle after rotating it by quarter
turns. Empty tiles and permitted window tiles qualify. A normal item leaves status 5 or
status 10 at an occupied window, and a tall item leaves status 6. Small random rotations
use the centre of the footprint as the pivot. The browser commits these tiles after the
world accepts the object. An ARM64 run checked all four rotations, window and perimeter
conflicts, tall items, and jitter.

A retained interior keeps its layout and occupied tiles across same-dataset window swaps.
The browser uses the footprint check to place a selected liftable item. It creates a
decoration CObject with its collision base on the support surface, matching the loose-object
placement at `0x1002c081c`. The same routine takes fractional coordinates and a heading in
degrees. It subtracts the collision minimum Z from the room-local support height and
leaves the floor grid alone. An ARM64 run checked three surface placements, including
45° and 315° rotations and both positive and negative collision minima. When a room is
retired, loose props retire and the player's held prop keeps its handle and becomes a
temporary object, following `0x1002bf15c`.
[Pinned furniture definitions](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/furnitur.dat).

An active burglary kitchen now uses the bundled counter and appliance models. It waits
for their collision bounds, reserves a fitting tile against a side wall and sets the
appliance on the counter's support surface. It furnishes once per active room. The counter
uses a static rendering and collision proxy excluded from script object searches. The
reference uses a CBuilding for fixed furniture. A regression test checks that an asset
request cannot install a view after its room prop has retired. The default kitchen layout
uses one counter and one appliance. Full furniture selection, complete room schedules and
occupants are still pending.

Tracing the native kitchen routine at `0x1002c440c` identified its placement order. It
runs corner, end unit and specialized appliance placement before filling the remaining
wall spaces with middle units. It then selects positions on the completed counters for
liftable and decorative items. In the ARM64 traces, the countertop calls used a
room-local support height of 1.05 units. The bundled layout uses the installed counter's
measured top so the supported model meets its collision surface.

The native registry at `0x1002c6b80` identifies a slot by room ID, model ID and three
room-local float32 coordinates. The browser uses the placed room's identity and the same
model and coordinate fields. An ARM64 run verified that a successful ENEX crossing
updates held liftable objects to the destination area at `0x1001abd7c`. Crossing outdoors
sets the tracked object's stolen flag. Carrying it back inside clears the flag. Mission
objects of types 2 and 6 change area without changing the flag. The entrance comparison
at `0x1002c6a24` keeps the registry on outdoor trips and resets it on entry through a
different rectangle. A stolen slot stays empty even after the live object is removed.
When a returned prop is still held, the browser reuses its live handle for room cleanup.

The browser regression starts BURGJB from a Boxville, enters the `SFHSS1`
doorway at `(-1742.78, 1174.34)`, and checks the script's indoor state and the lounge
and kitchen tile grids in area 8. It leaves through the paired exit and checks the correct exterior position,
then re-enters and expires the timer to exercise BURGJB's scripted return and
control restoration.
[Pinned interior definitions](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/gen_intb.ide).

A second playtest waits for the counter and appliance to appear through the normal room
lifecycle. It checks that both are drawn and collidable and that the appliance sits on the
counter. The player picks it up, exits, and loads it into the Boxville. On re-entry, the
counter returns and the stolen slot stays empty. The mission pays $20 at the San Fierro
lockup and increments the stolen-item stat by one. The test places the van at the lockup
coordinates to isolate the garage and reward logic. Unit tests also cover overlapping
floor placements and the return of untouched liftable props.
