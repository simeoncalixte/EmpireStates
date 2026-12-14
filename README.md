# Empire States

A browser game that mixes city-building, real-time strategy and first-person play.
Start in the Stone Age with a few huts and grow your people through the ages, switching
between an overhead view to plan and build and a first-person view to walk your
streets and lead your people into battle. Multiplayer with friends over WebSockets.

**Status:** Milestone 1 complete, plus the start screen, an Earth-like globe of 16 × 8 regions (each up to 6 × 6 km) with oceans, seas and islands, varied borders with gates, fog of war, detailed terrain with four tree species, a multiplayer lobby, and a 20,000-unit stress test.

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

### A global world

The game combines *Empire Earth*'s wars across a whole world with *Cities: Skylines*'
detailed city-building. To do both at once, the world is a **globe of 16 × 8 regions**,
each a full map of the chosen size (a Large globe is about 66 × 33 km):

- **Earth-like geography.** Regions are laid out like a flattened map of the Earth: the
  Americas, Europe and Africa, Asia, Australia, polar ice, and the oceans between them
  (about 60% of the globe is ocean or sea, with island chains like the Caribbean,
  Indonesia and Japan). Each seed varies the land a little, so no two globes are identical.
- **You start at your empire's real capital** (Rome in Italy, the Inca in the Andes,
  the Mongols on the steppe). The *Homeland* map type keeps that real terrain; choosing
  another map type changes your home region's terrain.
- **Region types:** continental, river valley, highlands, steppe, coast, desert, jungle,
  tundra, archipelago, and open ocean.
- **Borders** between regions vary: open country you can cross anywhere, rivers with a
  ford, rolling hills, mountain ranges with a pass, or sea with a land bridge between
  island regions. Each border has one marked **gate**, the natural entry and exit point
  and the choke point where wars are fought.
- **It wraps like a globe.** Sail west across the Pacific from Asia and you reach the
  Americas. North and south end in polar seas. (North–south wrapping can be switched on
  with `WRAP_NORTH_SOUTH` in `WorldLayout.ts`.)
- **One region in focus at a time.** The focused region is drawn in full detail (every
  tree, building and unit). Regions one and two steps away are drawn at low resolution,
  so you always see the land beyond your borders.
- **Travel seamlessly.** Click a gate label, a neighbouring region's land, or a cell on
  the world map. The camera flies through the pass while the destination is generated in
  the background, then switches to full detail. Distant regions fade across.
- **Fog of war.** Every region starts unexplored (dark). Your buildings, units and
  scouting parties reveal what's around them; areas you've seen stay dimmed when no one is
  watching, and enemy units are only shown where you can currently see them.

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

### Playable empires

Players choose from **50 of history's dominant empires**, picked for territory, influence
and staying power, and spread across every inhabited region. The list lives in
[`shared/src/empires.ts`](shared/src/empires.ts) and is a draft open to review. Dates are
approximate, and historians date several of these differently.

"Own identity from" is the era in which the empire itself appears. Before that, its tree
follows the earlier peoples of its homeland.

