import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { Trophy, AlertTriangle, Sparkles, Zap, Gauge } from "lucide-react";
import { api } from "../lib/api";
import { Card, PageHeader, Button, Spinner } from "../components/ui";

const PRIORITIES = [
  { key: "lowest_energy", label: "Lowest Energy", desc: "Minimum predicted energy per request, subject to the latency limit from your recommendation policy" },
  { key: "best_performance", label: "Best Performance", desc: "Rank configurations by lowest predicted latency" },
  { key: "balanced", label: "Balanced", desc: "Equal weight on normalized energy and latency scores" },
];

const CONFIG_LABELS = {
  Size: "Size", Hardware: "Hardware", Host: "Host", ContextWindow: "Context",
  length: "Length", Model: "Model", "Query Length": "Query len",
  "GPUs Power Draw": "GPU kW", "Non-GPUs Power Draw": "Non-GPU kW",
  "Max GPU Power Utilization": "Max GPU util", "Min GPU Power Utilization": "Min GPU util",
  "Non-GPU Power Utilization": "Non-GPU util", PUE: "PUE",
};

function configSummary(cfg) {
  return [cfg.Model, cfg.Hardware, cfg.Size, cfg.ContextWindow, cfg.length]
    .filter(Boolean).join(" · ");
}

const fmtNum = (v, d = 2) =>
  v == null ? "—" : Number(v).toLocaleString(undefined, { maximumFractionDigits: d });

