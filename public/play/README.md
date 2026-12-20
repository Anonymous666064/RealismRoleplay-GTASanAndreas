# Play assets

- `world-start.scene.bin` loads the first Grove Street window. `world/` streams later terrain, collision, and models.
- `navigation/` contains the assembled map and the hashes of its 144 source tiles.
- `vehicles/greenwood/` contains the starting car's model, textures, collision, colors, and handling.

See the [world packaging guide](../../docs/static-world-content.md) and [asset provenance](../../docs/ASSETS.md) for manifest details and source records.

```sh
GTA_PUBLISH_PACK=1 GTA_CONTENT_DIR=/absolute/path/to/web-gta-content npx vitest run tests/build-pages-scene.test.ts
GTA_BUILD_RADAR=1 GTA_CONTENT_DIR=/absolute/path/to/web-gta-content npx vitest run tests/build-native-radar.test.ts
npm run test:production
```
