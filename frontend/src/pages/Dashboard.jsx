import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Droplets, ArrowRight, Sparkles, History } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Card, PageHeader, Button, Spinner } from "../components/ui";

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [analyses, setAnalyses] = useState(null);

  useEffect(() => {
    api.get("/api/analyses")
      .then((d) => setAnalyses(d.analyses.filter((a) => a.type !== "recommendation" || true)))
      .catch(() => setAnalyses([]));
  }, []);

  const recent = (analyses || []).slice(0, 5);
  const waterCount = (analyses || []).filter((a) => a.type === "water" || a.type === "recommendation").length;

  return (
    <div>
      <PageHeader
        title="Welcome to Water Intelligence"
        subtitle={`AI Water Consumption Analysis · ${user?.full_name} · ${user?.company_name}`}
      />

      {/* Single main analysis card */}
      <Card className="p-8 mb-8 bg-gradient-to-br from-emerald-50 via-white to-teal-50 border-emerald-100">
        <div className="flex flex-col md:flex-row md:items-center gap-6">
          <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
            <Droplets size={32} />
          </div>
          <div className="flex-1">
            <h2 className="text-xl font-bold text-navy-900">Water Consumption Analysis</h2>
            <p className="text-sm text-slate-500 mt-1 max-w-xl">
              Analyze and estimate the water consumption associated with AI model usage —
              per response and at data-center scale — powered by a trained ML model.
            </p>
          </div>
          <Button className="bg-emerald-600 hover:bg-emerald-700 !px-6 !py-3" onClick={() => navigate("/water-analysis")}>
            Start Water Analysis <ArrowRight size={16} />
          </Button>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card className="lg:col-span-2 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-navy-900">Recent analyses</h3>
            <Button variant="ghost" className="!py-1 !px-3 text-xs" onClick={() => navigate("/history")}>
              <History size={14} /> View all
            </Button>
          </div>
          {!analyses ? (
            <div className="flex justify-center py-8"><Spinner className="w-6 h-6" /></div>
          ) : recent.length === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">
              No analyses yet. Run your first water analysis to see it here.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recent.map((a) => (
                <div key={a.id} className="flex items-center justify-between py-3">
                  <div className="flex items-center gap-3">
                    <span className={`text-xs font-medium px-2 py-1 rounded-md ${
                      a.type === "water" ? "bg-emerald-100 text-emerald-700" : "bg-violet-100 text-violet-700"
                    }`}>
                      {a.type === "water" ? "water" : "recommendation"}
                    </span>
                    <span className="text-sm text-slate-600">
                      {a.inputs?.Model ? `${a.inputs.Model} · ` : ""}
                      {new Date(a.created_at + "Z").toLocaleString()}
                    </span>
                  </div>
                  <Button variant="ghost" className="!py-1 !px-3 text-xs" onClick={() => navigate(`/history?open=${a.id}`)}>
                    View
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>

        <div className="space-y-5">
          <Card className="p-6">
            <h3 className="font-semibold text-navy-900 mb-4">Analyses performed</h3>
            <div className="text-4xl font-bold text-navy-900">{analyses?.length ?? "–"}</div>
            <div className="mt-3 space-y-1.5 text-sm text-slate-500">
              <div className="flex justify-between"><span>Water analyses</span><span className="font-medium text-navy-800">{waterCount}</span></div>
              <div className="flex justify-between"><span>Recommendations</span><span className="font-medium text-navy-800">{(analyses || []).filter(a => a.type === "recommendation").length}</span></div>
            </div>
          </Card>

          <Card className="p-6 bg-gradient-to-br from-emerald-50 to-teal-50 border-emerald-100">
            <div className="flex items-center gap-2 mb-2">
              <Sparkles size={18} className="text-emerald-600" />
              <h3 className="font-semibold text-navy-900">Water-saving recommendations</h3>
            </div>
            <p className="text-sm text-slate-600 mb-4">
              Compare your configuration against hundreds of real dataset configurations
              and discover lower-water alternatives.
            </p>
            <Button className="w-full bg-emerald-600 hover:bg-emerald-700" onClick={() => navigate("/recommendations")}>
              Open Recommendations
            </Button>
          </Card>
        </div>
      </div>
    </div>
  );
}
