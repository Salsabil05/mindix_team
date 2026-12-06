import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";
import { Trophy, AlertTriangle, Droplets } from "lucide-react";
import { api } from "../lib/api";
import { Card, PageHeader, Button, Spinner } from "../components/ui";

const PRIORITIES = [
  { key: "lowest_water", label: "Lowest Water Consumption", desc: "Rank configurations by lowest predicted mean water per response" },
  { key: "most_consistent", label: "Most Consistent", desc: "Rank configurations by lowest variability (std) of water consumption" },
];

const CONFIG_LABELS = {
  Size: "Size", Hardware: "Hardware", Host: "Host", ContextWindow: "Context",
  length: "Length", Model: "Model", "Query Length": "Query len",
  "GPUs Power Draw": "GPU W", "Non-GPUs Power Draw": "Non-GPU W",
  "Max GPU Power Utilization": "Max GPU util", "Min GPU Power Utilization": "Min GPU util",
  "Non-GPU Power Utilization": "Non-GPU util", PUE: "PUE",
  "WUE (Site)": "WUE site", "WUE (Source)": "WUE source",
};

function configSummary(cfg) {
  return [cfg.Model, cfg.Hardware, cfg.Size, cfg.ContextWindow, cfg.length]
    .filter(Boolean).join(" · ");
}

export default function Recommendations() {
  const location = useLocation();
  const navigate = useNavigate();
  const [config, setConfig] = useState(location.state?.config || null);
  const [priority, setPriority] = useState("lowest_water");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!config) {
      const saved = sessionStorage.getItem("last_config");
      if (saved) setConfig(JSON.parse(saved));
    }
  }, []);

  const run = async (prio = priority, cfg = config) => {
    if (!cfg) return;
    setLoading(true);
    setError("");
    try {
      const res = await api.post("/api/recommend", { config: cfg, priority: prio });
      setResult(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (config) run(priority, config);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);

  const chartData = useMemo(() => {
    if (!result) return [];
    return result.recommendations.map((r) => ({
      name: `#${r.rank} ${r.config.Model || ""}`,
      "Water score": Math.round(r.scores.water * 100),
      "Consistency": Math.round(r.scores.consistency * 100),
      isUser: r.is_user_config,
    }));
  }, [result]);

  return (
    <div>
      <PageHeader
        title="Water-Saving Recommendations"
        subtitle="Your configuration ranked against real dataset alternatives — every value predicted by the trained water model."
      >
        <div className="w-11 h-11 rounded-xl bg-emerald-600 flex items-center justify-center text-white">
          <Droplets size={22} />
        </div>
      </PageHeader>

      {!config ? (
        <Card className="p-10 text-center">
          <AlertTriangle className="mx-auto mb-3 text-amber-500" size={36} />
          <p className="text-slate-600 mb-4">
            Run a water analysis first — the recommendation engine compares that configuration
            against hundreds of real dataset configurations.
          </p>
          <Button className="bg-emerald-600 hover:bg-emerald-700" onClick={() => navigate("/water-analysis")}>
            Start Water Analysis
          </Button>
        </Card>
      ) : (
        <>
          {/* Priority selector */}
          <Card className="p-5 mb-6">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm font-medium text-navy-800">Your priority:</span>
              {PRIORITIES.map((p) => (
                <button
                  key={p.key}
                  onClick={() => { setPriority(p.key); run(p.key); }}
                  className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${
                    priority === p.key
                      ? "bg-emerald-700 text-white border-emerald-700"
                      : "bg-white text-slate-600 border-slate-300 hover:border-emerald-500"
                  }`}
                  title={p.desc}
                >
                  {p.label}
                </button>
              ))}
              {result && (
                <span className="ml-auto text-xs text-slate-400">
                  Your config ranks #{result.user_rank} / {result.total_candidates}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-2">{PRIORITIES.find(p => p.key === priority)?.desc}</p>
          </Card>

          {error && <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">{error}</div>}

          {loading && !result ? (
            <div className="flex justify-center py-20"><Spinner className="w-10 h-10" /></div>
          ) : result ? (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              {/* Ranking list */}
              <div className="xl:col-span-2 space-y-4">
                {result.recommendations.map((r) => (
                  <Card key={r.rank} className={`p-5 ${r.is_user_config ? "ring-2 ring-emerald-300" : ""}`}>
                    <div className="flex items-start gap-4">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 ${
                        r.rank === 1 ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"
                      }`}>
                        {r.rank === 1 ? <Trophy size={18} /> : `#${r.rank}`}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-navy-900">{configSummary(r.config)}</span>
                          {r.is_user_config && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-700">YOUR CONFIG</span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {Object.entries(r.config)
                            .filter(([k]) => !["Model", "Hardware", "Size", "ContextWindow", "length"].includes(k))
                            .slice(0, 4)
                            .map(([k, v]) => `${CONFIG_LABELS[k] || k}: ${v}`)
                            .join(" · ")}
                        </div>

                        {/* score bars */}
                        <div className="grid grid-cols-2 gap-3 mt-3">
                          {[
                            ["Water score", r.scores.water, "bg-emerald-500"],
                            ["Consistency", r.scores.consistency, "bg-teal-500"],
                          ].map(([label, v, cls]) => (
                            <div key={label}>
                              <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                                <span>{label}</span><span>{Math.round(v * 100)}%</span>
                              </div>
                              <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                <div className={`h-full ${cls}`} style={{ width: `${v * 100}%` }} />
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-xs">
                          <div className="bg-slate-50 rounded-md px-2 py-1.5">
                            <div className="text-slate-400">Water / response</div>
                            <div className="font-semibold text-navy-800">{r.predictions["water::Mean Combined Water (Site & Source, mL)"].toFixed(1)} mL</div>
                          </div>
                          <div className="bg-slate-50 rounded-md px-2 py-1.5">
                            <div className="text-slate-400">Site water</div>
                            <div className="font-semibold text-navy-800">{r.predictions["water::Mean Combined Water (Site, mL)"].toFixed(2)} mL</div>
                          </div>
                          <div className="bg-slate-50 rounded-md px-2 py-1.5">
                            <div className="text-slate-400">Source water</div>
                            <div className="font-semibold text-navy-800">{r.predictions["water::Mean Combined Water (Source, mL)"].toFixed(1)} mL</div>
                          </div>
                          <div className="bg-slate-50 rounded-md px-2 py-1.5">
                            <div className="text-slate-400">Water / 1B prompts</div>
                            <div className="font-semibold text-navy-800">{r.predictions["water::Water Consumption of 1 Billion Prompts (Kiloliter)"].toLocaleString(undefined, { maximumFractionDigits: 0 })} kL</div>
                          </div>
                        </div>

                        <p className="text-xs text-slate-500 mt-3 leading-relaxed">{r.explanation}</p>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>

              {/* Comparison chart */}
              <Card className="p-5 h-fit">
                <h3 className="font-semibold text-navy-900 mb-1">Score comparison</h3>
                <p className="text-xs text-slate-400 mb-4">Normalized 0-100 water scores (higher = better).</p>
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} layout="vertical" margin={{ left: 4, right: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                      <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10 }} />
                      <YAxis type="category" dataKey="name" width={90} tick={{ fontSize: 9 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="Water score" fill="#059669" radius={[0, 4, 4, 0]} />
                      <Bar dataKey="Consistency" fill="#0d9488" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
