const SEVERITY_STYLE = {
    Critical: "bg-red-500/15 text-red-400 border-red-500/40",
    Moderate: "bg-amber-500/15 text-amber-400 border-amber-500/40",
    Normal: "bg-emerald-500/15 text-emerald-400 border-emerald-500/40",
};
const fmt = (n) => n.toLocaleString();
function Section({ title, children }) {
    return (<section className="rounded-lg border border-slate-800 bg-slate-900/60 p-4">
      <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{title}</h2>
      {children}
    </section>);
}
function Metric({ label, value, unit }) {
    return (<div className="rounded-md bg-slate-950/70 px-3 py-2">
      <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className="font-mono text-xl text-slate-100">
        {value}
        {unit && <span className="ml-1 text-xs text-slate-500">{unit}</span>}
      </div>
    </div>);
}
export default function ControlPanel(p) {
    const a = p.analysis;
    const critical = a?.clusters.filter((c) => c.severity === "Critical").length ?? 0;
    const moderate = a?.clusters.filter((c) => c.severity === "Moderate").length ?? 0;
    const normal = a?.clusters.filter((c) => c.severity === "Normal").length ?? 0;
    const on = p.bench.on;
    const off = p.bench.off;
    const maxMs = Math.max(on?.ms ?? 0, off?.ms ?? 0, 0.01);
    return (<aside className="flex h-full w-[380px] shrink-0 flex-col gap-4 overflow-y-auto border-l border-slate-800 bg-slate-950 p-4">
      <header>
        <h1 className="text-lg font-semibold text-slate-100">SpatialPulse</h1>
        <p className="text-xs text-slate-500">High-density floorplan &amp; anomaly analyzer</p>
      </header>

      {p.error && (<div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {p.error}
        </div>)}

      {/* ---------- Data ---------- */}
      <Section title="Data">
        <div className="grid grid-cols-2 gap-2">
          {[25000, 50000].map((n) => (<button key={n} disabled={p.seeding !== null} onClick={() => p.onSeed(n)} className="rounded-md bg-cyan-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50">
              {p.seeding === n ? "Inserting…" : `Simulate ${fmt(n)} Pings`}
            </button>))}
        </div>
        <p className="mt-2 text-xs text-slate-400">
          {p.seedInfo ?? "Generates points and bulk-inserts them into MongoDB."}
        </p>
        <p className="mt-1 text-[11px] text-slate-600">Pings in database: {fmt(p.totalInDb)}</p>
      </Section>

      {/* ---------- Benchmark ---------- */}
      <Section title="Performance benchmark">
        <button role="switch" aria-checked={p.useIndex} onClick={() => p.setUseIndex(!p.useIndex)} className="flex w-full items-center justify-between rounded-md bg-slate-950/70 px-3 py-2">
          <span className="text-sm text-slate-200">Spatial Index {p.useIndex ? "ON" : "OFF"}</span>
          <span className={`relative h-5 w-9 rounded-full transition ${p.useIndex ? "bg-emerald-500" : "bg-slate-600"}`}>
            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${p.useIndex ? "left-[18px]" : "left-0.5"}`}/>
          </span>
        </button>
        <p className="mt-2 text-[11px] text-slate-500">
          {p.useIndex ? "hint({ x: 1, y: 1 }) — walks the B-tree index." : "hint({ $natural: 1 }) — scans every document."}{" "}
          Toggle with the same box selected to compare.
        </p>

        <div className="mt-3 space-y-2">
          {[["Index ON", on, "bg-emerald-500"], ["Index OFF", off, "bg-rose-500"]].map(([label, b, color]) => (<div key={label}>
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>{label}</span>
                <span className="font-mono">
                  {b ? `${b.ms} ms${b.docs !== null ? ` · ${fmt(b.docs)} docs examined` : ""}` : "—"}
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded bg-slate-800">
                <div className={`h-1.5 rounded ${color}`} style={{ width: b ? `${Math.max(2, (b.ms / maxMs) * 100)}%` : "0%" }}/>
              </div>
            </div>))}
          {on && off && on.ms > 0 && (<p className="text-xs text-slate-300">
              {off.ms >= on.ms
                ? <>Index is <b className="text-emerald-400">{(off.ms / on.ms).toFixed(1)}×</b> faster for this box.</>
                : <>Full scan was faster here ({(on.ms / off.ms).toFixed(1)}×): the box is large or data is small.</>}
            </p>)}
        </div>
      </Section>

      {/* ---------- DBSCAN ---------- */}
      <Section title="DBSCAN parameters">
        <label className="block text-xs text-slate-300">
          <div className="mb-1 flex justify-between">
            <span>Epsilon (radius)</span>
            <span className="font-mono text-cyan-400">{p.epsilon}</span>
          </div>
          <input type="range" min={2} max={50} step={1} value={p.epsilon} onChange={(e) => p.setEpsilon(Number(e.target.value))} className="w-full accent-cyan-500"/>
        </label>
        <label className="mt-3 block text-xs text-slate-300">
          <div className="mb-1 flex justify-between">
            <span>Min points</span>
            <span className="font-mono text-cyan-400">{p.minPoints}</span>
          </div>
          <input type="range" min={3} max={100} step={1} value={p.minPoints} onChange={(e) => p.setMinPoints(Number(e.target.value))} className="w-full accent-cyan-500"/>
        </label>
      </Section>

      {/* ---------- Metrics ---------- */}
      <Section title={`Live metrics${p.analyzing ? " · analyzing…" : ""}`}>
        {!p.zone && <p className="text-xs text-slate-500">Left-click and drag on the map to select a zone.</p>}
        {p.zone && (<p className="mb-2 font-mono text-[11px] text-slate-500">
            x {Math.round(p.zone.minX)}–{Math.round(p.zone.maxX)} · y {Math.round(p.zone.minY)}–{Math.round(p.zone.maxY)}
          </p>)}
        <div className="grid grid-cols-2 gap-2">
          <Metric label="DB query time" value={a ? String(a.queryTimeMs) : "—"} unit="ms"/>
          <Metric label="Points in zone" value={a ? fmt(a.totalPoints) : "—"}/>
          <Metric label="Clusters detected" value={a ? String(a.clusters.length) : "—"}/>
          <Metric label="Noise points" value={a ? fmt(a.noiseCount) : "—"}/>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
          <div className={`rounded-md border px-2 py-1.5 ${SEVERITY_STYLE.Critical}`}>
            <div className="font-mono text-base">{a ? critical : "—"}</div>Critical
          </div>
          <div className={`rounded-md border px-2 py-1.5 ${SEVERITY_STYLE.Moderate}`}>
            <div className="font-mono text-base">{a ? moderate : "—"}</div>Moderate
          </div>
          <div className={`rounded-md border px-2 py-1.5 ${SEVERITY_STYLE.Normal}`}>
            <div className="font-mono text-base">{a ? normal : "—"}</div>Normal
          </div>
        </div>
        {a && (<p className="mt-2 text-[11px] text-slate-500">
            DBSCAN ran in {a.clusterTimeMs} ms on {fmt(a.totalPoints)} points.
          </p>)}
      </Section>

      {/* ---------- Cluster list ---------- */}
      {a && a.clusters.length > 0 && (<Section title="Detected clusters">
          <ul className="space-y-1.5">
            {[...a.clusters].sort((x, y) => y.density - x.density).map((c) => (<li key={c.clusterId} className="flex items-center justify-between rounded-md bg-slate-950/70 px-3 py-1.5 text-xs">
                <span className="text-slate-300">
                  #{c.clusterId}{" "}
                  <span className="font-mono text-slate-500">({Math.round(c.centroid.x)}, {Math.round(c.centroid.y)})</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-mono text-slate-400">{fmt(c.pointCount)} pts · {c.density}/100u²</span>
                  <span className={`rounded border px-1.5 py-0.5 text-[10px] ${SEVERITY_STYLE[c.severity]}`}>{c.severity}</span>
                </span>
              </li>))}
          </ul>
        </Section>)}
    </aside>);
}
