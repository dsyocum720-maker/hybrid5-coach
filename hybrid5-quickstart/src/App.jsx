\
import React, { useEffect, useMemo, useState } from "react";
import { Dumbbell, Flame, HeartPulse, ListChecks, Save, Settings, RefreshCcw, BarChart3, RotateCcw, ArrowUp } from "lucide-react";

const STORAGE_BASE = "hybrid5_coach_v3";
const pctRange = (tm, lo = 0.65, hi = 0.75) => (!tm || tm<=0) ? "—" : `${Math.round(tm*lo)}-${Math.round(tm*hi)} lbs`;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const parseNum = (v) => { const n = Number((v ?? "").toString().replace(/[^0-9.\-]/g, "")); return isFinite(n) ? n : 0 };

const useLocalState = (key, initial) => {
  const [state, setState] = useState(() => { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : initial } catch { return initial } });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(state)) } catch {} }, [key, state]);
  return [state, setState];
};

// PWA helpers
const tinyPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQAAAADwCAYAAABlq0b4AAAACXBIWXMAAAsSAAALEgHS3X78AAAAB3RJTUUH5AQOFS0H7j8jvQAAAB1pVFh0Q29tbWVudAAAQ3JlYXRlZCBmb3IgUHJvZ3Jlc3NpdmUgV2ViIEFwcCBlbmFibGUhIG1rU3J4AAABRUlEQVR42u3RMQEAIAwEsS5/0aK0QfG1zjVgKJX1QbUuAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAJ4G7K4AAaZb6wAAAABJRU5ErkJggg==";
function injectManifest() {
  try {
    const existing = document.querySelector('link[rel="manifest"]'); if (existing) return true;
    const manifest = { name: "Hybrid5 Coach", short_name: "Hybrid5", start_url: ".", display: "standalone", background_color: "#ffffff", theme_color: "#000000",
      icons: [{ src: tinyPng, sizes: "192x192", type: "image/png" }, { src: tinyPng, sizes: "512x512", type: "image/png" }] };
    const blob = new Blob([JSON.stringify(manifest)], { type: "application/manifest+json" });
    const url = URL.createObjectURL(blob); const link = document.createElement("link"); link.rel = "manifest"; link.href = url; document.head.appendChild(link); return true;
  } catch { return false }
}
function registerSW(onReady) {
  if (!("serviceWorker" in navigator)) return Promise.resolve(false);
  const swCode = `
    const CACHE = 'hybrid5-cache-v1';
    const APP_SHELL = ['/'];
    self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then(c=>c.addAll(APP_SHELL)).then(()=>self.skipWaiting())) });
    self.addEventListener('activate', (e) => { e.waitUntil(self.clients.claim()) });
    self.addEventListener('fetch', (e) => {
      const req = e.request;
      e.respondWith(fetch(req).then(res => { const copy = res.clone(); caches.open(CACHE).then(c=>c.put(req, copy)); return res })
        .catch(()=>caches.match(req)));
    });
  `;
  const blob = new Blob([swCode], { type: "text/javascript" }); const url = URL.createObjectURL(blob);
  return navigator.serviceWorker.register(url).then(()=>{ onReady && onReady(); return true }).catch(()=>false);
}

const EX_LIB = {
  d1_squat: [{ name: "Smith Squat", usesTM: "squat" }, { name: "Smith Front Squat", usesTM: "squat" }, { name: "Smith Hack Squat", usesTM: "squat" }],
  d1_bench: [{ name: "Smith Bench Press", usesTM: "bench" }, { name: "Machine Chest Press", usesTM: "bench" }, { name: "Smith Close-Grip Bench", usesTM: "bench" }],
  d1_row: [{ name: "Smith Bent-Over Row", usesTM: "row" }, { name: "Chest-Supported Row (machine)" }, { name: "Seated Cable Row" }],
  d1_ohp: [{ name: "Smith Overhead Press (90°)", usesTM: "ohp" }, { name: "Seated DB Shoulder Press" }, { name: "Machine Shoulder Press" }],
  d3_split: [{ name: "Smith Split Squat" }, { name: "Bulgarian Split Squat (DB)" }, { name: "Leg Press (feet mid-stance)" }],
  d3_legpress: [{ name: "Smith Leg Press (feet high)", usesTM: "squat" }, { name: "Leg Press (sled)" }],
  d3_ham: [{ name: "Lying Leg Curl (machine)" }, { name: "Seated Leg Curl (machine)" }],
  d5_incline: [{ name: "Smith Incline Bench", usesTM: "incline" }, { name: "Machine Incline Press", usesTM: "incline" }, { name: "DB Incline Press" }],
  d5_pulldown: [{ name: "Lat Pulldown", usesTM: "pulldown" }, { name: "Close-Grip Pulldown", usesTM: "pulldown" }, { name: "Assisted Pull-Up" }],
};

