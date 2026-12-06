import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, type ClassRow, type Person } from "../api";
import { Avatar, Loading, Modal, useLoad } from "../components/ui";
import { tr } from "../i18n";

export function PersonForm({ initial, classes, onSave, onClose }: {
  initial?: Partial<Person> & { class_ids?: string[] }; classes: ClassRow[];
  onSave: (data: Record<string, unknown>) => Promise<void>; onClose: () => void;
}) {
  const [f, setF] = useState({
    name: initial?.name ?? "", nickname: initial?.nickname ?? "", age: initial?.age?.toString() ?? "",
    started_on: initial?.started_on ?? "", goals: initial?.goals ?? "", parent_contact: initial?.parent_contact ?? "",
  });
  const [classIds, setClassIds] = useState<string[]>(initial?.class_ids ?? []);
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    try { await onSave({ ...f, age: f.age ? Number(f.age) : null, class_ids: classIds }); onClose(); }
    catch (e) { setError((e as Error).message); }
  };
  return (
    <Modal onClose={onClose}>
      <div className="stack">
        <h2>{initial?.id ? tr("编辑学生") : tr("添加学生")}</h2>
        <div className="form-grid">
          <label className="field"><span>{tr("名字")}</span><input className="input" value={f.name} onChange={set("name")} autoFocus /></label>
          <label className="field"><span>{tr("昵称（家长页和沙龙里显示）")}</span><input className="input" value={f.nickname} onChange={set("nickname")} /></label>
          <label className="field"><span>{tr("年龄")}</span><input className="input" type="number" min={2} max={99} value={f.age} onChange={set("age")} /></label>
          <label className="field"><span>{tr("开始学习")}</span><input className="input" type="date" value={f.started_on} onChange={set("started_on")} /></label>
        </div>
        <label className="field"><span>{tr("学习目标")}</span><textarea className="input" value={f.goals} onChange={set("goals")} /></label>
        <label className="field"><span>{tr("家长联系方式（可选，只有你能看到）")}</span><input className="input" value={f.parent_contact} onChange={set("parent_contact")} /></label>
        {classes.length > 0 && (
          <div className="field"><span>{tr("班级")}</span>
            <div className="chips">
              {classes.map((c) => (
                <label key={c.id} className="chip" style={classIds.includes(c.id) ? { borderColor: "var(--accent)", color: "var(--accent)" } : {}}>
                  <input type="checkbox" hidden checked={classIds.includes(c.id)}
                    onChange={(e) => setClassIds(e.target.checked ? [...classIds, c.id] : classIds.filter((x) => x !== c.id))} />
                  {classIds.includes(c.id) ? "✓ " : ""}{c.name}
                </label>
              ))}
            </div>
          </div>
        )}
        {error && <div className="error">{error}</div>}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button className="btn ghost" onClick={onClose}>{tr("取消")}</button>
          <button className="btn primary" onClick={save}>{tr("保存")}</button>
        </div>
      </div>
    </Modal>
  );
}

export default function StudentsPage() {
  const navigate = useNavigate();
  const { data, error } = useLoad<{ people: Person[] }>("/api/people");
  const classes = useLoad<{ classes: ClassRow[] }>("/api/classes");
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");
  if (!data) return <Loading error={error} />;
  const people = data.people.filter((p) => !q || `${p.name}${p.nickname}${p.class_names ?? ""}`.includes(q));
  return (
    <>
      <div className="page-head">
        <div><h1>{tr("学生")}</h1><p className="sub">{tr("每位学生的作品进度线和成长时间线。")}</p></div>
        <div className="row">
          <input className="input" style={{ width: 180 }} placeholder={tr("搜索")} value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn primary" onClick={() => setAdding(true)}>+ {tr("添加学生")}</button>
        </div>
      </div>
      {people.length === 0 ? <div className="empty">{tr("还没有学生。")}</div> : (
        <div className="grid">
          {people.map((p) => (
            <Link key={p.id} to={`/students/${p.id}`} className="tile card" style={{ padding: 12 }}>
              {p.last_thumb ? <img className="thumb" src={p.last_thumb} alt="" loading="lazy" />
                : <div className="thumb" style={{ display: "grid", placeItems: "center", color: "var(--muted)" }}>{tr("还没有作品")}</div>}
              <div className="row">
                <Avatar name={p.name} color={p.color} />
                <div style={{ minWidth: 0 }}>
                  <div className="tile-title">{p.name}{p.age ? <span className="muted small"> · {tr("{n} 岁", { n: p.age })}</span> : null}</div>
                  <div className="muted small">{p.class_names || tr("未分班")}</div>
                </div>
              </div>
              <div className="small muted">{tr("{a} 件作品，{b} 件进行中", { a: p.works ?? 0, b: p.in_progress ?? 0 })}</div>
            </Link>
          ))}
        </div>
      )}
      {adding && (
        <PersonForm classes={classes.data?.classes ?? []} onClose={() => setAdding(false)}
          onSave={async (d) => { const r = await api.post("/api/people", d); navigate(`/students/${r.person.id}`); }} />
      )}
    </>
  );
}
