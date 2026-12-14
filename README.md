# Empire States

A browser game that mixes city-building, real-time strategy and first-person play.
Start in the Stone Age with a few huts and grow your people through the ages, switching
between an overhead view to plan and build and a first-person view to walk your
streets and lead your people into battle. Multiplayer with friends over WebSockets.

**Status:** Milestone 1 (project setup and core architecture) complete.

![Milestone 1: Stone Age valley](docs/milestone-1.png)

## Stack

| Part | Tech |
| --- | --- |
| Rendering | [three.js](https://threejs.org) (WebGL) |
| Language | TypeScript everywhere |
| Client dev server / build | [Vite](https://vite.dev) |
| Multiplayer server | Node.js + [ws](https://github.com/websockets/ws) |
| Shared code | `@empire/shared`: protocol, resource and building definitions |
| Planned | Rapier (physics), recast-navigation-js (pathfinding) |

## Getting started (macOS)

1. Install **Node.js 20 or newer** (LTS): `brew install node` or the installer from nodejs.org.
2. Clone and install:
   ```bash
   git clone https://github.com/simeoncalixte/EmpireStates.git
   cd EmpireStates
   npm install
   ```
3. Run the client and server together:
   ```bash
   npm run dev
   ```
   The game opens at <http://localhost:5173>, and the server listens on port 3001.
   Open a second browser tab to see a second player join.

Other scripts:

| Command | What it does |
| --- | --- |
| `npm run dev:client` | Client only (the game still runs offline) |
| `npm run dev:server` | Server only, restarts on changes |
| `npm run typecheck` | Type-check all packages |
| `npm run build` | Type-check, then build the client into `client/dist` |
| `npm run start:server` | Run the server without file watching |

Server health check: <http://localhost:3001/health>.
To point the client at another server, copy `client/.env.example` to `client/.env.local`.

### Controls (Milestone 1)

- Left-drag: rotate camera
- Right-drag: pan
- Scroll: zoom
- `` ` ``: toggle the debug panel

## Project layout

```
client/                 three.js game (Vite)
  src/
    core/               game loop, rendering, input, ECS, game state
    world/              terrain, map generation, placeholder props
    net/                WebSocket client
    ui/                 HUD and debug overlay
    player/             first-person leader avatar (Milestone 2)
    villagers/          villager AI (Milestone 4)
server/                 Node WebSocket server
  src/
    index.ts            HTTP + WebSocket entry point
    GameServer.ts       sessions, messages, tick loop
shared/                 code used by both client and server
  src/
    protocol.ts         message types, validation
    resources.ts        wood / stone / food
    buildings.ts        building definitions and costs
```

## Architecture notes

- **Fixed-timestep loop** (`client/src/core/GameLoop.ts`): the simulation runs at 30 steps
  per second no matter the frame rate, and rendering runs as fast as the browser allows.
  This keeps villagers and combat consistent across machines, which matters for multiplayer.
- **Entity-component system** (`client/src/core/ecs.ts`): game objects are entities with
  data components (`Transform`, `ResourceNode`, `Building`). Systems are functions that run each step.
- **One shared GameState** holds the stockpile and population, so resources gathered
  from either view end up in one place.
- **Instanced rendering**: each kind of prop (trees, rocks, bushes) is a single
  `InstancedMesh`, so about 1,000 objects cost a handful of draw calls.
- **Seeded maps**: the same seed always produces the same world, so every player in a
  multiplayer game sees the same map.
- **Server** (`server/`): tracks players, relays chat and avatar poses, and broadcasts
  snapshots at 10 ticks/s. All client messages are validated. The plan is for the server
  to become authoritative: clients send commands, and the server runs the simulation.

## Roadmap

1. ~~Project setup and core architecture~~ ✅
2. First-person walker
3. Overhead builder view
4. Villagers and gathering
5. Switch between the overhead and first-person views
6. First threat (wild animals or a rival tribe)

Tracked in Jira project **OUR** (OurEmpire).
