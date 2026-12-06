import { useState, type FormEvent, type ReactNode } from "react";
import { api, type User } from "../api";
import { useUser } from "../App";
import { tr } from "../i18n";

export default function LoginPage({ langSwitch }: { langSwitch: ReactNode }) {
  const { setUser } = useUser();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [form, setForm] = useState({ email: "", name: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<{ user: User }>) => {
    setBusy(true);
    setError("");
    try { setUser((await fn()).user); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(() => api.post(mode === "login" ? "/api/auth/login" : "/api/auth/register", form));
  };
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <div>
      <div className="topbar"><div className="topbar-inner">
        <span className="brand"><span className="brand-dot" />ArtStudio</span>
        <span style={{ flex: 1 }} />{langSwitch}
      </div></div>
      <div className="hero">
        <div>
          <h1>{tr("每节课都看得见的进步")}</h1>
          <p className="lead">{tr("美术作品常常要好几节课才完成。下课拍一张照片，系统自动归到学生档案，串成作品进度线；家长打开链接就能看到孩子这节课画到了哪一步。")}</p>
          <ul>
            <li>{tr("课后拍照上传：一张照片对应一位学生，手机上点几下就好")}</li>
            <li>{tr("作品进度线和成长时间线，配老师每节课的点评")}</li>
            <li>{tr("家长分享页：不用注册，可随时撤销")}</li>
            <li>{tr("作品集、图上批注、沙龙评审、灵感实验室")}</li>
          </ul>
        </div>
        <div className="card">
          <button className="btn primary big" style={{ width: "100%" }} disabled={busy}
            onClick={() => run(() => api.post("/api/auth/demo"))}>
            {tr("进入演示画室")}
          </button>
          <p className="muted small" style={{ margin: "8px 0 18px", textAlign: "center" }}>
            {tr("演示数据：虚构的学生和自动生成的画，第一次打开约需 10 秒")}
          </p>
          <div className="tabs">
            <button className={mode === "login" ? "on" : ""} onClick={() => setMode("login")}>{tr("登录")}</button>
            <button className={mode === "register" ? "on" : ""} onClick={() => setMode("register")}>{tr("注册")}</button>
          </div>
          <form className="stack" onSubmit={submit}>
            <label className="field"><span>{tr("邮箱")}</span>
              <input className="input" type="email" required value={form.email} onChange={set("email")} autoComplete="email" /></label>
            {mode === "register" && (
              <label className="field"><span>{tr("名字")}</span>
                <input className="input" required value={form.name} onChange={set("name")} placeholder={tr("例如：林老师")} /></label>
            )}
            <label className="field"><span>{tr("密码")}</span>
              <input className="input" type="password" required minLength={mode === "register" ? 8 : undefined} value={form.password}
                onChange={set("password")} autoComplete={mode === "login" ? "current-password" : "new-password"} /></label>
            {error && <div className="error">{error}</div>}
            <button className="btn teal" disabled={busy}>{mode === "login" ? tr("登录") : tr("注册")}</button>
          </form>
        </div>
      </div>
    </div>
  );
}
