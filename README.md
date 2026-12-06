# Dwarfland

A blocky, cartoon, multiplayer 3D volcano-forge tycoon game that runs in the browser. (The repo is
still called QzTycoon.)

**Play:** https://qz-kaiz.github.io/QzTycoon/ *(early development: Phase 1)*

## Develop
```sh
npm install
npm run dev        # server on :2567, client on http://localhost:5173
npm run typecheck
npm test
npm run build
npm run models     # rebuild character models with Blender (see docs/art-pipeline.md)
```

- `client/`: Vite + Three.js + Preact game client (deployed to GitHub Pages)
- `server/`: Colyseus game server (deployed to Render via `render.yaml`)
- `shared/`: contract shared by both: message types, constants, game logic
- `tools/blender/`: scripts that build the character models

Locally the server keeps accounts in memory (they vanish on restart). Set `DATABASE_URL` to use
Postgres; see `server/.env.example`.

Design and roadmap: [PLAN.md](PLAN.md). Current status and setup: [docs/HANDOFF.md](docs/HANDOFF.md).
