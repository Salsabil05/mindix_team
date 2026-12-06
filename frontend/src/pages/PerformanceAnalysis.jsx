import { Gauge } from "lucide-react";
import AnalysisPage from "../components/AnalysisPage";
import { Card } from "../components/ui";
import { PERF_SECTIONS } from "../lib/sections";

function Results({ result }) {
  const o = result.outputs || {};
  const latency = o.predicted_latency_s;
  return (
    <>
      <Card className="p-5">
        <div className="text-xs text-slate-500">Predicted latency</div>
        <div className="text-3xl font-bold text-blue-700">
          {latency != null ? Number(latency).toLocaleString() : "—"}
          <span className="text-sm font-normal text-slate-400"> s</span>
        </div>
        {latency != null && latency >= 60 && (
          <div className="text-[11px] text-slate-400 mt-1">
            ≈ {(latency / 60).toFixed(1)} minutes per request
          </div>
        )}
      </Card>
      <Card className="p-5 space-y-3">
        <h3 className="font-semibold text-navy-900 text-sm">Prediction details</h3>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="bg-slate-50 rounded-md px-3 py-2">
            <div className="text-[11px] text-slate-400">Model</div>
            <div className="font-medium text-navy-800 truncate">{o.model || "—"}</div>
          </div>
          <div className="bg-slate-50 rounded-md px-3 py-2">
            <div className="text-[11px] text-slate-400">Reasoning model</div>
            <div className="font-medium text-navy-800">
              {o.is_reasoning ? "Yes" : "No"}
            </div>
          </div>
          <div className="bg-slate-50 rounded-md px-3 py-2">
            <div className="text-[11px] text-slate-400">Latency</div>
            <div className="font-semibold text-navy-900">{latency != null ? `${latency} s` : "—"}</div>
          </div>
          <div className="bg-slate-50 rounded-md px-3 py-2">
            <div className="text-[11px] text-slate-400">Analysis ID</div>
            <div className="font-semibold text-navy-900">#{result.analysis_id}</div>
          </div>
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">
          Predicted by your trained performance model (best_model.joblib) — total
          latency in seconds for the configured model, hardware and workload.
        </p>
      </Card>
    </>
  );
}

export default function PerformanceAnalysis() {
  return (
    <AnalysisPage
      cfg={{
        title: "Performance Analysis",
        subtitle: "Predict the latency (seconds per request) of an AI model configuration.",
        icon: Gauge,
        iconBg: "bg-blue-600",
        btnCls: "bg-blue-600 hover:bg-blue-700",
        sections: PERF_SECTIONS,
        endpoint: "performance",
        cta: "Predict Performance",
        renderResults: (r) => <Results result={r} />,
      }}
    />
  );
}