export default function Recommendations() {
  const location = useLocation();
  const navigate = useNavigate();
  const [config, setConfig] = useState(location.state?.config || null);
  const [priority, setPriority] = useState("lowest_energy");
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
      name: `#${r.rank} ${(r.config.Model || "").slice(0, 16)}`,
      energy: r.predicted_energy_wh,
      latency: r.predicted_latency_s,
    }));
  }, [result]);

  const up = result?.user_prediction;

  return (
    <div>
      <PageHeader
        title="Configuration Recommendations"
        subtitle="Your configuration ranked against real dataset alternatives using your trained performance & energy models."
      >
        <div className="w-11 h-11 rounded-xl bg-violet-600 flex items-center justify-center text-white">
          <Sparkles size={22} />
        </div>
      </PageHeader>

      {!config ? (
        <Card className="p-10 text-center">
          <AlertTriangle className="mx-auto mb-3 text-amber-500" size={36} />
          <p className="text-slate-600 mb-4">
            Run a performance or energy analysis first — the recommendation engine
            compares that configuration against hundreds of real dataset configurations.
          </p>
          <div className="flex justify-center gap-3">
            <Button className="bg-blue-600 hover:bg-blue-700" onClick={() => navigate("/performance-analysis")}>
              <Gauge size={15} /> Performance Analysis
            </Button>
            <Button className="bg-amber-500 hover:bg-amber-600" onClick={() => navigate("/energy-analysis")}>
              <Zap size={15} /> Energy Analysis
            </Button>
          </div>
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
                      ? "bg-violet-700 text-white border-violet-700"
                      : "bg-white text-slate-600 border-slate-300 hover:border-violet-500"
                  }`}
                  title={p.desc}
                >
                  {p.label}
                </button>
              ))}
              {result && (
                <span className="ml-auto text-xs text-slate-400">
                  {result.total_candidates} candidates evaluated
                  {result.user_rank ? ` · your config ranks #${result.user_rank}` : ""}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-2">{PRIORITIES.find(p => p.key === priority)?.desc}</p>
            {result?.latency_limit_s != null && (
              <p className="text-xs text-slate-400 mt-1">
                Policy latency limit (SLA): <span className="font-medium text-navy-700">{fmtNum(result.latency_limit_s)} s</span>
              </p>
            )}
            {result && result.user_within_latency_limit === false && (
              <div className="mt-3 flex items-start gap-2 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                <span>
                  Your configuration's predicted latency ({fmtNum(result.user_prediction?.latency_s)} s)
                  exceeds the SLA limit of {fmtNum(result.latency_limit_s)} s — it is ranked globally
                  but would not be admissible under the lowest-energy policy.
                </span>
              </div>
            )}
          </Card>

          {/* Your prediction */}
          {up && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
              <Card className="p-4">
                <div className="text-xs text-slate-500">Your latency</div>
                <div className="text-2xl font-bold text-blue-700">{fmtNum(up.latency_s)} <span className="text-xs font-normal text-slate-400">s</span></div>
              </Card>
              <Card className="p-4">
                <div className="text-xs text-slate-500">Your energy / request</div>
                <div className="text-2xl font-bold text-amber-600">{fmtNum(up.energy_wh)} <span className="text-xs font-normal text-slate-400">Wh</span></div>
              </Card>
              <Card className="p-4">
                <div className="text-xs text-slate-500">Your rank</div>
                <div className="text-2xl font-bold text-violet-700">
                  {result.user_rank ? `#${result.user_rank}` : "—"}
                  <span className="text-xs font-normal text-slate-400"> / {result.total_candidates}</span>
                </div>
              </Card>
            </div>
          )}

          {error && <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">{error}</div>}

          {loading && !result ? (
            <div className="flex justify-center py-20"><Spinner className="w-10 h-10" /></div>
          ) : result ? (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              {/* Ranking list */}
              <div className="xl:col-span-2 space-y-4">
                {result.recommendations.map((r) => (
                  <Card key={r.rank} className="p-5">
                    <div className="flex items-start gap-4">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 ${
                        r.rank === 1 ? "bg-violet-100 text-violet-700" : "bg-slate-100 text-slate-600"
                      }`}>
                        {r.rank === 1 ? <Trophy size={18} /> : `#${r.rank}`}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-navy-900">{configSummary(r.config)}</span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {Object.entries(r.config)
                            .filter(([k]) => !["Model", "Hardware", "Size", "ContextWindow", "length"].includes(k))
                            .filter(([k]) => r.config[k] != null)
                            .slice(0, 5)
                            .map(([k, v]) => `${CONFIG_LABELS[k] || k}: ${v}`)
                            .join(" · ")}
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-xs">
                          <div className="bg-slate-50 rounded-md px-2 py-1.5">
                            <div className="text-slate-400 flex items-center gap-1"><Gauge size={10} /> Latency</div>
                            <div className="font-semibold text-navy-800">{fmtNum(r.predicted_latency_s)} s</div>
                          </div>
                          <div className="bg-slate-50 rounded-md px-2 py-1.5">
                            <div className="text-slate-400 flex items-center gap-1"><Zap size={10} /> Energy</div>
                            <div className="font-semibold text-navy-800">{fmtNum(r.predicted_energy_wh)} Wh</div>
                          </div>
                          <div className="bg-slate-50 rounded-md px-2 py-1.5">
                            <div className="text-slate-400">Δ Energy</div>
                            <div className={`font-semibold ${r.vs_user?.energy_pct < 0 ? "text-emerald-600" : "text-red-500"}`}>
                              {r.vs_user?.energy_pct != null ? `${r.vs_user.energy_pct > 0 ? "+" : ""}${r.vs_user.energy_pct}%` : "—"}
                            </div>
                          </div>
                          <div className="bg-slate-50 rounded-md px-2 py-1.5">
                            <div className="text-slate-400">Δ Latency</div>
                            <div className={`font-semibold ${r.vs_user?.latency_pct < 0 ? "text-emerald-600" : "text-red-500"}`}>
                              {r.vs_user?.latency_pct != null ? `${r.vs_user.latency_pct > 0 ? "+" : ""}${r.vs_user.latency_pct}%` : "—"}
                            </div>
                          </div>
                        </div>

                        <p className="text-xs text-slate-500 mt-3 leading-relaxed">{r.explanation}</p>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>

              {/* Comparison charts — separate scales per metric */}
              <div className="space-y-5">
                <Card className="p-5">
                  <h3 className="font-semibold text-navy-900 mb-1">Energy per request</h3>
                  <p className="text-xs text-slate-400 mb-3">Predicted Wh — lower is better.</p>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} layout="vertical" margin={{ left: 4, right: 16 }}>
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                        <XAxis type="number" tick={{ fontSize: 10 }} unit=" Wh" />
                        <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 9 }} />
                        <Tooltip formatter={(v) => [`${Number(v).toPrecision(3)} Wh`, "Energy"]} />
                        <Bar dataKey="energy" name="Energy" fill="#f59e0b" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
                <Card className="p-5">
                  <h3 className="font-semibold text-navy-900 mb-1">Latency</h3>
                  <p className="text-xs text-slate-400 mb-3">Predicted seconds — lower is better.</p>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} layout="vertical" margin={{ left: 4, right: 16 }}>
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                        <XAxis type="number" tick={{ fontSize: 10 }} unit=" s" />
                        <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 9 }} />
                        <Tooltip formatter={(v) => [`${Number(v).toPrecision(3)} s`, "Latency"]} />
                        <Bar dataKey="latency" name="Latency" fill="#3b82f6" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
