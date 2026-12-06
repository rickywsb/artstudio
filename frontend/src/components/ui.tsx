import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, fmtDate, fmtDay, PROGRESS_LABEL, shareUrl, type Share, type Work, type WorkImage } from "../api";
import { tr } from "../i18n";

/** Load data on mount (and when ``deps`` change); ``reload`` refetches. */
export function useLoad<T>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(() => {
    if (!url) return;
    api.get<T>(url).then((d) => { setData(d); setError(""); }).catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ...deps]);
  useEffect(reload, [reload]);
  return { data, error, reload, setData };
}

export function Loading({ error }: { error?: string }) {
  return <div className="empty">{error ? <span className="error">{error}</span> : tr("加载中…")}</div>;
}

let toastTimer: number | undefined;
export function toast(message: string) {
  document.querySelector(".toast")?.remove();
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  document.body.appendChild(el);
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.remove(), 2200);
}

export function Avatar({ name, color, size }: { name: string; color?: string; size?: "lg" }) {
  // Chinese names: the last character (王小米 → 米); others: the initial.
  const clean = (name || "?").trim();
  const letter = /^[一-鿿]/.test(clean) ? clean.slice(-1) : clean.slice(0, 1).toUpperCase();
  return <span className={`avatar ${size ?? ""}`} style={{ background: color || undefined }}>{letter}</span>;
}

export function ProgressPill({ progress }: { progress: string | null | undefined }) {
  if (!progress) return null;
  return <span className={`pill ${progress}`}>{tr(PROGRESS_LABEL[progress] ?? progress)}</span>;
}

export function StatusPill({ status }: { status: string }) {
  return <span className={`pill ${status === "done" ? "done-status" : "in_progress"}`}>
    {status === "done" ? tr("已完成") : tr("进行中")}
  </span>;
}

export function Modal({ children, onClose, wide }: { children: ReactNode; onClose: () => void; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? "wide" : ""}`}>{children}</div>
    </div>
  );
}

export function Lightbox({ src, caption, onClose }: { src: string; caption?: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="lightbox" onClick={onClose}>
      <div>
        <img src={src} alt="" />
        {caption && <div className="cap">{caption}</div>}
      </div>
    </div>
  );
}

/** A work's photos in time order: the "this lesson went from sketch to colour" view. */
export function ProgressLine({ images }: { images: WorkImage[] }) {
  const [open, setOpen] = useState<WorkImage | null>(null);
  if (!images.length) return <div className="muted small">{tr("还没有照片")}</div>;
  return (
    <>
      <div className="progress-line">
        {images.map((img, n) => (
          <div className="stage" key={img.id}>
            <img src={img.thumb} alt="" loading="lazy" onClick={() => setOpen(img)} />
            <div className="stage-meta">
              <span>{tr("第 {n} 步", { n: n + 1 })}</span>
              <span>· {fmtDay(img.lesson_date || img.taken_at)}</span>
              <ProgressPill progress={img.progress} />
            </div>
            {img.note && <div className="stage-note">{img.note}</div>}
          </div>
        ))}
      </div>
      {open && <Lightbox src={open.full} caption={[fmtDate(open.lesson_date || open.taken_at), open.note].filter(Boolean).join(" · ")}
        onClose={() => setOpen(null)} />}
    </>
  );
}

export function WorkHeader({ work, link }: { work: Work; link?: string }) {
  const title = link ? <a href={link} style={{ textDecoration: "none" }}><h3>{work.title}</h3></a> : <h3>{work.title}</h3>;
  return (
    <div className="spread" style={{ marginBottom: 8 }}>
      <div className="row">
        {title}
        <StatusPill status={work.status} />
      </div>
      <span className="muted small">
        {[work.medium, work.size].filter(Boolean).join(" · ")}
        {work.images.length > 0 && ` · ${tr("{n} 张照片", { n: work.images.length })}`}
      </span>
    </div>
  );
}

/** Create / copy / revoke the read-only link for a student, collection or salon. */
export function ShareBox({ kind, targetId, share, onChange, hint }: {
  kind: "student" | "collection" | "salon"; targetId: string; share: Share | null; onChange: () => void; hint: string;
}) {
  const [busy, setBusy] = useState(false);
  const make = async () => {
    setBusy(true);
    try { await api.post("/api/shares", { kind, target_id: targetId }); onChange(); } finally { setBusy(false); }
  };
  const revoke = async () => {
    if (!share || !confirm(tr("撤销后，旧链接马上失效。确定吗？"))) return;
    await api.del(`/api/shares/${share.token}`);
    onChange();
  };
  const copy = async () => {
    if (!share) return;
    try { await navigator.clipboard.writeText(shareUrl(share.token)); toast(tr("已复制，可以发到微信了")); }
    catch { toast(tr("复制失败，请手动选择链接")); }
  };
  return (
    <div className="share-box stack" style={{ gap: 8 }}>
      <div className="small">{hint}</div>
      {share ? (
        <>
          <div className="share-url">{shareUrl(share.token)}</div>
          <div className="row">
            <button className="btn sm teal" onClick={copy}>{tr("复制链接")}</button>
            <a className="btn sm" href={`/s/${share.token}`} target="_blank" rel="noreferrer">{tr("预览")}</a>
            <button className="btn sm ghost danger" onClick={revoke}>{tr("撤销")}</button>
          </div>
        </>
      ) : (
        <div><button className="btn sm teal" disabled={busy} onClick={make}>{tr("生成分享链接")}</button></div>
      )}
    </div>
  );
}
