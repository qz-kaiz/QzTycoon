# QzTycoon

A blocky, cartoon, multiplayer 3D volcano-forge tycoon game that runs in the browser.

**Play:** https://qz-kaiz.github.io/QzTycoon/ *(early development: Phase 0)*

## Develop
```sh
npm install
npm run dev        # server on :2567, client on http://localhost:5173
npm run typecheck
npm test
npm run build
```

- `client/`: Vite + Three.js + Preact game client (deployed to GitHub Pages)
- `server/`: Colyseus game server (deployed to Render via `render.yaml`)
- `shared/`: contract shared by both: message types, constants, game logic

Design and roadmap: [PLAN.md](PLAN.md).
