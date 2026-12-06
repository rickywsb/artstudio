import { useState } from "react";
import type { WorkImage } from "../api";
import { tr } from "../i18n";

export interface SalonEntry {
  id: string; work_id: string; title: string; medium: string; artist: string; name?: string;
  cover: string | null; images: WorkImage[]; votes: number; averages: Record<string, number>; total: number | null;
  comments: { voter: string; comment: string; is_teacher: number }[];
}
export interface SalonData {
  salon: { id: string; title: string; status: "open" | "closed"; summary: string; moderate: number; created_at: string };
  criteria: string[]; entries: SalonEntry[]; top: string[];
}

export function Stars({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <span className="stars">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" className={n <= value ? "on" : ""} onClick={() => onChange(n)} aria-label={`${n}`}>★</button>
      ))}
    </span>
  );
}

const MEDALS = ["🥇", "🥈", "🥉"];

/** Results for one entry: average per criterion, the comments that were let through. */
export function EntryResults({ entry, criteria, rank }: { entry: SalonEntry; criteria: string[]; rank: number }) {
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="spread">
        <div className="row" style={{ gap: 6 }}>
          {rank >= 0 && rank < 3 && <span className="medal">{MEDALS[rank]}</span>}
          <b>{entry.title}</b>
          {entry.artist && <span className="muted small">· {entry.artist}</span>}
        </div>
        <span className="small muted">{entry.total != null ? tr("{s} 分 · {n} 人评", { s: entry.total.toFixed(1), n: entry.votes }) : tr("还没有评分")}</span>
      </div>
      {criteria.map((c) => (
        <div key={c} className="row small" style={{ flexWrap: "nowrap" }}>
          <span style={{ width: 64, flex: "none" }}>{c}</span>
          <div className="bar" style={{ flex: 1 }}><i style={{ width: `${((entry.averages[c] ?? 0) / 5) * 100}%` }} /></div>
          <span style={{ width: 28, textAlign: "right" }}>{entry.averages[c]?.toFixed(1) ?? "–"}</span>
        </div>
      ))}
      {entry.comments.map((c, n) => (
        <div key={n} className="small"><b>{c.voter}{c.is_teacher ? ` (${tr("老师")})` : ""}：</b>{c.comment}</div>
      ))}
    </div>
  );
}

export function VoteForm({ entry, criteria, onSubmit, askName, disabled }: {
  entry: SalonEntry; criteria: string[]; askName: boolean; disabled?: boolean;
  onSubmit: (v: { entry_id: string; scores: Record<string, number>; comment: string; voter?: string }) => Promise<void>;
}) {
  const [scores, setScores] = useState<Record<string, number>>({});
  const [comment, setComment] = useState("");
  const [voter, setVoter] = useState(() => { try { return localStorage.getItem("salon-voter") ?? ""; } catch { return ""; } });
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const ready = criteria.every((c) => scores[c]) && (!askName || voter.trim());
  const submit = async () => {
    setErr("");
    try {
      if (askName) { try { localStorage.setItem("salon-voter", voter); } catch { /* private mode */ } }
      await onSubmit({ entry_id: entry.id, scores, comment, voter: askName ? voter : undefined });
      setSent(true);
    } catch (e) { setErr((e as Error).message); }
  };
  if (sent) return <div className="small" style={{ color: "var(--teal)" }}>✓ {tr("评分已提交")}</div>;
  return (
    <div className="stack" style={{ gap: 6 }}>
      {criteria.map((c) => (
        <div key={c} className="score-row"><span>{c}</span><Stars value={scores[c] ?? 0} onChange={(v) => setScores({ ...scores, [c]: v })} /></div>
      ))}
      <input className="input" placeholder={tr("说一句你喜欢的地方（可不填）")} value={comment} onChange={(e) => setComment(e.target.value)} />
      {askName && <input className="input" placeholder={tr("你的昵称")} value={voter} onChange={(e) => setVoter(e.target.value)} />}
      {err && <div className="error">{err}</div>}
      <button className="btn primary" disabled={!ready || disabled} onClick={submit}>{tr("提交评分")}</button>
    </div>
  );
}
