import { useEffect, useState } from "react";
import { Building2, Mail, Calendar, KeyRound } from "lucide-react";
import { useAuth } from "../lib/auth";
import { api } from "../lib/api";
import { Card, PageHeader, Button, Field } from "../components/ui";

const inputCls =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500";

export default function Profile() {
  const { user } = useAuth();
  const [info, setInfo] = useState(null);
  const [pw, setPw] = useState({ email: user?.email, code: "", new_password: "" });
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    api.get("/api/auth/me").then(setInfo).catch(() => {});
  }, []);

  const changePassword = async () => {
    setMsg(""); setErr("");
    try {
      // step 1: request code
      await api.post("/api/auth/forgot-password", { email: pw.email });
      // step 2: reset with code (dev flow: user pastes code)
      await api.post("/api/auth/reset-password", {
        email: pw.email, code: pw.code, new_password: pw.new_password,
      });
      setMsg("Password updated successfully.");
      setPw({ email: user?.email, code: "", new_password: "" });
    } catch (e) {
      setErr(e.message);
    }
  };

  return (
    <div className="max-w-3xl">
      <PageHeader title="Profile" subtitle="Your account information." />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <Card className="md:col-span-1 p-6 text-center">
          <div className="w-20 h-20 rounded-full bg-gradient-to-br from-blue-500 to-emerald-500 text-white text-3xl font-bold flex items-center justify-center mx-auto mb-4">
            {user?.full_name?.[0]?.toUpperCase()}
          </div>
          <div className="font-semibold text-navy-900">{user?.full_name}</div>
          <div className="text-sm text-slate-500">{user?.company_name}</div>
        </Card>

        <Card className="md:col-span-2 p-6">
          <h3 className="font-semibold text-navy-900 mb-4">Account details</h3>
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-3 text-slate-600">
              <Mail size={16} className="text-slate-400" /> {user?.email}
            </div>
            <div className="flex items-center gap-3 text-slate-600">
              <Building2 size={16} className="text-slate-400" /> {user?.company_name}
            </div>
            <div className="flex items-center gap-3 text-slate-600">
              <Calendar size={16} className="text-slate-400" /> Member since {user?.created_at ? new Date(user.created_at + "Z").toLocaleDateString() : "—"}
            </div>
            <div className="flex items-center gap-3 text-slate-600">
              <KeyRound size={16} className="text-slate-400" />
              Analyses performed: <span className="font-semibold text-navy-800">{info?.analyses_count ?? "…"}</span>
            </div>
          </div>
        </Card>
      </div>

      <Card className="p-6 mt-5">
        <h3 className="font-semibold text-navy-900 mb-1">Change password</h3>
        <p className="text-xs text-slate-400 mb-4">A reset code will be generated for your email (dev mode: check the API response).</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Reset code">
            <input className={inputCls} value={pw.code} onChange={(e) => setPw({ ...pw, code: e.target.value })} placeholder="6-digit code" />
          </Field>
          <Field label="New password">
            <input className={inputCls} type="password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} />
          </Field>
          <div className="flex items-end">
            <Button onClick={changePassword} disabled={!pw.code || pw.new_password.length < 8}>Update</Button>
          </div>
        </div>
        {msg && <p className="text-sm text-emerald-600 mt-3">{msg}</p>}
        {err && <p className="text-sm text-red-600 mt-3">{err}</p>}
      </Card>
    </div>
  );
}