| # | Empire | Homeland | Historical period | Own identity from |
| --- | --- | --- | --- | --- |
| | **Near East & Mediterranean** | | | |
| 1 | Akkadian Empire | Mesopotamia (Iraq) | c. 2334–2154 BCE | Bronze Age |
| 2 | Egyptian Empire (New Kingdom) | Nile valley (Egypt) | c. 1550–1070 BCE | Bronze Age |
| 3 | Hittite Empire | Anatolia (Turkey) | c. 1650–1180 BCE | Bronze Age |
| 4 | Babylonian Empire | Mesopotamia (Iraq) | c. 1894–539 BCE (two main periods) | Bronze Age |
| 5 | Neo-Assyrian Empire | Northern Mesopotamia (Iraq) | 911–609 BCE | Iron Age |
| 6 | Achaemenid Persian Empire | Persia (Iran) | 550–330 BCE | Iron Age |
| 7 | Carthaginian Empire | North Africa (Tunisia) | c. 650–146 BCE | Iron Age |
| 8 | Macedonian Empire | Macedonia (northern Greece) | 336–323 BCE (under Alexander) | Classical |
| 9 | Roman Empire | Italy | 27 BCE–476 CE (Republic from 509 BCE) | Iron Age |
| 10 | Sasanian Empire | Persia (Iran) | 224–651 | Classical |
| 11 | Byzantine Empire | Anatolia and the Balkans | 330–1453 | Classical |
| | **Africa** | | | |
| 12 | Kingdom of Kush | Nubia (Sudan) | c. 1070 BCE–350 CE | Iron Age |
| 13 | Aksumite Empire | Ethiopia and Eritrea | c. 100–940 | Classical |
| 14 | Ghana Empire | West Africa (Mauritania and Mali) | c. 300–1200 | Classical |
| 15 | Mali Empire | West Africa (Mali) | c. 1235–1670 | Medieval |
| 16 | Songhai Empire | West Africa (Niger River) | c. 1464–1591 | Medieval |
| 17 | Ethiopian Empire | Ethiopian Highlands | 1270–1974 | Medieval |
| | **South Asia** | | | |
| 18 | Maurya Empire | Ganges plain (India) | c. 322–185 BCE | Classical |
| 19 | Gupta Empire | Northern India | c. 320–550 | Classical |
| 20 | Chola Empire | Southern India (Tamil Nadu) | 848–1279 | Medieval |
| 21 | Vijayanagara Empire | Southern India (Deccan) | 1336–1646 | Medieval |
| 22 | Mughal Empire | Northern India | 1526–1857 | Early Modern |
| 23 | Maratha Empire | Western India (Maharashtra) | 1674–1818 | Early Modern |
| | **East Asia** | | | |
| 24 | Han Dynasty | China | 202 BCE–220 CE | Classical |
| 25 | Tang Dynasty | China | 618–907 | Medieval |
| 26 | Song Dynasty | China | 960–1279 | Medieval |
| 27 | Ming Dynasty | China | 1368–1644 | Medieval |
| 28 | Qing Dynasty | China and Manchuria | 1644–1912 | Early Modern |
| 29 | Empire of Japan | Japan | 1868–1947 | Industrial |
| | **Southeast Asia** | | | |
| 30 | Khmer Empire | Cambodia | 802–1431 | Medieval |
| 31 | Srivijaya | Sumatra (Indonesia) | c. 650–1275 | Medieval |
| 32 | Majapahit Empire | Java (Indonesia) | 1293–c. 1527 | Medieval |
| | **Central Asian steppe** | | | |
| 33 | Göktürk Khaganate | Mongolia and Central Asia | 552–744 | Medieval |
| 34 | Mongol Empire | Mongolia | 1206–1368 | Medieval |
| 35 | Timurid Empire | Central Asia (Uzbekistan) | 1370–1507 | Medieval |
| | **Islamic world** | | | |
| 36 | Umayyad Caliphate | Syria | 661–750 | Medieval |
| 37 | Abbasid Caliphate | Mesopotamia (Iraq) | 750–1258 | Medieval |
| 38 | Seljuk Empire | Persia and Anatolia | 1037–1194 | Medieval |
| 39 | Ottoman Empire | Anatolia (Turkey) | c. 1299–1922 | Medieval |
| 40 | Safavid Empire | Persia (Iran) | 1501–1736 | Early Modern |
| | **Europe** | | | |
| 41 | Holy Roman Empire | Central Europe (Germany) | 800/962–1806 | Medieval |
| 42 | Portuguese Empire | Portugal | 1415–1999 | Medieval |
| 43 | Spanish Empire | Spain | 1492–1976 | Early Modern |
| 44 | British Empire | Britain | late 1500s–1997 | Early Modern |
| 45 | French Empire | France | 1534–1980 (colonial); 1804–1815 (Napoleonic) | Early Modern |
| 46 | Dutch Empire | Netherlands | 1602–1975 | Early Modern |
| 47 | Habsburg Monarchy (Austria) | Austria and Central Europe | 1526–1918 | Early Modern |
| 48 | Russian Empire | Russia | 1721–1917 | Early Modern |
| | **Americas** | | | |
| 49 | Aztec Empire | Valley of Mexico | 1428–1521 | Medieval |
| 50 | Inca Empire | Andes (Peru) | 1438–1533 | Medieval |

Notes on the roster:

- **Empires from the same homeland share their early history.** The five Chinese dynasties,
  for example, all start from Stone Age China and diverge later, so their early eras will
  look alike.
