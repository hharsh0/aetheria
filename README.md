# Aetheria: Shattered Skies

A voxel sandbox set in a floating archipelago. Three.js (WebGL2), custom GLSL, inline Web Workers, synthesised audio. No external assets.

## Play

Double-click `dist/index.html` (Chrome or Edge recommended). Everything is inlined in that one file.

## Develop

    npm install
    npm run dev      # live server
    npm run build    # rebuilds dist/index.html

Add `?seed=your-words` to the address to open a specific world. F3 shows frame rate and draw calls.

## Layout

| Path | Role |
|---|---|
| `src/shared` | Block registry, noise, island generator, structure builders (used by workers and main thread) |
| `src/worker` | Flood-fill lighting, greedy mesher, worker entry |
| `src/engine` | World streaming, GPU arenas, textures, shaders, sky, post, phases |
| `src/game` | Player physics, architect tools, FX, fauna, waystones and portals, saves |
| `src/audio`, `src/ui` | Synth engine, HUD and menus |
