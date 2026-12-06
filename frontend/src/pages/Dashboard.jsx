import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Gauge, Zap, ArrowRight, Sparkles, History } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Card, PageHeader, Button, Spinner } from "../components/ui";

const CARDS = [
  {
    to: "/performance-analysis",
    icon: Gauge,
    iconBg: "bg-blue-100 text-blue-600",
    btnCls: "bg-blue-600 hover:bg-blue-700",
    title: "Performance Analysis",
    desc: "Predict the latency (seconds per request) of an AI model configuration — powered by your trained performance model.",
    cta: "Start Performance Analysis",
  },
  {
    to: "/energy-analysis",
    icon: Zap,
    iconBg: "bg-amber-100 text-amber-600",
    btnCls: "bg-amber-500 hover:bg-amber-600",
    title: "Energy Analysis",
    desc: "Predict the energy consumption (Wh per request) of an AI model configuration — powered by your trained energy model.",
    cta: "Start Energy Analysis",
  },
];

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [analyses, setAnalyses] = useState(null);

  useEffect(() => {
    api.get("/api/analyses")
      .then((d) => setAnalyses(d.analyses))
      .catch(() => setAnalyses([]));
  }, []);

  const recent = (analyses || []).slice(0, 5);
  const perfCount = (analyses || []).filter((a) => a.type === "performance").length;
  const energyCount = (analyses || []).filter((a) => a.type === "energy").length;
  const recCount = (analyses || []).filter((a) => a.type === "recommendation").length;

  return (
    <div>
      <PageHeader
        title={`Welcome, ${user?.full_name?.split(" ")[0] || "there"}`}
        subtitle={`OptiAI · ${user?.company_name}`}
      />

      {/* Analysis cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-8">
        {CARDS.map((c) => (
          <Card key={c.to} className="p-7 bg-gradient-to-br from-white via-white to-slate-50">
            <div className="flex flex-col h-full">
              <div className={`w-14 h-14 rounded-2xl ${c.iconBg} flex items-center justify-center mb-4`}>
                <c.icon size={26} />
              </div>
              <h2 className="text-lg font-bold text-navy-900">{c.title}</h2>
              <p className="text-sm text-slate-500 mt-1.5 flex-1">{c.desc}</p>
              <Button className={`mt-5 self-start ${c.btnCls}`} onClick={() => navigate(c.to)}>
                {c.cta} <ArrowRight size={16} />
              </Button>
            </div>
          </Card>
        ))}
      </div>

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
              No analyses yet. Run your first performance or energy analysis to see it here.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recent.map((a) => (
                <div key={a.id} className="flex items-center justify-between py-3">
                  <div className="flex items-center gap-3">
                    <span className={`text-xs font-medium px-2 py-1 rounded-md capitalize ${
                      a.type === "performance" ? "bg-blue-100 text-blue-700"
                      : a.type === "energy" ? "bg-amber-100 text-amber-700"
                      : "bg-violet-100 text-violet-700"
                    }`}>
                      {a.type === "recommendation" ? "recommendation" : a.type}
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
              <div className="flex justify-between"><span>Performance</span><span className="font-medium text-navy-800">{perfCount}</span></div>
              <div className="flex justify-between"><span>Energy</span><span className="font-medium text-navy-800">{energyCount}</span></div>
              <div className="flex justify-between"><span>Recommendations</span><span className="font-medium text-navy-800">{recCount}</span></div>
            </div>
          </Card>

          <Card className="p-6 bg-gradient-to-br from-violet-50 to-indigo-50 border-violet-100">
            <div className="flex items-center gap-2 mb-2">
              <Sparkles size={18} className="text-violet-600" />
              <h3 className="font-semibold text-navy-900">Smart recommendations</h3>
            </div>
            <p className="text-sm text-slate-600 mb-4">
              Compare your configuration against hundreds of real dataset configurations
              and find lower-energy, faster alternatives.
            </p>
            <Button className="w-full bg-violet-600 hover:bg-violet-700" onClick={() => navigate("/recommendations")}>
              Open Recommendations
            </Button>
          </Card>
        </div>
      </div>
    </div>
  );
}
