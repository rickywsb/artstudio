import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, fmtDate, type ClassRow, type Work } from "../api";
import { Loading, Modal, useLoad } from "../components/ui";
import { tr } from "../i18n";

interface SalonRow { id: string; title: string; status: string; created_at: string; class_name: string | null; entries: number; votes: number }

function CreateSalon({ initialClass, onClose }: { initialClass: string; onClose: () => void }) {
  const navigate = useNavigate();
  const classes = useLoad<{ classes: ClassRow[] }>("/api/classes");
  const [classId, setClassId] = useState(initialClass);
  const works = useLoad<{ works: (Work & { person_name: string | null })[] }>(
    `/api/salon-candidates${classId ? `?class_id=${classId}` : ""}`, [classId]);
  const [title, setTitle] = useState("");
  const [criteria, setCriteria] = useState(tr("创意、技法、完成度"));
  const [picked, setPicked] = useState<string[]>([]);
  const [moderate, setModerate] = useState(true);
  const [err, setErr] = useState("");
  const create = async () => {
    try {
      const { salon } = await api.post("/api/salons", {
        title, class_id: classId || null, work_ids: picked, moderate,
        criteria: criteria.split(/[,，、]/).map((s) => s.trim()).filter(Boolean),
      });
      navigate(`/salons/${salon.id}`);
    } catch (e) { setErr((e as Error).message); }
  };
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  return (
    <Modal onClose={onClose} wide>
      <div className="stack">
        <h2>{tr("发起沙龙评审")}</h2>
        <div className="form-grid">
          <label className="field"><span>{tr("标题")}</span>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr("例如：十二月作品沙龙")} /></label>
          <label className="field"><span>{tr("班级")}</span>
            <select className="input" value={classId} onChange={(e) => { setClassId(e.target.value); setPicked([]); }}>
              <option value="">{tr("（全部作品）")}</option>
              {(classes.data?.classes ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></label>
        </div>
        <label className="field"><span>{tr("评审维度（用逗号分开，每项 1–5 星）")}</span>
          <input className="input" value={criteria} onChange={(e) => setCriteria(e.target.value)} /></label>
        <label className="row small"><input type="checkbox" checked={moderate} onChange={(e) => setModerate(e.target.checked)} />
          {tr("学生的评分和评语先由我审核再显示（推荐）")}</label>
        <div className="field"><span>{tr("选作品（已选 {n} 件）", { n: picked.length })}</span>
          {!works.data ? <Loading /> : (
            <div className="grid-sm" style={{ maxHeight: 360, overflowY: "auto", padding: 2 }}>
              {works.data.works.filter((w) => w.cover).map((w) => (
                <div key={w.id} className={`pick ${picked.includes(w.id) ? "on" : ""}`} onClick={() => toggle(w.id)}>
                  <img className="thumb" src={w.cover!} alt="" loading="lazy" />
                  {picked.includes(w.id) && <span className="tick">✓</span>}
                  <div className="small" style={{ padding: "4px 2px" }}>{w.title}<span className="muted"> · {w.person_name ?? tr("我的作品")}</span></div>
                </div>
              ))}
            </div>
          )}
        </div>
        {err && <div className="error">{err}</div>}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button className="btn ghost" onClick={onClose}>{tr("取消")}</button>
          <button className="btn primary" onClick={create}>{tr("创建")}</button>
        </div>
      </div>
    </Modal>
  );
}

export default function SalonsPage() {
  const [params] = useSearchParams();
  const { data, error } = useLoad<{ salons: SalonRow[] }>("/api/salons");
  const [creating, setCreating] = useState(params.has("class"));
  if (!data) return <Loading error={error} />;
  return (
    <>
      <div className="page-head">
        <div><h1>{tr("沙龙评审")}</h1><p className="sub">{tr("选一组作品，学生和老师按维度打分、写评语，最后生成总结分享给家长。")}</p></div>
        <button className="btn primary" onClick={() => setCreating(true)}>+ {tr("发起沙龙")}</button>
      </div>
      {data.salons.length === 0 ? <div className="empty">{tr("还没有沙龙。")}</div> : (
        <div className="list card" style={{ padding: "4px 14px" }}>
          {data.salons.map((s) => (
            <Link key={s.id} to={`/salons/${s.id}`} className="list-item">
              <span className="medal">★</span>
              <div style={{ flex: 1 }}>
                <b>{s.title}</b>
                <div className="muted small">{[s.class_name, fmtDate(s.created_at), tr("{a} 件作品 · {b} 份评分", { a: s.entries, b: s.votes })].filter(Boolean).join(" · ")}</div>
              </div>
              <span className="pill">{s.status === "open" ? tr("进行中") : tr("已结束")}</span>
            </Link>
          ))}
        </div>
      )}
      {creating && <CreateSalon initialClass={params.get("class") ?? ""} onClose={() => setCreating(false)} />}
    </>
  );
}
