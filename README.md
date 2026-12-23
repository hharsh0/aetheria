# Aetheria: Shattered Skies

A voxel sandbox set in a floating archipelago. Three.js (WebGL2), custom GLSL, inline Web Workers, synthesised audio. No external assets.

## Play

Double-click `dist/index.html` (Chrome or Edge recommended). Everything is inlined in that one file.

**Begin the journey**: the islands have lost their colour. Solve what went wrong on each one, wake its waystone, and the colour, creatures and music return. Sakura Highlands and the Aether Sanctuary are playable; the other islands come later.

**Create freely**: every block, tool and sky from the start.

| Key | Does |
|---|---|
| Esc | Gives your mouse back and opens the menu |
| WASD, Shift, Space | Move, sprint, jump (hold in the air to glide) |
| Left / right click | Break / place |
| E | Interact |
| Tab, B, Q or scroll | Blocks and tools, next tool, hotbar |
| V, H, R, J | Journey only: petals show the way, hint, restart a puzzle, star chart |
| 1 to 5, F, M | Sky, photo mode, mute |

Prefer a visible cursor? Menu, Mouse, "Cursor always visible".

Worlds are kept in this browser (five places). To share or back one up: Menu, "Save to a file"; open it from the title screen. Nothing is ever sent anywhere.

## Develop

    npm install
    npm run dev      # live server
    npm run build    # rebuilds dist/index.html

    npm test         # generator, play, tools, saves and a full journey, in real Chrome
    npm run perf     # frame rates for all four presets

Run browser tests one at a time; sharing the GPU gives false failures. Set `CHROME` if Chrome is not at `/usr/bin/google-chrome`.

Add `?seed=your-words` to the address to open a specific world. F3 shows frame rate and draw calls.

## Layout

| Path | Role |
|---|---|
| `src/shared` | Block registry, noise, island generator, structure builders (used by workers and main thread) |
| `src/worker` | Flood-fill lighting, greedy mesher, worker entry |
| `src/engine` | World streaming, GPU arenas, textures, shaders, sky, post, phases |
| `src/game` | Player physics, architect tools, FX, fauna, waystones and portals, saves |
| `src/audio`, `src/ui` | Synth engine, HUD and menus |
| `src/journey` | Journey mode: steps (`threads.js`), puzzle logic (`journey.js`), what is unlocked (`abilities.js`) |
| `src/shared/sites.js` | Puzzle coordinates and stamps, shared by the workers and the puzzles |
| `tests` | See `npm test` |

## Add a puzzle

1. Put its coordinates and stamp in `src/shared/sites.js`, and a protected box in `WARDS`.
2. Add a step to `STEPS` in `src/journey/threads.js` (text, position, hints, `done`), and its id to `THREADS_OF`.
3. Add its live logic to `src/journey/journey.js`, ending in `this.solve(id)`.
4. Add a site check to `tests/world.mjs` and play it in `tests/journey.mjs`.

New block types go at the end of `blocks.js` only: saves store block numbers. Terrain changes need a new `GEN_VERSION`, so old worlds keep their shape.
