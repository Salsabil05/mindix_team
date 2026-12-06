import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";
import { Droplets, Sparkles, CheckSquare, Square, Info } from "lucide-react";
import { api } from "../lib/api";
import { getOptions } from "../lib/options";
import { Card, PageHeader, Field, Select, NumberInput, Button, Spinner } from "../components/ui";

const SECTIONS = [
  {
    title: "1. AI Model Configuration",
    desc: "Which model and workload you are evaluating.",
    fields: [
      { key: "Model", label: "AI Model", type: "select", required: true },
      { key: "Size", label: "Model Size", type: "select", required: true },
      { key: "ContextWindow", label: "Context Window", type: "select", required: true },
      { key: "length", label: "Response Length", type: "select", required: true },
      { key: "Query Length", label: "Query Length (tokens)", type: "number", required: true },
    ],
  },
  {
    title: "2. Hardware Information",
    desc: "Infrastructure hosting the model.",
    fields: [
      { key: "Hardware", label: "Hardware", type: "select", required: true },
      { key: "Host", label: "Host / Provider", type: "select", required: true },
      { key: "GPUs Power Draw", label: "GPU Power Draw (kW)", type: "number", required: true },
      { key: "Non-GPUs Power Draw", label: "Non-GPU Power Draw (kW)", type: "number", required: true },
      { key: "Max GPU Power Utilization", label: "Max GPU Power Utilization", type: "number", required: true },
      { key: "Min GPU Power Utilization", label: "Min GPU Power Utilization", type: "number", required: true },
      { key: "Non-GPU Power Utilization", label: "Non-GPU Power Utilization", type: "number", required: true },
    ],
  },
  {
    title: "3. Environmental Parameters",
    desc: "Data-center efficiency and water usage effectiveness.",
    fields: [
      { key: "PUE", label: "PUE (Power Usage Effectiveness)", type: "number", required: true, hint: "1.0 = perfect efficiency, typically 1.1–1.6" },
      { key: "WUE (Site)", label: "WUE Site (L/kWh)", type: "number", required: true, hint: "Water usage effectiveness at site level" },
      { key: "WUE (Source)", label: "WUE Source (L/kWh)", type: "number", required: true, hint: "Water usage effectiveness at source level" },
    ],
  },
];

const ALL_FIELDS = SECTIONS.flatMap((s) => s.fields);

// chart groups built from real outputs
const CHARTS = [
  {
    title: "Mean water per response",
    keys: ["Mean Combined Water (Site & Source, mL)", "Mean Combined Water (Site, mL)", "Mean Combined Water (Source, mL)"],
    color: "#059669",
  },
  {
    title: "Water at scale (1B / 50B / 100B prompts)",
    keys: [
      "Water Consumption of 1 Billion Prompts (Kiloliter)",
      "Water Consumption of 50 Billion Prompts (Kiloliter)",
      "Water Consumption of 100 Billion Prompts (Kiloliter)",
    ],
    color: "#0d9488",
  },
];

