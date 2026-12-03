# How to Set Up and Run SpatialPulse

Follow these steps in order. Total time: about 5 minutes.

## 1. Install these first

| Tool | Check it works |
|---|---|
| Node.js 18.11+ (20+ recommended) | `node -v` |
| Docker Desktop (running) | `docker -v` |
| Git | `git --version` |

## 2. Start the database

From the project folder:

```bash
docker compose up -d
```

This starts MongoDB on port 27017. Check with `docker ps` (you should see `spatialpulse-mongo`).

## 3. Start the backend (Terminal 1)

```bash
cd server
cp .env.example .env        # Windows (cmd): copy .env.example .env
npm install
npm run dev
```

Wait for these two lines:

```
MongoDB connected: mongodb://localhost:27017/spatialpulse
SpatialPulse API listening on http://localhost:5000
```

## 4. Start the frontend (Terminal 2)

```bash
cd client
npm install
npm run dev
```

Open **http://localhost:5173** in your browser.

## 5. Run your first demo

1. Click **Simulate 25,000 Pings**. Dots appear on the map.
2. Drag with the **left mouse button** to draw a box over a dense blob.
3. Look at the **Live metrics** card: query time, points in zone, clusters, Critical/Moderate counts.
4. Flip **Spatial Index ON/OFF** to compare database speed for the same box (try 50,000 pings for a bigger gap).
5. Move the **Epsilon** and **Min points** sliders to see clusters change.

**Map controls:** mouse wheel = zoom · hold Space and drag, or right-click drag = pan · left-drag = select zone · "Reset view" button = start over.

## 6. Optional: use the sample dataset instead of Simulate

```bash
docker exec -i spatialpulse-mongo mongoimport \
  --db spatialpulse --collection pings --drop < sample-data/sample-pings.ndjson
```

Refresh the page. Then set Epsilon = 10, Min points = 30 and select the whole map. You should get **5 clusters**.

## 7. Stop everything

- Press `Ctrl + C` in both terminals.
- `docker compose down` stops MongoDB (add `-v` to also delete the data).

## Common problems

| Problem | Fix |
|---|---|
| `ECONNREFUSED 27017` or "Failed to start server" | MongoDB isn't running. Run `docker compose up -d`. |
| Map is empty / red error in side panel | Backend isn't running, or no data yet. Start the backend, then click Simulate. |
| Port 5000 or 5173 already in use | Change `PORT` in `server/.env` (and the proxy target in `client/vite.config.js`), or stop the other app. |
| Index ON and OFF look the same | Data is too small. Use 50,000 pings and select a small box. |
| `docker exec` says no such container | Run `docker ps` and use the name it shows. |

More detail: [docs/SETUP_AND_USAGE.md](docs/SETUP_AND_USAGE.md) · Publishing to GitHub: [docs/GITHUB_PUSH.md](docs/GITHUB_PUSH.md)
