/**
 * DBSCAN - Density-Based Spatial Clustering of Applications with Noise.
 *
 * Idea:
 *  - A point is a CORE point if at least `minPoints` points (itself included)
 *    lie within distance `epsilon` of it.
 *  - Clusters start at a core point and grow by absorbing every point that is
 *    "density-reachable" through other core points.
 *  - Points that are not reachable from any core point are NOISE.
 *
 * Speed: a naive neighbour search is O(N) per point => O(N^2) overall.
 * Here points are hashed into a uniform grid whose cell size equals `epsilon`,
 * so each neighbour search only checks the 3x3 surrounding cells. For evenly
 * spread data this makes the whole run roughly O(N).
 */
/** Severity thresholds, expressed as points per 100 square units. Tune freely. */
export const SEVERITY_THRESHOLDS = { critical: 18, moderate: 8 };
const UNVISITED = -1;
const NOISE = 0;
const MIN_AREA = 100; // avoids dividing by ~0 for very tight clusters
function classify(density) {
    if (density >= SEVERITY_THRESHOLDS.critical)
        return "Critical";
    if (density >= SEVERITY_THRESHOLDS.moderate)
        return "Moderate";
    return "Normal";
}
function round2(v) {
    return Math.round(v * 100) / 100;
}
export function dbscan(points, epsilon, minPoints) {
    if (!(epsilon > 0))
        throw new Error("epsilon must be > 0");
    const n = points.length;
    const eps2 = epsilon * epsilon;
    const labels = new Int32Array(n).fill(UNVISITED);
    // ---- 1. Build the spatial hash grid (cell size = epsilon) ----
    const grid = new Map();
    const cellOf = (v) => Math.floor(v / epsilon);
    const key = (cx, cy) => cx * 100003 + cy;
    for (let i = 0; i < n; i++) {
        const k = key(cellOf(points[i].x), cellOf(points[i].y));
        const bucket = grid.get(k);
        if (bucket)
            bucket.push(i);
        else
            grid.set(k, [i]);
    }
    // ---- 2. Neighbour search: all points within epsilon of point i (includes i) ----
    const buffer = [];
    const regionQuery = (i) => {
        buffer.length = 0;
        const { x, y } = points[i];
        const cx = cellOf(x);
        const cy = cellOf(y);
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                const bucket = grid.get(key(cx + dx, cy + dy));
                if (!bucket)
                    continue;
                for (let b = 0; b < bucket.length; b++) {
                    const j = bucket[b];
                    const ddx = points[j].x - x;
                    const ddy = points[j].y - y;
                    if (ddx * ddx + ddy * ddy <= eps2)
                        buffer.push(j);
                }
            }
        }
        return buffer;
    };
    // ---- 3. Main loop: find core points and grow clusters ----
    let clusterCount = 0;
    const queue = [];
    for (let i = 0; i < n; i++) {
        if (labels[i] !== UNVISITED)
            continue;
        const neighbours = regionQuery(i);
        if (neighbours.length < minPoints) {
            labels[i] = NOISE; // may later be rescued as a border point
            continue;
        }
        // i is a core point: start a new cluster
        const id = ++clusterCount;
        labels[i] = id;
        queue.length = 0;
        for (let k = 0; k < neighbours.length; k++) {
            const j = neighbours[k];
            if (labels[j] === UNVISITED) {
                labels[j] = id;
                queue.push(j);
            }
            else if (labels[j] === NOISE) {
                labels[j] = id; // border point: belongs to the cluster but doesn't expand it
            }
        }
        // Expand: every core point in the queue pulls in its own neighbours
        for (let head = 0; head < queue.length; head++) {
            const q = queue[head];
            const qn = regionQuery(q);
            if (qn.length < minPoints)
                continue; // border point, stop here
            for (let k = 0; k < qn.length; k++) {
                const j = qn[k];
                if (labels[j] === UNVISITED) {
                    labels[j] = id;
                    queue.push(j);
                }
                else if (labels[j] === NOISE) {
                    labels[j] = id;
                }
            }
        }
    }
    // ---- 4. Summarise clusters ----
    const sumX = new Float64Array(clusterCount + 1);
    const sumY = new Float64Array(clusterCount + 1);
    const count = new Int32Array(clusterCount + 1);
    const minX = new Float64Array(clusterCount + 1).fill(Infinity);
    const maxX = new Float64Array(clusterCount + 1).fill(-Infinity);
    const minY = new Float64Array(clusterCount + 1).fill(Infinity);
    const maxY = new Float64Array(clusterCount + 1).fill(-Infinity);
    let noiseCount = 0;
    for (let i = 0; i < n; i++) {
        const l = labels[i];
        if (l === NOISE) {
            noiseCount++;
            continue;
        }
        const { x, y } = points[i];
        sumX[l] += x;
        sumY[l] += y;
        count[l]++;
        if (x < minX[l])
            minX[l] = x;
        if (x > maxX[l])
            maxX[l] = x;
        if (y < minY[l])
            minY[l] = y;
        if (y > maxY[l])
            maxY[l] = y;
    }
    const clusters = [];
    for (let id = 1; id <= clusterCount; id++) {
        const area = Math.max((maxX[id] - minX[id]) * (maxY[id] - minY[id]), MIN_AREA);
        const density = (count[id] / area) * 100;
        clusters.push({
            clusterId: id,
            centroid: { x: round2(sumX[id] / count[id]), y: round2(sumY[id] / count[id]) },
            pointCount: count[id],
            boundingBox: {
                minX: round2(minX[id]),
                maxX: round2(maxX[id]),
                minY: round2(minY[id]),
                maxY: round2(maxY[id]),
            },
            density: round2(density),
            severity: classify(density),
        });
    }
    return { clusters, noiseCount, labels };
}