export default function WaterAnalysis() {
  const navigate = useNavigate();
  const [options, setOptions] = useState(null);
  const [form, setForm] = useState({});
  const [selected, setSelected] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getOptions().then((o) => {
      setOptions(o);
      const init = {};
      for (const f of ALL_FIELDS) {
        if (f.type === "select") init[f.key] = o.categorical[f.key]?.[0] || "";
        else {
          const r = o.numeric[f.key];
          init[f.key] = r ? Math.round(r.median * 10000) / 10000 : "";
        }
      }
      setForm(init);
      setSelected(new Set(o.targets.water));
    });
  }, []);

  const setField = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const toggleOutput = (t) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(t)) n.delete(t); else n.add(t);
      return n;
    });

  const missingRequired = ALL_FIELDS.some(
    (f) => f.required && (form[f.key] === "" || form[f.key] === undefined)
  );

  const submit = async () => {
    setLoading(true);
    setError("");
    try {
      const payload = {};
      for (const [k, v] of Object.entries(form)) {
        if (v !== "" && v !== undefined) payload[k] = v;
      }
      const res = await api.post("/api/predict/water", {
        inputs: payload,
        outputs: [...selected],
      });
      setResult(res);
      sessionStorage.setItem("last_config", JSON.stringify(payload));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const chartSeries = useMemo(() => {
    if (!result) return [];
    return CHARTS.map((c) => ({
      title: c.title,
      data: c.keys
        .filter((k) => result.all_outputs[k] !== undefined)
        .map((k) => ({
          name: result.target_meta?.water?.[k]?.label || k,
          value: result.all_outputs[k],
        })),
      color: c.color,
    })).filter((c) => c.data.length > 0);
  }, [result]);

  const fmt = (v) =>
    typeof v === "number"
      ? Math.abs(v) >= 1000
        ? v.toLocaleString(undefined, { maximumFractionDigits: 0 })
        : Number(v.toPrecision(4)).toLocaleString()
      : v;

  const headline = result?.all_outputs?.["Mean Combined Water (Site & Source, mL)"];
  const headlineB = result?.all_outputs?.["Water Consumption of 1 Billion Prompts (Kiloliter)"];

  return (
    <div>
      <PageHeader
        title="Water Consumption Analysis"
        subtitle="Predict how much water an AI model configuration consumes — per response and at scale."
      >
        <div className="w-11 h-11 rounded-xl bg-emerald-600 flex items-center justify-center text-white">
          <Droplets size={22} />
        </div>
      </PageHeader>

      {!options ? (
        <div className="flex justify-center py-20"><Spinner className="w-10 h-10" /></div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
          {/* Form */}
          <Card className="xl:col-span-3 p-6 space-y-6">
            {SECTIONS.map((sec) => (
              <div key={sec.title}>
                <h3 className="font-semibold text-navy-900">{sec.title}</h3>
                <p className="text-xs text-slate-400 mb-3">{sec.desc}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {sec.fields.map((f) => {
                    const opt = options.numeric[f.key];
                    return (
                      <Field
                        key={f.key}
                        label={
                          <span>
                            {f.label}{" "}
                            <span className={f.required ? "text-red-500" : "text-slate-400"}>
                              {f.required ? "*" : "(optional)"}
                            </span>
                          </span>
                        }
                        hint={f.hint || (opt ? `${opt.min} – ${opt.max}` : undefined)}
                      >
                        {f.type === "select" ? (
                          <Select
                            value={form[f.key] || ""}
                            onChange={(v) => setField(f.key, v)}
                            options={options.categorical[f.key] || []}
                          />
                        ) : (
                          <NumberInput
                            value={form[f.key]}
                            onChange={(v) => setField(f.key, v)}
                            min={opt?.min}
                            max={opt?.max}
                            step={opt && opt.max - opt.min > 10 ? 1 : 0.0001}
                          />
                        )}
                      </Field>
                    );
                  })}
                </div>
              </div>
            ))}

            {/* Outputs selection */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-navy-800">Water outputs to display</span>
                <button
                  className="text-xs text-emerald-700 hover:underline"
                  onClick={() => setSelected(new Set(options.targets.water))}
                >
                  Select all
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto border border-slate-200 rounded-lg p-3">
                {options.targets.water.map((t) => {
                  const meta = options.target_meta?.water?.[t];
                  const on = selected.has(t);
                  return (
                    <button
                      key={t}
                      onClick={() => toggleOutput(t)}
                      className={`flex items-center gap-2 text-left text-xs px-2 py-1.5 rounded-md transition-colors ${
                        on ? "bg-emerald-50 text-emerald-800" : "text-slate-500 hover:bg-slate-50"
                      }`}
                    >
                      {on ? <CheckSquare size={14} className="text-emerald-600" /> : <Square size={14} />}
                      <span className="flex-1">{meta?.label || t}</span>
                      <span className="text-slate-400">{meta?.unit}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 flex items-start gap-2">
                <Info size={15} className="shrink-0 mt-0.5" /> {error}
              </div>
            )}

            <Button
              onClick={submit}
              disabled={loading || missingRequired || selected?.size === 0}
              className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 !px-8 !py-2.5"
            >
              {loading ? <Spinner className="w-4 h-4 border-white/40 border-t-white" /> : <Droplets size={16} />}
              {loading ? "Predicting…" : "Predict Water Consumption"}
            </Button>
          </Card>

          {/* Results */}
          <div className="xl:col-span-2 space-y-4">
            {!result ? (
              <Card className="p-8 text-center text-sm text-slate-400 h-full min-h-64 flex flex-col items-center justify-center">
                <Droplets size={40} className="mb-3 opacity-30" />
                Configure the inputs and run a prediction to see water consumption results.
              </Card>
            ) : (
              <>
                {/* Headline summary */}
                <div className="grid grid-cols-2 gap-3">
                  <Card className="p-4">
                    <div className="text-xs text-slate-500">Mean water / response</div>
                    <div className="text-2xl font-bold text-emerald-700">
                      {fmt(headline)} <span className="text-xs font-normal text-slate-400">mL</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      ≈ {(headline / 1000).toFixed(2)} L per AI response
                    </div>
                  </Card>
                  <Card className="p-4">
                    <div className="text-xs text-slate-500">Water / 1B prompts</div>
                    <div className="text-2xl font-bold text-teal-700">
                      {fmt(headlineB)} <span className="text-xs font-normal text-slate-400">kL</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">data-center scale estimate</div>
                  </Card>
                </div>

                {/* Charts */}
                {chartSeries.map((c) => (
                  <Card key={c.title} className="p-5">
                    <h3 className="font-semibold text-navy-900 mb-3 text-sm">{c.title}</h3>
                    <div className="h-44">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={c.data} layout="vertical" margin={{ left: 8, right: 16 }}>
                          <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                          <XAxis type="number" tick={{ fontSize: 10 }} />
                          <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 9 }} />
                          <Tooltip />
                          <Bar dataKey="value" fill={c.color} radius={[0, 6, 6, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </Card>
                ))}

                {/* All selected outputs */}
                <Card className="p-5">
                  <h3 className="font-semibold text-navy-900 mb-3">All predicted values</h3>
                  <div className="grid grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
                    {[...selected].map((t) => {
                      const meta = result.target_meta?.water?.[t];
                      return (
                        <div key={t} className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                          <div className="text-[11px] text-slate-500 leading-tight">{meta?.label || t}</div>
                          <div className="text-sm font-semibold text-navy-900">
                            {fmt(result.outputs[t])} <span className="text-[10px] font-normal text-slate-400">{meta?.unit}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Card>

                <Button
                  className="w-full bg-emerald-600 hover:bg-emerald-700"
                  onClick={() => navigate("/recommendations", { state: { config: JSON.parse(sessionStorage.getItem("last_config") || "{}") } })}
                >
                  <Sparkles size={16} /> Find Water-Saving Alternatives
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
