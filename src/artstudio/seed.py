"""Demo studio: fictional students and generated artwork.

Every picture is drawn here with Pillow — a pencil sketch first, then more
colour each lesson — so the progress lines look like a real term without
using anyone's real photos or names.
"""
from __future__ import annotations

import io
import json
import math
import random
from datetime import date, timedelta

from PIL import Image, ImageDraw, ImageFilter
from werkzeug.security import generate_password_hash

from . import db

DEMO_EMAIL = "demo@artstudio.example"
DEMO_PASSWORD = "artstudio-demo"

STUDENTS = [  # (name, nickname, age, goals)
    ("王小米", "小米", 7, "大胆用色，敢于画大"),
    ("陈乐乐", "乐乐", 8, "线条更稳，学会观察形状"),
    ("赵一一", "一一", 6, "保持兴趣，完整画完一幅画"),
    ("刘豆豆", "豆豆", 9, "学习冷暖色和空间"),
    ("孙可可", "可可", 10, "水彩晕染和留白"),
    ("周天天", "天天", 11, "构图和明暗"),
    ("吴朵朵", "朵朵", 9, "水彩叠色"),
    ("郑安安", "安安", 12, "写生和速写习惯"),
]

PAPER = (247, 242, 230)
PENCIL = (90, 88, 96)


def _jitter_line(d, pts, rnd, width=3, color=PENCIL):
    out = [(x + rnd.uniform(-2, 2), y + rnd.uniform(-2, 2)) for x, y in pts]
    d.line(out, fill=color, width=width, joint="curve")


def _circle(cx, cy, r, n=40):
    return [(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n)) for i in range(n + 1)]


def _scribble_fill(d, poly, color, rnd, density=1.0):
    """Crayon-like fill: the polygon, then strokes over it for texture."""
    d.polygon(poly, fill=color)
    xs, ys = [p[0] for p in poly], [p[1] for p in poly]
    shade = tuple(max(0, c - 22) for c in color)
    for _ in range(int(25 * density)):
        x0, y0 = rnd.uniform(min(xs), max(xs)), rnd.uniform(min(ys), max(ys))
        d.line([(x0, y0), (x0 + rnd.uniform(-30, 30), y0 + rnd.uniform(-8, 8))], fill=shade, width=2)


