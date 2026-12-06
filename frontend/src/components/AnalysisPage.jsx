import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Sparkles, Info, ArrowRight } from "lucide-react";
import { api } from "../lib/api";
import { getOptions } from "../lib/options";
import { Card, PageHeader, Field, Select, NumberInput, Button, Spinner } from "./ui";

const fmt = (v) =>
  typeof v === "number"
    ? Math.abs(v) >= 1000
      ? v.toLocaleString(undefined, { maximumFractionDigits: 0 })
      : Number(v.toPrecision(4)).toLocaleString()
    : v;

export default function AnalysisPage({ cfg }) {
  const navigate = useNavigate();
  const Icon = cfg.icon;
  const sections = cfg.sections;
  const allFields = sections.flatMap((s) => s.fields);
  const [options, setOptions] = useState(null);
  const [form, setForm] = useState({});
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getOptions().then((o) => {
      setOptions(o);
      const init = {};
      for (const f of allFields) {
        if (f.type === "select" || f.type === "model") {
          init[f.key] = f.key === "Model"
            ? o.models?.[0] || ""
            : o.categorical[f.key]?.[0] || "";
        } else {
          const r = o.numeric[f.key];
          init[f.key] = r ? Math.round(r.median * 10000) / 10000 : "";
        }
      }
      setForm(init);
    });
  }, []);

  const setField = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const missingRequired = allFields.some(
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
      const res = await api.post(`/api/predict/${cfg.endpoint}`, { inputs: payload });
      setResult(res);
      sessionStorage.setItem("last_config", JSON.stringify(payload));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <PageHeader title={cfg.title} subtitle={cfg.subtitle}>
        <div className={`w-11 h-11 rounded-xl ${cfg.iconBg} flex items-center justify-center text-white`}>
          <Icon size={22} />
        </div>
      </PageHeader>

      {!options ? (
        <div className="flex justify-center py-20"><Spinner className="w-10 h-10" /></div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
          {/* Form */}
          <Card className="xl:col-span-3 p-6 space-y-6">
            {sections.map((sec) => (
              <div key={sec.title}>
                <h3 className="font-semibold text-navy-900">{sec.title}</h3>
                <p className="text-xs text-slate-400 mb-3">{sec.desc}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {sec.fields.map((f) => {
                    const opt = options.numeric[f.key];
                    const selectOptions =
                      f.key === "Model" ? options.models || [] : options.categorical[f.key] || [];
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
                        hint={f.hint || (opt ? `${fmt(opt.min)} – ${fmt(opt.max)}` : undefined)}
                      >
                        {f.type === "select" ? (
                          <Select
                            value={form[f.key] || ""}
                            onChange={(v) => setField(f.key, v)}
                            options={selectOptions}
                          />
                        ) : f.type === "text" || f.type === "model" ? (
                          <>
                            <input
                              type="text"
                              list={f.type === "model" ? "model-options" : undefined}
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 transition"
                              value={form[f.key] || ""}
                              placeholder={f.placeholder}
                              onChange={(e) => setField(f.key, e.target.value)}
                            />
                            {f.type === "model" && (
                              <datalist id="model-options">
                                {(options.models || []).map((m) => <option key={m} value={m} />)}
                              </datalist>
                            )}
                          </>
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

            {error && (
              <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 flex items-start gap-2">
                <Info size={15} className="shrink-0 mt-0.5" /> {error}
              </div>
            )}

            <Button
              onClick={submit}
              disabled={loading || missingRequired}
              className={`w-full sm:w-auto ${cfg.btnCls} !px-8 !py-2.5`}
            >
              {loading ? <Spinner className="w-4 h-4 border-white/40 border-t-white" /> : <Icon size={16} />}
              {loading ? "Predicting…" : cfg.cta}
            </Button>
          </Card>

          {/* Results */}
          <div className="xl:col-span-2 space-y-4">
            {!result ? (
              <Card className="p-8 text-center text-sm text-slate-400 h-full min-h-64 flex flex-col items-center justify-center">
                <Icon size={40} className="mb-3 opacity-30" />
                Configure the inputs and run a prediction to see the result.
              </Card>
            ) : (
              <>
                {cfg.renderResults(result)}
                <Button
                  className={`w-full ${cfg.btnCls}`}
                  onClick={() => navigate("/recommendations")}
                >
                  <Sparkles size={16} /> Find Better Alternatives
                  <ArrowRight size={14} />
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
