"""ArtStudio web app: JSON API under /api, the React app everywhere else.

Proof of concept: accounts, students and classes, after-class photo capture
filed into each student's progress lines, portfolio collections, parent share
pages, salon critiques and the inspiration lab. No plans or payments.
"""
from __future__ import annotations

import json
import os
import re
import secrets
from datetime import date
from functools import wraps

from flask import Flask, abort, g, jsonify, request, send_file, send_from_directory, session
from werkzeug.security import check_password_hash, generate_password_hash

from . import db, museum
from .images import ImageError, LocalStore

STATIC_APP = os.path.join(os.path.dirname(__file__), "static", "app")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PROGRESS = ("new", "continue", "done")


class ApiError(Exception):
    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.message, self.status = message, status


def public_name(person: dict) -> str:
    """Minors are never shown by full name outside the teacher's own pages."""
    if person.get("nickname"):
        return person["nickname"]
    name = (person.get("name") or "").strip()
    return (name[:1] + "同学") if name else "同学"


def create_app(data_dir: str | None = None) -> Flask:
    data_dir = data_dir or os.environ.get("ARTSTUDIO_DATA", os.path.join(os.getcwd(), "data"))
    os.makedirs(data_dir, exist_ok=True)
    db_path = os.path.join(data_dir, "artstudio.sqlite")
    db.init(db_path)
    store = LocalStore(os.path.join(data_dir, "images"))

    app = Flask(__name__, static_folder=None)
    app.config["MAX_CONTENT_LENGTH"] = 20 * 1024 * 1024
    app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
    app.config["SESSION_COOKIE_SECURE"] = os.environ.get("ARTSTUDIO_SECURE_COOKIE") == "1"
    app.config["STORE"] = store
    app.config["DB_PATH"] = db_path

    conn0 = db.connect(db_path)
    secret = db.row(conn0.execute("SELECT value FROM settings WHERE key='secret'"))
    if not secret:
        secret = {"value": secrets.token_hex(32)}
        conn0.execute("INSERT INTO settings (key, value) VALUES ('secret', ?)", (secret["value"],))
        conn0.commit()
    conn0.close()
    app.secret_key = os.environ.get("ARTSTUDIO_SECRET") or secret["value"]

    # ---- plumbing ---------------------------------------------------------
    def conn():
        if "conn" not in g:
            g.conn = db.connect(db_path)
        return g.conn

    @app.teardown_appcontext
    def _close(_exc):
        c = g.pop("conn", None)
        if c is not None:
            c.close()

    def _index():
        index = os.path.join(STATIC_APP, "index.html")
        if not os.path.exists(index):
            return ("Frontend not built: run `npm run build` in frontend/ "
                    "(or `npm run dev` and open http://localhost:5173).", 503)
        resp = send_file(index)
        resp.headers["Cache-Control"] = "no-cache"
        return resp

    @app.errorhandler(ApiError)
    def _api_error(err: ApiError):
        return jsonify({"error": err.message}), err.status

    @app.errorhandler(ImageError)
    def _image_error(err: ImageError):
        return jsonify({"error": str(err)}), 400

    @app.errorhandler(404)
    def _not_found(_err):
        if request.path.startswith("/api/"):
            return jsonify({"error": "找不到"}), 404
        return _index()

    @app.errorhandler(413)
    def _too_large(_err):
        return jsonify({"error": "图片太大（最多 15MB）"}), 413

    def login_required(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            uid = session.get("uid")
            if not uid or not db.row(conn().execute("SELECT id FROM users WHERE id=?", (uid,))):
                raise ApiError("请先登录", 401)
            g.uid = uid
            return fn(*args, **kwargs)
        return wrapper

    def body() -> dict:
        return request.get_json(silent=True) or {}

    def text(d: dict, key: str, limit: int = 2000) -> str:
        return str(d.get(key) or "").strip()[:limit]

    def owned(table: str, row_id: str) -> dict:
        r = db.row(conn().execute(f"SELECT * FROM {table} WHERE id=? AND owner_id=?", (row_id, g.uid)))
        if not r:
            raise ApiError("找不到", 404)
        return r

    def update(table: str, row_id: str, d: dict, fields: dict) -> None:
        """``fields`` maps a key in the request to its length limit (0: integer)."""
        sets, values = [], []
        for key, limit in fields.items():
            if key in d:
                value = d[key]
                if limit == 0:
                    value = int(value) if value not in (None, "") else None
                elif value is not None:
                    value = str(value).strip()[:limit]
                sets.append(f"{key}=?")
                values.append(value)
        if sets:
            conn().execute(f"UPDATE {table} SET {', '.join(sets)} WHERE id=? AND owner_id=?",
                           (*values, row_id, g.uid))
            conn().commit()

    def owner_img(image_id: str, size: str = "thumb") -> str:
        return f"/api/images/{image_id}/{size}"

    # ---- serializers --------------------------------------------------------
    def images_for(work_ids: list[str], url) -> dict[str, list[dict]]:
        if not work_ids:
            return {}
        marks = ",".join("?" * len(work_ids))
        imgs = db.rows(conn().execute(
            f"""SELECT i.*, e.note AS entry_note, e.progress, l.date AS lesson_date
                FROM work_images i
                LEFT JOIN lesson_entries e ON e.image_id = i.id
                LEFT JOIN lessons l ON l.id = i.lesson_id
                WHERE i.work_id IN ({marks}) ORDER BY i.taken_at, i.sort""", work_ids))
        out: dict[str, list[dict]] = {}
        for i in imgs:
            out.setdefault(i["work_id"], []).append({
                "id": i["id"], "thumb": url(i["id"], "thumb"), "full": url(i["id"], "full"),
                "width": i["width"], "height": i["height"], "taken_at": i["taken_at"],
                "stage_note": i["stage_note"], "note": i["entry_note"] or i["stage_note"],
                "progress": i["progress"], "lesson_id": i["lesson_id"], "lesson_date": i["lesson_date"],
            })
        return out

    def works_with_images(works: list[dict], url) -> list[dict]:
        imgs = images_for([w["id"] for w in works], url)
        for w in works:
            w["images"] = imgs.get(w["id"], [])
            w["cover"] = w["images"][-1]["thumb"] if w["images"] else None
        return works

    def work_comments(work_ids: list[str]) -> dict[str, list[dict]]:
        if not work_ids:
            return {}
        marks = ",".join("?" * len(work_ids))
        out: dict[str, list[dict]] = {}
        for c in db.rows(conn().execute(
                f"SELECT * FROM comments WHERE work_id IN ({marks}) ORDER BY created_at", work_ids)):
            out.setdefault(c["work_id"], []).append(c)
        return out

    # ---- auth -------------------------------------------------------------
    def _user_public(u: dict) -> dict:
        return {"id": u["id"], "email": u["email"], "name": u["name"]}

    @app.post("/api/auth/register")
    def register():
        d = body()
        email, name, password = text(d, "email", 200).lower(), text(d, "name", 80), str(d.get("password") or "")
        if not EMAIL_RE.match(email):
            raise ApiError("请填写有效的邮箱")
        if not name:
            raise ApiError("请填写名字")
        if len(password) < 8:
            raise ApiError("密码至少 8 位")
        if db.row(conn().execute("SELECT id FROM users WHERE email=?", (email,))):
            raise ApiError("这个邮箱已经注册过了")
        uid = db.new_id()
        conn().execute("INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?,?,?,?,?)",
                       (uid, email, name, generate_password_hash(password), db.now()))
        conn().commit()
        session.clear()
        session["uid"] = uid
        session.permanent = True
        return jsonify({"user": {"id": uid, "email": email, "name": name}})

    @app.post("/api/auth/login")
    def login():
        d = body()
        u = db.row(conn().execute("SELECT * FROM users WHERE email=?", (text(d, "email", 200).lower(),)))
        if not u or not check_password_hash(u["password_hash"], str(d.get("password") or "")):
            raise ApiError("邮箱或密码不对", 401)
        session.clear()
        session["uid"] = u["id"]
        session.permanent = True
        return jsonify({"user": _user_public(u)})

    @app.post("/api/auth/demo")
    def demo_login():
        """One click into the demo studio (fictional students, generated artwork)."""
        from . import seed
        uid = seed.ensure_demo(conn(), store)
        session.clear()
        session["uid"] = uid
        u = db.row(conn().execute("SELECT * FROM users WHERE id=?", (uid,)))
        return jsonify({"user": _user_public(u)})

    @app.post("/api/auth/logout")
    def logout():
        session.clear()
        return jsonify({"ok": True})

    @app.get("/api/auth/me")
    def me():
        uid = session.get("uid")
        u = db.row(conn().execute("SELECT * FROM users WHERE id=?", (uid,))) if uid else None
        return jsonify({"user": _user_public(u) if u else None})

    # ---- dashboard -----------------------------------------------------------
    @app.get("/api/dashboard")
    @login_required
    def dashboard():
        c = conn()
        count = lambda sql: c.execute(sql, (g.uid,)).fetchone()[0]  # noqa: E731
        recent = db.rows(c.execute(
            """SELECT e.id, e.progress, e.note, e.created_at, e.image_id, e.work_id,
                      p.id AS person_id, p.name AS person_name, p.color, w.title AS work_title,
                      l.date AS lesson_date, cl.name AS class_name
               FROM lesson_entries e JOIN people p ON p.id=e.person_id JOIN works w ON w.id=e.work_id
               JOIN lessons l ON l.id=e.lesson_id JOIN classes cl ON cl.id=l.class_id
               WHERE e.owner_id=? ORDER BY l.date DESC, e.created_at DESC LIMIT 12""", (g.uid,)))
        for r in recent:
            r["thumb"] = owner_img(r["image_id"])
        return jsonify({
            "counts": {
                "students": count("SELECT COUNT(*) FROM people WHERE owner_id=?"),
                "classes": count("SELECT COUNT(*) FROM classes WHERE owner_id=?"),
                "in_progress": count("SELECT COUNT(*) FROM works WHERE owner_id=? AND person_id IS NOT NULL AND status='in_progress'"),
                "done": count("SELECT COUNT(*) FROM works WHERE owner_id=? AND person_id IS NOT NULL AND status='done'"),
                "photos": count("SELECT COUNT(*) FROM work_images WHERE owner_id=?"),
                "lessons": count("SELECT COUNT(*) FROM lessons WHERE owner_id=?"),
            },
            "recent": recent,
        })

    # ---- students -------------------------------------------------------------
    PERSON_FIELDS = {"name": 80, "nickname": 40, "age": 0, "started_on": 10, "goals": 1000,
                     "parent_contact": 200, "color": 20}

    @app.get("/api/people")
    @login_required
    def people_list():
        people = db.rows(conn().execute(
            """SELECT p.*,
                 (SELECT COUNT(*) FROM works w WHERE w.person_id=p.id) AS works,
                 (SELECT COUNT(*) FROM works w WHERE w.person_id=p.id AND w.status='in_progress') AS in_progress,
                 (SELECT i.id FROM work_images i JOIN works w ON w.id=i.work_id
                   WHERE w.person_id=p.id ORDER BY i.taken_at DESC LIMIT 1) AS last_image,
                 (SELECT GROUP_CONCAT(c.name, '、') FROM class_members m JOIN classes c ON c.id=m.class_id
                   WHERE m.person_id=p.id) AS class_names
               FROM people p WHERE p.owner_id=? ORDER BY p.name""", (g.uid,)))
        for p in people:
            p["last_thumb"] = owner_img(p["last_image"]) if p["last_image"] else None
        return jsonify({"people": people})

    @app.post("/api/people")
    @login_required
    def people_create():
        d = body()
        if not text(d, "name"):
            raise ApiError("请填写名字")
        pid = db.new_id()
        conn().execute(
            """INSERT INTO people (id, owner_id, name, nickname, age, started_on, goals, parent_contact, color, created_at)
               VALUES (?,?,?,?,?,?,?,?,?,?)""",
            (pid, g.uid, text(d, "name", 80), text(d, "nickname", 40), int(d["age"]) if d.get("age") else None,
             text(d, "started_on", 10) or date.today().isoformat(), text(d, "goals", 1000),
             text(d, "parent_contact", 200), text(d, "color", 20) or _color(pid), db.now()))
        for class_id in d.get("class_ids") or []:
            owned("classes", class_id)
            conn().execute("INSERT OR IGNORE INTO class_members VALUES (?,?)", (class_id, pid))
        conn().commit()
        return jsonify({"person": owned("people", pid)})

    @app.get("/api/people/<pid>")
    @login_required
    def person_detail(pid):
        person = owned("people", pid)
        classes = db.rows(conn().execute(
            "SELECT c.id, c.name FROM classes c JOIN class_members m ON m.class_id=c.id WHERE m.person_id=?", (pid,)))
        works = db.rows(conn().execute(
            "SELECT * FROM works WHERE owner_id=? AND person_id=? ORDER BY updated_at DESC", (g.uid, pid)))
        works = works_with_images(works, owner_img)
        comments = work_comments([w["id"] for w in works])
        for w in works:
            w["comments"] = comments.get(w["id"], [])
        timeline = db.rows(conn().execute(
            """SELECT e.id, e.progress, e.note, e.work_id, e.image_id, w.title AS work_title,
                      l.date, l.id AS lesson_id, c.name AS class_name
               FROM lesson_entries e JOIN lessons l ON l.id=e.lesson_id JOIN works w ON w.id=e.work_id
               JOIN classes c ON c.id=l.class_id
               WHERE e.owner_id=? AND e.person_id=? ORDER BY l.date DESC, e.created_at DESC""", (g.uid, pid)))
        for t in timeline:
            t["thumb"] = owner_img(t["image_id"])
        return jsonify({"person": person, "classes": classes, "works": works, "timeline": timeline,
                        "share": _active_share("student", pid)})

    @app.patch("/api/people/<pid>")
    @login_required
    def person_update(pid):
        owned("people", pid)
        d = body()
        if "name" in d and not text(d, "name"):
            raise ApiError("请填写名字")
        update("people", pid, d, PERSON_FIELDS)
        if "class_ids" in d:
            conn().execute("DELETE FROM class_members WHERE person_id=?", (pid,))
            for class_id in d["class_ids"] or []:
                owned("classes", class_id)
                conn().execute("INSERT OR IGNORE INTO class_members VALUES (?,?)", (class_id, pid))
            conn().commit()
        return jsonify({"person": owned("people", pid)})

    @app.delete("/api/people/<pid>")
    @login_required
    def person_delete(pid):
        owned("people", pid)
        for w in db.rows(conn().execute("SELECT id FROM works WHERE person_id=? AND owner_id=?", (pid, g.uid))):
            _delete_work(w["id"])
        c = conn()
        c.execute("DELETE FROM class_members WHERE person_id=?", (pid,))
        c.execute("UPDATE share_links SET revoked_at=? WHERE kind='student' AND target_id=?", (db.now(), pid))
        c.execute("DELETE FROM people WHERE id=?", (pid,))
        c.commit()
        return jsonify({"ok": True})

    # ---- classes -------------------------------------------------------------
    @app.get("/api/classes")
    @login_required
    def classes_list():
        classes = db.rows(conn().execute(
            """SELECT c.*, (SELECT COUNT(*) FROM class_members m WHERE m.class_id=c.id) AS members,
                      (SELECT COUNT(*) FROM lessons l WHERE l.class_id=c.id) AS lessons,
                      (SELECT MAX(date) FROM lessons l WHERE l.class_id=c.id) AS last_lesson
               FROM classes c WHERE c.owner_id=? ORDER BY c.created_at""", (g.uid,)))
        return jsonify({"classes": classes})

    @app.post("/api/classes")
    @login_required
    def classes_create():
        d = body()
        if not text(d, "name"):
            raise ApiError("请填写班级名")
        cid = db.new_id()
        conn().execute("INSERT INTO classes (id, owner_id, name, schedule, created_at) VALUES (?,?,?,?,?)",
                       (cid, g.uid, text(d, "name", 80), text(d, "schedule", 120), db.now()))
        conn().commit()
        return jsonify({"class": owned("classes", cid)})

    def _members(cid: str) -> list[dict]:
        return db.rows(conn().execute(
            """SELECT p.* FROM people p JOIN class_members m ON m.person_id=p.id
               WHERE m.class_id=? ORDER BY p.name""", (cid,)))

    @app.get("/api/classes/<cid>")
    @login_required
    def class_detail(cid):
        cls = owned("classes", cid)
        lessons = db.rows(conn().execute(
            """SELECT l.*, (SELECT COUNT(*) FROM lesson_entries e WHERE e.lesson_id=l.id) AS entries,
                      p.title AS plan_title
               FROM lessons l LEFT JOIN lesson_plans p ON p.id=l.plan_id
               WHERE l.class_id=? ORDER BY l.date DESC""", (cid,)))
        for lesson in lessons:
            lesson["thumbs"] = [owner_img(r["image_id"]) for r in conn().execute(
                "SELECT image_id FROM lesson_entries WHERE lesson_id=? ORDER BY created_at LIMIT 6", (lesson["id"],))]
        salons = db.rows(conn().execute(
            "SELECT id, title, status, created_at FROM salons WHERE class_id=? ORDER BY created_at DESC", (cid,)))
        return jsonify({"class": cls, "members": _members(cid), "lessons": lessons, "salons": salons})

    @app.patch("/api/classes/<cid>")
    @login_required
    def class_update(cid):
        owned("classes", cid)
        d = body()
        update("classes", cid, d, {"name": 80, "schedule": 120})
        if "member_ids" in d:
            conn().execute("DELETE FROM class_members WHERE class_id=?", (cid,))
            for pid in d["member_ids"] or []:
                owned("people", pid)
                conn().execute("INSERT OR IGNORE INTO class_members VALUES (?,?)", (cid, pid))
            conn().commit()
        return jsonify({"class": owned("classes", cid)})

    @app.delete("/api/classes/<cid>")
    @login_required
    def class_delete(cid):
        owned("classes", cid)
        if conn().execute("SELECT COUNT(*) FROM lessons WHERE class_id=?", (cid,)).fetchone()[0]:
            raise ApiError("这个班级已经有课堂记录，不能删除")
        conn().execute("DELETE FROM class_members WHERE class_id=?", (cid,))
        conn().execute("DELETE FROM classes WHERE id=?", (cid,))
        conn().commit()
        return jsonify({"ok": True})

    # ---- after-class capture ---------------------------------------------------
    @app.post("/api/lessons")
    @login_required
    def lesson_open():
        """Today's (or the given day's) lesson for a class, made on first use."""
        d = body()
        owned("classes", text(d, "class_id"))
        day = text(d, "date", 10) or date.today().isoformat()
        existing = db.row(conn().execute(
            "SELECT id FROM lessons WHERE owner_id=? AND class_id=? AND date=?", (g.uid, d["class_id"], day)))
        if existing:
            return jsonify({"lesson": owned("lessons", existing["id"])})
        lid = db.new_id()
        conn().execute("INSERT INTO lessons (id, owner_id, class_id, date, created_at) VALUES (?,?,?,?,?)",
                       (lid, g.uid, d["class_id"], day, db.now()))
        conn().commit()
        return jsonify({"lesson": owned("lessons", lid)})

    @app.get("/api/lessons/<lid>")
    @login_required
    def lesson_detail(lid):
        lesson = owned("lessons", lid)
        cls = owned("classes", lesson["class_id"])
        members = _members(cls["id"])
        entries = db.rows(conn().execute(
            """SELECT e.*, w.title AS work_title FROM lesson_entries e JOIN works w ON w.id=e.work_id
               WHERE e.lesson_id=? ORDER BY e.created_at""", (lid,)))
        for e in entries:
            e["thumb"] = owner_img(e["image_id"])
        for m in members:
            open_works = db.rows(conn().execute(
                """SELECT w.id, w.title, w.updated_at,
                          (SELECT i.id FROM work_images i WHERE i.work_id=w.id ORDER BY i.taken_at DESC LIMIT 1) AS last_image,
                          (SELECT COUNT(*) FROM work_images i WHERE i.work_id=w.id) AS stages
                   FROM works w WHERE w.person_id=? AND w.status='in_progress' ORDER BY w.updated_at DESC""",
                (m["id"],)))
            for w in open_works:
                w["thumb"] = owner_img(w["last_image"]) if w["last_image"] else None
            m["open_works"] = open_works
        plan = db.row(conn().execute("SELECT * FROM lesson_plans WHERE id=?", (lesson["plan_id"],))) \
            if lesson["plan_id"] else None
        return jsonify({"lesson": lesson, "class": cls, "members": members, "entries": entries, "plan": plan})

    @app.patch("/api/lessons/<lid>")
    @login_required
    def lesson_update(lid):
        owned("lessons", lid)
        d = body()
        if d.get("plan_id"):
            owned("lesson_plans", d["plan_id"])
        update("lessons", lid, d, {"notes": 2000, "plan_id": 40})
        return jsonify({"lesson": owned("lessons", lid)})

    @app.post("/api/lessons/<lid>/entries")
    @login_required
    def lesson_entry(lid):
        """One student's photo from this lesson, filed onto a progress line:
        ``new`` starts a work, ``continue`` adds a stage to an unfinished one,
        ``done`` adds the final stage and marks the work finished."""
        lesson = owned("lessons", lid)
        form = request.form
        person = owned("people", form.get("person_id", ""))
        progress = form.get("progress", "continue")
        if progress not in PROGRESS:
            raise ApiError("进度不对")
        photo = request.files.get("photo")
        if not photo:
            raise ApiError("请先拍一张照片")
        note = (form.get("note") or "").strip()[:1000]
        c = conn()
        work = None
        if progress != "new":
            if form.get("work_id"):
                work = owned("works", form["work_id"])
                if work["person_id"] != person["id"]:
                    raise ApiError("这件作品不是这位学生的")
            else:
                work = db.row(c.execute(
                    """SELECT * FROM works WHERE person_id=? AND status='in_progress'
                       ORDER BY updated_at DESC LIMIT 1""", (person["id"],)))
        now = db.now()
        if work is None:
            wid = db.new_id()
            title = (form.get("title") or "").strip()[:120] or f"作品 {lesson['date']}"
            c.execute("""INSERT INTO works (id, owner_id, person_id, title, medium, year, status, created_at, updated_at)
                         VALUES (?,?,?,?,?,?,'in_progress',?,?)""",
                      (wid, g.uid, person["id"], title, (form.get("medium") or "")[:60], lesson["date"][:4], now, now))
            work = {"id": wid}
        image_id = db.new_id()
        stored = store.put(image_id, photo.read())
        sort = c.execute("SELECT COUNT(*) FROM work_images WHERE work_id=?", (work["id"],)).fetchone()[0]
        c.execute("""INSERT INTO work_images (id, owner_id, work_id, storage_key, thumb_key, width, height, taken_at,
                                              stage_note, lesson_id, sort, created_at)
                     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
                  (image_id, g.uid, work["id"], stored.key, stored.thumb_key, stored.width, stored.height,
                   f"{lesson['date']}T{now[11:]}", note, lid, sort, now))
        entry_id = db.new_id()
        c.execute("""INSERT INTO lesson_entries (id, owner_id, lesson_id, person_id, work_id, image_id, progress, note, created_at)
                     VALUES (?,?,?,?,?,?,?,?,?)""",
                  (entry_id, g.uid, lid, person["id"], work["id"], image_id, progress, note, now))
        c.execute("UPDATE works SET status=?, updated_at=? WHERE id=?",
                  ("done" if progress == "done" else "in_progress", now, work["id"]))
        c.commit()
        return jsonify({"entry": {"id": entry_id, "work_id": work["id"], "image_id": image_id,
                                  "thumb": owner_img(image_id), "progress": progress, "note": note,
                                  "person_id": person["id"]}})

    @app.delete("/api/entries/<eid>")
    @login_required
    def entry_delete(eid):
        entry = owned("lesson_entries", eid)
        _delete_image(entry["image_id"])
        return jsonify({"ok": True})

    # ---- works & images ------------------------------------------------------------
    WORK_FIELDS = {"title": 120, "medium": 60, "size": 60, "year": 10, "tags": 200, "description": 2000,
                   "status": 20, "collection_id": 40}

    @app.post("/api/works")
    @login_required
    def work_create():
        d = body()
        if d.get("collection_id"):
            owned("collections", d["collection_id"])
        if d.get("person_id"):
            owned("people", d["person_id"])
        wid, now = db.new_id(), db.now()
        conn().execute(
            """INSERT INTO works (id, owner_id, collection_id, person_id, title, medium, size, year, tags, description,
                                  status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (wid, g.uid, d.get("collection_id") or None, d.get("person_id") or None, text(d, "title", 120) or "未命名作品",
             text(d, "medium", 60), text(d, "size", 60), text(d, "year", 10), text(d, "tags", 200),
             text(d, "description", 2000), "done" if d.get("status") == "done" else "in_progress", now, now))
        conn().commit()
        return jsonify({"work": owned("works", wid)})

    @app.get("/api/works/<wid>")
    @login_required
    def work_detail(wid):
        work = works_with_images([owned("works", wid)], owner_img)[0]
        ids = [i["id"] for i in work["images"]]
        notes: dict[str, list] = {}
        if ids:
            marks = ",".join("?" * len(ids))
            for a in db.rows(conn().execute(
                    f"SELECT * FROM annotations WHERE image_id IN ({marks}) ORDER BY created_at", ids)):
                notes.setdefault(a["image_id"], []).append(a)
        for i in work["images"]:
            i["annotations"] = notes.get(i["id"], [])
        work["comments"] = work_comments([wid]).get(wid, [])
        person = db.row(conn().execute("SELECT id, name FROM people WHERE id=?", (work["person_id"],))) \
            if work["person_id"] else None
        coll = db.row(conn().execute("SELECT id, title FROM collections WHERE id=?", (work["collection_id"],))) \
            if work["collection_id"] else None
        return jsonify({"work": work, "person": person, "collection": coll})

    @app.patch("/api/works/<wid>")
    @login_required
    def work_update(wid):
        owned("works", wid)
        d = body()
        if "status" in d and d["status"] not in ("in_progress", "done"):
            raise ApiError("状态不对")
        if d.get("collection_id"):
            owned("collections", d["collection_id"])
        if "collection_id" in d and not d["collection_id"]:
            d["collection_id"] = None
        update("works", wid, d, WORK_FIELDS)
        conn().execute("UPDATE works SET updated_at=? WHERE id=?", (db.now(), wid))
        conn().commit()
        return jsonify({"work": owned("works", wid)})

    def _delete_image(image_id: str) -> None:
        c = conn()
        img = db.row(c.execute("SELECT * FROM work_images WHERE id=? AND owner_id=?", (image_id, g.uid)))
        if not img:
            raise ApiError("找不到", 404)
        store.delete(img["storage_key"], img["thumb_key"])
        c.execute("DELETE FROM annotations WHERE image_id=?", (image_id,))
        c.execute("DELETE FROM lesson_entries WHERE image_id=?", (image_id,))
        c.execute("DELETE FROM work_images WHERE id=?", (image_id,))
        # A student's work made by one photo goes away with that photo.
        left = c.execute("SELECT COUNT(*) FROM work_images WHERE work_id=?", (img["work_id"],)).fetchone()[0]
        work = db.row(c.execute("SELECT * FROM works WHERE id=?", (img["work_id"],)))
        if not left and work and work["person_id"] and not work["collection_id"]:
            c.execute("DELETE FROM comments WHERE work_id=?", (work["id"],))
            c.execute("DELETE FROM salon_entries WHERE work_id=?", (work["id"],))
            c.execute("DELETE FROM works WHERE id=?", (work["id"],))
        c.commit()

    def _delete_work(wid: str) -> None:
        c = conn()
        for img in db.rows(c.execute("SELECT * FROM work_images WHERE work_id=?", (wid,))):
            store.delete(img["storage_key"], img["thumb_key"])
            c.execute("DELETE FROM annotations WHERE image_id=?", (img["id"],))
        c.execute("DELETE FROM lesson_entries WHERE work_id=?", (wid,))
        c.execute("DELETE FROM work_images WHERE work_id=?", (wid,))
        c.execute("DELETE FROM comments WHERE work_id=?", (wid,))
        c.execute("DELETE FROM salon_entries WHERE work_id=?", (wid,))
        c.execute("DELETE FROM works WHERE id=?", (wid,))
        c.commit()

    @app.delete("/api/works/<wid>")
    @login_required
    def work_delete(wid):
        owned("works", wid)
        _delete_work(wid)
        return jsonify({"ok": True})

    @app.post("/api/works/<wid>/images")
    @login_required
    def work_add_image(wid):
        owned("works", wid)
        photo = request.files.get("photo")
        if not photo:
            raise ApiError("请选择图片")
        image_id, now = db.new_id(), db.now()
        stored = store.put(image_id, photo.read())
        sort = conn().execute("SELECT COUNT(*) FROM work_images WHERE work_id=?", (wid,)).fetchone()[0]
        conn().execute(
            """INSERT INTO work_images (id, owner_id, work_id, storage_key, thumb_key, width, height, taken_at,
                                        stage_note, sort, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
            (image_id, g.uid, wid, stored.key, stored.thumb_key, stored.width, stored.height,
             request.form.get("taken_at") or now, (request.form.get("stage_note") or "")[:1000], sort, now))
        conn().execute("UPDATE works SET updated_at=? WHERE id=?", (now, wid))
        conn().commit()
        return jsonify({"image_id": image_id})

    @app.patch("/api/images/<iid>")
    @login_required
    def image_update(iid):
        owned("work_images", iid)
        d = body()
        update("work_images", iid, d, {"stage_note": 1000})
        if "stage_note" in d:
            conn().execute("UPDATE lesson_entries SET note=? WHERE image_id=?", (text(d, "stage_note", 1000), iid))
            conn().commit()
        return jsonify({"ok": True})

    @app.delete("/api/images/<iid>")
    @login_required
    def image_delete(iid):
        _delete_image(iid)
        return jsonify({"ok": True})

    @app.post("/api/images/<iid>/annotations")
    @login_required
    def annotation_create(iid):
        owned("work_images", iid)
        d = body()
        if not text(d, "text"):
            raise ApiError("请写批注内容")
        x, y = float(d.get("x", 0)), float(d.get("y", 0))
        if not (0 <= x <= 1 and 0 <= y <= 1):
            raise ApiError("位置不对")
        aid = db.new_id()
        author = db.row(conn().execute("SELECT name FROM users WHERE id=?", (g.uid,)))["name"]
        conn().execute("INSERT INTO annotations VALUES (?,?,?,?,?,?,?)",
                       (aid, iid, x, y, text(d, "text", 500), author, db.now()))
        conn().commit()
        return jsonify({"annotation": db.row(conn().execute("SELECT * FROM annotations WHERE id=?", (aid,)))})

    @app.delete("/api/annotations/<aid>")
    @login_required
    def annotation_delete(aid):
        a = db.row(conn().execute(
            """SELECT a.id FROM annotations a JOIN work_images i ON i.id=a.image_id
               WHERE a.id=? AND i.owner_id=?""", (aid, g.uid)))
        if not a:
            raise ApiError("找不到", 404)
        conn().execute("DELETE FROM annotations WHERE id=?", (aid,))
        conn().commit()
        return jsonify({"ok": True})

    @app.post("/api/works/<wid>/comments")
    @login_required
    def comment_create(wid):
        owned("works", wid)
        d = body()
        if not text(d, "text"):
            raise ApiError("请写评论内容")
        author = db.row(conn().execute("SELECT name FROM users WHERE id=?", (g.uid,)))["name"]
        cid = db.new_id()
        conn().execute("INSERT INTO comments VALUES (?,?,?,?,?,?,?)",
                       (cid, g.uid, wid, author, "teacher", text(d, "text", 2000), db.now()))
        conn().commit()
        return jsonify({"comment": owned("comments", cid)})

    @app.delete("/api/comments/<cid>")
    @login_required
    def comment_delete(cid):
        owned("comments", cid)
        conn().execute("DELETE FROM comments WHERE id=?", (cid,))
        conn().commit()
        return jsonify({"ok": True})

    def _send_image(img: dict, size: str):
        key = img["thumb_key"] if size == "thumb" else img["storage_key"]
        path = store.path(key)
        if not os.path.exists(path):
            abort(404)
        resp = send_file(path, mimetype="image/jpeg", max_age=3600)
        resp.headers["Cache-Control"] = "private, max-age=3600"
        return resp

    @app.get("/api/images/<iid>/<size>")
    @login_required
    def image_file(iid, size):
        return _send_image(owned("work_images", iid), size)

    # ---- portfolio collections -----------------------------------------------------
    @app.get("/api/collections")
    @login_required
    def collections_list():
        cols = db.rows(conn().execute(
            """SELECT c.*, (SELECT COUNT(*) FROM works w WHERE w.collection_id=c.id) AS works,
                 (SELECT i.id FROM work_images i JOIN works w ON w.id=i.work_id WHERE w.collection_id=c.id
                   ORDER BY w.updated_at DESC, i.taken_at DESC LIMIT 1) AS cover_image
               FROM collections c WHERE c.owner_id=? ORDER BY c.created_at DESC""", (g.uid,)))
        for c in cols:
            c["cover"] = owner_img(c["cover_image"]) if c["cover_image"] else None
        return jsonify({"collections": cols})

    @app.post("/api/collections")
    @login_required
    def collection_create():
        d = body()
        if not text(d, "title"):
            raise ApiError("请填写作品集名称")
        cid = db.new_id()
        conn().execute("INSERT INTO collections VALUES (?,?,?,?,?)",
                       (cid, g.uid, text(d, "title", 120), text(d, "description", 2000), db.now()))
        conn().commit()
        return jsonify({"collection": owned("collections", cid)})

    @app.get("/api/collections/<cid>")
    @login_required
    def collection_detail(cid):
        col = owned("collections", cid)
        works = db.rows(conn().execute(
            "SELECT * FROM works WHERE collection_id=? ORDER BY year DESC, created_at DESC", (cid,)))
        return jsonify({"collection": col, "works": works_with_images(works, owner_img),
                        "share": _active_share("collection", cid)})

    @app.patch("/api/collections/<cid>")
    @login_required
    def collection_update(cid):
        owned("collections", cid)
        update("collections", cid, body(), {"title": 120, "description": 2000})
        return jsonify({"collection": owned("collections", cid)})

    @app.delete("/api/collections/<cid>")
    @login_required
    def collection_delete(cid):
        owned("collections", cid)
        for w in db.rows(conn().execute("SELECT id, person_id FROM works WHERE collection_id=?", (cid,))):
            if w["person_id"]:
                conn().execute("UPDATE works SET collection_id=NULL WHERE id=?", (w["id"],))
            else:
                _delete_work(w["id"])
        conn().execute("UPDATE share_links SET revoked_at=? WHERE kind='collection' AND target_id=?", (db.now(), cid))
        conn().execute("DELETE FROM collections WHERE id=?", (cid,))
        conn().commit()
        return jsonify({"ok": True})

    # ---- share links -----------------------------------------------------------
    def _active_share(kind: str, target_id: str):
        return db.row(conn().execute(
            """SELECT token, created_at FROM share_links WHERE owner_id=? AND kind=? AND target_id=?
               AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1""", (g.uid, kind, target_id)))

    @app.post("/api/shares")
    @login_required
    def share_create():
        d = body()
        kind, target = text(d, "kind"), text(d, "target_id")
        table = {"student": "people", "collection": "collections", "salon": "salons"}.get(kind)
        if not table:
            raise ApiError("不能分享这个")
        owned(table, target)
        existing = _active_share(kind, target)
        if existing:
            return jsonify({"share": existing})
        token = secrets.token_urlsafe(16)
        conn().execute("INSERT INTO share_links VALUES (?,?,?,?,?,NULL)", (token, g.uid, kind, target, db.now()))
        conn().commit()
        return jsonify({"share": _active_share(kind, target)})

    @app.delete("/api/shares/<token>")
    @login_required
    def share_revoke(token):
        conn().execute("UPDATE share_links SET revoked_at=? WHERE token=? AND owner_id=?", (db.now(), token, g.uid))
        conn().commit()
        return jsonify({"ok": True})

    # ---- public pages (parents, visitors, salon voters) ------------------------------
    def _link(token: str) -> dict:
        link = db.row(conn().execute("SELECT * FROM share_links WHERE token=? AND revoked_at IS NULL", (token,)))
        if not link:
            raise ApiError("这个链接已失效", 404)
        return link

    def _shared_work_ids(link: dict) -> set[str]:
        c = conn()
        if link["kind"] == "student":
            q = "SELECT id FROM works WHERE person_id=? AND owner_id=?"
        elif link["kind"] == "collection":
            q = "SELECT id FROM works WHERE collection_id=? AND owner_id=?"
        else:
            q = """SELECT e.work_id AS id FROM salon_entries e JOIN salons s ON s.id=e.salon_id
                   WHERE s.id=? AND s.owner_id=?"""
        return {r[0] for r in c.execute(q, (link["target_id"], link["owner_id"]))}

    @app.get("/api/s/<token>")
    def shared(token):
        link = _link(token)
        c = conn()
        url = lambda iid, size: f"/api/s/{token}/images/{iid}/{size}"  # noqa: E731
        teacher = db.row(c.execute("SELECT name FROM users WHERE id=?", (link["owner_id"],)))
        out = {"kind": link["kind"], "teacher": teacher["name"] if teacher else ""}
        if link["kind"] == "student":
            person = db.row(c.execute("SELECT * FROM people WHERE id=?", (link["target_id"],)))
            works = db.rows(c.execute("SELECT * FROM works WHERE person_id=? ORDER BY updated_at DESC",
                                      (link["target_id"],)))
            works = works_with_images(works, url)
            comments = work_comments([w["id"] for w in works])
            for w in works:
                w["comments"] = comments.get(w["id"], [])
            out["student"] = {"name": public_name(person), "started_on": person["started_on"],
                              "goals": person["goals"]}
            out["works"] = works
        elif link["kind"] == "collection":
            col = db.row(c.execute("SELECT title, description FROM collections WHERE id=?", (link["target_id"],)))
            works = db.rows(c.execute("SELECT * FROM works WHERE collection_id=? ORDER BY year DESC, created_at DESC",
                                      (link["target_id"],)))
            out["collection"] = col
            out["works"] = works_with_images(works, url)
        else:
            out.update(_salon_payload(link["target_id"], url, public=True))
        return jsonify(out)

    @app.get("/api/s/<token>/images/<iid>/<size>")
    def shared_image(token, iid, size):
        link = _link(token)
        img = db.row(conn().execute("SELECT * FROM work_images WHERE id=?", (iid,)))
        if not img or img["work_id"] not in _shared_work_ids(link):
            abort(404)
        return _send_image(img, size)

    @app.post("/api/s/<token>/comments")
    def shared_comment(token):
        """A parent writes back on their child's work (shown to the teacher)."""
        link = _link(token)
        if link["kind"] != "student":
            raise ApiError("这里不能留言")
        d = body()
        if d.get("work_id") not in _shared_work_ids(link):
            raise ApiError("找不到", 404)
        if not text(d, "text"):
            raise ApiError("请写留言内容")
        cid = db.new_id()
        conn().execute("INSERT INTO comments VALUES (?,?,?,?,?,?,?)",
                       (cid, link["owner_id"], d["work_id"], text(d, "name", 40) or "家长", "parent",
                        text(d, "text", 1000), db.now()))
        conn().commit()
        return jsonify({"comment": db.row(conn().execute("SELECT * FROM comments WHERE id=?", (cid,)))})

    @app.post("/api/s/<token>/votes")
    def shared_vote(token):
        link = _link(token)
        if link["kind"] != "salon":
            raise ApiError("这里不能评分")
        salon = db.row(conn().execute("SELECT * FROM salons WHERE id=?", (link["target_id"],)))
        if salon["status"] != "open":
            raise ApiError("这次沙龙已经结束")
        vote = _save_vote(salon, body(), is_teacher=False)
        return jsonify({"vote": vote, "pending": not vote["approved"]})

    # ---- salons ---------------------------------------------------------------
    def _save_vote(salon: dict, d: dict, *, is_teacher: bool) -> dict:
        entry = db.row(conn().execute("SELECT * FROM salon_entries WHERE id=? AND salon_id=?",
                                      (d.get("entry_id"), salon["id"])))
        if not entry:
            raise ApiError("找不到", 404)
        voter = text(d, "voter", 40)
        if not voter:
            raise ApiError("请写你的昵称")
        criteria = json.loads(salon["criteria"])
        scores = {}
        for crit in criteria:
            try:
                value = int((d.get("scores") or {}).get(crit, 0))
            except (TypeError, ValueError):
                value = 0
            if not 1 <= value <= 5:
                raise ApiError("每一项请打 1–5 分")
            scores[crit] = value
        approved = 1 if is_teacher or not salon["moderate"] else 0
        c = conn()
        # One vote per voter per entry: a second vote replaces the first.
        c.execute("DELETE FROM salon_votes WHERE salon_id=? AND entry_id=? AND voter=? AND is_teacher=?",
                  (salon["id"], entry["id"], voter, int(is_teacher)))
        vid = db.new_id()
        c.execute("INSERT INTO salon_votes VALUES (?,?,?,?,?,?,?,?,?)",
                  (vid, salon["id"], entry["id"], voter, int(is_teacher), json.dumps(scores, ensure_ascii=False),
                   text(d, "comment", 500), approved, db.now()))
        c.commit()
        return db.row(c.execute("SELECT * FROM salon_votes WHERE id=?", (vid,)))

    def _salon_payload(salon_id: str, url, *, public: bool) -> dict:
        c = conn()
        salon = db.row(c.execute("SELECT * FROM salons WHERE id=?", (salon_id,)))
        criteria = json.loads(salon["criteria"])
        entries = db.rows(c.execute(
            """SELECT e.id, e.work_id, w.title, w.medium, p.name, p.nickname, w.person_id
               FROM salon_entries e JOIN works w ON w.id=e.work_id LEFT JOIN people p ON p.id=w.person_id
               WHERE e.salon_id=? ORDER BY e.sort""", (salon_id,)))
        works = {w["id"]: w for w in works_with_images(
            [{"id": e["work_id"]} for e in entries], url)}
        votes = db.rows(c.execute("SELECT * FROM salon_votes WHERE salon_id=? ORDER BY created_at", (salon_id,)))
        for v in votes:
            v["scores"] = json.loads(v["scores"])
        for e in entries:
            e["artist"] = public_name(e) if e["person_id"] else ""
            if public:
                e.pop("name", None)
            e["images"] = works[e["work_id"]]["images"]
            e["cover"] = works[e["work_id"]]["cover"]
            counted = [v for v in votes if v["entry_id"] == e["id"] and v["approved"]]
            e["votes"] = len(counted)
            e["averages"] = {k: round(sum(v["scores"].get(k, 0) for v in counted) / len(counted), 2)
                             for k in criteria} if counted else {}
            e["total"] = round(sum(e["averages"].values()) / len(criteria), 2) if counted else None
            e["comments"] = [{"voter": v["voter"], "comment": v["comment"], "is_teacher": v["is_teacher"]}
                             for v in counted if v["comment"]]
        ranked = sorted([e for e in entries if e["total"] is not None], key=lambda e: -e["total"])
        out = {"salon": {k: salon[k] for k in ("id", "title", "status", "summary", "moderate", "created_at")},
               "criteria": criteria, "entries": entries,
               "top": [e["id"] for e in ranked[:3]]}
        if not public:
            out["votes"] = votes
        return out

    @app.get("/api/salons")
    @login_required
    def salons_list():
        return jsonify({"salons": db.rows(conn().execute(
            """SELECT s.id, s.title, s.status, s.created_at, c.name AS class_name,
                      (SELECT COUNT(*) FROM salon_entries e WHERE e.salon_id=s.id) AS entries,
                      (SELECT COUNT(*) FROM salon_votes v WHERE v.salon_id=s.id) AS votes
               FROM salons s LEFT JOIN classes c ON c.id=s.class_id WHERE s.owner_id=?
               ORDER BY s.created_at DESC""", (g.uid,)))})

    @app.get("/api/salon-candidates")
    @login_required
    def salon_candidates():
        """Works the teacher can put into a salon (a class's students, or all)."""
        class_id = request.args.get("class_id")
        if class_id:
            owned("classes", class_id)
            works = db.rows(conn().execute(
                """SELECT w.*, p.name AS person_name FROM works w JOIN people p ON p.id=w.person_id
                   JOIN class_members m ON m.person_id=p.id WHERE m.class_id=? ORDER BY w.updated_at DESC""",
                (class_id,)))
        else:
            works = db.rows(conn().execute(
                """SELECT w.*, p.name AS person_name FROM works w LEFT JOIN people p ON p.id=w.person_id
                   WHERE w.owner_id=? ORDER BY w.updated_at DESC""", (g.uid,)))
        return jsonify({"works": works_with_images(works, owner_img)})

    @app.post("/api/salons")
    @login_required
    def salon_create():
        d = body()
        if not text(d, "title"):
            raise ApiError("请填写沙龙标题")
        criteria = [str(c).strip()[:20] for c in d.get("criteria") or [] if str(c).strip()][:6]
        if not criteria:
            raise ApiError("至少一个评审维度")
        work_ids = d.get("work_ids") or []
        if len(work_ids) < 2:
            raise ApiError("至少选两件作品")
        if d.get("class_id"):
            owned("classes", d["class_id"])
        for wid in work_ids:
            owned("works", wid)
        sid = db.new_id()
        conn().execute("INSERT INTO salons (id, owner_id, class_id, title, criteria, moderate, created_at) VALUES (?,?,?,?,?,?,?)",
                       (sid, g.uid, d.get("class_id") or None, text(d, "title", 120),
                        json.dumps(criteria, ensure_ascii=False), 0 if d.get("moderate") is False else 1, db.now()))
        for n, wid in enumerate(work_ids):
            conn().execute("INSERT INTO salon_entries VALUES (?,?,?,?)", (db.new_id(), sid, wid, n))
        conn().commit()
        return jsonify({"salon": owned("salons", sid)})

    @app.get("/api/salons/<sid>")
    @login_required
    def salon_detail(sid):
        owned("salons", sid)
        out = _salon_payload(sid, owner_img, public=False)
        out["share"] = _active_share("salon", sid)
        return jsonify(out)

    @app.patch("/api/salons/<sid>")
    @login_required
    def salon_update(sid):
        owned("salons", sid)
        d = body()
        if "status" in d and d["status"] not in ("open", "closed"):
            raise ApiError("状态不对")
        if "moderate" in d:
            d["moderate"] = 1 if d["moderate"] else 0
        update("salons", sid, d, {"title": 120, "status": 10, "summary": 4000, "moderate": 0})
        return jsonify({"salon": owned("salons", sid)})

    @app.delete("/api/salons/<sid>")
    @login_required
    def salon_delete(sid):
        owned("salons", sid)
        for table in ("salon_votes", "salon_entries"):
            conn().execute(f"DELETE FROM {table} WHERE salon_id=?", (sid,))
        conn().execute("UPDATE share_links SET revoked_at=? WHERE kind='salon' AND target_id=?", (db.now(), sid))
        conn().execute("DELETE FROM salons WHERE id=?", (sid,))
        conn().commit()
        return jsonify({"ok": True})

    @app.post("/api/salons/<sid>/votes")
    @login_required
    def salon_teacher_vote(sid):
        salon = owned("salons", sid)
        d = body()
        d["voter"] = db.row(conn().execute("SELECT name FROM users WHERE id=?", (g.uid,)))["name"]
        return jsonify({"vote": _save_vote(salon, d, is_teacher=True)})

    @app.patch("/api/votes/<vid>")
    @login_required
    def vote_moderate(vid):
        v = db.row(conn().execute(
            "SELECT v.id FROM salon_votes v JOIN salons s ON s.id=v.salon_id WHERE v.id=? AND s.owner_id=?",
            (vid, g.uid)))
        if not v:
            raise ApiError("找不到", 404)
        conn().execute("UPDATE salon_votes SET approved=? WHERE id=?", (1 if body().get("approved") else 0, vid))
        conn().commit()
        return jsonify({"ok": True})

    @app.delete("/api/votes/<vid>")
    @login_required
    def vote_delete(vid):
        v = db.row(conn().execute(
            "SELECT v.id FROM salon_votes v JOIN salons s ON s.id=v.salon_id WHERE v.id=? AND s.owner_id=?",
            (vid, g.uid)))
        if not v:
            raise ApiError("找不到", 404)
        conn().execute("DELETE FROM salon_votes WHERE id=?", (vid,))
        conn().commit()
        return jsonify({"ok": True})

    # ---- inspiration lab -----------------------------------------------------------
    @app.get("/api/lab/search")
    @login_required
    def lab_search():
        try:
            return jsonify(museum.search(request.args.get("q", ""), int(request.args.get("page", 0) or 0)))
        except Exception:  # noqa: BLE001 — the museum API is outside our control
            raise ApiError("素材库暂时连不上，请稍后再试", 502)

    @app.get("/api/themes")
    @login_required
    def themes_list():
        themes = db.rows(conn().execute(
            """SELECT t.*, (SELECT COUNT(*) FROM theme_items i WHERE i.theme_id=t.id) AS items,
                      (SELECT COUNT(*) FROM lesson_plans p WHERE p.theme_id=t.id) AS plans
               FROM themes t WHERE t.owner_id=? ORDER BY t.created_at DESC""", (g.uid,)))
        for t in themes:
            t["previews"] = [r[0] for r in conn().execute(
                "SELECT image_url FROM theme_items WHERE theme_id=? ORDER BY sort LIMIT 4", (t["id"],))]
        return jsonify({"themes": themes})

    @app.post("/api/themes")
    @login_required
    def theme_create():
        d = body()
        if not text(d, "title"):
            raise ApiError("请填写主题名称")
        tid = db.new_id()
        conn().execute("INSERT INTO themes VALUES (?,?,?,?,?)",
                       (tid, g.uid, text(d, "title", 120), text(d, "notes", 4000), db.now()))
        conn().commit()
        return jsonify({"theme": owned("themes", tid)})

    @app.get("/api/themes/<tid>")
    @login_required
    def theme_detail(tid):
        theme = owned("themes", tid)
        items = db.rows(conn().execute("SELECT * FROM theme_items WHERE theme_id=? ORDER BY sort", (tid,)))
        plans = db.rows(conn().execute("SELECT * FROM lesson_plans WHERE theme_id=? ORDER BY created_at", (tid,)))
        return jsonify({"theme": theme, "items": items, "plans": plans})

    @app.patch("/api/themes/<tid>")
    @login_required
    def theme_update(tid):
        owned("themes", tid)
        update("themes", tid, body(), {"title": 120, "notes": 4000})
        return jsonify({"theme": owned("themes", tid)})

    @app.delete("/api/themes/<tid>")
    @login_required
    def theme_delete(tid):
        owned("themes", tid)
        conn().execute("DELETE FROM theme_items WHERE theme_id=?", (tid,))
        conn().execute("UPDATE lesson_plans SET theme_id=NULL WHERE theme_id=?", (tid,))
        conn().execute("DELETE FROM themes WHERE id=?", (tid,))
        conn().commit()
        return jsonify({"ok": True})

    @app.post("/api/themes/<tid>/items")
    @login_required
    def theme_add_item(tid):
        owned("themes", tid)
        iid = db.new_id()
        sort = conn().execute("SELECT COUNT(*) FROM theme_items WHERE theme_id=?", (tid,)).fetchone()[0]
        photo = request.files.get("photo")
        if photo:  # the teacher's own reference picture
            stored = store.put("ref_" + iid, photo.read())
            image_url, source = f"/api/refs/{iid}", "upload"
            d = request.form
            title, license_ = (d.get("title") or "参考图")[:120], "老师自己上传"
            values = (iid, tid, source, stored.key, title, "", "", image_url, "", "", license_, "", sort)
        else:
            d = body()
            if d.get("source") != "met" or not str(d.get("image_url", "")).startswith("https://images.metmuseum.org/"):
                raise ApiError("只能收藏开放授权的素材")
            values = (iid, tid, "met", text(d, "source_id", 40), text(d, "title", 300), text(d, "artist", 200),
                      text(d, "date", 60), text(d, "image_url", 500), text(d, "link", 500), text(d, "credit", 300),
                      text(d, "license", 100), "", sort)
        conn().execute("INSERT INTO theme_items VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", values)
        conn().commit()
        return jsonify({"item": db.row(conn().execute("SELECT * FROM theme_items WHERE id=?", (iid,)))})

    def _owned_item(iid: str) -> dict:
        item = db.row(conn().execute(
            "SELECT i.* FROM theme_items i JOIN themes t ON t.id=i.theme_id WHERE i.id=? AND t.owner_id=?",
            (iid, g.uid)))
        if not item:
            raise ApiError("找不到", 404)
        return item

    @app.get("/api/refs/<iid>")
    @login_required
    def ref_image(iid):
        item = _owned_item(iid)
        if item["source"] != "upload":
            abort(404)
        return send_file(store.path(item["source_id"]), mimetype="image/jpeg", max_age=3600)

    @app.patch("/api/theme-items/<iid>")
    @login_required
    def theme_item_update(iid):
        _owned_item(iid)
        conn().execute("UPDATE theme_items SET note=? WHERE id=?", (text(body(), "note", 1000), iid))
        conn().commit()
        return jsonify({"ok": True})

    @app.delete("/api/theme-items/<iid>")
    @login_required
    def theme_item_delete(iid):
        item = _owned_item(iid)
        if item["source"] == "upload":
            store.delete(item["source_id"], item["source_id"].replace(".jpg", "_t.jpg"))
        conn().execute("DELETE FROM theme_items WHERE id=?", (iid,))
        conn().commit()
        return jsonify({"ok": True})

    PLAN_FIELDS = {"title": 120, "goals": 2000, "steps": 4000, "materials": 1000}

    @app.get("/api/plans")
    @login_required
    def plans_list():
        return jsonify({"plans": db.rows(conn().execute(
            """SELECT p.*, t.title AS theme_title FROM lesson_plans p LEFT JOIN themes t ON t.id=p.theme_id
               WHERE p.owner_id=? ORDER BY p.created_at DESC""", (g.uid,)))})

    @app.post("/api/plans")
    @login_required
    def plan_create():
        d = body()
        if d.get("theme_id"):
            owned("themes", d["theme_id"])
        pid = db.new_id()
        conn().execute("INSERT INTO lesson_plans VALUES (?,?,?,?,?,?,?,?)",
                       (pid, g.uid, d.get("theme_id") or None, text(d, "title", 120) or "新教案",
                        text(d, "goals", 2000), text(d, "steps", 4000), text(d, "materials", 1000), db.now()))
        conn().commit()
        return jsonify({"plan": owned("lesson_plans", pid)})

    @app.patch("/api/plans/<pid>")
    @login_required
    def plan_update(pid):
        owned("lesson_plans", pid)
        update("lesson_plans", pid, body(), PLAN_FIELDS)
        return jsonify({"plan": owned("lesson_plans", pid)})

    @app.delete("/api/plans/<pid>")
    @login_required
    def plan_delete(pid):
        owned("lesson_plans", pid)
        conn().execute("UPDATE lessons SET plan_id=NULL WHERE plan_id=?", (pid,))
        conn().execute("DELETE FROM lesson_plans WHERE id=?", (pid,))
        conn().commit()
        return jsonify({"ok": True})

    # ---- the React app --------------------------------------------------------
    @app.get("/healthz")
    def healthz():
        return "ok"

    @app.get("/assets/<path:name>")
    def assets(name):
        return send_from_directory(os.path.join(STATIC_APP, "assets"), name, max_age=31536000)

    @app.get("/")
    @app.get("/<path:_path>")
    def spa(_path=""):
        if _path.startswith("api/"):
            abort(404)
        candidate = os.path.join(STATIC_APP, _path)
        if _path and os.path.isfile(candidate) and os.path.commonpath([candidate, STATIC_APP]) == STATIC_APP:
            return send_from_directory(STATIC_APP, _path)
        return _index()

    return app


_PALETTE = ["#e76f51", "#f4a261", "#e9c46a", "#2a9d8f", "#264653", "#8ab17d", "#b56576", "#6d597a", "#457b9d", "#ff7f51"]


def _color(seed: str) -> str:
    return _PALETTE[int(seed[:6], 16) % len(_PALETTE)]