- **Trees will be built in waves.** All 50 are planned, but each needs a full historically
  researched tree and its own art, so empires become playable in batches, starting with a
  small set for the prototype.

### Technical goals

- **Scale: at least 20,000 units plus players** in a match, across a world of 25 regions
  (up to 30 × 30 km in total), with hundreds of thousands of trees, rocks and bushes per region. Units and resources live in typed
  arrays and are drawn with instancing; the simulation moves into Web Workers when needed.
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
- **Which empires come first:** which handful of the 50 to build complete trees and art
  for in the first wave.
- **Claiming regions:** whether regions are unlocked by expanding (as in Cities: Skylines),
  by conquest, or both, and how armies move between regions you aren't watching.
- **What an empire looks like after it historically ended,** for example Rome in the
  Industrial era.

## Stack

| Part | Tech |
| --- | --- |
| Rendering | [three.js](https://threejs.org) (WebGL) |
| Language | TypeScript everywhere |
| Client dev server / build | [Vite](https://vite.dev) |
| Multiplayer server | Node.js + [ws](https://github.com/websockets/ws) |
| Shared code | `@empire/shared`: protocol, empires, eras, maps, resources and buildings |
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
   The game opens at <http://localhost:5173> on the start screen, and the server listens
   on port 3001. To try multiplayer, choose **Multiplayer → Connect** in two browser tabs.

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

### Start screen

- **Campaign:** chapters that follow one empire through history. Chapter I, *The First
  Fire* (Paleolithic), is an early preview; later chapters are listed as coming soon.
- **Free Play:** pick any of the 50 empires, a map type, a map size and a seed, and
  optionally spawn 1,000 / 5,000 / 20,000 test units to check performance.
- **Multiplayer:** connect to a server, then in the lobby each player picks an empire and
  readies up; the host chooses the map and starts the match. Every client generates the
  same world from the host's settings, and each player starts at their own town site.
- **Settings:** player name, graphics quality (low / medium / high: shadows, resolution
  and view distance), field of view, mouse sensitivity, invert Y and the performance panel.
  Saved in the browser.

### Maps

Each match is a globe of 16 × 8 regions. The map size sets the size of each region, and
the map type sets your home region's terrain (*Homeland* = your empire's real terrain).

| Type | Character |
| --- | --- |
| Homeland | your empire's real terrain, from the globe |
| Continental | rolling grassland and forests, lakes, mountain ranges between regions |
| River Valley | a great river across fertile lowlands, hills and mountains on either side |
| Highlands | rugged mountains and high valleys |
| Archipelago | islands of every size in a shallow sea |
| Steppe | vast open grassland with few trees |
| Coast | an ocean shore rising into hills and mountains inland |
| Desert | dunes, rocky mesas and rare oases |
| Jungle | dense tropical forest, rivers and swamps |
| Tundra | cold, snowy plains and hills with hardy pines |

| Size | Region | Whole globe | Terrain grid | Players |
| --- | --- | --- | --- | --- |
| Small | 1 × 1 km | 16 × 8 km | 1 m | 1–2 |
| Medium | 2 × 2 km | 33 × 16 km | 2 m | up to 4 |
| Large | 4 × 4 km | 66 × 33 km | 2 m | up to 8 |
| Huge | 6 × 6 km | 98 × 49 km | 3 m | up to 8 |

### Controls

- Left-drag: rotate camera
- Right-drag: pan (faster when zoomed out)
- Scroll: zoom, all the way out to see the whole region and its neighbours
- Click a gate label, a neighbouring region or a world-map cell: travel there
- M: show or hide the world map
- F: become your leader (first person) and back to the overhead view
- In first person: click to look around (mouse), WASD or arrows to walk, Shift to run,
  Space to jump. Trees, rocks and buildings block you; you can wade into shallow water
  but not swim yet.
- Esc: pause menu
- `` ` ``: toggle the performance panel

## Project layout

```
client/                 three.js game (Vite)
  src/
    app/                start screen flow, settings
    core/               game loop, rendering, input, ECS, game state, match setup
    world/              world layout, regions, borders and gates, map types, chunked
                        terrain, resources, fog of war, region generation worker
    units/              unit simulation (currently the stress-test units)
    net/                WebSocket client
    ui/                 menus, empire picker, debug overlay
    player/             your leader: detailed procedural model (man or woman, looks
                        by empire region), first-person controller
    villagers/          villager AI (Milestone 4)
server/                 Node WebSocket server
  src/
    index.ts            HTTP + WebSocket entry point
    GameServer.ts       lobby, match start, messages, tick loop
shared/                 code used by both client and server
  src/
    protocol.ts         message types, validation
    empires.ts          the 50 playable empires
    eras.ts             the 11 historical eras
    maps.ts             map types, sizes, match settings
    resources.ts        wood / stone / food
    buildings.ts        building definitions and costs
```

## Architecture notes

- **Fixed-timestep loop** (`client/src/core/GameLoop.ts`): the simulation runs at 30 steps
  per second no matter the frame rate, and rendering runs as fast as the browser allows.
  This keeps villagers and combat consistent across machines, which matters for multiplayer.
- **Entity-component system** (`client/src/core/ecs.ts`): game objects are entities with
  data components (`Transform`, `Building`). Systems are functions that run each step.
- **One shared GameState** holds the stockpile and population, so resources gathered
  from either view end up in one place.
- **Global world** (`client/src/world/`): `WorldLayout` defines the 16 × 8 globe from an
  Earth template (with per-seed variation), home regions from empire capitals, and gate
  positions; `GlobalWorld` keeps one region in focus, a small
  cache of fully loaded regions, and low-resolution meshes for regions up to two steps away.
- **Seamless borders**: each region's height function blends into a border function
  defined in world coordinates (`regionGen.ts`), so neighbours meet exactly. Border
  kinds: open, river, hills, mountains, sea (land bridge), and ocean (coastline).
- **Wrap-around**: regions are drawn at their nearest position around the focus
  (`GlobalWorld.arrangeAround`); after crossing the ocean edge the world re-centres and
  the camera moves by the same amount, so the switch is invisible.
- **Trees and props** (`props.ts`, `textures.ts`): four tree species (pine, broadleaf,
  birch, palm) chosen per region type and altitude and grown in stands. Trees use textured
  bark trunks and alpha-cut foliage cards (painted leaves, needle sprays and palm fronds)
  that sway in the wind and cast leafy shadows; each has a detailed and a simple version.
  Rocks and berry bushes have variants too, plus per-object colour variation.
- **Water** (`water.ts`): Gerstner-wave swell on open sea and gentle waves on lakes,
  animated ripples, Fresnel sky reflection, sun glint, colour by depth (from a per-region
  depth texture) and foam along shores and reefs.
- **Background generation**: full-detail regions are generated in a Web Worker
  (`regionWorker.ts`), so travelling never freezes the game.
- **Detailed terrain**: a heightfield covers each region (1 m on Small, 2 m on Medium and
  Large, 3 m on Huge), with metre-scale bumps. It is drawn as 16 × 16 chunks per region
  with up to five levels of detail, skirts hide seams, and a shader adds fine ground
  variation.
- **Fog of war** (`fogOfWar.ts`): a 16 m grid per region (unexplored / explored / visible),
  uploaded as a texture and applied in the terrain, water and prop shaders.
- **Resources at scale** (`ResourceField.ts`): trees, rocks and bushes live in flat typed
  arrays (a Huge map has about 300,000) and are drawn per chunk with one `InstancedMesh`
  per type; chunks beyond the view distance are hidden.
- **Units at scale** (`units/TestUnits.ts`): positions are struct-of-arrays, updated each
  simulation step and written straight into one `InstancedMesh`, so 20,000 units are one
  draw call. Real villagers and soldiers will use the same layout.
- **Seeded maps**: the same seed, type and size always produce the same world, including
  a town site for every possible player, so every player in a match sees the same map.
- **Server** (`server/`): one lobby and one match at a time. Players join, pick empires and
  ready up; the host picks the map and starts. In game it relays chat and avatar poses and
  broadcasts snapshots at 10 ticks/s. All client messages are validated. The plan is for
  the server to become authoritative: clients send commands, and the server runs the
  simulation.

## Roadmap

1. ~~Project setup and core architecture~~ ✅
2. ~~First-person walker~~ ✅ (your leader, F to switch views)
3. Overhead builder view
4. Villagers and gathering
5. ~~Switch between the overhead and first-person views~~ ✅
6. First threat (wild animals or a rival tribe)

Tracked in Jira project **OUR** (OurEmpire).
