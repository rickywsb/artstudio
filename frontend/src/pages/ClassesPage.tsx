import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, fmtDate, type ClassRow } from "../api";
import { Loading, Modal, useLoad } from "../components/ui";
import { tr } from "../i18n";

export default function ClassesPage() {
  const navigate = useNavigate();
  const { data, error } = useLoad<{ classes: ClassRow[] }>("/api/classes");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", schedule: "" });
  const [err, setErr] = useState("");
  if (!data) return <Loading error={error} />;
  const create = async () => {
    try { const r = await api.post("/api/classes", form); navigate(`/classes/${r.class.id}`); }
    catch (e) { setErr((e as Error).message); }
  };
  return (
    <>
      <div className="page-head">
        <div><h1>{tr("班级")}</h1><p className="sub">{tr("画室的班级、成员和每节课的记录。")}</p></div>
        <button className="btn primary" onClick={() => setAdding(true)}>+ {tr("新建班级")}</button>
      </div>
      {data.classes.length === 0 ? <div className="empty">{tr("还没有班级。")}</div> : (
        <div className="grid">
          {data.classes.map((c) => (
            <Link key={c.id} to={`/classes/${c.id}`} className="card tile">
              <h2>{c.name}</h2>
              <div className="muted small">{c.schedule}</div>
              <div className="row small" style={{ marginTop: 8 }}>
                <span className="pill">{tr("{n} 位学生", { n: c.members ?? 0 })}</span>
                <span className="pill">{tr("{n} 节课", { n: c.lessons ?? 0 })}</span>
              </div>
              {c.last_lesson && <div className="muted small">{tr("上次上课：{d}", { d: fmtDate(c.last_lesson) })}</div>}
            </Link>
          ))}
        </div>
      )}
      {adding && (
        <Modal onClose={() => setAdding(false)}>
          <div className="stack">
            <h2>{tr("新建班级")}</h2>
            <label className="field"><span>{tr("班级名")}</span>
              <input className="input" autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={tr("例如：周六少儿创意画 A 班")} /></label>
            <label className="field"><span>{tr("上课时间")}</span>
              <input className="input" value={form.schedule} onChange={(e) => setForm({ ...form, schedule: e.target.value })} placeholder={tr("例如：周六 10:00–11:30")} /></label>
            {err && <div className="error">{err}</div>}
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button className="btn ghost" onClick={() => setAdding(false)}>{tr("取消")}</button>
              <button className="btn primary" onClick={create}>{tr("创建")}</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
