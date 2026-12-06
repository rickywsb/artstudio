import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, type Share } from "../api";
import { Loading, ShareBox, toast, useLoad } from "../components/ui";
import { EntryResults, VoteForm, type SalonData } from "../components/salon";
import { tr } from "../i18n";

interface Vote {
  id: string; entry_id: string; voter: string; is_teacher: number; scores: Record<string, number>; comment: string; approved: number;
}

export default function SalonPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, error, reload } = useLoad<SalonData & { votes: Vote[]; share: Share | null }>(`/api/salons/${id}`);
  const [tab, setTab] = useState<"results" | "review" | "vote">("results");
  if (!data) return <Loading error={error} />;
  const { salon } = data;
  const pending = data.votes.filter((v) => !v.approved);
  const entryTitle = (eid: string) => data.entries.find((e) => e.id === eid)?.title ?? "";
  const ranked = [...data.entries].sort((a, b) => (b.total ?? -1) - (a.total ?? -1));

  const moderate = async (vid: string, approved: boolean) => {
    if (approved) await api.patch(`/api/votes/${vid}`, { approved: true }); else await api.del(`/api/votes/${vid}`);
    reload();
  };
  const setStatus = async (status: string) => { await api.patch(`/api/salons/${id}`, { status }); reload(); };
  const saveSummary = async (summary: string) => {
    if (summary === salon.summary) return;
    await api.patch(`/api/salons/${id}`, { summary });
    toast(tr("已保存"));
  };
  const remove = async () => {
    if (!confirm(tr("删除这次沙龙？"))) return;
    await api.del(`/api/salons/${id}`);
    navigate("/salons");
  };

  return (
    <>
      <div className="crumb"><Link to="/salons">{tr("沙龙评审")}</Link></div>
      <div className="page-head">
        <div>
          <div className="row"><h1>{salon.title}</h1><span className="pill">{salon.status === "open" ? tr("进行中") : tr("已结束")}</span></div>
          <p className="sub">{tr("评审维度：{c}", { c: data.criteria.join(" / ") })}</p>
        </div>
        {salon.status === "open"
          ? <button className="btn" onClick={() => setStatus("closed")}>{tr("结束评审")}</button>
          : <button className="btn" onClick={() => setStatus("open")}>{tr("重新开放")}</button>}
      </div>
      <div className="two-col">
        <div>
          <div className="tabs" style={{ maxWidth: 420 }}>
            <button className={tab === "results" ? "on" : ""} onClick={() => setTab("results")}>{tr("结果")}</button>
            <button className={tab === "review" ? "on" : ""} onClick={() => setTab("review")}>
              {tr("待审核")}{pending.length > 0 && ` (${pending.length})`}</button>
            <button className={tab === "vote" ? "on" : ""} onClick={() => setTab("vote")}>{tr("老师评分")}</button>
          </div>
          {tab === "results" && (
            <div className="stack">
              {ranked.map((e) => (
                <div key={e.id} className="card entry-card compact">
                  {e.cover && <Link to={`/works/${e.work_id}`}><img className="thumb" src={e.cover} alt="" /></Link>}
                  <EntryResults entry={e} criteria={data.criteria} rank={data.top.indexOf(e.id)} />
                </div>
              ))}
            </div>
          )}
          {tab === "review" && (
            <div className="card">
              {pending.length === 0 ? <div className="muted">{tr("没有待审核的评分。")}</div> : pending.map((v) => (
                <div key={v.id} className="list-item" style={{ alignItems: "flex-start" }}>
                  <div style={{ flex: 1 }}>
                    <div><b>{v.voter}</b> <span className="muted small">→ {entryTitle(v.entry_id)}</span></div>
                    <div className="small muted">{Object.entries(v.scores).map(([k, s]) => `${k} ${"★".repeat(s)}`).join("  ")}</div>
                    {v.comment && <div className="small">“{v.comment}”</div>}
                  </div>
                  <button className="btn sm teal" onClick={() => moderate(v.id, true)}>{tr("通过")}</button>
                  <button className="btn sm ghost danger" onClick={() => moderate(v.id, false)}>{tr("删除")}</button>
                </div>
              ))}
            </div>
          )}
          {tab === "vote" && (
            <div className="grid">
              {data.entries.map((e) => (
                <div key={e.id} className="card stack" style={{ gap: 8 }}>
                  {e.cover && <img className="thumb" src={e.cover} alt="" />}
                  <b>{e.title} <span className="muted small">· {e.artist}</span></b>
                  <VoteForm entry={e} criteria={data.criteria} askName={false}
                    onSubmit={async (v) => { await api.post(`/api/salons/${id}/votes`, v); reload(); }} />
                </div>
              ))}
            </div>
          )}
        </div>
        <aside className="stack">
          <div className="card stack">
            <h3>{tr("学生评分链接")}</h3>
            <ShareBox kind="salon" targetId={salon.id} share={data.share} onChange={reload}
              hint={tr("发到班级群，学生用昵称评分。页面只显示昵称，不显示全名。")} />
          </div>
          <div className="card stack">
            <h3>{tr("老师总评")}</h3>
            <textarea className="input" rows={5} defaultValue={salon.summary} onBlur={(e) => saveSummary(e.target.value)}
              placeholder={tr("亮点、进步、下次的方向……会显示在分享页上。")} />
            <label className="row small">
              <input type="checkbox" checked={!!salon.moderate}
                onChange={async (e) => { await api.patch(`/api/salons/${id}`, { moderate: e.target.checked }); reload(); }} />
              {tr("学生评分先审核再显示")}
            </label>
          </div>
          <button className="btn sm ghost danger" style={{ alignSelf: "flex-start" }} onClick={remove}>{tr("删除沙龙")}</button>
        </aside>
      </div>
    </>
  );
}
