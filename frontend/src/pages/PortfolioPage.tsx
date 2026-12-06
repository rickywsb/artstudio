import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { Loading, Modal, useLoad } from "../components/ui";
import { tr } from "../i18n";

interface Collection { id: string; title: string; description: string; works: number; cover: string | null }

export default function PortfolioPage() {
  const navigate = useNavigate();
  const { data, error } = useLoad<{ collections: Collection[] }>("/api/collections");
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ title: "", description: "" });
  if (!data) return <Loading error={error} />;
  const create = async () => {
    const r = await api.post("/api/collections", f);
    navigate(`/portfolio/${r.collection.id}`);
  };
  return (
    <>
      <div className="page-head">
        <div><h1>{tr("作品集")}</h1><p className="sub">{tr("你自己的作品：系列、项目或主题，每件作品可以有多张过程图。")}</p></div>
        <button className="btn primary" onClick={() => setAdding(true)}>+ {tr("新建作品集")}</button>
      </div>
      {data.collections.length === 0 ? <div className="empty">{tr("还没有作品集。")}</div> : (
        <div className="grid">
          {data.collections.map((c) => (
            <Link key={c.id} to={`/portfolio/${c.id}`} className="tile card" style={{ padding: 12 }}>
              {c.cover ? <img className="thumb" src={c.cover} alt="" /> : <div className="thumb" />}
              <div className="tile-title">{c.title}</div>
              <div className="muted small">{tr("{n} 件作品", { n: c.works })}</div>
            </Link>
          ))}
        </div>
      )}
      {adding && (
        <Modal onClose={() => setAdding(false)}>
          <div className="stack">
            <h2>{tr("新建作品集")}</h2>
            <label className="field"><span>{tr("名称")}</span>
              <input className="input" autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
            <label className="field"><span>{tr("描述")}</span>
              <textarea className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button className="btn ghost" onClick={() => setAdding(false)}>{tr("取消")}</button>
              <button className="btn primary" disabled={!f.title.trim()} onClick={create}>{tr("创建")}</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