export default function App() {
  const [tm, setTM] = useLocalState(STORAGE_BASE + "_tm", { squat: 472, bench: 357, ohp: 180, row: 250, incline: 300, pulldown: 280 });
  const [activeDayIdx, setActiveDayIdx] = useLocalState(STORAGE_BASE + "_day", 0);
  const [logs, setLogs] = useLocalState(STORAGE_BASE + "_logs", {});
  const [slotPick, setSlotPick] = useLocalState(STORAGE_BASE + "_slotpick", {});
  const [pwa, setPwa] = useLocalState(STORAGE_BASE + "_pwa", { manifestLinked: false, swRegistered: false, installPromptReady: false });

  useEffect(() => {
    const handler = (e) => { e.preventDefault(); window._deferredPrompt = e; setPwa((s)=>({ ...s, installPromptReady: true })) };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);
  useEffect(() => {
    const linked = injectManifest();
    registerSW(() => setPwa((s)=>({ ...s, swRegistered: true }))).then((ok)=>{
      setPwa((s)=>({ ...s, manifestLinked: linked, swRegistered: ok || s.swRegistered }));
    });
  }, []);

  const onInstallClick = async () => {
    const dp = window._deferredPrompt; if (!dp) return;
    dp.prompt(); const choice = await dp.userChoice;
    if (choice && choice.outcome === 'accepted') { setPwa((s)=>({ ...s, installPromptReady: false })); window._deferredPrompt = null; }
  };

  const plan = useMemo(() => {
    const resolve = (slot, fallbackIdx = 0) => {
      const list = EX_LIB[slot] ?? []; const wanted = slotPick[slot];
      return list.find(x=>x.name===wanted) ?? list[fallbackIdx] ?? { name: "" };
    };
    const ex = (key, slot, defaultText, tmKey) => {
      const pick = resolve(slot); const usesKey = pick.usesTM ?? tmKey;
      const range = usesKey ? pctRange(tm[usesKey]) : undefined;
      const sug = range ? `${defaultText} @ ${range} (2–3 RIR)` : `${defaultText} (2–3 RIR)`;
      return { key, name: pick.name || key, suggested: sug, sets: undefined };
    };
    const day1 = { title: "Day 1 – Full Body + Steady Cardio", icon: React.createElement(Dumbbell, { className: "w-5 h-5" }), strength: [
      ex("d1_squat","d1_squat","3×8–12","squat"), ex("d1_bench","d1_bench","3×8–12","bench"),
      ex("d1_row","d1_row","3×8–12","row"), ex("d1_ohp","d1_ohp","3×8–12","ohp"), { key: "d1_core", name: "Plank", suggested: "3×30–60s, braced core" }
    ], cardio: [ { description: "Incline treadmill walk (Zone 2)", duration: "20 min", type: "zone2" } ] };
    const day2 = { title: "Day 2 – Push/Pull Circuit + HIIT", icon: React.createElement(Flame, { className: "w-5 h-5" }), strength: [
      { key: "d2_dbbench", name: "Dumbbell Bench", suggested: "Circuit 3–4 rds × 12 reps (2–3 RIR)" },
      { key: "d2_dbrow", name: "Dumbbell Row", suggested: "12/side (2–3 RIR)" },
      { key: "d2_goblet", name: "Goblet Squat", suggested: "12 reps steady form" },
      { key: "d2_dbohp", name: "Dumbbell Overhead Press", suggested: "12 reps (2–3 RIR)" },
    ], cardio: [ { description: "HIIT 30s hard / 90s easy × 6", duration: "10–12 min", type: "hiit" } ] };
    const day3 = { title: "Day 3 – Lower Body + LISS", icon: React.createElement(Dumbbell, { className: "w-5 h-5" }), strength: [
      ex("d3_split","d3_split","3×10–12/leg"), ex("d3_legpress","d3_legpress","3×10–12","squat"),
      ex("d3_ham","d3_ham","3×10–15"), { key: "d3_calf", name: "Standing Calf Raise (machine/Smith)", suggested: "3×12–20" },
    ], cardio: [ { description: "Steady cardio (bike/elliptical/treadmill)", duration: "25 min", type: "zone2" } ] };
    const day4 = { title: "Day 4 – Hybrid MetCon (Circuit)", icon: React.createElement(Flame, { className: "w-5 h-5" }), strength: [
      { key: "d4_swings", name: "Kettlebell Swings", suggested: "5 rds × 15 reps (powerful hip snap)" },
      { key: "d4_stepups", name: "Step-Ups (weighted opt)", suggested: "12/leg smooth control" },
      { key: "d4_ropes", name: "Battle Ropes", suggested: "30s all-out" },
      { key: "d4_dbohp", name: "Dumbbell Overhead Press", suggested: "12 reps lighter (circuit fatigue)" },
      { key: "d4_slams", name: "Medicine Ball Slams", suggested: "15 reps explosive" },
    ], cardio: [ { description: "Light cardio cooldown", duration: "10 min", type: "cooldown" } ] };
    const day5 = { title: "Day 5 – Upper Body + HIIT", icon: React.createElement(HeartPulse, { className: "w-5 h-5" }), strength: [
      ex("d5_incline","d5_incline","3×8–12","incline"), ex("d5_pulldown","d5_pulldown","3×10–12","pulldown"),
      { key: "d5_latraise", name: "Dumbbell Lateral Raise", suggested: "3×12–15 (2–3 RIR, smooth)" },
      { key: "d5_facepull", name: "Cable Face Pull", suggested: "3×12–15 (scap control)" },
      { key: "d5_curl", name: "Dumbbell Curl", suggested: "3×10–12 (2–3 RIR)" },
      { key: "d5_pushdown", name: "Cable Pushdown", suggested: "3×10–12 (2–3 RIR)" },
    ], cardio: [ { description: "HIIT 30s hard / 90s easy × 6", duration: "10–12 min", type: "hiit" } ] };
    return [day1, day2, day3, day4, day5];
  }, [tm, slotPick]);

  const mergedPlan = useMemo(() => {
    const days = plan.map((d)=>({ ...d }));
    for (const day of days) {
      const saved = logs[day.title];
      if (saved && saved.length === day.strength.length) { day.strength = saved }
      else {
        day.strength = day.strength.map((ex)=>({
          ...ex,
          sets: ex.sets ?? [
            { target: ex.suggested ?? "", weight: "", reps: "", rir: "", done: false },
            { target: ex.suggested ?? "", weight: "", reps: "", rir: "", done: false },
            { target: ex.suggested ?? "", weight: "", reps: "", rir: "", done: false },
          ],
        }));
      }
    }
    return days;
  }, [plan, logs]);

  const updateExercise = (dayIdx, exIdx, setIdx, field, value) => {
    const dayTitle = plan[dayIdx].title;
    const dayCopy = mergedPlan[dayIdx].strength.map((ex)=>({ ...ex, sets: ex.sets ? ex.sets.map((s)=>({ ...s })) : [] }));
    dayCopy[exIdx].sets[setIdx][field] = value;
    setLogs({ ...logs, [dayTitle]: dayCopy });
  };

  const resetDay = (dayIdx) => {
    const dayTitle = plan[dayIdx].title;
    const reset = plan[dayIdx].strength.map((ex)=>({
      ...ex, sets: [
        { target: ex.suggested ?? "", weight: "", reps: "", rir: "", done: false },
        { target: ex.suggested ?? "", weight: "", reps: "", rir: "", done: false },
        { target: ex.suggested ?? "", weight: "", reps: "", rir: "", done: false },
      ],
    }));
    setLogs({ ...logs, [dayTitle]: reset });
  };

  const resetAll = () => {
    const next = {};
    for (const d of plan) {
      next[d.title] = d.strength.map((ex)=>({
        ...ex, sets: [
          { target: ex.suggested ?? "", weight: "", reps: "", rir: "", done: false },
          { target: ex.suggested ?? "", weight: "", reps: "", rir: "", done: false },
          { target: ex.suggested ?? "", weight: "", reps: "", rir: "", done: false },
        ],
      }));
    }
    setLogs(next);
  };

  const slotChooser = (slot) => (
    <label className="inline-flex items-center gap-2 text-xs">
      <RotateCcw className="w-4 h-4" />
      <select className="border rounded-lg px-2 py-1"
        value={slotPick[slot] ?? (EX_LIB[slot]?.[0]?.name ?? "")}
        onChange={(e)=> setSlotPick({ ...slotPick, [slot]: e.target.value }) }>
        {(EX_LIB[slot] ?? []).map((opt)=>(<option key={opt.name} value={opt.name}>{opt.name}</option>))}
      </select>
    </label>
  );

  const weekMetrics = useMemo(() => {
    let totalSets = 0, tonnage = 0, cardioMinutes = 0, hiitIntervals = 0;
    for (const day of mergedPlan) {
      for (const ex of day.strength) for (const s of (ex.sets ?? [])) if (s.done) { totalSets++; tonnage += parseNum(s.weight) * parseNum(s.reps) }
      for (const c of day.cardio) {
        const mins = parseNum(c.duration); if (c.type==="zone2") cardioMinutes += mins;
        if (c.type==="hiit") { cardioMinutes += mins; const m = c.description.match(/×\s*(\d+)/); if (m) hiitIntervals += Number(m[1]||0) }
      }
    }
    return { totalSets, totalTonnage: Math.round(tonnage), cardioMinutes, hiitIntervals };
  }, [mergedPlan]);

  const buildSuggestions = () => {
    const byKey = {};
    for (const day of mergedPlan) for (const ex of day.strength) {
      let sets = 0, rirSum = 0, repsSum = 0;
      for (const s of ex.sets ?? []) if (s.done) { sets++; rirSum += parseNum(s.rir); repsSum += parseNum(s.reps) }
      if (sets>0) byKey[ex.key] = { totalSets: sets, avgRIR: rirSum/sets, avgReps: repsSum/sets };
    }
    const out = []; const tune = (k, avgRIR, avgReps, lo=8, hi=12) => {
      if (avgRIR <= 1 && avgReps >= hi) out.push({ key:k, deltaPct:+2.5, reason:"Crushing top reps with low RIR" });
      else if (avgRIR <= 1 && avgReps >= lo) out.push({ key:k, deltaPct:+1.5, reason:"Strong week, tighten difficulty" });
      else if (avgRIR >= 3 && avgReps <= lo) out.push({ key:k, deltaPct:-2.5, reason:"Too easy / keep quality" });
    };
    Object.entries(byKey).forEach(([k,v])=>tune(k,v.avgRIR,v.avgReps));
    return out;
  };

  const applySuggestions = () => {
    const sugg = buildSuggestions(); if (sugg.length===0) return;
    const mapKeyToTM = { d1_squat:"squat", d1_bench:"bench", d1_row:"row", d1_ohp:"ohp", d5_incline:"incline", d5_pulldown:"pulldown" };
    const next = { ...tm };
    for (const s of sugg) {
      const key = mapKeyToTM[s.key]; if (key) { const scaled = Math.round(next[key] * (1 + s.deltaPct / 100)); next[key] = clamp(scaled, 1, 2000) }
    }
    setTM(next);
  };

  const ActiveDay = mergedPlan[activeDayIdx];

  return (
    <div className="min-h-screen bg-gradient-to-b from-zinc-50 to-zinc-100 text-zinc-900 p-4 md:p-8">
      <div className="max-w-5xl mx-auto">
        <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">Hybrid5 Coach</h1>
            <p className="text-sm text-zinc-600">General health + weight loss • Strength + Cardio • Smith-machine core lifts • 2–3 RIR</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {pwa.installPromptReady && (
              <button className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border bg-white hover:bg-zinc-50" onClick={onInstallClick} title="Install this app">Install App</button>
            )}
            <button className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border bg-white hover:bg-zinc-50" onClick={resetAll} title="Reset all logs">
              <RotateCcw className="w-4 h-4" /> Reset Week
            </button>
            <details className="group">
              <summary className="list-none inline-flex items-center gap-2 px-3 py-2 rounded-xl border bg-white cursor-pointer hover:bg-zinc-50">
                <Settings className="w-4 h-4" /> Settings / Training Maxes
              </summary>
              <div className="mt-2 p-3 bg-white border rounded-xl shadow-sm">
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {[["Smith Squat","squat"],["Smith Bench","bench"],["Smith OHP (90°)","ohp"],["Smith Row","row"],["Smith Incline","incline"],["Lat Pulldown","pulldown"]].map(([label,key])=>(
                    <label key={key} className="text-sm">
                      <span className="block text-zinc-600 mb-1">{label} TM</span>
                      <input type="number" className="w-full border rounded-lg px-2 py-1" value={tm[key]} min={0} onChange={(e)=>setTM({ ...tm, [key]: Number(e.target.value)||0 })} />
                      <div className="text-xs text-zinc-500 mt-1">65–75%: {pctRange(tm[key])}</div>
                    </label>
                  ))}
                </div>
                <div className="flex items-center gap-2 mt-3 text-xs text-zinc-600">
                  <Save className="w-4 h-4" /> Changes save automatically to your device.
                </div>
              </div>
            </details>
            <details className="group">
              <summary className="list-none inline-flex items-center gap-2 px-3 py-2 rounded-xl border bg-white cursor-pointer hover:bg-zinc-50">
                <BarChart3 className="w-4 h-4" /> Weekly Summary
              </summary>
              <div className="mt-2 p-3 bg-white border rounded-xl shadow-sm min-w-[280px]">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div><div className="text-zinc-500 text-xs">Completed Sets</div><div className="font-semibold">{/* computed below */}</div></div>
                  <div><div className="text-zinc-500 text-xs">Est. Tonnage</div><div className="font-semibold">{/* computed below */}</div></div>
                  <div><div className="text-zinc-500 text-xs">Cardio Minutes</div><div className="font-semibold">{/* computed below */}</div></div>
                  <div><div className="text-zinc-500 text-xs">HIIT Intervals</div><div className="font-semibold">{/* computed below */}</div></div>
                </div>
                <div className="text-sm mt-2">
                  <div>Completed Sets: <b>{weekMetrics.totalSets}</b></div>
                  <div>Est. Tonnage: <b>{weekMetrics.totalTonnage} lb</b></div>
                  <div>Cardio Minutes: <b>{weekMetrics.cardioMinutes}</b></div>
                  <div>HIIT Intervals: <b>{weekMetrics.hiitIntervals}</b></div>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <button className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border bg-white hover:bg-zinc-50" onClick={applySuggestions} title="Adjust Training Maxes">
                    <ArrowUp className="w-4 h-4" /> Apply Suggestions
                  </button>
                </div>
              </div>
            </details>
          </div>
        </header>

        <div className="flex flex-col gap-2 mb-6">
          <div className="grid md:grid-cols-2 gap-2">
            {plan.map((d,i)=>(
              <button key={d.title} className={`px-3 py-2 rounded-xl border transition ${i===activeDayIdx?"bg-black text-white border-black":"bg-white border-gray-300 hover:border-black"}`} onClick={()=>setActiveDayIdx(i)} aria-label={`Open ${d.title}`}>
                <div className="flex items-center gap-2">{d.icon}<span className="text-sm font-medium">{d.title}</span></div>
              </button>
            ))}
          </div>
        </div>

        <main className="bg-white border rounded-2xl shadow-sm p-4 md:p-6">
          <div className="flex items-center gap-2 mb-2"><ListChecks className="w-5 h-5" /><h2 className="text-lg md:text-xl font-bold flex-1">{plan[activeDayIdx].title}</h2></div>
          <section className="mb-6">
            <h3 className="text-sm font-semibold text-zinc-700 mb-2 flex items-center gap-2">Strength / Circuit <span className="ml-2 text-xs text-zinc-500">(swap exercises)</span></h3>
            <div className="space-y-4">
              {mergedPlan[activeDayIdx].strength.map((ex,eIdx)=>(
                <div key={ex.key} className="border rounded-xl p-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div><div className="font-medium">{ex.name}</div>{ex.suggested && (<div className="text-xs text-zinc-500">{ex.suggested}</div>)}</div>
                    {EX_LIB[ex.key] && (
                      <label className="inline-flex items-center gap-2 text-xs">
                        <RotateCcw className="w-4 h-4" />
                        <select className="border rounded-lg px-2 py-1" value={slotPick[ex.key] ?? (EX_LIB[ex.key]?.[0]?.name ?? "")} onChange={(e)=> setSlotPick({ ...slotPick, [ex.key]: e.target.value }) }>
                          {(EX_LIB[ex.key] ?? []).map((opt)=>(<option key={opt.name} value={opt.name}>{opt.name}</option>))}
                        </select>
                      </label>
                    )}
                  </div>
                  <div className="mt-3">
                    {(ex.sets ?? []).map((s, sIdx)=>(
                      <div key={sIdx} className="grid grid-cols-12 gap-2 items-center py-1">
                        <div className="col-span-4 text-xs text-gray-600">{s.target}</div>
                        <input className="col-span-2 border rounded-lg px-2 py-1 text-sm" placeholder="Weight" value={s.weight ?? ""} onChange={(e)=>updateExercise(activeDayIdx,eIdx,sIdx,"weight",e.target.value)} />
                        <input className="col-span-2 border rounded-lg px-2 py-1 text-sm" placeholder="Reps" value={s.reps ?? ""} onChange={(e)=>updateExercise(activeDayIdx,eIdx,sIdx,"reps",e.target.value)} />
                        <input className="col-span-2 border rounded-lg px-2 py-1 text-sm" placeholder="RIR" value={s.rir ?? ""} onChange={(e)=>updateExercise(activeDayIdx,eIdx,sIdx,"rir",e.target.value)} />
                        <label className="col-span-2 flex items-center gap-2 text-sm">
                          <input type="checkbox" className="w-4 h-4" checked={!!s.done} onChange={(e)=>updateExercise(activeDayIdx,eIdx,sIdx,"done",e.target.checked)} />
                          <span>Done</span>
                        </label>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="mb-2">
            <h3 className="text-sm font-semibold text-zinc-700 mb-2">Cardio</h3>
            <ul className="grid md:grid-cols-2 gap-2">
              {mergedPlan[activeDayIdx].cardio.map((c,idx)=>(
                <li key={idx} className="border rounded-xl p-3 flex items-center justify-between">
                  <div><div className="font-medium text-sm">{c.description}</div><div className="text-xs text-zinc-500">{c.duration}</div></div>
                  <HeartPulse className="w-4 h-4" />
                </li>
              ))}
            </ul>
          </section>

          <div className="flex justify-end mt-4">
            <button className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border bg-white hover:bg-zinc-50" onClick={()=>resetDay(activeDayIdx)}>
              <RefreshCcw className="w-4 h-4" /> Reset This Day
            </button>
          </div>
        </main>

        <footer className="text-center text-xs text-zinc-500 mt-6">Hybrid5 Coach • PWA ready • Data stays on your device • 2–3 RIR • Be consistent</footer>
      </div>
    </div>
  );
}
