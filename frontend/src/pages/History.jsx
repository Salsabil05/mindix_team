import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Trash2, Trash, Eye, X, Gauge, Zap, Sparkles } from "lucide-react";
import { api } from "../lib/api";
import { Card, PageHeader, Button, Spinner } from "../components/ui";

const TYPE_META = {
  performance: { cls: "bg-blue-100 text-blue-700", label: "performance", icon: Gauge },
  energy: { cls: "bg-amber-100 text-amber-700", label: "energy", icon: Zap },
  recommendation: { cls: "bg-violet-100 text-violet-700", label: "recommendation", icon: Sparkles },
};

const PRIORITY_LABELS = {
  lowest_energy: "Lowest energy",
  best_performance: "Best performance",
  balanced: "Balanced",
};

export default function History() {
  const [analyses, setAnalyses] = useState(null);
  const [detail, setDetail] = useState(null);
  const [searchParams] = useSearchParams();

  const load = () =>
    api.get("/api/analyses").then((d) => setAnalyses(d.analyses));

  useEffect(() => { load(); }, []);

  const openDetail = async (a) => {
    try {
      const full = await api.get(`/api/analyses/${a.id}`);
      setDetail(full);
    } catch {
      setDetail(a);
    }
  };

  useEffect(() => {
    const open = searchParams.get("open");
    if (open && analyses) {
      const item = analyses.find((a) => a.id === Number(open));
      if (item) openDetail(item);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analyses]);

  const remove = async (id) => {
    await api.del(`/api/analyses/${id}`);
    setAnalyses((l) => l.filter((a) => a.id !== id));
    if (detail?.id === id) setDetail(null);
  };

  const clearAll = async () => {
    if (!confirm("Delete all your analysis history?")) return;
    await api.del("/api/analyses");
    setAnalyses([]);
    setDetail(null);
  };

  const fmtVal = (v) =>
    typeof v === "number" ? Number(v.toPrecision(4)).toLocaleString() : v;

  const resultOf = (a) => {
    const all = a.outputs?.all || a.outputs?.selected || {};
    if (a.type === "performance") {
      const v = all.predicted_latency_s ?? a.outputs?.predicted_latency_s;
      return v != null ? `${fmtVal(v)} s latency` : "—";
    }
    if (a.type === "energy") {
      const v = all.predicted_energy_wh ?? a.outputs?.predicted_energy_wh;
      return v != null ? `${fmtVal(v)} Wh` : "—";
    }
    return "—";
  };

  return (
    <div>
      <PageHeader title="Analysis History" subtitle="Your past performance, energy and recommendation analyses.">
        {analyses?.length > 0 && (
          <Button variant="danger" onClick={clearAll}><Trash size={15} /> Clear all</Button>
        )}
      </PageHeader>

      {!analyses ? (
        <div className="flex justify-center py-20"><Spinner className="w-8 h-8" /></div>
      ) : analyses.length === 0 ? (
        <Card className="p-10 text-center text-sm text-slate-400">
          <Gauge className="mx-auto mb-2 opacity-30" size={32} />
          No analyses yet.
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">Type</th>
                <th className="px-5 py-3">Date</th>
                <th className="px-5 py-3">Configuration</th>
                <th className="px-5 py-3">Result</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {analyses.map((a) => {
                const meta = TYPE_META[a.type] || TYPE_META.performance;
                return (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3">
                      <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-md capitalize ${meta.cls}`}>
                        <meta.icon size={11} /> {meta.label}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-slate-500">{new Date(a.created_at + "Z").toLocaleString()}</td>
                    <td className="px-5 py-3 text-slate-600 max-w-xs truncate">
                      {a.type === "recommendation"
                        ? `${a.inputs?.config?.Model || ""} · ${PRIORITY_LABELS[a.inputs?.priority] || a.inputs?.priority || ""}`
                        : `${a.inputs?.Model || ""} · ${a.inputs?.Hardware || ""} · ${a.inputs?.Size || ""}`}
                    </td>
                    <td className="px-5 py-3 text-slate-600">{resultOf(a)}</td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <Button variant="ghost" className="!py-1 !px-2" onClick={() => openDetail(a)}><Eye size={14} /></Button>
                        <Button variant="ghost" className="!py-1 !px-2 text-red-500 hover:text-red-600" onClick={() => remove(a.id)}><Trash2 size={14} /></Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {/* Detail modal */}
      {detail && (
        <div className="fixed inset-0 bg-navy-950/50 flex items-center justify-center p-4 z-50" onClick={() => setDetail(null)}>
          <Card className="w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-navy-900 capitalize">
                {(TYPE_META[detail.type]?.label || detail.type)} analysis — #{detail.id}
              </h3>
              <button onClick={() => setDetail(null)} className="text-slate-400 hover:text-slate-600"><X size={18} /></button>
            </div>

            {detail.type === "recommendation" ? (
              <div className="space-y-3">
                <p className="text-sm text-slate-500">
                  Priority: <span className="font-medium text-navy-800">
                    {PRIORITY_LABELS[detail.inputs?.priority] || detail.inputs?.priority || "—"}
                  </span>
                </p>
                {(detail.outputs?.recommendations || []).map((r) => (
                  <div key={r.rank} className="border border-slate-200 rounded-lg p-3 text-sm">
                    <div className="font-medium text-navy-900">#{r.rank} {r.config?.Model} · {r.config?.Hardware}</div>
                    <div className="text-xs text-slate-500 mt-1">
                      {fmtVal(r.predicted_latency_s)} s · {fmtVal(r.predicted_energy_wh)} Wh — {r.explanation}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <h4 className="text-xs font-semibold uppercase text-slate-400 mb-2">Configuration</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
                    {Object.entries(detail.inputs || {}).map(([k, v]) => (
                      <div key={k} className="bg-slate-50 rounded-md px-2 py-1.5">
                        <div className="text-[10px] text-slate-400">{k}</div>
                        <div className="font-medium text-navy-800 truncate">{String(v ?? "—")}</div>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <h4 className="text-xs font-semibold uppercase text-slate-400 mb-2">Prediction</h4>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    {Object.entries(detail.outputs?.all || detail.outputs?.selected || detail.outputs || {}).map(([k, v]) => (
                      <div key={k} className="bg-slate-50 rounded-md px-2 py-1.5">
                        <div className="text-[10px] text-slate-400 leading-tight">{k}</div>
                        <div className="font-semibold text-navy-800">{fmtVal(v)}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
