import { useCallback, useEffect, useMemo, useRef } from "react";
import { WORLD, ZONES } from "../floorplan";
const CLUSTER_COLORS = [
    "#38bdf8", "#a78bfa", "#f472b6", "#34d399", "#fb923c",
    "#facc15", "#2dd4bf", "#c084fc", "#f87171", "#60a5fa",
];
const SEVERITY_COLORS = {
    Critical: "#ef4444",
    Moderate: "#f59e0b",
    Normal: "#22c55e",
};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** Split flat triples into two tightly packed [x, y, x, y ...] arrays by status. */
function splitByStatus(points) {
    let anomalies = 0;
    for (let i = 2; i < points.length; i += 3)
        if (points[i] === 1)
            anomalies++;
    const normalCount = points.length / 3 - anomalies;
    const normal = new Float32Array(normalCount * 2);
    const anomaly = new Float32Array(anomalies * 2);
    let n = 0;
    let a = 0;
    for (let i = 0; i < points.length; i += 3) {
        if (points[i + 2] === 1) {
            anomaly[a++] = points[i];
            anomaly[a++] = points[i + 1];
        }
        else {
            normal[n++] = points[i];
            normal[n++] = points[i + 1];
        }
    }
    return { normal, anomaly };
}
/** Group analysis points by cluster label so each cluster is drawn in one batch. */
function bucketByLabel(flat) {
    const counts = new Map();
    for (let i = 2; i < flat.length; i += 3)
        counts.set(flat[i], (counts.get(flat[i]) ?? 0) + 1);
    const out = new Map();
    const cursor = new Map();
    counts.forEach((c, label) => {
        out.set(label, new Float32Array(c * 2));
        cursor.set(label, 0);
    });
    for (let i = 0; i < flat.length; i += 3) {
        const label = flat[i + 2];
        const arr = out.get(label);
        const j = cursor.get(label);
        arr[j] = flat[i];
        arr[j + 1] = flat[i + 1];
        cursor.set(label, j + 2);
    }
    return out;
}
export default function FloorplanCanvas({ points, analysis, zone, onSelect }) {
    const containerRef = useRef(null);
    const canvasRef = useRef(null);
    const coordRef = useRef(null);
    const zoomRef = useRef(null);
    const viewRef = useRef({
        scale: 1, ox: 0, oy: 0, w: 0, h: 0, dpr: 1, minScale: 0.1, maxScale: 100, fitted: false,
    });
    const dragRef = useRef(null);
    const spaceRef = useRef(false);
    const hoverRef = useRef(false);
    const rafRef = useRef(0);
    const onSelectRef = useRef(onSelect);
    onSelectRef.current = onSelect;
    // Pre-processed point buffers (rebuilt only when the data changes)
    const split = useMemo(() => splitByStatus(points), [points]);
    const buckets = useMemo(() => (analysis ? bucketByLabel(analysis.points) : null), [analysis]);
    // The draw loop reads everything through this ref, so it never sees stale props.
    const dataRef = useRef({ split, buckets, analysis, zone });
    dataRef.current = { split, buckets, analysis, zone };
    /* ---------------------------- drawing ---------------------------- */
    const drawDots = (ctx, arr, color, size, v) => {
        const { scale, ox, oy, w, h } = v;
        const half = size / 2;
        ctx.fillStyle = color;
        for (let i = 0; i < arr.length; i += 2) {
            const sx = arr[i] * scale + ox;
            if (sx < -4 || sx > w + 4)
                continue; // cull points outside the viewport
            const sy = arr[i + 1] * scale + oy;
            if (sy < -4 || sy > h + 4)
                continue;
            ctx.fillRect(sx - half, sy - half, size, size);
        }
    };
    const draw = useCallback(() => {
        const canvas = canvasRef.current;
        if (!canvas)
            return;
        const ctx = canvas.getContext("2d");
        if (!ctx)
            return;
        const v = viewRef.current;
        const { scale, ox, oy, w, h, dpr } = v;
        const { split, buckets, analysis, zone } = dataRef.current;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = "#020617";
        ctx.fillRect(0, 0, w, h);
        // ---- floor ----
        const size = WORLD * scale;
        ctx.fillStyle = "#0b1220";
        ctx.fillRect(ox, oy, size, size);
        // ---- grid (spacing adapts to zoom) ----
        let step = 200;
        for (const s of [25, 50, 100, 200]) {
            if (s * scale >= 16) {
                step = s;
                break;
            }
        }
        const top = Math.max(oy, 0);
        const bottom = Math.min(oy + size, h);
        const left = Math.max(ox, 0);
        const right = Math.min(ox + size, w);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.strokeStyle = "rgba(148,163,184,0.07)";
        for (let g = 0; g <= WORLD; g += step) {
            if (g % 100 === 0)
                continue;
            const sx = Math.round(ox + g * scale) + 0.5;
            const sy = Math.round(oy + g * scale) + 0.5;
            if (sx >= 0 && sx <= w) {
                ctx.moveTo(sx, top);
                ctx.lineTo(sx, bottom);
            }
            if (sy >= 0 && sy <= h) {
                ctx.moveTo(left, sy);
                ctx.lineTo(right, sy);
            }
        }
        ctx.stroke();
        ctx.beginPath();
        ctx.strokeStyle = "rgba(148,163,184,0.16)";
        for (let g = 0; g <= WORLD; g += 100) {
            const sx = Math.round(ox + g * scale) + 0.5;
            const sy = Math.round(oy + g * scale) + 0.5;
            if (sx >= 0 && sx <= w) {
                ctx.moveTo(sx, top);
                ctx.lineTo(sx, bottom);
            }
            if (sy >= 0 && sy <= h) {
                ctx.moveTo(left, sy);
                ctx.lineTo(right, sy);
            }
        }
        ctx.stroke();
        // ---- axis labels ----
        let labelStep = 500;
        for (const s of [100, 200, 500]) {
            if (s * scale >= 48) {
                labelStep = s;
                break;
            }
        }
        ctx.font = "10px ui-sans-serif, system-ui, sans-serif";
        ctx.fillStyle = "rgba(148,163,184,0.55)";
        ctx.textBaseline = "top";
        ctx.textAlign = "left";
        for (let g = 0; g <= WORLD; g += labelStep) {
            const sx = ox + g * scale;
            const sy = oy + g * scale;
            if (sx >= 0 && sx <= w)
                ctx.fillText(String(g), sx + 3, 3);
            if (sy >= 0 && sy <= h)
                ctx.fillText(String(g), 4, sy + 3);
        }
        // ---- zones + outer wall ----
        ctx.strokeStyle = "rgba(56,189,248,0.35)";
        ctx.fillStyle = "rgba(56,189,248,0.035)";
        ctx.setLineDash([6, 4]);
        for (const z of ZONES) {
            ctx.fillRect(ox + z.x * scale, oy + z.y * scale, z.w * scale, z.h * scale);
            ctx.strokeRect(ox + z.x * scale, oy + z.y * scale, z.w * scale, z.h * scale);
        }
        ctx.setLineDash([]);
        ctx.font = "600 11px ui-sans-serif, system-ui, sans-serif";
        ctx.fillStyle = "rgba(125,211,252,0.75)";
        ctx.textBaseline = "top";
        for (const z of ZONES) {
            if (z.w * scale < 60)
                continue;
            ctx.fillText(z.name.toUpperCase(), ox + z.x * scale + 6, oy + z.y * scale + 5);
        }
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#334155";
        ctx.strokeRect(ox, oy, size, size);
        // ---- points ----
        const dot = clamp(1.4 + scale * 0.35, 1.6, 4.5);
        ctx.globalAlpha = analysis ? 0.28 : 0.85;
        drawDots(ctx, split.normal, "#64748b", dot, v);
        drawDots(ctx, split.anomaly, "#f59e0b", dot, v);
        ctx.globalAlpha = 1;
        // ---- analysed zone: colour by cluster ----
        if (analysis && buckets) {
            buckets.forEach((arr, label) => {
                if (label === 0)
                    drawDots(ctx, arr, "#94a3b8", dot, v); // noise
            });
            buckets.forEach((arr, label) => {
                if (label > 0)
                    drawDots(ctx, arr, CLUSTER_COLORS[(label - 1) % CLUSTER_COLORS.length], dot + 0.6, v);
            });
            // cluster boxes + centroids
            ctx.textBaseline = "alphabetic";
            ctx.font = "600 11px ui-sans-serif, system-ui, sans-serif";
            for (const c of analysis.clusters) {
                const color = SEVERITY_COLORS[c.severity];
                const b = c.boundingBox;
                const bx = ox + b.minX * scale;
                const by = oy + b.minY * scale;
                const bw = Math.max((b.maxX - b.minX) * scale, 2);
                const bh = Math.max((b.maxY - b.minY) * scale, 2);
                ctx.lineWidth = 1.5;
                ctx.strokeStyle = color;
                ctx.fillStyle = color + "14";
                ctx.fillRect(bx, by, bw, bh);
                ctx.strokeRect(bx, by, bw, bh);
                const cx = ox + c.centroid.x * scale;
                const cy = oy + c.centroid.y * scale;
                ctx.beginPath();
                ctx.arc(cx, cy, 5, 0, Math.PI * 2);
                ctx.strokeStyle = "#fff";
                ctx.lineWidth = 1.5;
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(cx - 9, cy);
                ctx.lineTo(cx + 9, cy);
                ctx.moveTo(cx, cy - 9);
                ctx.lineTo(cx, cy + 9);
                ctx.strokeStyle = color;
                ctx.stroke();
                const label = `#${c.clusterId} ${c.severity} · ${c.pointCount.toLocaleString()} pts`;
                const tw = ctx.measureText(label).width + 10;
                const lx = bx;
                const ly = Math.max(by - 6, 16);
                ctx.fillStyle = "rgba(2,6,23,0.88)";
                ctx.fillRect(lx, ly - 13, tw, 17);
                ctx.fillStyle = color;
                ctx.fillText(label, lx + 5, ly);
            }
        }
        // ---- committed selection ----
        if (zone) {
            const zx = ox + zone.minX * scale;
            const zy = oy + zone.minY * scale;
            const zw = (zone.maxX - zone.minX) * scale;
            const zh = (zone.maxY - zone.minY) * scale;
            ctx.fillStyle = "rgba(34,211,238,0.05)";
            ctx.fillRect(zx, zy, zw, zh);
            ctx.strokeStyle = "#22d3ee";
            ctx.lineWidth = 1.5;
            ctx.strokeRect(zx, zy, zw, zh);
        }
        // ---- live drag rectangle ----
        const d = dragRef.current;
        if (d && d.mode === "select") {
            const rx = Math.min(d.sx, d.cx);
            const ry = Math.min(d.sy, d.cy);
            const rw = Math.abs(d.cx - d.sx);
            const rh = Math.abs(d.cy - d.sy);
            ctx.fillStyle = "rgba(34,211,238,0.12)";
            ctx.fillRect(rx, ry, rw, rh);
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = "#22d3ee";
            ctx.lineWidth = 1.5;
            ctx.strokeRect(rx, ry, rw, rh);
            ctx.setLineDash([]);
        }
    }, []);
    /** Redraw on the next animation frame (coalesces many events into one paint). */
    const schedule = useCallback(() => {
        if (rafRef.current)
            return;
        rafRef.current = requestAnimationFrame(() => {
            rafRef.current = 0;
            draw();
        });
    }, [draw]);
    const updateHud = useCallback(() => {
        const v = viewRef.current;
        if (zoomRef.current)
            zoomRef.current.textContent = `${Math.round((v.scale / (v.minScale * 2)) * 100)}%`;
    }, []);
    const fit = useCallback(() => {
        const v = viewRef.current;
        if (!v.w || !v.h)
            return;
        const s = (Math.min(v.w, v.h) * 0.92) / WORLD;
        v.scale = s;
        v.minScale = s * 0.5;
        v.maxScale = s * 40;
        v.ox = (v.w - WORLD * s) / 2;
        v.oy = (v.h - WORLD * s) / 2;
        v.fitted = true;
        updateHud();
        schedule();
    }, [schedule, updateHud]);
    // Redraw whenever data changes
    useEffect(() => {
        schedule();
    }, [split, buckets, analysis, zone, schedule]);
    /* ------------------- sizing + interaction (mounted once) ------------------- */
    useEffect(() => {
        const canvas = canvasRef.current;
        const container = containerRef.current;
        const v = viewRef.current;
        const updateCursor = () => {
            const d = dragRef.current;
            canvas.style.cursor =
                d?.mode === "pan" ? "grabbing" : spaceRef.current ? "grab" : "crosshair";
        };
        const resize = () => {
            const r = container.getBoundingClientRect();
            v.w = r.width;
            v.h = r.height;
            v.dpr = window.devicePixelRatio || 1;
            canvas.width = Math.round(r.width * v.dpr);
            canvas.height = Math.round(r.height * v.dpr);
            canvas.style.width = `${r.width}px`;
            canvas.style.height = `${r.height}px`;
            if (!v.fitted)
                fit();
            else
                schedule();
        };
        const ro = new ResizeObserver(resize);
        ro.observe(container);
        resize();
        const local = (e) => {
            const r = canvas.getBoundingClientRect();
            return { x: e.clientX - r.left, y: e.clientY - r.top };
        };
        // Mouse wheel: zoom around the cursor
        const onWheel = (e) => {
            e.preventDefault();
            const { x, y } = local(e);
            const next = clamp(v.scale * Math.exp(-e.deltaY * 0.0015), v.minScale, v.maxScale);
            const wx = (x - v.ox) / v.scale;
            const wy = (y - v.oy) / v.scale;
            v.scale = next;
            v.ox = x - wx * next;
            v.oy = y - wy * next;
            updateHud();
            schedule();
        };
        const onMouseDown = (e) => {
            const { x, y } = local(e);
            const pan = e.button === 1 || e.button === 2 || (e.button === 0 && spaceRef.current);
            if (e.button === 0 && !pan) {
                dragRef.current = { mode: "select", sx: x, sy: y, cx: x, cy: y, ox: v.ox, oy: v.oy };
            }
            else if (pan) {
                dragRef.current = { mode: "pan", sx: x, sy: y, cx: x, cy: y, ox: v.ox, oy: v.oy };
            }
            else
                return;
            e.preventDefault();
            updateCursor();
        };
        const onMouseMove = (e) => {
            const { x, y } = local(e);
            if (coordRef.current) {
                const wx = (x - v.ox) / v.scale;
                const wy = (y - v.oy) / v.scale;
                coordRef.current.textContent =
                    wx >= 0 && wx <= WORLD && wy >= 0 && wy <= WORLD
                        ? `x ${wx.toFixed(0)}  y ${wy.toFixed(0)}`
                        : "outside floorplan";
            }
            const d = dragRef.current;
            if (!d)
                return;
            d.cx = x;
            d.cy = y;
            if (d.mode === "pan") {
                v.ox = d.ox + (x - d.sx);
                v.oy = d.oy + (y - d.sy);
            }
            schedule();
        };
        const onMouseUp = () => {
            const d = dragRef.current;
            if (!d)
                return;
            dragRef.current = null;
            updateCursor();
            if (d.mode === "select" && Math.abs(d.cx - d.sx) > 4 && Math.abs(d.cy - d.sy) > 4) {
                const toWorld = (sx, sy) => ({ x: (sx - v.ox) / v.scale, y: (sy - v.oy) / v.scale });
                const a = toWorld(d.sx, d.sy);
                const b = toWorld(d.cx, d.cy);
                const box = {
                    minX: clamp(Math.min(a.x, b.x), 0, WORLD),
                    maxX: clamp(Math.max(a.x, b.x), 0, WORLD),
                    minY: clamp(Math.min(a.y, b.y), 0, WORLD),
                    maxY: clamp(Math.max(a.y, b.y), 0, WORLD),
                };
                if (box.maxX - box.minX > 1 && box.maxY - box.minY > 1) {
                    const r2 = (n) => Math.round(n * 100) / 100;
                    onSelectRef.current({ minX: r2(box.minX), maxX: r2(box.maxX), minY: r2(box.minY), maxY: r2(box.maxY) });
                }
            }
            schedule();
        };
        const onKeyDown = (e) => {
            if (e.code !== "Space" || !hoverRef.current)
                return;
            e.preventDefault(); // stop the page from scrolling / buttons from activating
            if (!spaceRef.current) {
                spaceRef.current = true;
                updateCursor();
            }
        };
        const onKeyUp = (e) => {
            if (e.code !== "Space")
                return;
            spaceRef.current = false;
            updateCursor();
        };
        const onEnter = () => {
            hoverRef.current = true;
            // Drop focus from buttons/sliders so Space can't trigger them while panning
            document.activeElement?.blur?.();
        };
        const onLeave = () => {
            hoverRef.current = false;
        };
        const onContextMenu = (e) => e.preventDefault();
        canvas.addEventListener("wheel", onWheel, { passive: false });
        canvas.addEventListener("mousedown", onMouseDown);
        canvas.addEventListener("mouseenter", onEnter);
        canvas.addEventListener("mouseleave", onLeave);
        canvas.addEventListener("contextmenu", onContextMenu);
        window.addEventListener("mousemove", onMouseMove);
        window.addEventListener("mouseup", onMouseUp);
        window.addEventListener("keydown", onKeyDown);
        window.addEventListener("keyup", onKeyUp);
        updateCursor();
        return () => {
            ro.disconnect();
            cancelAnimationFrame(rafRef.current);
            rafRef.current = 0;
            canvas.removeEventListener("wheel", onWheel);
            canvas.removeEventListener("mousedown", onMouseDown);
            canvas.removeEventListener("mouseenter", onEnter);
            canvas.removeEventListener("mouseleave", onLeave);
            canvas.removeEventListener("contextmenu", onContextMenu);
            window.removeEventListener("mousemove", onMouseMove);
            window.removeEventListener("mouseup", onMouseUp);
            window.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("keyup", onKeyUp);
        };
    }, [fit, schedule, updateHud]);
    return (<div ref={containerRef} className="relative h-full w-full overflow-hidden bg-slate-950">
      <canvas ref={canvasRef} className="block"/>

      {/* Legend */}
      <div className="pointer-events-none absolute left-3 bottom-3 rounded-md border border-slate-800 bg-slate-900/80 px-3 py-2 text-[11px] text-slate-400 backdrop-blur">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 bg-slate-500"/> normal</span>
          <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 bg-amber-500"/> anomaly</span>
          <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 border border-red-500"/> critical</span>
          <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 border border-amber-500"/> moderate</span>
        </div>
        <div className="mt-1 font-mono text-slate-500">
          <span ref={coordRef}>move cursor over map</span> · zoom <span ref={zoomRef}>100%</span>
        </div>
      </div>

      {/* Controls + hint */}
      <div className="absolute right-3 top-3 flex items-center gap-2">
        <div className="pointer-events-none rounded-md border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-[11px] text-slate-400 backdrop-blur">
          Wheel: zoom · Space or right-drag: pan · Left-drag: select zone
        </div>
        <button onClick={fit} className="rounded-md border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-slate-800">
          Reset view
        </button>
      </div>

      {points.length === 0 && (<div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="rounded-lg border border-slate-800 bg-slate-900/80 px-6 py-4 text-center text-sm text-slate-300">
            No data yet.
            <div className="mt-1 text-xs text-slate-500">Click “Simulate 25,000 Pings” in the side panel.</div>
          </div>
        </div>)}
    </div>);
}
