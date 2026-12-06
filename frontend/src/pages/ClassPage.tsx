import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, fmtDate, type ClassRow, type LessonPlan, type Person } from "../api";
import { Avatar, Loading, Modal, toast, useLoad } from "../components/ui";
import { tr } from "../i18n";

interface LessonRow { id: string; date: string; notes: string; entries: number; thumbs: string[]; plan_id: string | null; plan_title: string | null }
interface Detail {
  class: ClassRow; members: Person[]; lessons: LessonRow[];
  salons: { id: string; title: string; status: string; created_at: string }[];
}

export default function ClassPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, error, reload } = useLoad<Detail>(`/api/classes/${id}`);
  const people = useLoad<{ people: Person[] }>("/api/people");
  const plans = useLoad<{ plans: LessonPlan[] }>("/api/plans");
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  if (!data) return <Loading error={error} />;

  const openMembers = () => { setPicked(data.members.map((m) => m.id)); setEditing(true); };
  const saveMembers = async () => {
    await api.patch(`/api/classes/${id}`, { member_ids: picked });
    setEditing(false);
    reload();
  };
  const startToday = async () => {
    const { lesson } = await api.post("/api/lessons", { class_id: id });
    navigate(`/capture/${lesson.id}`);
  };
  const setPlan = async (lessonId: string, planId: string) => {
    await api.patch(`/api/lessons/${lessonId}`, { plan_id: planId || null });
    toast(tr("已保存"));
    reload();
  };
  const remove = async () => {
    if (!confirm(tr("删除这个班级？"))) return;
    try { await api.del(`/api/classes/${id}`); navigate("/classes"); } catch (e) { alert((e as Error).message); }
  };

  return (
    <>
      <div className="crumb"><Link to="/classes">{tr("班级")}</Link></div>
      <div className="page-head">
        <div><h1>{data.class.name}</h1><p className="sub">{data.class.schedule}</p></div>
        <div className="row">
          <Link className="btn" to={`/salons?class=${id}`}>★ {tr("发起沙龙")}</Link>
          <button className="btn primary" onClick={startToday}>📷 {tr("记录今天的课")}</button>
        </div>
      </div>
      <div className="two-col">
        <div>
          <h2 style={{ marginBottom: 10 }}>{tr("课堂记录")}</h2>
          {data.lessons.length === 0 && <div className="empty">{tr("还没有课堂记录。")}</div>}
          <div className="stack">
            {data.lessons.map((l) => (
              <div key={l.id} className="card">
                <div className="spread">
                  <div>
                    <h3>{fmtDate(l.date)}</h3>
                    <div className="muted small">{tr("{n} 张照片", { n: l.entries })}</div>
                  </div>
                  <Link className="btn sm" to={`/capture/${l.id}`}>{tr("打开")}</Link>
                </div>
                {l.thumbs.length > 0 && (
                  <div className="row" style={{ marginTop: 10, gap: 6, flexWrap: "nowrap", overflow: "hidden" }}>
                    {l.thumbs.map((t) => <img key={t} src={t} alt="" style={{ width: 88, height: 66, objectFit: "cover", borderRadius: 8 }} loading="lazy" />)}
                  </div>
                )}
                {l.notes && <p className="small" style={{ marginTop: 8 }}>{l.notes}</p>}
                <div className="row small" style={{ marginTop: 8 }}>
                  <span className="muted">{tr("教案")}：</span>
                  <select className="input" style={{ width: "auto", padding: "3px 8px" }} value={l.plan_id ?? ""}
                    onChange={(e) => setPlan(l.id, e.target.value)}>
                    <option value="">{tr("（无）")}</option>
                    {(plans.data?.plans ?? []).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                  </select>
                </div>
              </div>
            ))}
          </div>
        </div>
        <aside className="stack">
          <div className="card stack">
            <div className="spread"><h3>{tr("学生（{n}）", { n: data.members.length })}</h3>
              <button className="btn sm" onClick={openMembers}>{tr("管理")}</button></div>
            <div className="list">
              {data.members.map((m) => (
                <Link key={m.id} to={`/students/${m.id}`} className="list-item" style={{ padding: "8px 2px" }}>
                  <Avatar name={m.name} color={m.color} /><span>{m.name}</span>
                </Link>
              ))}
            </div>
          </div>
          {data.salons.length > 0 && (
            <div className="card stack">
              <h3>{tr("沙龙评审")}</h3>
              {data.salons.map((s) => (
                <Link key={s.id} to={`/salons/${s.id}`} className="spread" style={{ textDecoration: "none" }}>
                  <span>{s.title}</span><span className="pill">{s.status === "open" ? tr("进行中") : tr("已结束")}</span>
                </Link>
              ))}
            </div>
          )}
          <button className="btn sm ghost danger" style={{ alignSelf: "flex-start" }} onClick={remove}>{tr("删除班级")}</button>
        </aside>
      </div>
      {editing && (
        <Modal onClose={() => setEditing(false)}>
          <div className="stack">
            <h2>{tr("班级学生")}</h2>
            <div className="list" style={{ maxHeight: 360, overflowY: "auto" }}>
              {(people.data?.people ?? []).map((p) => (
                <label key={p.id} className="list-item" style={{ cursor: "pointer" }}>
                  <input type="checkbox" checked={picked.includes(p.id)}
                    onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))} />
                  <Avatar name={p.name} color={p.color} /><span>{p.name}</span>
                </label>
              ))}
            </div>
            <Link to="/students" className="small">{tr("去添加新学生 →")}</Link>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button className="btn ghost" onClick={() => setEditing(false)}>{tr("取消")}</button>
              <button className="btn primary" onClick={saveMembers}>{tr("保存")}</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
