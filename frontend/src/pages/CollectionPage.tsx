import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, type Share, type Work } from "../api";
import { compressPhoto } from "../lib/image";
import { Loading, Modal, ShareBox, StatusPill, useLoad } from "../components/ui";
import { tr } from "../i18n";

interface Detail { collection: { id: string; title: string; description: string }; works: Work[]; share: Share | null }

export default function CollectionPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, error, reload } = useLoad<Detail>(`/api/collections/${id}`);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ title: "", medium: "", size: "", year: String(new Date().getFullYear()) });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading error={error} />;

  const create = async () => {
    setBusy(true);
    try {
      const { work } = await api.post("/api/works", { ...f, collection_id: id, status: "done" });
      if (file) {
        const form = new FormData();
        form.append("photo", await compressPhoto(file), "photo.jpg");
        await api.post(`/api/works/${work.id}/images`, form);
      }
      navigate(`/works/${work.id}`);
    } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!confirm(tr("删除这个作品集？里面你自己的作品也会删除；学生作品只会移出。"))) return;
    await api.del(`/api/collections/${id}`);
    navigate("/portfolio");
  };
  return (
    <>
      <div className="crumb"><Link to="/portfolio">{tr("作品集")}</Link></div>
      <div className="page-head">
        <div><h1>{data.collection.title}</h1><p className="sub">{data.collection.description}</p></div>
        <button className="btn primary" onClick={() => setAdding(true)}>+ {tr("添加作品")}</button>
      </div>
      <div className="two-col">
        <div>
          {data.works.length === 0 ? <div className="empty">{tr("还没有作品。")}</div> : (
            <div className="grid">
              {data.works.map((w) => (
                <Link key={w.id} to={`/works/${w.id}`} className="tile card" style={{ padding: 12 }}>
                  {w.cover ? <img className="thumb" src={w.cover} alt="" loading="lazy" /> : <div className="thumb" />}
                  <div className="row"><span className="tile-title">{w.title}</span><StatusPill status={w.status} /></div>
                  <div className="muted small">{[w.medium, w.size, w.year].filter(Boolean).join(" · ")}
                    {w.images.length > 1 && ` · ${tr("{n} 张过程图", { n: w.images.length })}`}</div>
                </Link>
              ))}
            </div>
          )}
        </div>
        <aside className="stack">
          <div className="card stack">
            <h3>{tr("分享作品集")}</h3>
            <ShareBox kind="collection" targetId={data.collection.id} share={data.share} onChange={reload}
              hint={tr("只读链接，适合发给客户、学校或放进简历。")} />
          </div>
          <button className="btn sm ghost danger" style={{ alignSelf: "flex-start" }} onClick={remove}>{tr("删除作品集")}</button>
        </aside>
      </div>
      {adding && (
        <Modal onClose={() => setAdding(false)}>
          <div className="stack">
            <h2>{tr("添加作品")}</h2>
            <label className="field"><span>{tr("标题")}</span><input className="input" autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
            <div className="form-grid">
              <label className="field"><span>{tr("媒介")}</span><input className="input" value={f.medium} onChange={(e) => setF({ ...f, medium: e.target.value })} placeholder={tr("油画、水彩、素描…")} /></label>
              <label className="field"><span>{tr("尺寸")}</span><input className="input" value={f.size} onChange={(e) => setF({ ...f, size: e.target.value })} /></label>
              <label className="field"><span>{tr("年份")}</span><input className="input" value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })} /></label>
              <label className="field"><span>{tr("图片")}</span><input className="input" type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
            </div>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button className="btn ghost" onClick={() => setAdding(false)}>{tr("取消")}</button>
              <button className="btn primary" disabled={busy || !f.title.trim()} onClick={create}>{tr("创建")}</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
