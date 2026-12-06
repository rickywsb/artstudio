import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, type LessonPlan, type ThemeItem } from "../api";
import { compressPhoto } from "../lib/image";
import { Loading, toast, useLoad } from "../components/ui";
import { tr } from "../i18n";

interface Detail { theme: { id: string; title: string; notes: string }; items: ThemeItem[]; plans: LessonPlan[] }

function PlanEditor({ plan, onChange }: { plan: LessonPlan; onChange: () => void }) {
  const [f, setF] = useState({ title: plan.title, goals: plan.goals, steps: plan.steps, materials: plan.materials });
  const [editing, setEditing] = useState(!plan.goals && !plan.steps);
  const save = async () => {
    await api.patch(`/api/plans/${plan.id}`, f);
    setEditing(false);
    toast(tr("已保存"));
    onChange();
  };
  const remove = async () => {
    if (!confirm(tr("删除这份教案？"))) return;
    await api.del(`/api/plans/${plan.id}`);
    onChange();
  };
  if (!editing) {
    return (
      <div className="card stack" style={{ gap: 8 }}>
        <div className="spread"><h3>📘 {plan.title}</h3><button className="btn sm" onClick={() => setEditing(true)}>{tr("编辑")}</button></div>
        {plan.goals && <div><div className="muted small">{tr("课程目标")}</div><div className="plan-text">{plan.goals}</div></div>}
        {plan.steps && <div><div className="muted small">{tr("步骤")}</div><div className="plan-text">{plan.steps}</div></div>}
        {plan.materials && <div><div className="muted small">{tr("材料")}</div><div className="plan-text">{plan.materials}</div></div>}
        <div className="muted small">{tr("在班级页面可以把教案挂到某一节课上。")}</div>
      </div>
    );
  }
  return (
    <div className="card stack">
      <label className="field"><span>{tr("教案名称")}</span><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
      <label className="field"><span>{tr("课程目标")}</span><textarea className="input" rows={3} value={f.goals} onChange={(e) => setF({ ...f, goals: e.target.value })} placeholder={tr("例如：认识暖色；观察花瓣的方向")} /></label>
      <label className="field"><span>{tr("步骤")}</span><textarea className="input" rows={4} value={f.steps} onChange={(e) => setF({ ...f, steps: e.target.value })} placeholder={tr("看图讨论 → 起稿 → 上色 → 分享")} /></label>
      <label className="field"><span>{tr("材料")}</span><input className="input" value={f.materials} onChange={(e) => setF({ ...f, materials: e.target.value })} /></label>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <button className="btn sm ghost danger" onClick={remove}>{tr("删除")}</button>
        <button className="btn primary" onClick={save}>{tr("保存教案")}</button>
      </div>
    </div>
  );
}

export default function ThemePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, error, reload } = useLoad<Detail>(`/api/themes/${id}`);
  const [uploading, setUploading] = useState(false);
  if (!data) return <Loading error={error} />;

  const saveNotes = async (notes: string) => {
    if (notes === data.theme.notes) return;
    await api.patch(`/api/themes/${id}`, { notes });
    toast(tr("已保存"));
  };
  const saveItemNote = async (item: ThemeItem, note: string) => {
    if (note === item.note) return;
    await api.patch(`/api/theme-items/${item.id}`, { note });
  };
  const removeItem = async (item: ThemeItem) => { await api.del(`/api/theme-items/${item.id}`); reload(); };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("photo", await compressPhoto(file), "ref.jpg");
      form.append("title", file.name.replace(/\.[^.]+$/, ""));
      await api.post(`/api/themes/${id}/items`, form);
      reload();
    } finally { setUploading(false); }
  };
  const newPlan = async () => {
    await api.post("/api/plans", { theme_id: id, title: tr("{t} · 教案", { t: data.theme.title }) });
    reload();
  };
  const remove = async () => {
    if (!confirm(tr("删除这个主题？教案会保留。"))) return;
    await api.del(`/api/themes/${id}`);
    navigate("/lab");
  };

  return (
    <>
      <div className="crumb"><Link to="/lab">{tr("灵感实验室")}</Link></div>
      <div className="page-head">
        <div><h1>{data.theme.title}</h1><p className="sub">{tr("主题板：素材、注释和教案。")}</p></div>
        <div className="row">
          <Link className="btn" to="/lab">+ {tr("找更多素材")}</Link>
          <label className="btn" style={{ position: "relative" }}>
            {uploading ? tr("上传中…") : `⇪ ${tr("上传参考图")}`}
            <input type="file" accept="image/*" style={{ position: "absolute", inset: 0, opacity: 0 }} onChange={(e) => upload(e.target.files?.[0])} />
          </label>
        </div>
      </div>
      <div className="two-col">
        <div>
          <label className="field" style={{ marginBottom: 16 }}><span>{tr("主题笔记")}</span>
            <textarea className="input" rows={3} defaultValue={data.theme.notes} onBlur={(e) => saveNotes(e.target.value)}
              placeholder={tr("这个主题想让孩子观察什么、感受什么？")} /></label>
          {data.items.length === 0 ? <div className="empty">{tr("还没有素材。")}</div> : (
            <div className="masonry">
              {data.items.map((item) => (
                <div key={item.id} className="art-card">
                  <img src={item.image_url} alt={item.title} loading="lazy" />
                  <div className="meta stack" style={{ gap: 4 }}>
                    <b>{item.title}</b>
                    {(item.artist || item.date) && <div className="muted">{[item.artist, item.date].filter(Boolean).join(" · ")}</div>}
                    <div className="credit">{[item.credit, item.license].filter(Boolean).join(" · ")}</div>
                    <textarea className="input" rows={2} defaultValue={item.note} placeholder={tr("注释")} onBlur={(e) => saveItemNote(item, e.target.value)} />
                    <div className="row">
                      {item.link && <a className="btn sm ghost" href={item.link} target="_blank" rel="noreferrer">{tr("出处")}</a>}
                      <button className="btn sm ghost danger" onClick={() => removeItem(item)}>{tr("移除")}</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <aside className="stack">
          <div className="spread"><h2>{tr("教案")}</h2><button className="btn sm primary" onClick={newPlan}>+ {tr("变成教案")}</button></div>
          {data.plans.length === 0 && <div className="muted small">{tr("主题加上目标、步骤和材料，就是一份教案。")}</div>}
          {data.plans.map((p) => <PlanEditor key={p.id} plan={p} onChange={reload} />)}
          <div className="card small muted">{tr("AI 辅助（后续版本）：根据主题建议关键词、教学步骤和讨论问题。")}</div>
          <button className="btn sm ghost danger" style={{ alignSelf: "flex-start" }} onClick={remove}>{tr("删除主题")}</button>
        </aside>
      </div>
    </>
  );
}