def _subject_shapes(subject: str, w: int, h: int, rnd):
    """Return a list of (polygon, colour, stage-at-which-it-gets-coloured)."""
    s = []
    if subject == "house":
        s += [([(0, h * .72), (w, h * .72), (w, h), (0, h)], (126, 186, 92), 2),
              ([(w * .3, h * .42), (w * .62, h * .42), (w * .62, h * .78), (w * .3, h * .78)], (232, 120, 84), 2),
              ([(w * .26, h * .44), (w * .46, h * .22), (w * .66, h * .44)], (156, 74, 60), 3),
              ([(w * .42, h * .58), (w * .5, h * .58), (w * .5, h * .78), (w * .42, h * .78)], (110, 80, 60), 3),
              (_circle(w * .82, h * .18, h * .09), (250, 200, 60), 2),
              ([(w * .72, h * .5), (w * .76, h * .5), (w * .76, h * .74), (w * .72, h * .74)], (120, 84, 50), 3),
              (_circle(w * .74, h * .44, h * .1), (70, 150, 80), 3)]
    elif subject == "flower":
        s += [([(w * .48, h * .45), (w * .52, h * .45), (w * .52, h * .92), (w * .48, h * .92)], (80, 150, 70), 2)]
        for i in range(8):
            a = 2 * math.pi * i / 8
            s.append((_circle(w * .5 + math.cos(a) * h * .13, h * .32 + math.sin(a) * h * .13, h * .09),
                      (240, 110, 140) if i % 2 else (245, 160, 90), 2 if i < 4 else 3))
        s.append((_circle(w * .5, h * .32, h * .08), (250, 210, 70), 2))
        s.append(([(w * .3, h * .7), (w * .5, h * .62), (w * .45, h * .74)], (100, 170, 80), 3))
        s.append(([(0, h * .92), (w, h * .92), (w, h), (0, h)], (150, 110, 80), 3))
    elif subject == "sea":
        s += [([(0, 0), (w, 0), (w, h * .55), (0, h * .55)], (150, 200, 235), 3),
              ([(0, h * .55), (w, h * .55), (w, h), (0, h)], (40, 110, 170), 2),
              (_circle(w * .25, h * .25, h * .1), (250, 190, 60), 2),
              ([(w * .45, h * .6), (w * .75, h * .6), (w * .7, h * .7), (w * .5, h * .7)], (200, 80, 60), 2),
              ([(w * .6, h * .3), (w * .6, h * .6), (w * .78, h * .58)], (250, 250, 245), 3)]
        for i in range(5):
            y = h * (.75 + i * .045)
            s.append(([(w * .1 + i * 30, y), (w * .3 + i * 30, y - 8), (w * .32 + i * 30, y + 4)], (230, 240, 250), 3))
    elif subject == "cat":
        s += [(_circle(w * .5, h * .62, h * .25), (240, 160, 70), 2),
              (_circle(w * .5, h * .33, h * .16), (240, 160, 70), 2),
              ([(w * .4, h * .24), (w * .43, h * .1), (w * .48, h * .2)], (220, 130, 60), 3),
              ([(w * .52, h * .2), (w * .57, h * .1), (w * .6, h * .24)], (220, 130, 60), 3),
              (_circle(w * .45, h * .31, h * .025), (40, 60, 40), 3),
              (_circle(w * .55, h * .31, h * .025), (40, 60, 40), 3),
              ([(0, h * .85), (w, h * .85), (w, h), (0, h)], (120, 90, 160), 3)]
    elif subject == "tree":
        s += [([(w * .45, h * .5), (w * .55, h * .5), (w * .58, h * .9), (w * .42, h * .9)], (120, 80, 50), 2),
              (_circle(w * .5, h * .36, h * .22), (220, 120, 40), 2),
              (_circle(w * .36, h * .45, h * .12), (230, 170, 50), 3),
              (_circle(w * .64, h * .44, h * .13), (200, 80, 40), 3),
              ([(0, h * .9), (w, h * .9), (w, h), (0, h)], (170, 140, 90), 3)]
    else:  # still life
        s += [([(0, h * .7), (w, h * .7), (w, h), (0, h)], (180, 140, 100), 3),
              (_circle(w * .35, h * .6, h * .12), (210, 60, 50), 2),
              (_circle(w * .58, h * .6, h * .1), (240, 190, 60), 2),
              ([(w * .62, h * .25), (w * .76, h * .25), (w * .8, h * .7), (w * .58, h * .7)], (80, 140, 170), 2),
              ([(0, 0), (w, 0), (w, h * .7), (0, h * .7)], (220, 215, 230), 4)]
    return s


def draw(subject: str, stage: int, seed: int, size=(1200, 900)) -> bytes:
    """Stage 1: pencil outline. 2: main shapes coloured. 3: the rest.
    4: background wash and finishing lines."""
    rnd = random.Random(seed)
    w, h = size
    img = Image.new("RGB", size, PAPER)
    d = ImageDraw.Draw(img)
    for _ in range(1800):  # paper grain
        x, y = rnd.randrange(w), rnd.randrange(h)
        d.point((x, y), fill=tuple(c - rnd.randint(4, 12) for c in PAPER))
    shapes = _subject_shapes(subject, w, h, rnd)
    if stage >= 4:
        sky = (205, 225, 240) if subject != "still" else (225, 220, 235)
        _scribble_fill(d, [(0, 0), (w, 0), (w, h * .7), (0, h * .7)], sky, rnd, 3)
    # Full-width bands (sky, ground, table) go under everything else.
    ordered = sorted(shapes, key=lambda s: 0 if max(p[0] for p in s[0]) - min(p[0] for p in s[0]) >= w else 1)
    for poly, color, at in ordered:
        if stage >= at:
            _scribble_fill(d, poly, color, rnd, 1.5 if stage >= 4 else 1)
    for poly, _color, _at in shapes:
        _jitter_line(d, poly, rnd, width=4 if stage >= 3 else 3, color=(60, 55, 60) if stage >= 3 else PENCIL)
    if stage >= 4:
        for _ in range(14):
            x, y = rnd.uniform(0, w), rnd.uniform(0, h)
            d.ellipse([x, y, x + 10, y + 10], fill=(255, 255, 255))
    img = img.filter(ImageFilter.SMOOTH)
    # A "phone photo" of the paper: on a desk, slightly rotated, a bit of shadow.
    canvas = Image.new("RGB", (int(w * 1.12), int(h * 1.14)), (120 + rnd.randint(0, 20), 96, 72))
    shadow = Image.new("RGB", size, (70, 55, 40))
    angle = rnd.uniform(-2.5, 2.5)
    mask = Image.new("L", size, 255).rotate(angle, expand=True)
    canvas.paste(shadow.rotate(angle, expand=True), (int(w * .06) + 10, int(h * .07) + 12), mask)
    canvas.paste(img.rotate(angle, expand=True, fillcolor=PAPER), (int(w * .06), int(h * .07)), mask)
    out = io.BytesIO()
    canvas.save(out, "JPEG", quality=88)
    return out.getvalue()


