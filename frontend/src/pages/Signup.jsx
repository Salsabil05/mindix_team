import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BrainCircuit, Eye, EyeOff } from "lucide-react";
import { useAuth } from "../lib/auth";
import { Card, Button, Field } from "../components/ui";

const inputCls =
  "w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500";

export default function Signup() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ full_name: "", company_name: "", email: "", password: "", confirm_password: "" });
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const validate = () => {
    const e = {};
    if (form.full_name.trim().length < 2) e.full_name = "Full name is required";
    if (form.company_name.trim().length < 2) e.company_name = "Company name is required";
    if (!/^\S+@\S+\.\S+$/.test(form.email)) e.email = "Valid email required";
    if (form.password.length < 8) e.password = "Min. 8 characters";
    else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) e.password = "Must contain letters and digits";
    if (form.confirm_password !== form.password) e.confirm_password = "Passwords do not match";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    if (!validate()) return;
    setLoading(true);
    try {
      await register(form);
      navigate("/dashboard");
    } catch (err) {
      setErrors({ form: err.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-navy-950 via-navy-900 to-emerald-950 p-4">
      <Card className="w-full max-w-md p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center">
            <BrainCircuit className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="font-bold text-navy-900">Create your account</h1>
            <p className="text-xs text-slate-500">OptiAI · Performance & Energy Intelligence</p>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <Field label="Full Name">
            <input className={inputCls} required value={form.full_name} onChange={set("full_name")} />
            {errors.full_name && <span className="text-xs text-red-600">{errors.full_name}</span>}
          </Field>
          <Field label="Company Name">
            <input className={inputCls} required value={form.company_name} onChange={set("company_name")} />
            {errors.company_name && <span className="text-xs text-red-600">{errors.company_name}</span>}
          </Field>
          <Field label="Professional Email">
            <input className={inputCls} type="email" required value={form.email} onChange={set("email")} placeholder="you@company.com" />
            {errors.email && <span className="text-xs text-red-600">{errors.email}</span>}
          </Field>
          <Field label="Password">
            <div className="relative">
              <input className={inputCls + " pr-10"} type={show ? "text" : "password"} required value={form.password} onChange={set("password")} />
              <button type="button" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {errors.password && <span className="text-xs text-red-600">{errors.password}</span>}
          </Field>
          <Field label="Confirm Password">
            <input className={inputCls} type={show ? "text" : "password"} required value={form.confirm_password} onChange={set("confirm_password")} />
            {errors.confirm_password && <span className="text-xs text-red-600">{errors.confirm_password}</span>}
          </Field>
          {errors.form && <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{errors.form}</div>}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Creating account…" : "Create account"}
          </Button>
          <p className="text-sm text-center text-slate-500">
            Already registered? <Link to="/login" className="text-emerald-700 hover:underline">Sign in</Link>
          </p>
        </form>
      </Card>
    </div>
  );
}
