# SpatialPulse — Code Walkthrough (in plain English)

This guide explains **what each file does and why**, so you can learn it and describe it in an interview.
The project is plain **JavaScript** (no TypeScript). Files ending in `.js` are normal JavaScript; files ending in `.jsx` are JavaScript with HTML-like tags (that's how React draws the screen).

---

## 1. The big picture

```
 Browser (React)                    Server (Node + Express)              Database (MongoDB)
 ───────────────                    ───────────────────────              ──────────────────
 "Simulate 25,000"  ──POST /seed──▶  make fake points  ──insertMany──▶   stores pings
 draw map on canvas ◀─GET /pings───  read all points   ◀──find()─────
 drag a box         ──POST /analyze─▶ find points in box ──find+hint──▶  index OR full scan
 colour clusters    ◀─ clusters ────  run DBSCAN on those points
```

Three ideas make the project special:

1. **Canvas drawing**: one `<canvas>` instead of 25,000 HTML elements, so it stays fast.
2. **Database index**: MongoDB finds "all points inside this box" without reading every record.
3. **DBSCAN**: an algorithm that finds crowds (dense groups of dots) and ignores lonely dots.

---

## 2. JavaScript cheat-sheet (things you'll see in the code)

| You see | It means |
|---|---|
| `const x = 5` | a variable that won't be reassigned. `let` is one that will. |
| `(a, b) => a + b` | an **arrow function** (a short function). |
| `async` / `await` | "wait for this slow thing (database, network) to finish, then continue". |
| `const { x, y } = point` | **destructuring**: pull `x` and `y` out of an object. |
| `` `Hello ${name}` `` | a **template string**: puts a variable inside text. |
| `a ?? b` | use `a`, but if it's missing use `b`. |
| `import ... from ...` | bring code in from another file or package. |
| `<div className="p-4">` | **JSX**: HTML-like tags inside JavaScript. `className` is HTML's `class`. |
| `useState` | React: remember a value; the screen updates when it changes. |
| `useEffect` | React: run some code when something changes (or on first load). |
| `useRef` | React: a box to store a value that does **not** trigger a redraw. |

---

## 3. Folder map

```
server/src/
  index.js              starts the server and connects to MongoDB
  models/Ping.js        what one data point looks like + the database index
  services/simulator.js makes fake data
  services/dbscan.js    the clustering algorithm
  routes/pings.js       the 3 API endpoints

client/src/
  main.jsx              starts React
  App.jsx               the "brain": holds the state, calls the API
  api.js                small helper functions that call the server
  floorplan.js          names and positions of the labelled zones
  components/FloorplanCanvas.jsx   the map: drawing, zoom, pan, select
  components/ControlPanel.jsx      the side panel: buttons, sliders, numbers
```

---

## 4. Backend, file by file

### `models/Ping.js` — one data point + the index

A **Ping** is one anonymous location reading:

```js
{ x: 512.4, y: 148.9, deviceHash: "a1b2c3d4e5f60718", status: "anomaly", timestamp: ... }
```

The most important line in the whole backend:

```js
pingSchema.index({ x: 1, y: 1 });
```

**What is an index?** Think of a book. Without an index, to find "DBSCAN" you read every page (slow). With an index at the back, you jump straight to the right page. This line tells MongoDB to build that "index at the back" for the `x` and `y` fields, so a box search (`x between 100 and 200 AND y between 300 and 400`) jumps to the matching points instead of checking all 25,000.

### `services/simulator.js` — fake data

Goal: look like a real airport.

- **80%** of points are **random**: `x = Math.random() * 1000` (spread evenly = background foot traffic).
- **20%** of points are **hotspots**: placed around a centre using a **bell curve** (Gaussian), so most points land near the centre and fewer further away. This looks like a real crowd at a gate.

```js
x = clamp(h.x + randn() * h.sigma);   // centre + random bell-curve offset
```

`randn()` makes the bell-curve number; `sigma` controls how wide the crowd is; `clamp` keeps the point inside 0–1000.

Each run picks **4 to 6** hotspots at random from a list of 6 named places (Gate A, Security Checkpoint, ...).

### `services/dbscan.js` — finding the crowds

**DBSCAN in one sentence:** *a dot is part of a crowd if it has enough close neighbours, and crowds grow by linking neighbouring dots together.*

It has two settings:

- `epsilon` = how close counts as "close" (a radius).
- `minPoints` = how many neighbours (including itself) make a dot "dense".

Three kinds of dots:

| Type | Meaning |
|---|---|
| **Core** | has at least `minPoints` dots within `epsilon` |
| **Border** | not dense itself, but sits next to a core dot, so it joins that crowd |
| **Noise** | neither, so it's a lonely dot and gets ignored |

**Steps the code follows:**

1. Pick an unvisited dot. Count its neighbours within `epsilon`.
2. Too few? Mark it **noise** (it might be rescued later as a border dot).
3. Enough? Start a **new cluster**. Add all its neighbours to a to-do queue.
4. Go through the queue. Every neighbour that is also dense adds *its* neighbours to the queue. The crowd keeps growing until nothing new is reachable.
5. Repeat for the next unvisited dot.

**The speed trick** (great for interviews). Checking "who is near me?" against all N dots for every dot is N × N = hundreds of millions of comparisons. Instead the code sorts dots into a **grid of square cells** as wide as `epsilon`:

```js
const key = (cx, cy) => cx * 100003 + cy;     // a number that names a grid cell
```

To find neighbours of a dot, it only looks at its own cell and the 8 cells around it (a 3×3 block). That's a handful of dots instead of 25,000, so the whole run takes roughly **O(N)** instead of O(N²). On the sample data it runs in about 100 ms.

**After clustering,** each crowd gets summary numbers:

- `centroid`: the average x and y (the crowd's centre)
- `pointCount`: how many dots
- `boundingBox`: smallest rectangle around it
- `density`: dots per 100 square units inside that rectangle
- `severity`:

```js
if (density >= 18) return "Critical";
if (density >= 8)  return "Moderate";
return "Normal";
```

(These thresholds are in `SEVERITY_THRESHOLDS`; change them to taste.)

### `routes/pings.js` — the 3 endpoints

**1. `POST /api/pings/seed`**
Deletes old data, makes new fake points, saves them all at once with `Ping.insertMany(...)`, and measures how long the insert took. That's the "ingestion speed" you see in the UI.

**2. `GET /api/pings`**
Sends all points to the browser for drawing. To keep it small it sends one flat list, `[x, y, status, x, y, status, ...]`, instead of 25,000 objects. If there are more points than `limit`, it takes a random sample.

**3. `POST /api/pings/analyze-zone`** — the main one:

```js
const filter = { x: { $gte: minX, $lte: maxX }, y: { $gte: minY, $lte: maxY } };
const hint   = useIndex ? { x: 1, y: 1 } : { $natural: 1 };
const found  = await Ping.find(filter).hint(hint);
```

- `filter` says "x between minX and maxX, and y between minY and maxY" (your drawn box).
- `.hint({ x: 1, y: 1 })` forces MongoDB to **use the index**.
- `.hint({ $natural: 1 })` forces it to **read the whole collection in order** (no index). Same question, two different methods, so you can compare the time.

The code times the query with `performance.now()` before and after. It also asks MongoDB's `explain()` how many documents it had to examine: with the index that's roughly the number of matches; without it, it's everything. Then it runs DBSCAN on the found points and returns clusters, noise count and timings.

### `index.js`
Sets up Express (the web server), turns on JSON handling, mounts the routes, connects to MongoDB, makes sure the index exists, and starts listening on port 5000.

---

## 5. Frontend, file by file

### `App.jsx` — the brain

It holds everything the screen needs in React **state**: the points, the selected box, the analysis result, the slider values, the index ON/OFF switch.

The key idea: whenever the **box**, **index switch**, or a **slider** changes, this effect re-runs the analysis:

```js
useEffect(() => {
  if (!zone) return;
  const timer = setTimeout(async () => {
    const res = await api.analyzeZone({ ...zone, useIndex, epsilon, minPoints });
    setAnalysis(res);
  }, 200);
  return () => clearTimeout(timer);
}, [zone, useIndex, epsilon, minPoints]);
```

The `setTimeout` of 200 ms is a **debounce**: if you drag a slider quickly, it waits until you pause, so you don't send 50 requests.

It also remembers the last query time for **Index ON** and **Index OFF** so the panel can show them side by side.

### `FloorplanCanvas.jsx` — the map

**Two coordinate systems.** The data lives in "world" units (0 to 1000). The screen is in pixels. Every point is converted with one formula:

```js
screenX = worldX * scale + ox;
screenY = worldY * scale + oy;
```

- `scale` = zoom level (pixels per world unit)
- `ox, oy` = how far the map is shifted (panning)

So **zoom** changes `scale` and **pan** changes `ox, oy`. That's all.

**Zooming toward the mouse.** Naively changing `scale` would zoom toward the corner. To keep the point under your cursor fixed:

```js
const next = clamp(v.scale * Math.exp(-e.deltaY * 0.0015), v.minScale, v.maxScale);
const wx = (x - v.ox) / v.scale;   // which world point is under the mouse?
v.scale = next;                    // apply the new zoom
v.ox = x - wx * next;              // shift so that world point is still under the mouse
```

(The y direction does the same with `oy`.)

**Drawing, in order** (back to front):
floor → grid lines → labelled zones → dots → cluster-coloured dots → cluster boxes and centres → your selection rectangle.

**Why it stays fast (60 FPS):**

1. **One canvas**, not 25,000 page elements. The browser's layout engine would choke on that many elements.
2. **Batching by colour.** All normal dots are drawn together, then all anomaly dots, so the colour is only set a few times, not 25,000 times.
3. **Culling.** Dots outside the visible area are skipped.
4. **Typed arrays** (`Float32Array`): compact lists of numbers that are quick to loop over.
5. **`requestAnimationFrame`.** Many mouse events in one frame trigger just one redraw.
6. **Data prepared once.** Splitting points by colour/cluster happens when data changes, not on every frame.
7. **`useRef` for live values** (zoom, pan, drag). Changing a ref doesn't make React re-render, so mouse moves don't cause slow component updates.

**Mouse controls:**

| Action | What happens in code |
|---|---|
| Wheel | zoom formula above |
| Space + drag, or right-drag | change `ox, oy` by how far the mouse moved |
| Left-drag | draw a dashed rectangle; on release, convert its corners from pixels back to world units and call `onSelect(box)` |

### `ControlPanel.jsx`
Just the side panel. It receives values and functions from `App.jsx` as **props** and shows them: buttons, the index switch, sliders, the metrics card and the cluster list. It contains no database or algorithm logic.

### `api.js`
Three tiny functions (`getPings`, `seed`, `analyzeZone`) that wrap `fetch()` calls to the server. The Vite dev server forwards any `/api/...` request to `localhost:5000`, so the browser never has to deal with CORS.

---

## 6. What happens when you click and drag a box (end to end)

1. `FloorplanCanvas` turns the mouse rectangle into world coordinates and calls `onSelect(box)`.
2. `App` stores the box → the `useEffect` fires after 200 ms.
3. `api.analyzeZone` sends the box, epsilon, minPoints and the index choice to the server.
4. The server queries MongoDB (with or without the index) and times it.
5. DBSCAN runs on the returned points.
6. The server sends back clusters, noise count, timings, and a label for each point.
7. `App` saves the result → the canvas redraws with coloured clusters, and the panel shows the numbers.

---

## 7. Interview questions and short answers

**Why a compound index on (x, y)?**
Box queries filter on both fields. The index keeps points sorted by x, then y, so MongoDB can jump to the right region instead of scanning everything.

**Complexity of indexed vs. unindexed?**
No index: a full scan, **O(N)**. B-tree index: **O(log N + k)**, where k is the number of matching points.

**Why not an actual geospatial (2dsphere) index?**
`2dsphere` is built for latitude/longitude on a sphere. Indoor floorplan coordinates are flat, so a plain compound index is simpler and enough. (A `2d` index or a `$geoWithin` box query would be the alternative.)

**Why DBSCAN instead of k-means?**
DBSCAN doesn't need the number of clusters in advance, finds odd-shaped crowds, and labels stray points as noise. K-means forces every point into a cluster.

**What are DBSCAN's weaknesses?**
It's sensitive to `epsilon` and `minPoints` (try the sliders: too small loses crowds, too big merges them), and it struggles when crowds have very different densities.

**Why canvas instead of DOM or SVG?**
DOM and SVG create one object per point; 25,000+ objects make layout and painting slow. Canvas is just pixels: you paint and forget.

**How did you speed up DBSCAN?**
A grid with cell size `epsilon` limits each neighbour search to 9 cells, taking the algorithm from O(N²) toward O(N) on evenly spread data.

**Why send points as a flat array?**
A flat list of numbers is much smaller to send and parse than 25,000 `{x, y, status}` objects.

**What is `explain()` used for?**
It reports how MongoDB ran the query; `totalDocsExamined` shows how many documents it touched, which proves what the index saves.

**What would you improve next?**
Streaming results, caching, server-side clustering for the full dataset at once, a heatmap layer, and tests for the algorithm.

---

## 8. Experiments to try (to understand it by doing)

1. **Set minPoints very low (3)** → hundreds of tiny fake clusters appear in the background noise. Lesson: `minPoints` must beat the background density.
2. **Raise epsilon to 50** → neighbouring crowds merge into one.
3. **Select a tiny box, flip index ON/OFF** → watch "docs examined" (hundreds with the index vs. the whole 50,000 without).
4. **Simulate 50,000 pings** → the index vs. scan gap gets bigger.
5. **Open `dbscan.js`, change `critical: 18` to `30`** → restart the server and watch Critical clusters turn Moderate.
6. **In `FloorplanCanvas.jsx`, change `"#f59e0b"`** (the anomaly colour) → refresh and see the dots change colour.
