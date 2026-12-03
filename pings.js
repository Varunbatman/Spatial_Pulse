import { Router } from "express";
import { performance } from "node:perf_hooks";
import { Ping } from "../models/Ping.js";
import { generatePings } from "../services/simulator.js";
import { dbscan } from "../services/dbscan.js";
const router = Router();
const MAX_POINTS = 200_000;
// Small helper so async errors reach the Express error handler
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);
class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
const num = (v) => typeof v === "number" && Number.isFinite(v) ? v : null;
/* ------------------------------------------------------------------ */
/* POST /api/pings/seed  { count }                                     */
/* ------------------------------------------------------------------ */
router.post("/seed", wrap(async (req, res) => {
    const count = Math.floor(Number(req.body?.count ?? 25000));
    if (!Number.isFinite(count) || count < 1 || count > MAX_POINTS) {
        throw new HttpError(400, `count must be an integer between 1 and ${MAX_POINTS}`);
    }
    await Ping.deleteMany({});
    const genStart = performance.now();
    const { pings, hotspots } = generatePings(count);
    const generateTimeMs = performance.now() - genStart;
    const insStart = performance.now();
    await Ping.insertMany(pings, { ordered: false });
    const insertTimeMs = performance.now() - insStart;
    res.json({
        inserted: count,
        insertTimeMs: Math.round(insertTimeMs),
        generateTimeMs: Math.round(generateTimeMs),
        hotspots,
    });
}));
/* ------------------------------------------------------------------ */
/* GET /api/pings?limit=100000                                         */
/* Returns a flat array [x0, y0, s0, x1, y1, s1, ...] (s: 0 normal,    */
/* 1 anomaly). Flat arrays are far smaller/faster than objects.        */
/* ------------------------------------------------------------------ */
router.get("/", wrap(async (req, res) => {
    const limitParam = Number(req.query.limit ?? 100_000);
    const limit = Math.min(MAX_POINTS, Math.max(1, Math.floor(limitParam) || 100_000));
    const total = await Ping.estimatedDocumentCount();
    // If the DB holds more than `limit`, take a random sample; otherwise return everything.
    const docs = total > limit
        ? await Ping.aggregate([
            { $sample: { size: limit } },
            { $project: { _id: 0, x: 1, y: 1, status: 1 } },
        ])
        : await Ping.find({}, { _id: 0, x: 1, y: 1, status: 1 }).lean();
    const points = new Array(docs.length * 3);
    for (let i = 0; i < docs.length; i++) {
        points[i * 3] = docs[i].x;
        points[i * 3 + 1] = docs[i].y;
        points[i * 3 + 2] = docs[i].status === "anomaly" ? 1 : 0;
    }
    res.json({ total, returned: docs.length, points });
}));
/* ------------------------------------------------------------------ */
/* POST /api/pings/analyze-zone                                        */
/* { minX, maxX, minY, maxY, useIndex, epsilon, minPoints }            */
/* ------------------------------------------------------------------ */
router.post("/analyze-zone", wrap(async (req, res) => {
    const b = req.body ?? {};
    let minX = num(b.minX);
    let maxX = num(b.maxX);
    let minY = num(b.minY);
    let maxY = num(b.maxY);
    if (minX === null || maxX === null || minY === null || maxY === null) {
        throw new HttpError(400, "minX, maxX, minY and maxY must be numbers");
    }
    if (minX > maxX)
        [minX, maxX] = [maxX, minX];
    if (minY > maxY)
        [minY, maxY] = [maxY, minY];
    const useIndex = b.useIndex !== false;
    const epsilon = Math.min(200, Math.max(0.5, num(b.epsilon) ?? 10));
    const minPoints = Math.min(1000, Math.max(1, Math.floor(num(b.minPoints) ?? 30)));
    const filter = { x: { $gte: minX, $lte: maxX }, y: { $gte: minY, $lte: maxY } };
    const hint = useIndex ? { x: 1, y: 1 } : { $natural: 1 };
    const runQuery = () => Ping.find(filter, { _id: 0, x: 1, y: 1, status: 1 }).hint(hint).lean();
    // ---- Timed query (this is the "DB Query Time" shown in the UI) ----
    let found;
    let queryMs;
    try {
        const t0 = performance.now();
        found = await runQuery();
        queryMs = performance.now() - t0;
    }
    catch (err) {
        // The index may be missing (e.g. after `mongoimport --drop`). Rebuild it and retry once.
        if (useIndex && /hint|index/i.test(err.message)) {
            await Ping.createIndexes();
            const t1 = performance.now();
            found = await runQuery();
            queryMs = performance.now() - t1;
        }
        else {
            throw err;
        }
    }
    // How many documents did MongoDB examine? (index: ~matches, scan: whole collection)
    let docsExamined = null;
    try {
        const exp = await Ping.find(filter).hint(hint).explain("executionStats");
        docsExamined = exp?.executionStats?.totalDocsExamined ?? null;
    }
    catch {
        docsExamined = null;
    }
    const c0 = performance.now();
    const result = dbscan(found, epsilon, minPoints);
    const clusterTimeMs = performance.now() - c0;
    // Flat [x, y, label] triples so the canvas can colour points by cluster (label 0 = noise)
    const points = new Array(found.length * 3);
    for (let i = 0; i < found.length; i++) {
        points[i * 3] = found[i].x;
        points[i * 3 + 1] = found[i].y;
        points[i * 3 + 2] = result.labels[i];
    }
    res.json({
        queryTimeMs: Math.round(queryMs * 100) / 100,
        totalPoints: found.length,
        docsExamined,
        clusterTimeMs: Math.round(clusterTimeMs * 100) / 100,
        clusters: result.clusters,
        noiseCount: result.noiseCount,
        points,
    });
}));
export default router;
