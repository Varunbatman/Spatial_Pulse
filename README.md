# SpatialPulse — Floorplan & Anomaly Analyzer

A full-stack MERN tool (plain JavaScript) that finds crowded spots in a building from tens of thousands of anonymous location pings, and shows them on a smooth, zoomable map.

## What is this project for?

Places like airports, malls and stadiums can collect **tens of thousands of indoor location points** `(x, y)` from visitors' devices. The question is: *where are people bunching up, and is it a problem?*

## What problem does it solve?

| Problem | How SpatialPulse solves it |
|---|---|
| Drawing 25,000+ dots with normal page elements (DOM) freezes the browser | Draws everything on one HTML5 `<canvas>`, so it stays smooth |
| Searching the database for "points in this area" gets slow as data grows | Uses a MongoDB index so area queries stay fast (you can switch it on/off and see the difference) |
| Raw dots don't tell you *where the real crowds are* | Runs **DBSCAN** clustering to group dense dots, ignore stray ones, and label each crowd `Normal`, `Moderate` or `Critical` |

## Main features

- Generate 25,000 or 50,000 realistic fake pings (random foot traffic + congestion hotspots)
- Pan, zoom, and drag a box on the map to inspect any area
- Compare database speed with the index **ON vs OFF** for the same box
- Tune DBSCAN with `epsilon` and `minPoints` sliders
- See cluster centres and outlines drawn directly on the map
- Live metrics: query time, points in zone, clusters found, Critical vs Moderate count

## Tech stack

**Backend:** Node.js, Express, Mongoose · **Database:** MongoDB (via Docker) · **Frontend:** React (Vite), Tailwind CSS, native Canvas

## Quick start

```bash
docker compose up -d                 # start MongoDB
cd server && npm install && npm run dev     # API on :5000
cd client && npm install && npm run dev     # UI on :5173
```

Then open http://localhost:5173 and click **Simulate 25,000 Pings**.

Step-by-step setup: **[HOW_TO_RUN.md](HOW_TO_RUN.md)** · Learn the code: **[CODE_WALKTHROUGH.md](CODE_WALKTHROUGH.md)** · Full usage guide: **[docs/SETUP_AND_USAGE.md](docs/SETUP_AND_USAGE.md)**
Sample data to try: **[sample-data/](sample-data/)**
Pushing to GitHub: **[docs/GITHUB_PUSH.md](docs/GITHUB_PUSH.md)**

## Project structure

```
spatialpulse/
├── docker-compose.yml          # MongoDB 7
├── README.md
├── docs/                       # setup + GitHub guides
├── sample-data/                # ready-made 25k dataset + generator
├── server/
│   └── src/
│       ├── index.js            # Express app + Mongo connection
│       ├── models/Ping.js      # schema + {x:1, y:1} compound index
│       ├── services/simulator.js   # synthetic data (80% noise / 20% hotspots)
│       ├── services/dbscan.js      # grid-accelerated DBSCAN + severity
│       └── routes/pings.js     # /seed, GET /, /analyze-zone
└── client/
    └── src/
        ├── App.jsx             # state + data flow
        ├── api.js, floorplan.js
        └── components/
            ├── FloorplanCanvas.jsx   # canvas, pan/zoom/select, overlays
            └── ControlPanel.jsx      # buttons, toggle, sliders, metrics
```

## API

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/pings/seed` `{count}` | Clear data, generate and `insertMany`; returns insert time in ms |
| GET | `/api/pings?limit=` | Points for the canvas as a flat `[x,y,status,...]` array (random sample if the DB has more than `limit`) |
| POST | `/api/pings/analyze-zone` | Box query (index ON/OFF) + DBSCAN; returns `queryTimeMs`, `totalPoints`, `clusters`, `noiseCount` (plus `docsExamined` and per-point labels for colouring) |

## Severity rules

Each cluster gets a density = points per 100 square units inside its bounding box.
`Critical` ≥ 18, `Moderate` ≥ 8, otherwise `Normal`. The thresholds live in `SEVERITY_THRESHOLDS` in `server/src/services/dbscan.js`.

## Interview talking points

- **Index vs scan:** without an index MongoDB checks every document, O(N). A `{x:1, y:1}` B-tree index narrows the search, roughly O(log N + k), where k is the number of matches.
- **DBSCAN:** a point with at least `minPoints` neighbours within `epsilon` is a "core" point; clusters grow outward from core points; everything left over is noise. No need to guess the number of clusters up front.
- **Canvas speed:** one draw surface instead of 25,000 elements, batched drawing by colour, and skipping points outside the current view.
