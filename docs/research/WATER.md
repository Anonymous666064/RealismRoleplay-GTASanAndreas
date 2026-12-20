# Acquired San Andreas water topology

The public [water.dat](https://z.noclip.website/GrandTheftAutoSanAndreas/data/water.dat), listed by the [pinned scene manifest](https://github.com/magcius/noclip.website/blob/75086f2350cb6f320023931d6d73f20f5c6bbc32/src/GrandTheftAuto3/scenes.json), is now parsed and exported for inspection. It remains local content, not a bundled asset or an implemented gameplay water system.

## Verified file and geometry

- File size: 70,099 bytes; SHA-256 `1562bc86766ce595d7513f3ca3ae3fc4147b574c8c4e703fe6a76678507969bf`.
- `processed` header, 307 polygons: 301 quads and 6 triangles.
- 1,222 per-polygon vertices, triangulated into 608 faces.
- Source vertex heights range from -5 to 1082.72998. Elevated records must not be flattened into a sea-level surface or assumed to belong to the exterior near the player.
- Flag counts: 0 on 2 polygons, 1 on 284, 3 on 21. These values are preserved; the classification follow-up below records their source-derived visibility/depth interpretation.

`readWater` retains each vertex's native XYZ, XY flow, big-wave value and small-wave value, plus polygon flags and source line. It accepts three/four seven-value vertices with an optional trailing unsigned flag. Blank lines/comments and the processed header are supported; malformed rows fail explicitly instead of dropping portions of the map.

The field interpretation agrees with the NOTSA `LoadDataFile` helper in [the pinned reversed WaterLevel.cpp](https://github.com/gta-reversed/gta-reversed/blob/0076f9017b4aeef7433957ac2bd8b6988e9df166/source/game_sa/WaterLevel.cpp). That helper is explicitly a reconstruction, not proof of the original loader's exact acceptance rules. It casts XY positions to integers and flow to signed bytes after multiplying by 64; our content representation preserves the raw values so any runtime quantization can be implemented explicitly later.

The independent [Noclip water reader](https://github.com/magcius/noclip.website/blob/master/src/GrandTheftAuto3/water.ts), inspected on 2026-09-13, supplies the quad triangulation `[0,1,2,2,1,3]`. The source quad order is two rows, not perimeter order. `waterGeometry` converts coordinates to browser Y-up `(x,z,-y)` and preserves topology. It does not add UV assumptions, waves, opaque ground collision or a global ocean plane.

## Inspectable content outputs

Run `node scripts/content/audit-water.mjs /absolute/content-directory` after acquiring `water.dat`. It writes:

- `water-inspection/water.json`: complete polygon data, source hash, flags, flow/wave fields and summary.
- `water-inspection/water.obj`: static Y-up mesh for Blender/other geometry inspection; the JSON sidecar retains fields OBJ cannot represent.
- `water-inspection/water.svg`: north-up plan of the acquired polygons. Blue means every vertex is within one unit of sea level; amber marks other heights. Background is unclassified, not generated land. It displays all recorded flags and heights, without claiming original visibility behavior.

The current files are in `$GTA_CONTENT_DIR/water-inspection`. Inspected the SVG rendered to `artifacts/native-water-atlas.png`: it reveals river/coastline polygon chains and separate elevated patches. It is a data diagnostic, not original radar art or a final game-water material.

Validation: three focused tests pass, including the actual acquired file. Synthetic coverage checks triangle/quad order, elevated/sloped coordinates, flow/wave retention, optional flags and malformed-row rejection. Build passes. Logs: `/tmp/web-gta-water-{audit,tests,build}.log`.

The integration requirements listed at this step were limited-depth behavior, camera/spatial applicability, water texture selection and native material behavior, wave/flow animation, visibility/region composition, height queries, swimming/buoyancy and waterline collision behavior. Several have since landed: wave heights (`src/world/waterWaves.ts`), gameplay height queries that apply the limited-depth flag (`src/world/waterLevel.ts`), the textured water layer (later sections, `src/render/LocalWater.ts`), [swimming](PLAYABLE_SWIMMING.md) and boat buoyancy ([playable boats](PLAYABLE_BOATS.md)). No gameplay-water completeness claim follows from this topology export.


## Source visibility and interior classification

The pinned `AddWaterLevelQuad` and `AddWaterLevelTriangle` set invisible when `(flags & 1) == 0`, and limited depth when `(flags & 2) != 0`. [CWaterPolygon in WaterLevel.h](https://github.com/gta-reversed/gta-reversed/blob/0076f9017b4aeef7433957ac2bd8b6988e9df166/source/game_sa/WaterLevel.h) considers a polygon interior when the first stored vertex's height is strictly greater than 950. `DoMarkToBeRendered` requires visible water and an interior/exterior match; camera/block visibility still imposes further runtime requirements.

The first stored vertex can differ from the first file vertex. Quad insertion sorts by Y then X; triangle insertion puts the pair sharing a Y coordinate first, ordered by X. `waterProperties` follows that classification order and compares single-precision height at the strict threshold. It preserves unknown flag bits and does not pretend limited-depth behavior is implemented.

The acquired file contains **304 visible exterior polygons, one visible interior polygon, two invisible polygons, and 21 limited-depth polygons**. `visibleWaterPolygons` supplies separate surface sets, and the audit writes `water-exterior.obj` and `water-interior.obj` alongside the complete original export. The two invisible polygons remain in `water.json` and `water.obj`; they are excluded only from the visible sets. This avoids accidentally putting the elevated interior surface into the exterior scene.

Five focused tests pass, including the real file, independent visibility/depth bits, the strict 950 boundary, float rounding at that boundary, and reordered quad/triangle vertices. Build passes. The reader/exporter is ready for rendering integration, but no waves, water material, swim collision or gameplay water are added by this change. Logs: `/tmp/web-gta-water-visibility-{audit,tests,build}.log`.

## In-game static surface integration

`LocalWater` now displays imported geometry in the game. Open **Lighting → Water surfaces**, select `water.dat`, and load a local timecycle. The source water RGB and alpha drive an untextured transparent material; imported exterior/interior visibility follows the flag/height classification above. Clearing the timecycle hides water until lighting is supplied again; clearing water removes the geometry. This is the current static surface stage, superseding the earlier export-only status.

The owner builds replacement geometries before removing its current pair, rejects invalid data without losing the previous surfaces, and disposes geometry/material resources during clear and renderer cleanup. The UI bounds file size to 4 MiB and cancels stale asynchronous reads when selection changes, clearing or cleanup occurs. Files are local inputs and add no backend/runtime download dependency.

Geometry remains at source heights with ordinary scene depth testing, double-sided rendering and no depth writes. Display-decoded timecycle RGB is converted through Three's output color pipeline; alpha is clamped from its 0–255 source range. This is an explicit browser material adaptation. It does not reproduce native texture layers, wave displacement, flow animation, reflections, foam, water fog, limited-depth interaction, or native water color modulation. No rigid ground collider is added for the water; swimming and buoyancy remain missing. Original-platform water appearance parity is not claimed.

Validation: GPU checks exercise half-opacity blending, exclusion of invisible records, foreground occlusion, interior selection, missing-timecycle suppression and clear. The real 307-polygon file loads through the game controls with 304 exterior / 1 interior visible polygons; an invalid replacement retains the current water. Independent timecycle checks verify water RGB and opacity. All 586 unit tests in 123 files pass with native/content references; both targeted browser tests and production smoke pass. Logs: `/tmp/web-gta-water-runtime-{unit,full-unit,browser,build,production}.log`.

## Borrowed native water raster

The particle decoder now optionally resolves `waterclear256` alongside the sun/star and low-cloud rasters. The acquired dictionary contains a **128×128 XRGB8888** image under that name, one mip, filter 1 and repeat addressing on both axes. The name is not its actual dimension. `LocalSunTexture` prepares all available rasters before swapping the set, releases partial preparations on error and retains the previous set after a failed water allocation. Water surfaces borrow the raster; clearing the particle selection returns them to flat color.

`LocalWater` supplies first-layer UVs from native world XY divided by 25. This scale follows `GetWaterLayerTexInfo(0)` in the pinned WaterLevel.cpp. In the rectangle path, zero texture shift and repeating addressing make the source's fractional base plus integer ±7 offsets equivalent to these world UVs. The current renderer uses this mapping across its triangulated surfaces. Native triangle mapping details still need independent output comparison.

This is a **single static texture layer** through the existing Three material/color pipeline. It is not the complete native water shader: the second 12.5-unit layer, runtime texture shifts, original layer alpha values, 0.577 color modulation, display-space texture/color multiplication, high-detail waves and refraction remain unfinished. The borrowed raster preserves source sampler metadata; no smoothing override or texture upscaling is added.

The content acquisition script now includes `models/particle.txd`, placing it at `$GTA_CONTENT_DIR/particle.txd` with URL/hash provenance in the content report. In-game, load it under **Lighting → Sun texture → Local particle TXD** after loading `water.dat` and the timecycle. The status reports whether its water raster was found.

Validation: the real dictionary passes through the particle worker, reports the actual 128×128 raster, and produces spatially varying GPU pixels on a test water surface. The diagnostic 50-unit square has UVs spanning 0–2, and clearing the owner restores its white untextured probe output. Inspected `artifacts/native-water-texture.png`; its grayscale ripples are the native raster under white diagnostic color, not calibrated gameplay lighting. Four targeted browser checks pass, all 587 unit tests/123 files pass, and production smoke passes. Logs: `/tmp/web-gta-water-texture-{unit,full-unit,browser,build,production,content}.log`.

## Water color-space correction

The initial one-layer material treated the native `NoColorSpace` raster as linear samples while the timecycle color was already display-decoded. Three's output conversion then brightened the raster. A synthetic GPU probe exposed the error: source texture RGB `(128,64,32)` combined with water RGB `(128,192,224)` should produce approximately `(64,48,28)` under byte-space modulation; the old red output was 93, 29 levels too bright.

The water-specific material hook now converts its linear tint back to display values, multiplies the raw raster RGB there, and decodes the product for Three's remaining fog/output stages. Alpha remains an independent product. No borrowed texture's color space, filter, pixels or addressing is modified. Untextured water retains its prior color output. A stable program cache key distinguishes the modified material shader.

This supports the intended raw texture/color modulation rule; it does not establish complete original-platform water parity. The independent [librw immediate-mode texture shader](https://github.com/aap/librw/blob/18532c2e13efbc1aa43f0b00b4459831f9414de0/src/d3d/shaders/im2d_PS.hlsl) demonstrates direct sampled-color multiplication, but is not a capture of the original water pipeline. Original two-layer composition, final fog/color-space behavior and native color modulation remain separate fidelity work.

The failing-before probe now passes within one output level per channel; untextured color remains `(128,192,224)`. All four local-water browser checks pass, including the actual public raster, and production build/smoke passes. Re-inspected `artifacts/native-water-texture.png`: the raster no longer receives the extra output brightening. Logs: `/tmp/web-gta-water-color-{before,browser,production}.log`.

## Ocean beyond the map

The shipped `water.dat` has the same SHA-256 as the file in the iOS reference. Its authored polygons end at ±3,000. The ARM64 `RenderWater` loop at `0x10048b38c` sends 500-unit blocks outside the authored grid to `RenderWaterRectangle` at `0x10048b690`. It gives each corner sea-level height, big-wave amplitude 1 and small-wave amplitude 0. The render gate at `0x10023f16c` permits this pass in areas 0 and 5. [iOS executable](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/gta3sa) · [iOS water data](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/water.dat).

`LocalWater` batches the flat open ocean into up to four rectangles in one mesh and reuses the existing detailed patch around the rendered camera. The flat mesh covers a block-aligned envelope of the browser frustum and reuses its buffers until that envelope changes. This uses the browser frustum in place of the executable's scan order and 70-entry block list. The renderer shares the map-edge vertex normalization with gameplay height queries so a local water file cannot extend an authored surface over the generated ocean.

## Surface texture motion

The iOS renderer samples `waterclear256` at two scales on flat water. The 12.5-unit layer scrolls with the current and follows a 4,096 ms weather-scaled oscillation. The 25-unit layer has slower current drift and an 8,192 ms V oscillation. The flat rectangle path at `0x10048dfa8` submits the 12.5-unit layer with the timecycle alpha and then the 25-unit layer at alpha 90/255. The browser shader composites the two samples in display space in its existing geometry pass. [iOS executable](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/gta3sa).

The nearest-water query keeps the wavy quad for ambient audio and uses the nearest corner of the closest quad for texture current, including calm water. Current components use the native signed bytes at 1/64 precision and approach the target by 0.001 per native timestep. The packaged water file has zero current at all 1,222 corners. An independent ARM64 run of `PreRenderWater` at `0x10048a340` and the offset update at `0x10048afc8` matched 1,024 current and accumulator states exactly. Final UV offsets matched exactly in 1,022 cases and differed by at most `1.863e-9` with host sine and cosine calls.

The nearest-water routine at `0x10048a59c` matched all 794 camera queries against the normalized shipped water data, synthetic corners with distinct currents, and empty maps. The cases include equal-distance corner ties, calm quads, and both sides of the world boundary. Browser GPU samples verify animated texture coordinates and source-over alpha above and below the surface. The water material renders both faces in a single draw per mesh, reducing the measured water draws from two to one for a flat surface and from four to two when the detailed patch is enabled.

## Per-vertex water lighting

The flat rectangle and triangle paths truncate display-space water RGB to bytes after multiplication by 0.577. High-detail rectangles at `0x10048d5b8` instead use `0.27 + 0.65 × max(dot(waveNormal, (0.577, 0.577, 0.577)), 0)`. High-detail triangles at `0x10048c548` retain the fixed 0.577 multiplier. Both high-detail paths submit the 12.5-unit texture layer with the timecycle alpha. Their per-vertex wave amplitudes stay full up to 36 units of horizontal camera distance, fade linearly to zero at 48, and stay flat beyond 48. The fixed-width fade joins the detailed mesh to flat water without applying camera distance to gameplay heights.

The browser packs the reference sine and cosine pairs into a 2 KiB lookup texture and shares the sine table with gameplay. Explicit float32 rounding before the phase sums prevents a GPU fused multiply-add from selecting an adjacent table entry. Transform feedback from the browser vertex shader matched the RGB bytes of all 1,440 detail vertices captured from the ARM64 rectangle and triangle routines. Maximum height error was `4.77e-7` world units. Native vertices from the flat paths establish the fixed tint and layer alpha checks. Browser pixel tests cover lit rectangles during the fade, fixed-tint triangles, and both sides of the water.

## Offshore seabed

The iOS pass at `0x10048ad60` binds `seabd32` and draws before the translucent water surface. The sector routines at `0x10048a8e0` and `0x10048aa08` place it at −70 units with vertex RGBA `(80, 80, 80, 255)`. Each full 500-unit sector repeats the raster eight times along both axes. Edge sectors extend the seabed 20 units inside the map. The loaded `seabd32` raster is 32×32. The default render states used by `RenderWater` apply linear filtering and repeat addressing to both water rasters. [iOS executable](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/gta3sa).

The native near path subdivides sectors when their centres are within 600 horizontal units of the camera. The browser batches the same planar coverage into up to four rectangles in one mesh, with wrapping UVs and depth writes. The batched mesh follows the camera’s view envelope and is available in areas 0 and 5. It is independent of surface alpha and of the gameplay water height and collision queries.

Captured 288 ARM64 sector draws spanning the near and far paths, edges, and corners. The browser matched coverage and depth on all 34,848 rays through those sectors. Wrapped UV error was at most `4.69e-7`. Browser pixel tests cover modulation, occlusion, viewing the seabed from both sides, surface blending, and clearing or replacing the input raster.

## Boat wakes

The iOS wake pass at `0x10048b838` selects up to four hulls within 80 horizontal units of the camera. Each segment at `0x10048e9d4` draws four strips with a repeating `waterwake` raster. Width comes from the hull's collision bounds, point age and speed byte. Alpha fades along the trail and between 50 and 80 units from the camera. The local 64×64 raster loads through the particle worker with linear filtering and repeat addressing. The wake runs on game time and uses the current camera, including during mission demonstrations. The iOS point recorder at `0x10045cd80` confirms the 20-point history limit for mission boats. Existing trails continue to fade when a script freezes the hull. [iOS executable](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/gta3sa).

Across 288 captures of the iOS wake geometry routines, all 18,432 horizontal positions, UV pairs and RGBA values matched, as did all triangle indices. The maximum height difference was `5.96e-8` world units. The test supplied the hull and camera inputs and intercepted the buffer submission. Browser GPU tests cover sampling and both sides of the ribbon. Indexed strips and normalized byte colors reduce dynamic vertex data from 672 to 384 bytes per segment, with one draw across the selected hulls. Slot selection matched 512 ARM64 vehicle-pool scans given the same traversal order. The live browser uses the fleet's iteration order.

## Boat interior depth

The iOS `CBoat::Render` routine at `0x10045b7f8` submits an invisible depth mask after drawing the hull. It uses the hull transform and zero-source, one-destination blending to preserve the frame colour. Nine models submit masks. The Coastguard submits two connected quads, the Speeder's aft edge is at local forward `+0.06`, and the Reefer submits its stern edge first. The Jetmax and Skimmer submit no mask. The browser reproduced all 20 submitted triangles across 424 ARM64 model and visibility cases. [iOS executable](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/gta3sa).

The browser uses a double-sided depth-only mesh on each applicable hull. Its transparent render order is after the default vehicle materials and before the flat, detailed and offshore water surfaces. It inherits hull interpolation and visibility. All masks share one material and each model shares one geometry. The Coastguard shares its seam vertices and draws both sections together. GPU checks cover transparent cabin materials, water around and above the mask, rotation, visibility and removal. Water height and hull physics use their existing queries.

## Hovercraft shoreline contacts

The iOS hover suspension routine at `0x10044e694` probes water at the world-space end of each suspension line with the depth filter enabled. It uses −100 when the line has no ground contact and a compression fraction of `0.99999` when water is within one unit below the end. An accepted contact has an upward normal and `WATER_SHALLOW` (39) as its material. The browser matched contact selection, fractions, points and normals across 640 routine captures covering 2,560 wheel slots. The capture intercepted the water query and supplied its result. [iOS executable](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/gta3sa).

The selected ground or water contact now supplies suspension, tire grip and the recorded wheel material. A wheel supported by water skips the extra terrain ray used to identify the dry material. The mixed-contact test measures two terrain material rays instead of four when two wheels ride the water. The live Santa Maria Beach test drives the Vortex from open water through mixed water and sand support onto dry sand, and the scripted boat-school demonstrations still run.

## Hovercraft propulsion

The iOS `CPlane::ProcessControlInputs` hovercraft branch gives the propeller its own `(gas − brake) / 255` input and clears the automobile's wheel gas pedal. The rudder filters the horizontal pad axis at `0.02 × TimeStep`, then at `0.2 × TimeStep`. The handbrake increases both rudder and wheel steering by 50 percent. `ProcessFlyingCarStuff` updates propeller speed before calling `FlyingControl` with flight model 3. The browser matched 480 input captures and 720 propeller cases, including 318 calls to flight model 3. The capture supplied the pad inputs and intercepted the flight call. [iOS executable](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/gta3sa).

The browser uses the Vortex flying-handling row and the shared flight solver after the wheel forces. A Playwright test verifies forward thrust, reverse thrust and steering with all wheels clear of the ground. The live beach regression covers thrust while riding the water, mixed sand and water support, and the climb onto sand. These checks exercise the browser's existing collision and buoyancy integration.
