# Continuous San Andreas content

The default game now starts in Grove Street and requests new native terrain as
CJ moves through the world. One static source retains original coordinates and
IPL/LOD references across Los Santos, San Fierro, Las Venturas and the countryside.
The game has one San Andreas entry. Its initial Grove Street window bootstraps
from `world-start.scene.bin`; separate district choices and public packages have been removed.
The package is gzip over a small JSON document and the raw buffers it refers to
(version 2, `encodeScenePack` in `src/assets/scenePack.ts`): 9.5 MB, where version 1's
base64 buffers inside a 24 MB JSON document took 10.9 MB. Version 1 still reads.

The imported public dataset contains:

- All 16,297 entries from the verified 937,680,896-byte IMG archive.
- 9,315 static and 36,569 streamed placement records, including LODs and interiors.
- 212 vehicle definitions with an available model and texture dictionary for each.
- 144 car-type, 13 plane-type and 11 helicopter-type definitions, plus bikes,
  boats, trains, trailers and other native types. Native type classification
  includes unusual cases such as the Vortex in the plane category.
- The original environment, collision, vegetation, path data and companion files
  available in the locked depot, plus CJ's current body and animation package.

Archive contents are stored in independently compressed static chunks (the
current packing is described below). The manifest maps each original IMG entry to its chunk,
without changing native bytes or archive offsets. Chunks preserve source sector
padding. The published directory is checked against every manifest range before
use; downloads have exact length and SHA-256 checks. The decoded chunk cache
retains at most 64 MiB. This does not bound all renderer, model, texture or worker
memory to 64 MiB. The initial Grove package avoids requiring the archive download
before play; metadata and nearby chunks load independently through a worker.
The worker decodes vegetation data. The game thread owns the vegetation renderer
and Rapier. Separating the readers from their renderer reduced the production
terrain worker from 1,185 kB to 106 kB gzipped.
The worker opens only the loose files used by the world metadata and scene
planner. Game scripts for shops, text, sprite dictionaries, and vehicle recordings
load through their game systems. A cold production worker opened 147 loose files
and transferred 4.1 MB for them, down from 204 files and 7.7 MB.

Rebuild after acquiring the locked content:

```sh
GTA_PUBLISH_WORLD=1 GTA_CONTENT_DIR=/absolute/content-depot npx vitest run tests/build-static-world.test.ts --maxWorkers=1
```

The builder verifies the complete source archive and locked companion files,
then writes `public/play/world`. Source URLs and hashes remain in the manifest.
The browser uses GitHub Pages only, with no runtime dependency on Noclip or a
backend. Worker-local lazy File views must not be structured-cloned; the worker
constructs its source directly from the manifest.

The builder packs entries in archive order into chunks of at most 512 KiB
(`src/assets/staticWorldChunks.ts`): 1,943 chunks, 533,627,559 bytes, each named
by the first 20 hex digits of its SHA-256 so a republished chunk never reuses a
URL. The earlier packing grouped entries by file type into 4 MiB chunks, so a
window downloaded four to five times the entry bytes it needed. Regrouping needs
no depot, and nothing is replaced unless the new chunks rebuild the original
archive's SHA-256:

```sh
GTA_REPACK_WORLD=1 NODE_OPTIONS=--max-old-space-size=8192 npx vitest run tests/repack-static-world.test.ts
```

Measured on the same five Node windows (identical placements and models): the
Grove Street window reads 30.8 MB of chunks instead of 80.4 MB, its 1,000-unit LOD
ring 4.3 MB instead of 48.3 MB, a 54-unit step 1.1 MB instead of 19.6 MB and a
jump to Downtown 15.5 MB instead of 64.0 MB. Over throttled HTTP/2 (50 Mbps,
40 ms) the play button appears at 5.6 s instead of 8.1 s, and a cold window
installs in 13.6 s and 58 MB instead of 30.3 s and 156 MB.

Verified downloads are also kept in Cache Storage by SHA-256
(`fetchStaticWorldBytes`), so a returning player reads them from disk. The bytes
worker captures the cache response before transferring a loose file's buffer to
the page. The terrain worker prunes entries the manifests no longer name.

The 172 loose companion files (`files/`: `ped.ifp`, `main.scm`, the `.txd`/`.fxp`
models, the `.dat`/`.ide`/`.ipl` tables) are also published gzip-compressed under
`packed/`, content-named like the chunks and listed in the manifest as each
resource's `packed` entry: 21.3 MB becomes 4.6 MB, because GitHub Pages sends
these types uncompressed. The browser reads the packed copy and checks the
expanded bytes' SHA-256; the raw files stay for the tools and tests that read
them from disk. Rerun after any change to `files/` or the manifest's resources:

```sh
node scripts/pack-world-resources.mjs
```

Neighboring windows reuse district stream lookups, validated IDE scopes, and
the collision name index. One placement pass selects the scenery to stream and
the models that need full-resolution textures. Selected rows carry their LOD and
source references through decoding. A 60-window Node replay, including 12
scripted camera windows, matched placements, geometry, texture payloads, and
collision bounds. Warm scene selection fell from 5.6 ms to 4.5 ms at the median
and from 8.8 ms to 5.5 ms at the 90th percentile.

Streetlights and signals reuse their native placement transforms until they
move or gain new effects. The corona pool looks up active IDs directly and
still fills the first free slot. A mobile Chromium benchmark with 3× CPU
throttling matched 720 lighting frames across Grove Street, Downtown and the
Las Venturas Strip. Median lighting work for 1,800 frames fell from 25.2 ms to
14.7 ms in Grove Street and from 68.8 ms to 37.8 ms Downtown.

The runtime prefetches after movement through 30% of its 180-unit window and
pauses at 85% of it if loading is slow; outdoors every window also requests a
1,000-unit LOD ring. The player can keep sliding through a handoff when both
windows share the active slope collider. The incoming window still checks for
new obstructions. Interiors stream from the published `gta_int.img` chunks
(`int/`). The original 144 radar textures supply a minimap and full map, with
player heading, car marker and click waypoint. Vehicles, aircraft, traffic,
population, weather and the story's missions run on the native ports; what is
left is in the [gap checklist](GAPS_CHECKLIST.md). No end-to-end traversal of
every location has been verified.

`staticWorldVehicles.ts` resolves original model, texture, embedded collision,
base handling and specialized handling rows through the same source. It does
not coerce aircraft through the car controller or infer native handling enum
indices from vehicle IDs.

The complete vehicle decode audit resolves all 212 definitions, each with all
referenced textures and embedded collision. Four original resources decode
through the corrupt-depot repair pass: Caddy (457), Buccaneer (518) and Petrol
Trailer (584) sanitize non-finite geometry values (zeroed, warned); RC Cam
(594) has an unrecognized embedded collision payload and falls back to a
model-bounds box collision. Their original bytes remain in the source package;
repairs are recorded per model. See `static-world-vehicle-audit.json`
for the complete per-model result. All plane-type and helicopter-type models
decode, including their specialized handling rows.

## Native parked cars

The runtime now imports 1,043 original IPL vehicle-generator records from this
same archive and its companion files. Nearby fixed ordinary-car spawns become
drivable using the native resource catalog; the minimap shows loaded parked
cars. Eight fixed model references are invalid in the original data and remain
unresolved. See
[native generator integration](research/NATIVE_VEHICLE_GENERATORS.md) for the
bounded browser spawn policy, source evidence and validation.
