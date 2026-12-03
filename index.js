import "dotenv/config";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import pingsRouter from "./routes/pings.js";
import { Ping } from "./models/Ping.js";
const PORT = Number(process.env.PORT ?? 5000);
const MONGO_URI = process.env.MONGO_URI ?? "mongodb://localhost:27017/spatialpulse";
const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.get("/api/health", (_req, res) => {
    res.json({ ok: true, db: mongoose.connection.readyState === 1 });
});
app.use("/api/pings", pingsRouter);
// Central error handler
app.use((err, _req, res, _next) => {
    const status = err.status ?? 500;
    if (status >= 500)
        console.error(err);
    res.status(status).json({ error: err.message || "Internal server error" });
});
async function main() {
    await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 5000 });
    await Ping.init(); // make sure the {x:1, y:1} index exists
    console.log(`MongoDB connected: ${MONGO_URI}`);
    app.listen(PORT, () => console.log(`SpatialPulse API listening on http://localhost:${PORT}`));
}
main().catch((err) => {
    console.error("Failed to start server:", err.message);
    process.exit(1);
});
