import { useCallback, useEffect, useState } from "react";
import FloorplanCanvas from "./components/FloorplanCanvas";
import ControlPanel from "./components/ControlPanel";
import { api } from "./api";
export default function App() {
    const [points, setPoints] = useState(new Float32Array(0));
    const [totalInDb, setTotalInDb] = useState(0);
    const [zone, setZone] = useState(null);
    const [analysis, setAnalysis] = useState(null);
    const [analyzing, setAnalyzing] = useState(false);
    const [bench, setBench] = useState({});
    const [useIndex, setUseIndex] = useState(true);
    const [epsilon, setEpsilon] = useState(10);
    const [minPoints, setMinPoints] = useState(30);
    const [seeding, setSeeding] = useState(null);
    const [seedInfo, setSeedInfo] = useState(null);
    const [error, setError] = useState(null);
    const loadPoints = useCallback(async () => {
        try {
            const res = await api.getPings(100000);
            setPoints(Float32Array.from(res.points));
            setTotalInDb(res.total);
            setError(null);
        }
        catch (e) {
            setError(`Could not load points: ${e.message}. Is the API running on port 5000?`);
        }
    }, []);
    useEffect(() => {
        loadPoints();
    }, [loadPoints]);
    const handleSeed = async (count) => {
        setSeeding(count);
        setError(null);
        try {
            const res = await api.seed(count);
            const rate = Math.round(res.inserted / Math.max(res.insertTimeMs, 1) * 1000);
            setSeedInfo(`Inserted ${res.inserted.toLocaleString()} pings in ${res.insertTimeMs} ms (~${rate.toLocaleString()} pings/s). ` +
                `Hotspots: ${res.hotspots.join(", ")}.`);
            setZone(null);
            setAnalysis(null);
            setBench({});
            await loadPoints();
        }
        catch (e) {
            setError(e.message);
        }
        finally {
            setSeeding(null);
        }
    };
    const handleSelect = (box) => {
        setBench({}); // new box => start a fresh index ON/OFF comparison
        setZone(box);
    };
    // Re-run the analysis whenever the box, the index toggle or a slider changes (debounced)
    useEffect(() => {
        if (!zone)
            return;
        let cancelled = false;
        const timer = setTimeout(async () => {
            setAnalyzing(true);
            try {
                const res = await api.analyzeZone({ ...zone, useIndex, epsilon, minPoints });
                if (cancelled)
                    return;
                setAnalysis(res);
                setBench((b) => ({ ...b, [useIndex ? "on" : "off"]: { ms: res.queryTimeMs, docs: res.docsExamined } }));
                setError(null);
            }
            catch (e) {
                if (!cancelled)
                    setError(e.message);
            }
            finally {
                if (!cancelled)
                    setAnalyzing(false);
            }
        }, 200);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [zone, useIndex, epsilon, minPoints]);
    return (<div className="flex h-full w-full">
      <main className="relative min-w-0 flex-1">
        <FloorplanCanvas points={points} analysis={analysis} zone={zone} onSelect={handleSelect}/>
      </main>
      <ControlPanel seeding={seeding} seedInfo={seedInfo} totalInDb={totalInDb} onSeed={handleSeed} useIndex={useIndex} setUseIndex={setUseIndex} epsilon={epsilon} setEpsilon={setEpsilon} minPoints={minPoints} setMinPoints={setMinPoints} zone={zone} analysis={analysis} analyzing={analyzing} bench={bench} error={error}/>
    </div>);
}
