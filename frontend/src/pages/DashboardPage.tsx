import { Link } from "react-router-dom";
import { fmtDate } from "../api";
import { useUser } from "../App";
import { Avatar, Loading, ProgressPill, useLoad } from "../components/ui";
import { tr } from "../i18n";

interface Dashboard {
  counts: Record<string, number>;
  recent: {
    id: string; progress: string; note: string; thumb: string; work_id: string; work_title: string;
    person_id: string; person_name: string; color: string; lesson_date: string; class_name: string;
  }[];
}

export default function DashboardPage() {
  const { user } = useUser();
  const { data, error } = useLoad<Dashboard>("/api/dashboard");
  if (!data) return <Loading error={error} />;
  const c = data.counts;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{tr("你好，{name}", { name: user?.name ?? "" })}</h1>
          <p className="sub">{tr("下课后拍几张照片，家长就能看到这节课的进展。")}</p>
        </div>
        <Link to="/capture" className="btn primary big">📷 {tr("开始记录本节课")}</Link>
      </div>
      <div className="stat-row">
        <div className="stat"><b>{c.students}</b><span>{tr("学生")}</span></div>
        <div className="stat"><b>{c.classes}</b><span>{tr("班级")}</span></div>
        <div className="stat"><b>{c.lessons}</b><span>{tr("课堂记录")}</span></div>
        <div className="stat"><b>{c.in_progress}</b><span>{tr("进行中的作品")}</span></div>
        <div className="stat"><b>{c.done}</b><span>{tr("已完成的作品")}</span></div>
        <div className="stat"><b>{c.photos}</b><span>{tr("照片")}</span></div>
      </div>
      <div className="section">
        <div className="section-head"><h2>{tr("最近的课堂记录")}</h2></div>
        {data.recent.length === 0 ? (
          <div className="empty">
            <p>{tr("还没有课堂记录。先添加学生和班级，下课后点「本节课」拍照。")}</p>
            <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
              <Link className="btn" to="/students">{tr("添加学生")}</Link>
              <Link className="btn" to="/classes">{tr("新建班级")}</Link>
            </div>
          </div>
        ) : (
          <div className="grid">
            {data.recent.map((r) => (
              <Link key={r.id} to={`/works/${r.work_id}`} className="tile card" style={{ padding: 10 }}>
                <img className="thumb" src={r.thumb} alt="" loading="lazy" />
                <div className="row" style={{ gap: 8 }}>
                  <Avatar name={r.person_name} color={r.color} />
                  <div style={{ minWidth: 0 }}>
                    <div className="tile-title">{r.person_name} · {r.work_title}</div>
                    <div className="muted small">{fmtDate(r.lesson_date)} · {r.class_name}</div>
                  </div>
                </div>
                <div className="row small"><ProgressPill progress={r.progress} /><span className="muted">{r.note}</span></div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
