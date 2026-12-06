import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, type ThemeItem } from "../api";
import { Loading, Modal, toast, useLoad } from "../components/ui";
import { lang, tr } from "../i18n";

interface Theme { id: string; title: string; notes: string; items: number; plans: number; previews: string[] }

// The Met's search is English; these are good starting points for a lesson.
const IDEAS = [
  { q: "sunflowers", zh: "向日葵" }, { q: "water lilies", zh: "睡莲" }, { q: "autumn landscape", zh: "秋天风景" },
  { q: "cat", zh: "猫" }, { q: "street perspective", zh: "街道透视" }, { q: "still life fruit", zh: "水果静物" },
  { q: "portrait child", zh: "儿童肖像" }, { q: "ocean waves", zh: "海浪" }, { q: "japanese print", zh: "浮世绘" },
];

export function SaveToTheme({ item, onClose }: { item: ThemeItem; onClose: () => void }) {
  const { data } = useLoad<{ themes: Theme[] }>("/api/themes");
  const [title, setTitle] = useState("");
  const save = async (themeId: string) => {
    await api.post(`/api/themes/${themeId}/items`, item);
    toast(tr("已收进主题"));
    onClose();
  };
  const createAndSave = async () => {
    const { theme } = await api.post("/api/themes", { title });
    await save(theme.id);
  };
  return (
    <Modal onClose={onClose}>
      <div className="stack">
        <h2>{tr("收进主题")}</h2>
        <div className="row" style={{ flexWrap: "nowrap" }}>
          <img src={item.image_url} alt="" style={{ width: 80, borderRadius: 8 }} />
          <div className="small"><b>{item.title}</b><div className="muted">{item.artist}</div></div>
        </div>
        {(data?.themes ?? []).map((t) => (
          <button key={t.id} className="btn" style={{ justifyContent: "space-between" }} onClick={() => save(t.id)}>
            <span>{t.title}</span><span className="muted small">{tr("{n} 张素材", { n: t.items })}</span>
          </button>
        ))}
        <div className="row" style={{ flexWrap: "nowrap" }}>
          <input className="input" placeholder={tr("新主题名，例如：秋天的色彩")} value={title} onChange={(e) => setTitle(e.target.value)} />
          <button className="btn primary" disabled={!title.trim()} onClick={createAndSave}>{tr("新建并收进")}</button>
        </div>
      </div>
    </Modal>
  );
}

export default function LabPage() {
  const navigate = useNavigate();
  const themes = useLoad<{ themes: Theme[] }>("/api/themes");
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ items: ThemeItem[]; total: number; more: boolean } | null>(null);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState<ThemeItem | null>(null);

  const search = async (query: string, p = 0) => {
    if (!query.trim()) return;
    setBusy(true);
    setErr("");
    try {
      const r = await api.get(`/api/lab/search?q=${encodeURIComponent(query)}&page=${p}`);
      setResults(p === 0 ? r : { ...r, items: [...(results?.items ?? []), ...r.items] });
      setPage(p);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); search(q); };
  const newTheme = async () => {
    const title = prompt(tr("主题名称"));
    if (!title) return;
    const { theme } = await api.post("/api/themes", { title });
    navigate(`/lab/themes/${theme.id}`);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{tr("灵感实验室")}</h1>
          <p className="sub">{tr("在开放授权的博物馆藏品里找素材，收进主题板，变成教案。")}</p>
        </div>
      </div>
      <div className="section-head"><h2>{tr("我的主题")}</h2><button className="btn sm" onClick={newTheme}>+ {tr("新主题")}</button></div>
      {!themes.data ? <Loading error={themes.error} /> : themes.data.themes.length === 0 ? (
        <div className="empty">{tr("还没有主题。搜索素材后点「收进主题」。")}</div>
      ) : (
        <div className="grid">
          {themes.data.themes.map((t) => (
            <Link key={t.id} to={`/lab/themes/${t.id}`} className="card tile" style={{ padding: 12 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4, height: 70 }}>
                {[0, 1, 2, 3].map((n) => t.previews[n]
                  ? <img key={n} src={t.previews[n]} alt="" style={{ width: "100%", height: 70, objectFit: "cover", borderRadius: 6 }} />
                  : <div key={n} style={{ background: "#efe8dc", borderRadius: 6 }} />)}
              </div>
              <div className="tile-title">{t.title}</div>
              <div className="muted small">{tr("{a} 张素材 · {b} 份教案", { a: t.items, b: t.plans })}</div>
            </Link>
          ))}
        </div>
      )}

      <div className="section">
        <h2 style={{ marginBottom: 10 }}>{tr("找素材")}</h2>
        <form className="search-bar" onSubmit={submit}>
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("用英文关键词搜索，例如 sunflowers、autumn landscape")} />
          <button className="btn primary" disabled={busy}>{busy ? tr("搜索中…") : tr("搜索")}</button>
        </form>
        <div className="chips" style={{ margin: "10px 0 16px" }}>
          {IDEAS.map((i) => (
            <button key={i.q} className="chip" onClick={() => { setQ(i.q); search(i.q); }}>
              {lang === "zh" ? `${i.zh} · ${i.q}` : i.q}
            </button>
          ))}
        </div>
        <p className="credit" style={{ marginBottom: 12 }}>
          {tr("素材来自大都会艺术博物馆开放获取（CC0 公有领域）。只显示可以自由使用的图片；仍建议在教案里注明出处。")}
        </p>
        {err && <div className="error">{err}</div>}
        {results && (results.items.length === 0 ? <div className="empty">{tr("没有找到可以使用的图片，换个关键词试试。")}</div> : (
          <>
            <div className="masonry">
              {results.items.map((item) => (
                <div key={item.source_id} className="art-card">
                  <img src={item.image_url} alt={item.title} loading="lazy" />
                  <div className="meta">
                    <b>{item.title}</b>
                    <div className="muted">{[item.artist, item.date].filter(Boolean).join(" · ")}</div>
                    <div className="credit">{item.license}</div>
                    <div className="row" style={{ marginTop: 6 }}>
                      <button className="btn sm primary" onClick={() => setSaving(item)}>+ {tr("收进主题")}</button>
                      {item.link && <a className="btn sm ghost" href={item.link} target="_blank" rel="noreferrer">{tr("出处")}</a>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {results.more && (
              <div style={{ textAlign: "center" }}>
                <button className="btn" disabled={busy} onClick={() => search(q, page + 1)}>{busy ? tr("搜索中…") : tr("更多")}</button>
              </div>
            )}
          </>
        ))}
      </div>
      {saving && <SaveToTheme item={saving} onClose={() => { setSaving(null); themes.reload(); }} />}
    </>
  );
}
