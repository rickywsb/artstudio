import { useEffect, useState, type MouseEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, fmtDate, type Work, type WorkImage } from "../api";
import { compressPhoto } from "../lib/image";
import { Loading, Modal, ProgressPill, StatusPill, toast, useLoad } from "../components/ui";
import { tr } from "../i18n";

interface Detail { work: Work; person: { id: string; name: string } | null; collection: { id: string; title: string } | null }

function Viewer({ image, onChange }: { image: WorkImage; onChange: () => void }) {
  const [adding, setAdding] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const notes = image.annotations ?? [];
  const place = async (e: MouseEvent<HTMLDivElement>) => {
    if (!adding) return;
    const img = (e.currentTarget.querySelector("img") as HTMLImageElement).getBoundingClientRect();
    const x = (e.clientX - img.left) / img.width;
    const y = (e.clientY - img.top) / img.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    const text = prompt(tr("这一处想说什么？"));
    setAdding(false);
    if (!text) return;
    await api.post(`/api/images/${image.id}/annotations`, { x, y, text });
    onChange();
  };
  const remove = async (id: string) => {
    await api.del(`/api/annotations/${id}`);
    onChange();
  };
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className={`viewer ${adding ? "annotating" : ""}`} onClick={place}>
        <div style={{ position: "relative", width: "fit-content", margin: "0 auto" }}>
          <img src={image.full} alt="" />
          {notes.map((a, n) => (
            <span key={a.id} className={`pin ${active === a.id ? "on" : ""}`} style={{ left: `${a.x * 100}%`, top: `${a.y * 100}%` }}
              onClick={(e) => { e.stopPropagation(); setActive(active === a.id ? null : a.id); }}>{n + 1}</span>
          ))}
        </div>
      </div>
      <div className="spread">
        <div className="small muted">
          {fmtDate(image.lesson_date || image.taken_at)} <ProgressPill progress={image.progress} />
        </div>
        <button className={`btn sm ${adding ? "primary" : ""}`} onClick={() => setAdding(!adding)}>
          {adding ? tr("点图片上的位置…") : `📍 ${tr("图上批注")}`}
        </button>
      </div>
      {notes.length > 0 && (
        <div className="stack" style={{ gap: 4 }}>
          {notes.map((a, n) => (
            <div key={a.id} className="row small" style={{ flexWrap: "nowrap", background: active === a.id ? "var(--gold-soft)" : undefined, borderRadius: 8, padding: "2px 4px" }}
              onMouseEnter={() => setActive(a.id)} onMouseLeave={() => setActive(null)}>
              <span className="pin" style={{ position: "static", margin: 0, flex: "none", width: 22, height: 22 }}>{n + 1}</span>
              <span style={{ flex: 1 }}>{a.text}</span>
              <button className="btn sm ghost" onClick={() => remove(a.id)}>✕</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function EditWork({ work, onClose, onSaved }: { work: Work; onClose: () => void; onSaved: () => void }) {
  const cols = useLoad<{ collections: { id: string; title: string }[] }>("/api/collections");
  const [f, setF] = useState({ title: work.title, medium: work.medium, size: work.size, year: work.year, tags: work.tags,
    description: work.description, collection_id: work.collection_id ?? "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const save = async () => { await api.patch(`/api/works/${work.id}`, f); onSaved(); onClose(); };
  return (
    <Modal onClose={onClose}>
      <div className="stack">
        <h2>{tr("作品信息")}</h2>
        <label className="field"><span>{tr("标题")}</span><input className="input" value={f.title} onChange={set("title")} /></label>
        <div className="form-grid">
          <label className="field"><span>{tr("媒介")}</span><input className="input" value={f.medium} onChange={set("medium")} placeholder={tr("油画、水彩、素描…")} /></label>
          <label className="field"><span>{tr("尺寸")}</span><input className="input" value={f.size} onChange={set("size")} /></label>
          <label className="field"><span>{tr("年份")}</span><input className="input" value={f.year} onChange={set("year")} /></label>
          <label className="field"><span>{tr("标签")}</span><input className="input" value={f.tags} onChange={set("tags")} /></label>
        </div>
        <label className="field"><span>{tr("描述")}</span><textarea className="input" value={f.description} onChange={set("description")} /></label>
        <label className="field"><span>{tr("放进作品集")}</span>
          <select className="input" value={f.collection_id} onChange={set("collection_id")}>
            <option value="">{tr("（不放）")}</option>
            {(cols.data?.collections ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select></label>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button className="btn ghost" onClick={onClose}>{tr("取消")}</button>
          <button className="btn primary" onClick={save}>{tr("保存")}</button>
        </div>
      </div>
    </Modal>
  );
}

export default function WorkPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, error, reload } = useLoad<Detail>(`/api/works/${id}`);
  const [current, setCurrent] = useState(0);
  const [compare, setCompare] = useState(false);
  const [editing, setEditing] = useState(false);
  const [comment, setComment] = useState("");
  const [uploading, setUploading] = useState(false);

  // Open on the latest stage, and again whenever a photo is added or removed.
  const count = data?.work.images.length ?? 0;
  useEffect(() => setCurrent(Math.max(0, count - 1)), [id, count]);

  if (!data) return <Loading error={error} />;
  const { work, person, collection } = data;
  const image = work.images[current];
  const first = work.images[0];
  const last = work.images[work.images.length - 1];

  const addComment = async () => {
    if (!comment.trim()) return;
    await api.post(`/api/works/${work.id}/comments`, { text: comment });
    setComment("");
    reload();
  };
  const addImage = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("photo", await compressPhoto(file), "photo.jpg");
      await api.post(`/api/works/${work.id}/images`, form);
      reload();
    } catch (e) { alert((e as Error).message); } finally { setUploading(false); }
  };
  const setStatus = async (status: string) => { await api.patch(`/api/works/${work.id}`, { status }); reload(); };
  const saveStageNote = async (img: WorkImage, note: string) => {
    if (note === img.note) return;
    await api.patch(`/api/images/${img.id}`, { stage_note: note });
    toast(tr("已保存"));
    reload();
  };
  const removeImage = async () => {
    if (!image || !confirm(tr("删除这张照片？"))) return;
    await api.del(`/api/images/${image.id}`);
    if (work.images.length === 1 && person) navigate(`/students/${person.id}`); else reload();
  };
  const removeWork = async () => {
    if (!confirm(tr("删除这件作品和所有照片？"))) return;
    await api.del(`/api/works/${work.id}`);
    navigate(person ? `/students/${person.id}` : collection ? `/portfolio/${collection.id}` : "/");
  };

  return (
    <>
      <div className="crumb">
        {person && <Link to={`/students/${person.id}`}>{person.name}</Link>}
        {person && collection && " · "}
        {collection && <Link to={`/portfolio/${collection.id}`}>{collection.title}</Link>}
      </div>
      <div className="page-head">
        <div>
          <div className="row"><h1>{work.title}</h1><StatusPill status={work.status} /></div>
          <p className="sub">{[work.medium, work.size, work.year, work.tags].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="row">
          {work.status === "in_progress"
            ? <button className="btn" onClick={() => setStatus("done")}>✓ {tr("标为已完成")}</button>
            : <button className="btn" onClick={() => setStatus("in_progress")}>{tr("改回进行中")}</button>}
          <button className="btn" onClick={() => setEditing(true)}>{tr("编辑")}</button>
        </div>
      </div>
      <div className="two-col">
        <div className="card">
          {work.images.length === 0 ? <div className="empty">{tr("还没有照片")}</div> : compare && first && last ? (
            <div className="stack">
              <div className="compare">
                <div><img src={first.full} alt="" /><div className="small muted">{tr("第一步")} · {fmtDate(first.lesson_date || first.taken_at)}</div></div>
                <div><img src={last.full} alt="" /><div className="small muted">{tr("最新")} · {fmtDate(last.lesson_date || last.taken_at)}</div></div>
              </div>
            </div>
          ) : image && <Viewer image={image} onChange={reload} />}
          <div className="strip">
            {work.images.map((img, n) => (
              <button key={img.id} className={!compare && n === current ? "on" : ""} onClick={() => { setCompare(false); setCurrent(n); }}>
                <img src={img.thumb} alt="" />
                <div className="small muted">{tr("第 {n} 步", { n: n + 1 })}</div>
              </button>
            ))}
            <label className="btn" style={{ flex: "none", width: 96, height: 72, position: "relative", flexDirection: "column", fontSize: 12 }}>
              {uploading ? "…" : "+"}<span>{tr("加一张")}</span>
              <input type="file" accept="image/*" style={{ position: "absolute", inset: 0, opacity: 0 }} onChange={(e) => addImage(e.target.files?.[0])} />
            </label>
          </div>
          <div className="row">
            {work.images.length >= 2 && (
              <button className={`btn sm ${compare ? "primary" : ""}`} onClick={() => setCompare(!compare)}>⇆ {tr("前后对比")}</button>
            )}
            {image && !compare && <button className="btn sm ghost danger" onClick={removeImage}>{tr("删除这张")}</button>}
          </div>
          {image && !compare && (
            <label className="field" style={{ marginTop: 12 }}>
              <span>{tr("这一步的点评")}</span>
              <textarea key={image.id} className="input" defaultValue={image.note} onBlur={(e) => saveStageNote(image, e.target.value)} />
            </label>
          )}
        </div>
        <aside className="stack">
          <div className="card">
            <h3 style={{ marginBottom: 6 }}>{tr("评论")}</h3>
            {(work.comments ?? []).length === 0 && <div className="muted small">{tr("还没有评论。")}</div>}
            {(work.comments ?? []).map((c) => (
              <div key={c.id} className={`comment ${c.author_kind}`}>
                <div className="who">{c.author_name}{c.author_kind === "parent" && <span className="pill new">{tr("家长")}</span>}
                  <span className="muted small" style={{ fontWeight: 400 }}>{fmtDate(c.created_at)}</span></div>
                <div>{c.text}</div>
              </div>
            ))}
            <div className="stack" style={{ marginTop: 10, gap: 8 }}>
              <textarea className="input" rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={tr("写点评，家长在分享页能看到")} />
              <button className="btn teal" onClick={addComment} disabled={!comment.trim()}>{tr("发表")}</button>
            </div>
          </div>
          {work.description && <div className="card small">{work.description}</div>}
          <div className="card stack small">
            <div className="muted">{tr("AI 点评草稿（后续版本）：按你设定的教学目标写一段鼓励性的点评，你确认后才发布。")}</div>
          </div>
          <button className="btn sm ghost danger" style={{ alignSelf: "flex-start" }} onClick={removeWork}>{tr("删除作品")}</button>
        </aside>
      </div>
      {editing && <EditWork work={work} onClose={() => setEditing(false)} onSaved={reload} />}
    </>
  );
}
