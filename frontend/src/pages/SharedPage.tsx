// Public, read-only pages behind a share link: a parent's view of their child,
// a portfolio, or a salon where students vote. No login.
import { useState } from "react";
import { useParams } from "react-router-dom";
import { api, fmtDate, type Comment, type Work } from "../api";
import { Loading, ProgressLine, toast, useLoad, WorkHeader } from "../components/ui";
import { EntryResults, VoteForm, type SalonData } from "../components/salon";
import { lang, setLang, tr } from "../i18n";

interface Shared extends Partial<SalonData> {
  kind: "student" | "collection" | "salon"; teacher: string;
  student?: { name: string; started_on: string | null; goals: string };
  collection?: { title: string; description: string };
  works?: Work[];
}

function ParentReply({ token, work, onSent }: { token: string; work: Work; onSent: (c: Comment) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  if (!open) return <button className="btn sm ghost" onClick={() => setOpen(true)}>💬 {tr("给老师留言")}</button>;
  const send = async () => {
    const { comment } = await api.post(`/api/s/${token}/comments`, { work_id: work.id, text, name });
    onSent(comment);
    setOpen(false);
    setText("");
    toast(tr("已发送给老师"));
  };
  return (
    <div className="stack" style={{ gap: 6, maxWidth: 480 }}>
      <textarea className="input" rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={tr("例如：孩子回家很开心地讲了这幅画！")} />
      <div className="row">
        <input className="input" style={{ width: 160 }} value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("署名，例如：小米妈妈")} />
        <button className="btn sm teal" disabled={!text.trim()} onClick={send}>{tr("发送")}</button>
      </div>
    </div>
  );
}

function StudentView({ token, data, setData }: { token: string; data: Shared; setData: (d: Shared) => void }) {
  const works = data.works ?? [];
  const inProgress = works.filter((w) => w.status === "in_progress");
  const done = works.filter((w) => w.status === "done");
  const latest = works.flatMap((w) => w.images).reduce<string | null>((a, i) => {
    const d = i.lesson_date || i.taken_at.slice(0, 10);
    return !a || d > a ? d : a;
  }, null);
  const addComment = (wid: string, c: Comment) => setData({
    ...data, works: works.map((w) => (w.id === wid ? { ...w, comments: [...(w.comments ?? []), c] } : w)),
  });
  const block = (w: Work) => (
    <div key={w.id} className="card">
      <WorkHeader work={w} />
      <ProgressLine images={w.images} />
      {(w.comments ?? []).map((c) => (
        <div key={c.id} className={`comment ${c.author_kind}`}>
          <div className="who">{c.author_name}<span className="muted small" style={{ fontWeight: 400 }}>{fmtDate(c.created_at)}</span></div>
          <div>{c.text}</div>
        </div>
      ))}
      <div style={{ marginTop: 8 }}><ParentReply token={token} work={w} onSent={(c) => addComment(w.id, c)} /></div>
    </div>
  );
  return (
    <>
      <div className="public-head">
        <h1>{tr("{name} 的画画进度", { name: data.student!.name })}</h1>
        <p className="muted" style={{ marginTop: 6 }}>
          {tr("老师：{t}", { t: data.teacher })}{latest && ` · ${tr("最近更新 {d}", { d: fmtDate(latest) })}`}
        </p>
        {data.student!.goals && <p className="small" style={{ marginTop: 8 }}>{tr("学习目标")}：{data.student!.goals}</p>}
      </div>
      <div className="public stack">
        <p className="muted small" style={{ textAlign: "center" }}>{tr("美术作品常常要好几节课才完成。每张照片是一节课的进度，按时间从左到右排列。")}</p>
        {inProgress.length > 0 && <h2>{tr("正在画")}</h2>}
        {inProgress.map(block)}
        {done.length > 0 && <h2 style={{ marginTop: 10 }}>{tr("已完成")}</h2>}
        {done.map(block)}
        {works.length === 0 && <div className="empty">{tr("还没有作品。")}</div>}
      </div>
    </>
  );
}

function CollectionView({ data }: { data: Shared }) {
  return (
    <>
      <div className="public-head">
        <h1>{data.collection!.title}</h1>
        <p className="muted" style={{ marginTop: 6 }}>{data.teacher}</p>
        {data.collection!.description && <p style={{ marginTop: 8 }}>{data.collection!.description}</p>}
      </div>
      <div className="public stack">
        {(data.works ?? []).map((w) => (
          <div key={w.id} className="card">
            <WorkHeader work={w} />
            {w.description && <p className="small" style={{ marginBottom: 8 }}>{w.description}</p>}
            <ProgressLine images={w.images} />
          </div>
        ))}
      </div>
    </>
  );
}

function SalonView({ token, data, reload }: { token: string; data: Shared; reload: () => void }) {
  const salon = data.salon!;
  const criteria = data.criteria!;
  const entries = data.entries!;
  const open = salon.status === "open";
  return (
    <>
      <div className="public-head">
        <h1>★ {salon.title}</h1>
        <p className="muted" style={{ marginTop: 6 }}>
          {tr("老师：{t}", { t: data.teacher })} · {open ? tr("给每件作品打分：{c}", { c: criteria.join(" / ") }) : tr("评审已结束")}
        </p>
      </div>
      <div className="public stack">
        {salon.summary && <div className="card"><h3 style={{ marginBottom: 6 }}>{tr("老师总评")}</h3><p className="plan-text">{salon.summary}</p></div>}
        {salon.moderate && open ? <p className="muted small" style={{ textAlign: "center" }}>{tr("评分和评语经老师审核后显示。")}</p> : null}
        {entries.map((e) => (
          <div key={e.id} className="card entry-card">
            <div>{e.cover && <img className="thumb" src={e.cover.replace("/thumb", "/full")} alt="" />}</div>
            <div className="stack">
              <EntryResults entry={e} criteria={criteria} rank={data.top!.indexOf(e.id)} />
              {open && (
                <VoteForm entry={e} criteria={criteria} askName
                  onSubmit={async (v) => { const r = await api.post(`/api/s/${token}/votes`, v); if (!r.pending) reload(); }} />
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

export default function SharedPage() {
  const { token } = useParams();
  const { data, error, reload, setData } = useLoad<Shared>(`/api/s/${token}`);
  return (
    <div style={{ minHeight: "100vh" }}>
      <div style={{ display: "flex", justifyContent: "space-between", padding: "12px 16px" }}>
        <span className="brand" style={{ fontSize: 14, color: "var(--muted)" }}><span className="brand-dot" style={{ width: 18, height: 18 }} />ArtStudio</span>
        <button className="lang-switch" onClick={() => setLang(lang === "zh" ? "en" : "zh")}>{lang === "zh" ? "English" : "中文"}</button>
      </div>
      {!data ? <div className="public"><Loading error={error} /></div> : data.kind === "student" ? (
        <StudentView token={token!} data={data} setData={(d) => setData(d)} />
      ) : data.kind === "collection" ? <CollectionView data={data} /> : <SalonView token={token!} data={data} reload={reload} />}
      <p className="privacy-note">{tr("这是老师分享给你的私密链接，请不要转发到公开场合。老师可以随时撤销。")}</p>
    </div>
  );
}
