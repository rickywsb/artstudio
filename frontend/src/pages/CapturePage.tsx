// After-class capture, built for a phone: pick the class, tap a student, take
// the photo, say new / continue / done, one line of feedback, next student.
// Uploads go through a queue that retries on a weak connection.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, fmtDate, type ClassRow, type LessonPlan, type Person } from "../api";
import { compressPhoto } from "../lib/image";
import { Avatar, Loading, ProgressPill, toast, useLoad } from "../components/ui";
import { tr } from "../i18n";

interface OpenWork { id: string; title: string; thumb: string | null; stages: number }
interface Member extends Person { open_works: OpenWork[] }
interface Entry { id: string; person_id: string; work_id: string; work_title: string; thumb: string; progress: string; note: string }
interface Lesson {
  lesson: { id: string; date: string; notes: string; plan_id: string | null };
  class: ClassRow; members: Member[]; entries: Entry[]; plan: LessonPlan | null;
}
type Progress = "new" | "continue" | "done";
interface Job {
  key: number; personId: string; personName: string; blob: Blob; progress: Progress;
  workId: string; title: string; note: string; state: "waiting" | "sending" | "failed"; error?: string;
}

function ChooseClass() {
  const navigate = useNavigate();
  const { data, error } = useLoad<{ classes: ClassRow[] }>("/api/classes");
  const [day, setDay] = useState(() => new Date().toLocaleDateString("sv-SE"));
  if (!data) return <Loading error={error} />;
  const open = async (classId: string) => {
    const { lesson } = await api.post("/api/lessons", { class_id: classId, date: day });
    navigate(`/capture/${lesson.id}`);
  };
  return (
    <div className="capture">
      <h1>{tr("本节课")}</h1>
      <p className="muted" style={{ margin: "6px 0 16px" }}>{tr("选择刚刚上完课的班级。")}</p>
      <label className="field" style={{ marginBottom: 16, maxWidth: 220 }}>
        <span>{tr("上课日期")}</span>
        <input className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
      </label>
      {data.classes.length === 0 ? (
        <div className="empty">{tr("还没有班级。")} <Link to="/classes">{tr("新建班级")}</Link></div>
      ) : (
        <div className="stack">
          {data.classes.map((c) => (
            <button key={c.id} className="btn big" style={{ justifyContent: "space-between" }} onClick={() => open(c.id)}>
              <span>{c.name}</span>
              <span className="muted small">{tr("{n} 位学生", { n: c.members ?? 0 })} ›</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function EntrySheet({ member, onClose, onQueue }: {
  member: Member; onClose: () => void; onQueue: (job: Omit<Job, "key" | "state">) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [progress, setProgress] = useState<Progress>(member.open_works.length ? "continue" : "new");
  const [workId, setWorkId] = useState(member.open_works[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const pick = (f: File | undefined) => {
    if (!f) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };
  const submit = async () => {
    if (!file) return;
    setBusy(true);
    const blob = await compressPhoto(file);
    onQueue({ personId: member.id, personName: member.name, blob, progress,
      workId: progress === "new" ? "" : workId, title, note });
    onClose();
  };
  const choices = progress === "new" ? [] : member.open_works;
  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet stack">
        <div className="spread">
          <div className="row"><Avatar name={member.name} color={member.color} /><h2>{member.name}</h2></div>
          <button className="btn ghost" onClick={onClose}>✕</button>
        </div>
        <label className="photo-drop">
          {preview ? <img src={preview} alt="" /> : (
            <div><div style={{ fontSize: 40 }}>📷</div>{tr("点这里拍照或选择照片")}</div>
          )}
          <input type="file" accept="image/*" capture="environment" onChange={(e) => pick(e.target.files?.[0])} />
        </label>
        <div className="segmented">
          {(["new", "continue", "done"] as Progress[]).map((p) => (
            <button key={p} className={progress === p ? "on" : ""} onClick={() => setProgress(p)}
              disabled={p !== "new" && !member.open_works.length}>
              {tr({ new: "新开始", continue: "继续", done: "已完成" }[p])}
            </button>
          ))}
        </div>
        {progress === "new" ? (
          <label className="field"><span>{tr("作品名（可不填）")}</span>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr("例如：我的小猫")} /></label>
        ) : choices.length > 1 && (
          <div className="field"><span>{tr("是哪一件作品？")}</span>
            <div className="work-choices">
              {choices.map((w) => (
                <button key={w.id} className={`work-choice ${workId === w.id ? "on" : ""}`} onClick={() => setWorkId(w.id)}>
                  {w.thumb && <img src={w.thumb} alt="" />}
                  <div>{w.title}</div>
                </button>
              ))}
            </div>
          </div>
        )}
        {progress !== "new" && choices.length === 1 && (
          <div className="row small muted">
            {choices[0].thumb && <img src={choices[0].thumb} alt="" style={{ width: 56, borderRadius: 6 }} />}
            {tr("接着画「{title}」（第 {n} 步）", { title: choices[0].title, n: choices[0].stages + 1 })}
          </div>
        )}
        <label className="field"><span>{tr("一句话点评")}</span>
          <textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder={tr("例如：今天完成了线稿，构图很饱满。（可以用输入法的语音输入）")} /></label>
        <button className="btn primary big" disabled={!file || busy} onClick={submit}>{tr("保存，下一位")}</button>
      </div>
    </div>
  );
}

/** Many photos at once, then say whose each one is. Each goes on as "continue". */
function BatchSheet({ members, onClose, onQueue }: {
  members: Member[]; onClose: () => void; onQueue: (job: Omit<Job, "key" | "state">) => void;
}) {
  const [items, setItems] = useState<{ file: File; url: string; personId: string }[]>([]);
  useEffect(() => () => items.forEach((i) => URL.revokeObjectURL(i.url)), [items]);
  const add = (files: FileList | null) => {
    if (!files) return;
    setItems([...items, ...Array.from(files).map((file) => ({ file, url: URL.createObjectURL(file), personId: "" }))]);
  };
  const ready = items.length > 0 && items.every((i) => i.personId);
  const submit = async () => {
    for (const item of items) {
      const m = members.find((x) => x.id === item.personId)!;
      const blob = await compressPhoto(item.file);
      onQueue({ personId: m.id, personName: m.name, blob, progress: m.open_works.length ? "continue" : "new",
        workId: m.open_works[0]?.id ?? "", title: "", note: "" });
    }
    onClose();
  };
  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet stack">
        <div className="spread"><h2>{tr("批量上传")}</h2><button className="btn ghost" onClick={onClose}>✕</button></div>
        <p className="muted small">{tr("一次选多张照片，再给每张指定学生。都会接到学生正在画的作品上，没有就新开一件。")}</p>
        <label className="btn" style={{ position: "relative" }}>
          + {tr("选择照片")}
          <input type="file" accept="image/*" multiple style={{ position: "absolute", inset: 0, opacity: 0 }}
            onChange={(e) => add(e.target.files)} />
        </label>
        {items.map((item, n) => (
          <div key={item.url} className="row" style={{ flexWrap: "nowrap" }}>
            <img src={item.url} alt="" style={{ width: 90, height: 68, objectFit: "cover", borderRadius: 8 }} />
            <select className="input" value={item.personId}
              onChange={(e) => setItems(items.map((x, i) => (i === n ? { ...x, personId: e.target.value } : x)))}>
              <option value="">{tr("这是谁的？")}</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
        ))}
        <button className="btn primary big" disabled={!ready} onClick={submit}>
          {tr("上传 {n} 张", { n: items.length })}
        </button>
      </div>
    </div>
  );
}

function Capture({ lessonId }: { lessonId: string }) {
  const { data, error, reload } = useLoad<Lesson>(`/api/lessons/${lessonId}`);
  const [sheet, setSheet] = useState<Member | "batch" | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [notes, setNotes] = useState<string | null>(null);
  const nextKey = useRef(1);
  const sending = useRef(false);

  const enqueue = useCallback((job: Omit<Job, "key" | "state">) => {
    setJobs((list) => [...list, { ...job, key: nextKey.current++, state: "waiting" }]);
  }, []);

  // Send one job at a time; a failure stays in the list for a retry.
  useEffect(() => {
    if (sending.current) return;
    const job = jobs.find((j) => j.state === "waiting");
    if (!job) return;
    sending.current = true;
    setJobs((list) => list.map((j) => (j.key === job.key ? { ...j, state: "sending" } : j)));
    const form = new FormData();
    form.append("person_id", job.personId);
    form.append("progress", job.progress);
    form.append("note", job.note);
    form.append("title", job.title);
    if (job.workId) form.append("work_id", job.workId);
    form.append("photo", job.blob, "photo.jpg");
    api.post(`/api/lessons/${lessonId}/entries`, form)
      .then(() => {
        setJobs((list) => list.filter((j) => j.key !== job.key));
        toast(tr("{name} 的照片已归档", { name: job.personName }));
        reload();
      })
      .catch((e) => {
        setJobs((list) => list.map((j) => (j.key === job.key ? { ...j, state: "failed", error: e.message } : j)));
        // A dropped connection is retried by itself in a few seconds.
        if (e.status === 0) window.setTimeout(() => setJobs((list) =>
          list.map((j) => (j.key === job.key && j.state === "failed" ? { ...j, state: "waiting" } : j))), 5000);
      })
      .finally(() => { sending.current = false; setJobs((list) => [...list]); });
  }, [jobs, lessonId, reload]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (jobs.length) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [jobs.length]);

  if (!data) return <Loading error={error} />;
  const byPerson = (pid: string) => data.entries.filter((e) => e.person_id === pid);
  const pendingFor = (pid: string) => jobs.filter((j) => j.personId === pid).length;
  const doneCount = data.members.filter((m) => byPerson(m.id).length).length;
  const failed = jobs.filter((j) => j.state === "failed");

  const saveNotes = async () => {
    if (notes === null) return;
    await api.patch(`/api/lessons/${lessonId}`, { notes });
    toast(tr("已保存"));
  };
  const removeEntry = async (id: string) => {
    if (!confirm(tr("删除这张照片？"))) return;
    await api.del(`/api/entries/${id}`);
    reload();
  };

  return (
    <div className="capture">
      <div className="crumb"><Link to="/capture">{tr("本节课")}</Link> / <Link to={`/classes/${data.class.id}`}>{data.class.name}</Link></div>
      <div className="spread">
        <div>
          <h1>{data.class.name}</h1>
          <p className="muted">{fmtDate(data.lesson.date)} · {tr("已记录 {a}/{b} 位学生", { a: doneCount, b: data.members.length })}</p>
        </div>
        <button className="btn sm" onClick={() => setSheet("batch")}>⇪ {tr("批量上传")}</button>
      </div>
      {data.plan && (
        <div className="card small" style={{ marginTop: 12, padding: 12 }}>
          <b>{tr("本节课教案")}：</b>{data.plan.title}
        </div>
      )}
      <p className="muted small" style={{ margin: "16px 0 8px" }}>{tr("点学生头像，拍下这节课的画。")}</p>
      <div className="student-grid">
        {data.members.map((m) => {
          const n = byPerson(m.id).length + pendingFor(m.id);
          return (
            <button key={m.id} className={`student-btn ${n ? "done" : ""}`} onClick={() => setSheet(m)}>
              {n > 0 && <span className="check">✓</span>}
              <Avatar name={m.name} color={m.color} />
              <span>{m.nickname || m.name}</span>
              <span className="count">{pendingFor(m.id) ? tr("上传中…") : m.open_works.length ? tr("{n} 件进行中", { n: m.open_works.length }) : tr("新作品")}</span>
            </button>
          );
        })}
      </div>
      {data.members.length === 0 && (
        <div className="empty">{tr("这个班级还没有学生。")} <Link to={`/classes/${data.class.id}`}>{tr("添加学生")}</Link></div>
      )}

      {data.entries.length > 0 && (
        <div className="section">
          <h2 style={{ marginBottom: 10 }}>{tr("本节课已归档")}</h2>
          <div className="list card" style={{ padding: "4px 12px" }}>
            {data.entries.map((e) => {
              const m = data.members.find((x) => x.id === e.person_id);
              return (
                <div key={e.id} className="list-item">
                  <img className="list-thumb" src={e.thumb} alt="" />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row" style={{ gap: 6 }}><b>{m?.name}</b><ProgressPill progress={e.progress} /></div>
                    <div className="small muted">{e.work_title}{e.note && ` · ${e.note}`}</div>
                  </div>
                  <button className="btn sm ghost" onClick={() => removeEntry(e.id)}>{tr("删除")}</button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div className="section">
        <label className="field"><span>{tr("本节课笔记（全班）")}</span>
          <textarea className="input" value={notes ?? data.lesson.notes} onChange={(e) => setNotes(e.target.value)} onBlur={saveNotes}
            placeholder={tr("例如：今天讲了暖色和冷色，大部分同学完成了上色。")} /></label>
      </div>

      {jobs.length > 0 && (
        <div className="queue">
          {failed.length ? tr("{n} 张没传上去", { n: failed.length }) : tr("正在上传 {n} 张…", { n: jobs.length })}
          {failed.length > 0 && (
            <button onClick={() => setJobs((list) => list.map((j) => (j.state === "failed" ? { ...j, state: "waiting" } : j)))}>
              {tr("重试")}
            </button>
          )}
        </div>
      )}
      {sheet === "batch" && <BatchSheet members={data.members} onClose={() => setSheet(null)} onQueue={enqueue} />}
      {sheet && sheet !== "batch" && <EntrySheet member={sheet} onClose={() => setSheet(null)} onQueue={enqueue} />}
    </div>
  );
}

export default function CapturePage() {
  const { lessonId } = useParams();
  return lessonId ? <Capture lessonId={lessonId} key={lessonId} /> : <ChooseClass />;
}
