/** Candidate congestion spots. Positions line up with the labelled zones on the client floorplan. */
export const HOTSPOT_CATALOG = [
    { name: "Gate A", x: 150, y: 200, sigma: 14 },
    { name: "Security Checkpoint", x: 500, y: 150, sigma: 11 },
    { name: "Main Concourse", x: 500, y: 520, sigma: 22 },
    { name: "Food Court", x: 820, y: 720, sigma: 16 },
    { name: "Gate B", x: 860, y: 260, sigma: 12 },
    { name: "Baggage Claim", x: 200, y: 800, sigma: 15 },
];
const HOTSPOT_RATIO = 0.2; // ~20% of points are congestion, ~80% background noise
const clamp = (v) => Math.min(1000, Math.max(0, v));
const round2 = (v) => Math.round(v * 100) / 100;
/** Standard normal random number (Box-Muller transform). */
function randn() {
    let u = 0;
    while (u === 0)
        u = Math.random();
    const v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
const hex8 = () => Math.floor(Math.random() * 0x100000000).toString(16).padStart(8, "0");
function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}
/**
 * Generate `count` synthetic pings:
 *  - ~80% uniformly random background foot traffic  (status "normal")
 *  - ~20% Gaussian blobs around 4-6 randomly chosen hotspots (status "anomaly")
 */
export function generatePings(count = 25000) {
    const hotspotCount = 4 + Math.floor(Math.random() * 3); // 4, 5 or 6
    const chosen = shuffle([...HOTSPOT_CATALOG])
        .slice(0, hotspotCount)
        .map((h) => ({ ...h, weight: 0.6 + Math.random() * 0.8 }));
    const weightSum = chosen.reduce((s, h) => s + h.weight, 0);
    const now = Date.now();
    const pings = new Array(count);
    for (let i = 0; i < count; i++) {
        let x;
        let y;
        let status;
        if (Math.random() < HOTSPOT_RATIO) {
            // Pick a hotspot proportionally to its weight
            let r = Math.random() * weightSum;
            let h = chosen[chosen.length - 1];
            for (const c of chosen) {
                if (r < c.weight) {
                    h = c;
                    break;
                }
                r -= c.weight;
            }
            x = clamp(h.x + randn() * h.sigma);
            y = clamp(h.y + randn() * h.sigma);
            status = "anomaly";
        }
        else {
            x = Math.random() * 1000;
            y = Math.random() * 1000;
            status = "normal";
        }
        pings[i] = {
            x: round2(x),
            y: round2(y),
            deviceHash: hex8() + hex8(),
            status,
            timestamp: new Date(now - Math.floor(Math.random() * 3_600_000)),
        };
    }
    return { pings, hotspots: chosen.map((h) => h.name) };
}