def _weekly(weekday: int, count: int, today: date) -> list[date]:
    last = today - timedelta(days=(today.weekday() - weekday) % 7)
    return [last - timedelta(weeks=i) for i in reversed(range(count))]


def ensure_demo(conn, store) -> str:
    u = db.row(conn.execute("SELECT id FROM users WHERE email=?", (DEMO_EMAIL,)))
    if u:
        return u["id"]
    return build(conn, store)


def build(conn, store) -> str:  # noqa: PLR0915 — a script, read top to bottom
    rnd = random.Random(7)
    today = date.today()
    uid = db.new_id()
    now = db.now()
    conn.execute("INSERT INTO users VALUES (?,?,?,?,?)",
                 (uid, DEMO_EMAIL, "林老师", generate_password_hash(DEMO_PASSWORD), now))

    def add_image(work_id, subject, stage, seed, taken, note, lesson_id=None, sort=0):
        iid = db.new_id()
        stored = store.put(iid, draw(subject, stage, seed))
        conn.execute("INSERT INTO work_images VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                     (iid, uid, work_id, stored.key, stored.thumb_key, stored.width, stored.height,
                      taken, note, lesson_id, sort, now))
        return iid

    colors = ["#e76f51", "#2a9d8f", "#e9c46a", "#457b9d", "#b56576", "#8ab17d", "#6d597a", "#f4a261"]
    people = []
    for n, (name, nick, age, goals) in enumerate(STUDENTS):
        pid = db.new_id()
        started = (today - timedelta(days=30 * (3 + n))).isoformat()
        conn.execute("INSERT INTO people VALUES (?,?,?,?,?,?,?,?,?,?)",
                     (pid, uid, name, nick, age, started, goals, "", colors[n], now))
        people.append(pid)

    class_a, class_b = db.new_id(), db.new_id()
    conn.execute("INSERT INTO classes VALUES (?,?,?,?,?)", (class_a, uid, "周六少儿创意画 A 班", "周六 10:00–11:30", now))
    conn.execute("INSERT INTO classes VALUES (?,?,?,?,?)", (class_b, uid, "周三水彩进阶班", "周三 17:00–18:30", now))
    for pid in people[:5]:
        conn.execute("INSERT INTO class_members VALUES (?,?)", (class_a, pid))
    for pid in people[3:]:
        conn.execute("INSERT INTO class_members VALUES (?,?)", (class_b, pid))

    # Lesson plan attached to the latest Saturday lesson.
    theme_id, plan_id = db.new_id(), db.new_id()
    conn.execute("INSERT INTO themes VALUES (?,?,?,?,?)",
                 (theme_id, uid, "向日葵与秋天的暖色", "看梵高怎么用厚涂和暖色；让孩子先观察花瓣的方向，再大胆上色。", now))
    conn.execute("INSERT INTO theme_items VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                 (db.new_id(), theme_id, "met", "436524", "Sunflowers", "Vincent van Gogh", "1887",
                  "https://images.metmuseum.org/CRDImages/ep/web-large/DP-41223-001.jpg",
                  "https://www.metmuseum.org/art/collection/search/436524",
                  "The Metropolitan Museum of Art, Rogers Fund, 1949", "CC0 (Met Open Access)",
                  "注意花瓣的笔触方向", 0))
    conn.execute("INSERT INTO lesson_plans VALUES (?,?,?,?,?,?,?,?)",
                 (plan_id, uid, theme_id, "暖色向日葵（两节课）",
                  "1. 认识暖色：红、橙、黄\n2. 观察花瓣的方向和大小变化\n3. 用油画棒厚涂表现质感",
                  "第一节：看图讨论 10 分钟 → 铅笔起稿 → 主体上色\n第二节：背景、细节、签名，互相介绍自己的画",
                  "8 开素描纸、油画棒、铅笔、橡皮", now))

    # Each student works through a few pieces; a piece takes 2–4 lessons.
    subjects = ["house", "flower", "sea", "cat", "tree", "still"]
    titles = {"house": "我的家", "flower": "向日葵", "sea": "海边的帆船", "cat": "我的小猫",
              "tree": "秋天的大树", "still": "水果静物"}
    notes_by_stage = {
        1: ["先用铅笔起稿，构图很饱满", "今天把形状都画出来了，线条比上次稳", "起稿时会先画大的形状，很好"],
        2: ["开始上色，主体颜色很大胆", "颜色涂得很均匀，没有出界", "用了对比色，画面一下子亮了"],
        3: ["加了背景和细节，画面更完整", "学会了用深色描边，形状更清楚", "细节很耐心，比上周进步明显"],
        4: ["完成！背景的笔触很有感觉", "完成了，自己给画起了名字", "完成，颜色层次丰富，值得表扬"],
    }
    work_ids_by_person: dict[str, list[str]] = {pid: [] for pid in people}
    for class_id, weekday, count, members in ((class_a, 5, 6, people[:5]), (class_b, 2, 5, people[3:])):
        lessons = []
        for n, day in enumerate(_weekly(weekday, count, today)):
            lid = db.new_id()
            conn.execute("INSERT INTO lessons VALUES (?,?,?,?,?,?,?)",
                         (lid, uid, class_id, day.isoformat(),
                          "全班状态很好，大部分同学完成了上色。" if n % 2 else "",
                          plan_id if class_id == class_a and n >= count - 2 else None, now))
            lessons.append((lid, day))
        for m, pid in enumerate(members):
            n = 0
            k = m + (0 if class_id == class_a else 2)
            while n < len(lessons):
                left = len(lessons) - n
                span = min(rnd.choice([2, 3, 3, 4]), left)
                subject = subjects[(k + n) % len(subjects)]
                if class_id == class_a and n + span >= len(lessons):
                    subject = "flower"  # the plan above: this term ends on sunflowers
                # A piece started in the last lesson is still being drawn.
                finished = left > 1 and (n + span < len(lessons) or rnd.random() < .3)
                wid = db.new_id()
                first_day = lessons[n][1]
                conn.execute("INSERT INTO works VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                             (wid, uid, None, pid, titles[subject], "油画棒" if class_id == class_a else "水彩",
                              "8 开", str(first_day.year), "", "",
                              "done" if finished else "in_progress", now, now))
                work_ids_by_person[pid].append(wid)
                seed = rnd.randrange(10 ** 6)
                for j in range(span):
                    lid, day = lessons[n + j]
                    last = j == span - 1 and finished
                    stage = 4 if last else min(j + 1, 3)
                    progress = "done" if last else ("new" if j == 0 else "continue")
                    note = rnd.choice(notes_by_stage[stage])
                    iid = add_image(wid, subject, stage, seed, f"{day.isoformat()}T10:{20 + m:02d}:00", note, lid, j)
                    conn.execute("INSERT INTO lesson_entries VALUES (?,?,?,?,?,?,?,?,?)",
                                 (db.new_id(), uid, lid, pid, wid, iid, progress, note, now))
                conn.execute("UPDATE works SET updated_at=? WHERE id=?", (lessons[n + span - 1][1].isoformat(), wid))
                n += span

    # The teacher annotated and commented on 小米's last finished piece; a parent wrote back.
    xiaomi_work = db.row(conn.execute(
        "SELECT id FROM works WHERE person_id=? ORDER BY status='done' DESC, updated_at DESC LIMIT 1", (people[0],)))["id"]
    last_image = db.row(conn.execute(
        "SELECT id FROM work_images WHERE work_id=? ORDER BY taken_at DESC LIMIT 1", (xiaomi_work,)))["id"]
    for x, y, text in ((.5, .34, "颜色过渡很自然"), (.2, .8, "下次可以试试在背景加一点纹理")):
        conn.execute("INSERT INTO annotations VALUES (?,?,?,?,?,?,?)", (db.new_id(), last_image, x, y, text, "林老师", now))
    conn.execute("INSERT INTO comments VALUES (?,?,?,?,?,?,?)",
                 (db.new_id(), uid, xiaomi_work, "林老师", "teacher", "小米这幅画的颜色特别大胆，回家可以让她讲讲画里的故事。", now))
    conn.execute("INSERT INTO comments VALUES (?,?,?,?,?,?,?)",
                 (db.new_id(), uid, xiaomi_work, "小米妈妈", "parent", "谢谢老师！她回家说下周要把背景画成晚霞。", now))
    conn.execute("INSERT INTO share_links VALUES (?,?,?,?,?,NULL)",
                 ("demo-xiaomi", uid, "student", people[0], now))

    # The teacher's own portfolio.
    for title, desc, pieces in (
        ("城市写生 2026", "周末在老城区的钢笔淡彩写生。", [("still", "老街口"), ("house", "转角的咖啡馆"), ("tree", "公园里的银杏")]),
        ("静物练习", "课堂示范画和自己的练习。", [("still", "水果与陶罐"), ("flower", "瓶中向日葵")]),
    ):
        cid = db.new_id()
        conn.execute("INSERT INTO collections VALUES (?,?,?,?,?)", (cid, uid, title, desc, now))
        for subject, piece in pieces:
            wid = db.new_id()
            conn.execute("INSERT INTO works VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                         (wid, uid, cid, None, piece, "钢笔淡彩", "32×24 cm", str(today.year), "写生", "", "done", now, now))
            seed = rnd.randrange(10 ** 6)
            for j, (stage, note) in enumerate(((1, "钢笔起稿"), (3, "第一遍淡彩"), (4, "完成"))):
                add_image(wid, subject, stage, seed, (today - timedelta(days=40 - j * 3)).isoformat(), note, None, j)

    # A salon on class A's finished pieces, with some votes in.
    done = [r[0] for r in conn.execute(
        """SELECT w.id FROM works w JOIN class_members m ON m.person_id=w.person_id
           WHERE m.class_id=? AND w.status='done' ORDER BY w.updated_at DESC LIMIT 5""", (class_a,))]
    sid = db.new_id()
    criteria = ["创意", "技法", "完成度"]
    conn.execute("INSERT INTO salons VALUES (?,?,?,?,?,?,?,?,?)",
                 (sid, uid, class_a, "十一月作品沙龙", json.dumps(criteria, ensure_ascii=False), "open", 1, "", now))
    entry_ids = []
    for n, wid in enumerate(done):
        eid = db.new_id()
        entry_ids.append(eid)
        conn.execute("INSERT INTO salon_entries VALUES (?,?,?,?)", (eid, sid, wid, n))
    for voter in ("小米", "乐乐", "一一", "豆豆"):
        for eid in entry_ids:
            scores = {c: rnd.randint(3, 5) for c in criteria}
            conn.execute("INSERT INTO salon_votes VALUES (?,?,?,?,?,?,?,?,?)",
                         (db.new_id(), sid, eid, voter, 0, json.dumps(scores, ensure_ascii=False),
                          rnd.choice(["", "", "颜色好漂亮！", "我喜欢这个构图", "画得好认真"]),
                          1 if voter != "豆豆" else 0, now))
    conn.execute("INSERT INTO share_links VALUES (?,?,?,?,?,NULL)", ("demo-salon", uid, "salon", sid, now))
    conn.commit()
    return uid
