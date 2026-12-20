# Current asset provenance

The playable world uses original native content from the inspected public dataset.

| Content | Provenance record |
|---|---|
| Complete IMG archive, terrain, buildings, collision, placement and environment data | `scripts/content/world-sources.json` and `public/play/world/manifest.json` |
| Vehicle definitions, handling, colors and shared textures | `scripts/content/vehicle-sources.json`; vehicle model/texture entries retain their IMG provenance; `handling.cfg` is the iOS bundle's (mobile flight tuning) |
| CJ body, clothes and movement animations | Native player/animation resources in `public/play/world/files`; source acquisition and format research under `scripts/content` and `docs/research` |
| Original radar tiles and assembled map | `public/play/navigation/provenance.json`; all 144 `radar*.txd` entries decoded losslessly from the original IMG |
| Interiors (`gta_int.img`) | `extraArchives` in `scripts/content/world-sources.json`; chunks under `public/play/world/int` |
| Game text (`text/american.gxt`, the stock PC 1.0 file) | `scripts/content/world-sources.json` |
| Native footstep banks | `scripts/content/feet-sources.json` and the published world resource manifest |
| PC sound banks (GENRL, combat, event volumes) | `public/play/audio/banks.json`, `combat.json`, `eventvol.json`; packaged by `scripts/content/package-native-audio.mjs`, `package-combat-audio.mjs`, `package-eventvol.mjs` |
| Banks, mission dialogue, pain cries, beat, ambience and emergency-channel tracks from the iOS port's bundle (github.com/Google61/gta3sa.app) | `public/play/audio/ios-banks.json`, `script/`, `pain/`, `streams/`; packaged by `scripts/content/package-ios-sound-banks.mjs`, `package-script-speech.mjs`, `package-stream-tracks.mjs` |
| Cutscenes: `anim/cuts.img` (PC, from an archive.org copy of the install, hash in `scripts/content/cutscene-sources.json`); the cast's models from `models/cutscene.img` (noclip); the voices from the iOS bundle's `CUTSCENE.osw`; the cutscene player's `cs_head.dff` and `cs_hands.dff` from noclip's `models/player.img` (the same image the published head and hands match byte for byte) | `public/play/cuts/` (all 147 scenes but CUTTEST, one gzipped CSB1 bundle each, 36.4 MB), `public/play/world/cut/`, `public/play/world/files/player/cs_*.dff`, `public/play/audio/streams/track-626..766.mp3`; packaged by `tests/build-cutscenes.test.ts`, `tests/build-interior-archive.test.ts` and `scripts/content/package-stream-tracks.mjs` |
| Touch widget art from the iOS port's texture database | `public/play/touch/widgets.png`; packaged by `scripts/content/touch-widgets.mjs` |
| UnifrakturCook Bold | Google Fonts; bundled SIL Open Font License at `public/fonts/OFL.txt` |
| HUD | Native sprites from `models/hud.txd` in the published world (`src/ui/nativeHudSprites.ts`) |
| Favicon | Project-authored |

## iOS reference material

