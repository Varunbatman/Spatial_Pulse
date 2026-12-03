import { Schema, model } from "mongoose";
const pingSchema = new Schema({
    x: { type: Number, required: true, min: 0, max: 1000 },
    y: { type: Number, required: true, min: 0, max: 1000 },
    deviceHash: { type: String, required: true },
    status: { type: String, enum: ["normal", "anomaly"], required: true },
    timestamp: { type: Date, required: true },
}, { versionKey: false });
/**
 * Compound B-tree index on (x, y).
 * A bounding-box query ({x: {$gte,$lte}, y: {$gte,$lte}}) walks this index
 * instead of reading every document.
 *
 * Benchmark it yourself with .hint():
 *   .hint({ x: 1, y: 1 })   -> force the index
 *   .hint({ $natural: 1 })  -> force a full collection scan
 */
pingSchema.index({ x: 1, y: 1 });
export const Ping = model("Ping", pingSchema);
