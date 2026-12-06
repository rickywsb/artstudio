import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, fmtDate, type ClassRow, type Person, type Share, type Work } from "../api";
import { Avatar, Loading, ProgressLine, ProgressPill, ShareBox, useLoad, WorkHeader } from "../components/ui";
import { lang, tr } from "../i18n";
import { PersonForm } from "./StudentsPage";

interface TimelineItem {
  id: string; progress: string; note: string; work_id: string; work_title: string; thumb: string;
  date: string; class_name: string;
}
interface Detail {
  person: Person; classes: { id: string; name: string }[]; works: Work[]; timeline: TimelineItem[]; share: Share | null;
}

function monthLabel(iso: string) {
  const d = new Date(`${iso}T12:00:00`);
  return d.toLocaleDateString(lang === "zh" ? "zh-CN" : "en", { year: "numeric", month: "long" });
}

export default function StudentPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, error, reload } = useLoad<Detail>(`/api/people/${id}`);
  const classes = useLoad<{ classes: ClassRow[] }>("/api/classes");
  const [tab, setTab] = useState<"works" | "timeline">("works");
  const [editing, setEditing] = useState(false);

  const months = useMemo(() => {
    const groups: [string, TimelineItem[]][] = [];
    for (const t of data?.timeline ?? []) {
      const key = t.date.slice(0, 7);
      const last = groups[groups.length - 1];
      if (last && last[0] === key) last[1].push(t); else groups.push([key, [t]]);
    }
    return groups;
  }, [data]);

  if (!data) return <Loading error={error} />;
  const { person } = data;
  const inProgress = data.works.filter((w) => w.status === "in_progress");
  const done = data.works.filter((w) => w.status === "done");
  const remove = async () => {
    if (!confirm(tr("删除 {name} 和 TA 的所有作品照片？这不能撤销。", { name: person.name }))) return;
    await api.del(`/api/people/${person.id}`);
    navigate("/students");
  };

  return (
    <>
      <div className="crumb"><Link to="/students">{tr("学生")}</Link></div>
      <div className="two-col">
        <div>
          <div className="row" style={{ gap: 14, marginBottom: 18 }}>
            <Avatar name={person.name} color={person.color} size="lg" />
            <div>
              <h1>{person.name}{person.nickname && <span className="muted" style={{ fontSize: 16 }}> · {person.nickname}</span>}</h1>
              <div className="muted small">
                {[person.age ? tr("{n} 岁", { n: person.age }) : "", data.classes.map((c) => c.name).join("、"),
                  person.started_on ? tr("{d} 开始学习", { d: fmtDate(person.started_on) }) : ""].filter(Boolean).join(" · ")}
              </div>
            </div>
          </div>
          <div className="stat-row" style={{ marginBottom: 18 }}>
            <div className="stat"><b>{data.timeline.length}</b><span>{tr("节课有记录")}</span></div>
            <div className="stat"><b>{inProgress.length}</b><span>{tr("进行中的作品")}</span></div>
            <div className="stat"><b>{done.length}</b><span>{tr("已完成的作品")}</span></div>
          </div>
          <div className="tabs" style={{ maxWidth: 360 }}>
            <button className={tab === "works" ? "on" : ""} onClick={() => setTab("works")}>{tr("作品进度线")}</button>
            <button className={tab === "timeline" ? "on" : ""} onClick={() => setTab("timeline")}>{tr("成长时间线")}</button>
          </div>
          {tab === "works" ? (
            <div className="card">
              {data.works.length === 0 && <div className="muted">{tr("还没有作品。下课后在「本节课」里拍照，作品会自动出现在这里。")}</div>}
              {[...inProgress, ...done].map((w) => (
                <div key={w.id} className="work-block">
                  <WorkHeader work={w} link={`/works/${w.id}`} />
                  <ProgressLine images={w.images} />
                  {(w.comments?.length ?? 0) > 0 && (
                    <div className="small muted">💬 {tr("{n} 条评论", { n: w.comments!.length })}
                      {w.comments!.some((c) => c.author_kind === "parent") && <span className="pill new" style={{ marginLeft: 6 }}>{tr("家长留言")}</span>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="card timeline">
              {months.length === 0 && <div className="muted">{tr("还没有课堂记录。")}</div>}
              {months.map(([key, items]) => (
                <div key={key}>
                  <div className="tl-month">{monthLabel(`${key}-01`)} <span className="muted small">· {tr("{n} 条记录", { n: items.length })}</span></div>
                  {items.map((t) => (
                    <Link key={t.id} to={`/works/${t.work_id}`} className="tl-item" style={{ textDecoration: "none" }}>
                      <img src={t.thumb} alt="" loading="lazy" />
                      <div>
                        <div className="row" style={{ gap: 6 }}><b>{t.work_title}</b><ProgressPill progress={t.progress} /></div>
                        <div className="small muted">{fmtDate(t.date)} · {t.class_name}</div>
                        {t.note && <div className="small">{t.note}</div>}
                      </div>
                    </Link>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
        <aside className="stack">
          <div className="card stack">
            <h3>{tr("家长分享页")}</h3>
            <ShareBox kind="student" targetId={person.id} share={data.share} onChange={reload}
              hint={tr("家长不用注册，打开链接就能看到孩子的进度线和你的点评。页面只显示昵称。")} />
          </div>
          <div className="card stack">
            <div className="spread"><h3>{tr("档案")}</h3><button className="btn sm" onClick={() => setEditing(true)}>{tr("编辑")}</button></div>
            <div><div className="muted small">{tr("学习目标")}</div><div>{person.goals || "—"}</div></div>
            <div><div className="muted small">{tr("家长联系方式")}</div><div>{person.parent_contact || "—"}</div></div>
            <button className="btn sm ghost danger" style={{ alignSelf: "flex-start" }} onClick={remove}>{tr("删除学生")}</button>
          </div>
        </aside>
      </div>
      {editing && (
        <PersonForm initial={{ ...person, class_ids: data.classes.map((c) => c.id) }} classes={classes.data?.classes ?? []}
          onClose={() => setEditing(false)}
          onSave={async (d) => { await api.patch(`/api/people/${person.id}`, d); reload(); }} />
      )}
    </>
  );
}