- The iOS 2.01 app bundle contains the compiled `gta3sa` executable and packaged resources. The browser project already pins this revision in its touch, text and audio tooling. [Google61/gta3sa.app at `67f70cb7`](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a)
- The Ghidra project contains community analysis of a 64-bit iOS executable, with a separate 32-bit Android program for comparison. Its README describes partial analysis, and the project metadata identifies the programs as `ios64` and `and32`. The exact iOS executable match with the pinned 2.01 bundle remains unverified. [squ1dd13/gtasa-ios-ghidra at `def61f43`](https://github.com/squ1dd13/gtasa-ios-ghidra/tree/def61f43c24a61bc587b2f9485d3bfec220d23f7)

## iOS bundle coverage

Checked against the iOS bundle at revision `67f70cb7`:

- Audio: every GENRL bank the iOS SFX tables name is packaged (`ios-banks.json`), plus the SCRIPT banks, mission
  dialogue, pain cries, beats, ambience and emergency-channel tracks.
- `data/`: `gta.dat`, `melee.dat`, `object.dat`, `ped.dat`, `pedgrp.dat`, `pedstats.dat`, `plants.dat`, `popcycle.dat`,
  `procobj.dat`, `shopping.dat`, `surface.dat`, `surfaud.dat`, `surfinfo.dat` and `water.dat` match the published files
  byte for byte (line endings aside). `handling.cfg` differed in 18 flying rows (roll stabilisation tripled for the planes and the
  Sparrows, RUSTLER's vertical speed resistance 0 to 10, MAVERICK/POLMAV/RC helicopters' horizontal speed resistance
  raised to 1, RCRAIDER's `0.1s` typo fixed) and is now the iOS file; the world manifest's record and packed copy
  follow it since 2026-10-11 (until then the browser still read the PC file through the packed copy).
- Not published, by decision (1 GB Pages cap): radio stations and ped speech packs. Every cutscene's `CUTSCENE.osw`
  track is published (137 tracks; the dates share two).
- The site leaves out a world resource's raw file when it has a packed copy (`vite.config.ts`, `worldPackedOnly`): 175
  files, 21.5 MB. They stay in `public/play/world/files/` for the tools and tests; the browser reads the packed copy.
- The cutscenes' `.cut`, `.dat` and `.ifp` are in no iOS or noclip source; the PC `anim/cuts.img` comes from an archive.org
  copy of the install (2026-10-10).
- Open: `timecyc.dat` (what iOS loads, CTimeCycle::Initialise iOS 0x1002f5f68) differs from the published PC
  `timecycp.dat`. Its colour-correction alphas are 255 where PC has 127, but both store `uint8(a * 2)` = 254, so that
  difference is moot. Its rows have 51 fields: the directional multiplier local is set to 1.28 once before the loop
  and never rescanned, so every iOS sample stores `(int)(1.28 * 100)` = 128 (PC: 100). Line 320 (RAINY_COUNTRYSIDE
  8 PM) keeps R*'s `255` typo, so sscanf shifts the row and the last two fields keep the 7 PM values; PC fixed it.
  Swapping needs carry-over parsing of short rows and the 1.28 path through WorldLighting. `fonts.dat` (proportional widths for
  GET_STRING_WIDTH), `clothes.dat`, `statdisp.dat`, `gridref.dat`, `colorcycle.dat` and `default.dat` are unused.
  `furnitur.dat` passes the furniture catalog reader. The shipped world has no automatic room furnishings yet.

The manifest records exact source byte lengths, hashes and upstream URLs. Public
availability and successful parsing do not certify a retail version or establish
redistribution rights. See `static-world-content.md` and the vehicle audit for
coverage and unresolved source data.

The procedural sandbox geometry, characters, cars, star field, city lights,
synthetic ambience and third-party replacement audio are deleted. Native asset
workshops and independent parser/physics fixtures remain development tools.

## Android title menu

The shipped menu uses 26 textures from the supplied Android 2.11.311 package. The four title panels, nine portraits, background map, mask, logo and menu icons live in `public/play/menu/`. The production build includes these textures in the offline cache. To rebuild them from the same package, run `node scripts/content/menu-art.mjs "/path/to/your.apk"` before starting Vite. The importer reads only the menu index and DXT database.

The browser chooses a cover once per visit and cycles the portraits on submenu entry. Resume opens the only occupied slot directly or asks which save to load if several are available. The art comes from the package. Layout, input handling and profile order are browser implementations.

## Startup movies and music

The [PC startup sequence](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/app/platform/win/WinMain.cpp#L195-L307) plays a logo and the [title movie](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/MenuManager.h#L410-L417) before the front end. Loading music starts separately when the game loads. The source checkout contains the player code. The [pinned mobile package](https://github.com/Google61/gta3sa.app/tree/67f70cb72eb207aeca650ea9e8c10b0e7dda166a) includes [menu textures](https://github.com/Google61/gta3sa.app/blob/67f70cb72eb207aeca650ea9e8c10b0e7dda166a/menu.txt), audio archives and splash images. Neither pinned tree contains the two standalone movies.

For locally supplied, browser-compatible copies, put `Logo.mp4` and `GTAtitles.mp4` in `public/play/movies/` before starting Vite or building. Either file can be used alone. Start Game plays them in that order once per page. Each has its own Skip action. The browser uses the movie's embedded audio and keeps the campaign choices available after playback errors. A production build includes any files placed there.

The [native front end](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Audio/Entities/AEFrontendAudioEntity.cpp#L26-L30) selects one of four pairs from [GENRL bank 82](https://github.com/gta-reversed/gta-reversed/blob/7beed6d04dc4a113dcce06e096c1d432882896de/source/game_sa/Audio/Enums/eSoundBank.h#L100). The [local bank manifest](../public/play/audio/ios-banks.json) identifies the eight mono clips. On macOS, `node scripts/content/package-title-music.mjs` regenerates the four AAC pairs from the checked-in PCM bank. The browser plays a single cue on opening the campaign choices so the first gesture can enable sound and a fast load cannot cut the music off before it begins. It stops on Back, mute, leaving the page or starting play. These cues last about ten seconds each. They do not contain a complete title soundtrack.
