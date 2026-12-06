import { Zap } from "lucide-react";
import AnalysisPage from "../components/AnalysisPage";
import { Card } from "../components/ui";
import { ENERGY_SECTIONS } from "../lib/sections";

function Results({ result }) {
  const o = result.outputs || {};
  const wh = o.predicted_energy_wh;
  return (
    <>
      <Card className="p-5">
        <div className="text-xs text-slate-500">Predicted energy</div>
        <div className="text-3xl font-bold text-amber-600">
          {wh != null ? Number(wh).toLocaleString() : "—"}
          <span className="text-sm font-normal text-slate-400"> Wh</span>
        </div>
        {wh != null && (
          <div className="text-[11px] text-slate-400 mt-1">
            = {(wh / 1000).toFixed(4)} kWh per request
            {wh > 0 && ` · ${(1000 / wh).toFixed(0)} requests per kWh`}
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
            <div className="text-[11px] text-slate-400">Energy / request</div>
            <div className="font-semibold text-navy-900">{wh != null ? `${wh} Wh` : "—"}</div>
          </div>
          <div className="bg-slate-50 rounded-md px-3 py-2">
            <div className="text-[11px] text-slate-400">Per 1M requests</div>
            <div className="font-semibold text-navy-900">
              {wh != null ? `${(wh * 1e6 / 1000).toLocaleString(undefined, { maximumFractionDigits: 0 })} kWh` : "—"}
            </div>
          </div>
          <div className="bg-slate-50 rounded-md px-3 py-2">
            <div className="text-[11px] text-slate-400">Analysis ID</div>
            <div className="font-semibold text-navy-900">#{result.analysis_id}</div>
          </div>
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">
          Predicted by your trained energy model (extra_trees.joblib) — energy
          consumption in Wh per request for the configured model, hardware and workload.
        </p>
      </Card>
    </>
  );
}

export default function EnergyAnalysis() {
  return (
    <AnalysisPage
      cfg={{
        title: "Energy Analysis",
        subtitle: "Predict the energy consumption (Wh per request) of an AI model configuration.",
        icon: Zap,
        iconBg: "bg-amber-500",
        btnCls: "bg-amber-500 hover:bg-amber-600",
        sections: ENERGY_SECTIONS,
        endpoint: "energy",
        cta: "Predict Energy",
        renderResults: (r) => <Results result={r} />,
      }}
    />
  );
}
