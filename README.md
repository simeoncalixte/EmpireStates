# Empire States

A browser game that mixes city-building, real-time strategy and first-person play.
Start in the Stone Age with a few huts and grow your people through the ages, switching
between an overhead view to plan and build and a first-person view to walk your
streets and lead your people into battle. Multiplayer with friends over WebSockets.

**Status:** Milestone 1 (project setup and core architecture) complete.

![Milestone 1: Stone Age valley](docs/milestone-1.png)

## Project goals

Empire States combines three kinds of game that rarely meet: the sweep through history
of *Empire Earth*, the city simulation of *Cities: Skylines*, and the hands-on feel of a
first-person game.

### Vision

- **Stone Age to the future.** Every game starts with a handful of people, huts and a
  fire. Players advance through eras based on real historical periods, and each one
  changes both the army and the city: villages become walled towns, then factory cities,
  then modern metropolises. See [Eras and the technology tree](#eras-and-the-technology-tree).
- **A city that matters.** The city is a real simulation, not just a unit factory.
  Road layout, housing, food, and services decide how productive and happy the
  population is, and a well-planned city is what wins wars.
- **Be there in person.** Players can drop from the overhead view into a first-person
  leader at any moment: walk the streets they built, gather and fight by hand,
  lead troops into battle, and deal with problems on the ground.
- **Play with friends.** Multiplayer over WebSockets: build side by side, trade, or
  fight each other, with leaders able to meet face to face on the battlefield.
- **Runs in a browser.** No install: share a link and play.

### Core design pillars

1. **City and war feed each other.** Logistics link the two halves: supply lines, roads,
   rail and ports move resources to the front, so a traffic jam at home slows an army
   abroad, and losing a district to a raid really hurts.
2. **First person must be worth it.** The leader avatar has to matter, not just look nice:
   boosting morale when leading troops, scouting, negotiating with rival leaders, fixing
   a crisis such as a fire or riot in person, and gathering by hand in the early ages.
3. **People have consequences.** Hungry, sick, homeless or overworked people produce less,
   recruit fewer soldiers, and can cause unrest during long wars.
4. **The city keeps running.** The simulation never pauses while the player is in first
   person; automation and governors handle the day-to-day.
5. **History has a face.** A dynasty system lets players carry on through an heir when
   their leader dies or an era passes, so each epoch has a new character to play.

### Eras and the technology tree

**Each player chooses a historical empire at the start of a match, and that empire
dictates their technology tree.** Every empire's tree follows its own real history: its
writing system, religion, laws, economy, military, and the order in which it discovered
things. Era timing can differ between empires too, as it did in history; for example,
bronze working and writing arrived at different times in different regions.

An era doesn't last a fixed amount of time. **It lasts until a civilization has achieved
what its empire's tree requires for that era**, so a focused player can move on quickly
while a struggling one stays longer. Eras follow real historical periods, and each tree is
grounded in what people actually discovered, believed and built.

The tree is more than inventions. Each era has requirements across several branches:

| Branch | Covers |
| --- | --- |
| **Technology** | tools, materials, agriculture, construction, energy, medicine |
| **Religion and belief** | belief systems, rituals, sacred sites, religious institutions |
| **Law and governance** | leadership, law codes, rights, administration, forms of government |
| **Economy and trade** | exchange, money, markets, banking, labour, industry |
| **Society and culture** | language, writing, education, art, social organization |
| **Military** | weapons, armour, tactics, fortifications, logistics |

Planned eras, with general examples of historically based items. Each empire's tree uses
its own versions, names and order:

| Era | Approx. period | Example items |
| --- | --- | --- |
| Paleolithic | before ~10,000 BCE | controlled fire, stone tools, hunting and gathering, burial rites, kin-group elders, gift exchange |
| Neolithic | ~10,000–3,300 BCE | farming, animal domestication, pottery, permanent villages, ancestor and fertility worship, chiefdoms, food surpluses and storage |
| Bronze Age | ~3,300–1,200 BCE | bronze smelting, the wheel, writing (cuneiform, hieroglyphs), temple priesthoods, written law codes (Ur-Nammu, Hammurabi), city-states, silver by weight as money |
| Iron Age | ~1,200–500 BCE | iron working, alphabets, coinage, early empires, new philosophies and religions, standing armies |
| Classical | ~500 BCE–500 CE | engineering (aqueducts, roads), philosophy, codified civil law, republics and empires, long-distance trade routes |
| Medieval | ~500–1500 | feudalism, guilds, monasteries and universities, charters of rights (Magna Carta), castles, banking houses |
| Early Modern | ~1500–1750 | printing, navigation and exploration, gunpowder armies, joint-stock companies, the Reformation, scientific method |
| Industrial | ~1750–1900 | steam power, factories, railways, labour laws, central banks, mass education |
| Modern | ~1900–1990 | electricity, flight, mass media, welfare states, international institutions, mechanised warfare |
| Information | ~1990–present | computing, the internet, global finance, digital rights |
| Future | speculative | clearly marked as imagined: what could come next |

Design rules for the tree:

- **You play one empire for the whole match.** Many famous empires appear late in history,
  so an empire's earlier eras are drawn from the earlier peoples of its region. Rome, for
  example, starts with Paleolithic and Neolithic Italy, then the Bronze and Iron Age Italic
  peoples such as the Latins, with Etruscan and Greek influences. The empire's own
  identity takes over once it historically appears.
- **Your empire is your tree.** Trees are built from a shared base of common items
  (controlled fire, farming) plus each empire's own items, replacements and ordering.
  Empires also bring their own names, art, starting region and strengths.
- **Balanced, but historical.** Empires differ in strengths and era timing. Multiplayer
  balance comes from adjusting costs and bonuses, not from rewriting history.
- **Advancing requires items from several branches,** not just technology. A civilization
  that builds iron weapons but has no laws or economy to support them can't move on.
- **Prerequisites follow history.** You need farming before cities, writing before law
  codes, and coinage before banking.
- **Some items are required to advance and others are optional**, giving bonuses or
  unlocking buildings and units, so civilizations can develop differently.
- **Religions, laws and economic systems are shown respectfully and accurately** as parts
  of how societies worked, without ranking real faiths or cultures against each other.
- **Defined as data** in `shared/` so historians and designers can review and extend it.

### Technical goals

- **Scale:** hundreds of villagers and units on screen early, aiming for thousands in
  later epochs, using instanced rendering, a fixed-timestep simulation, and moving the
  simulation into Web Workers when needed.
- **Fair multiplayer:** the server becomes authoritative. Clients send commands, the
  server runs the shared simulation, and seeded maps keep every player's world identical.
- **Data-driven content:** resources, buildings, units and epochs are defined as data in
  `shared/`, so new content doesn't need engine changes.
- **Art direction: mid-to-high poly, not low-poly.** Detailed, realistic-leaning models
  with PBR materials, built to hold up close in first person. The current flat-shaded
  props are temporary placeholders generated in code.
- **Detailed art at RTS scale:** every model ships with levels of detail (LODs) swapped by
  distance, distant trees become impostors, and assets use glTF with meshopt/Draco
  compression and KTX2 textures. Instanced rendering keeps repeated objects cheap.
  Polygon and texture budgets are set by benchmarking on an Apple Silicon Mac.

### How we get there

Build small and prove the fun first. The first target is a playable **Stone Age prototype**
(Milestones 1–6 below): one era, with the overhead view, the first-person view and the
switch between them all working. More epochs, deeper city simulation and full
multiplayer battles come once that core is fun.

### Open questions

- **Pacing in multiplayer:** city-builders are slow and RTS games are fast. Options include
  slower match speeds, a pausable planning layer, or safe core cities with fighting at
  the borders.
- **How the dynasty system handles the passage of time,** since an era can span centuries
  of history but only part of a match.
- **Which empires to launch with** (aiming for 4–6 from different regions).
- **What an empire looks like after it historically ended,** for example Rome in the
  Industrial era.
- **Match size:** how many players per game, and on how big a map.

## Stack

| Part | Tech |
| --- | --- |
| Rendering | [three.js](https://threejs.org) (WebGL) |
| Language | TypeScript everywhere |
| Client dev server / build | [Vite](https://vite.dev) |
| Multiplayer server | Node.js + [ws](https://github.com/websockets/ws) |
| Shared code | `@empire/shared`: protocol, resource and building definitions |
| Planned | Rapier (physics), recast-navigation-js (pathfinding), glTF + KTX2 asset pipeline |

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
