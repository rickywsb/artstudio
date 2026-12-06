import io

import pytest
from PIL import Image

from artstudio.app import create_app
from artstudio import seed


def photo(with_gps: bool = False) -> bytes:
    img = Image.new("RGB", (3000, 2000), (200, 120, 80))
    out = io.BytesIO()
    if with_gps:
        exif = Image.Exif()
        exif[0x010F] = "PhoneMaker"
        exif[0x8825] = {1: "N", 2: (31.0, 14.0, 0.0)}
        img.save(out, "JPEG", exif=exif)
    else:
        img.save(out, "JPEG")
    return out.getvalue()


@pytest.fixture
def client(tmp_path):
    app = create_app(str(tmp_path))
    return app.test_client()


def register(client, email="t@example.com"):
    r = client.post("/api/auth/register", json={"email": email, "name": "老师", "password": "password1"})
    assert r.status_code == 200, r.json


def test_capture_files_photos_into_progress_line(client):
    register(client)
    pid = client.post("/api/people", json={"name": "测试学生"}).json["person"]["id"]
    cid = client.post("/api/classes", json={"name": "A 班"}).json["class"]["id"]
    client.patch(f"/api/classes/{cid}", json={"member_ids": [pid]})

    l1 = client.post("/api/lessons", json={"class_id": cid, "date": "2026-11-01"}).json["lesson"]["id"]
    r = client.post(f"/api/lessons/{l1}/entries", data={
        "person_id": pid, "progress": "new", "note": "起稿", "title": "小猫",
        "photo": (io.BytesIO(photo(with_gps=True)), "a.jpg")}, content_type="multipart/form-data")
    assert r.status_code == 200, r.json
    work_id = r.json["entry"]["work_id"]

    # Next lesson: "continue" with no work chosen goes onto the open work.
    l2 = client.post("/api/lessons", json={"class_id": cid, "date": "2026-11-08"}).json["lesson"]["id"]
    r = client.post(f"/api/lessons/{l2}/entries", data={
        "person_id": pid, "progress": "done", "note": "完成",
        "photo": (io.BytesIO(photo()), "b.jpg")}, content_type="multipart/form-data")
    assert r.json["entry"]["work_id"] == work_id

    detail = client.get(f"/api/people/{pid}").json
    assert len(detail["works"]) == 1
    work = detail["works"][0]
    assert work["status"] == "done" and work["title"] == "小猫"
    assert [i["note"] for i in work["images"]] == ["起稿", "完成"]
    assert len(detail["timeline"]) == 2

    # Stored image: shrunk, no EXIF left.
    img_resp = client.get(work["images"][0]["full"])
    stored = Image.open(io.BytesIO(img_resp.data))
    assert max(stored.size) == 2000
    assert not stored.getexif()


def test_owner_isolation_and_share_scope(client, tmp_path):
    register(client)
    pid = client.post("/api/people", json={"name": "甲"}).json["person"]["id"]
    wid = client.post("/api/works", json={"person_id": pid, "title": "画"}).json["work"]["id"]
    client.post(f"/api/works/{wid}/images", data={"photo": (io.BytesIO(photo()), "a.jpg")},
                content_type="multipart/form-data")
    token = client.post("/api/shares", json={"kind": "student", "target_id": pid}).json["share"]["token"]
    image_id = client.get(f"/api/works/{wid}").json["work"]["images"][0]["id"]
    client.post("/api/auth/logout")

    # Parents see the page by nickname-or-initial, never the full name.
    page = client.get(f"/api/s/{token}").json
    assert page["student"]["name"] == "甲同学"
    assert client.get(f"/api/s/{token}/images/{image_id}/thumb").status_code == 200
    r = client.post(f"/api/s/{token}/comments", json={"work_id": wid, "text": "谢谢老师", "name": "妈妈"})
    assert r.status_code == 200

    register(client, "other@example.com")
    assert client.get(f"/api/people/{pid}").status_code == 404
    assert client.get(f"/api/images/{image_id}/thumb").status_code == 404
    other_pid = client.post("/api/people", json={"name": "乙"}).json["person"]["id"]
    other_token = client.post("/api/shares", json={"kind": "student", "target_id": other_pid}).json["share"]["token"]
    # Another family's link cannot reach this image.
    assert client.get(f"/api/s/{other_token}/images/{image_id}/thumb").status_code == 404


def test_revoked_link_stops_working(client):
    register(client)
    pid = client.post("/api/people", json={"name": "甲"}).json["person"]["id"]
    token = client.post("/api/shares", json={"kind": "student", "target_id": pid}).json["share"]["token"]
    client.delete(f"/api/shares/{token}")
    assert client.get(f"/api/s/{token}").status_code == 404


def test_demo_studio_and_salon_moderation(client):
    r = client.post("/api/auth/demo")
    assert r.status_code == 200
    dash = client.get("/api/dashboard").json
    assert dash["counts"]["students"] == len(seed.STUDENTS)
    assert dash["counts"]["photos"] > 30

    salon = client.get("/api/s/demo-salon").json
    entry = salon["entries"][0]
    before = entry["votes"]
    r = client.post("/api/s/demo-salon/votes", json={
        "entry_id": entry["id"], "voter": "新同学", "scores": {c: 5 for c in salon["criteria"]}, "comment": "好看"})
    assert r.json["pending"] is True  # waits for the teacher
    assert client.get("/api/s/demo-salon").json["entries"][0]["votes"] == before
    assert "name" not in entry  # full names never reach the public salon page

    sid = client.get("/api/salons").json["salons"][0]["id"]
    vote = [v for v in client.get(f"/api/salons/{sid}").json["votes"] if v["voter"] == "新同学"][0]
    client.patch(f"/api/votes/{vote['id']}", json={"approved": True})
    assert client.get("/api/s/demo-salon").json["entries"][0]["votes"] == before + 1


def test_bad_scores_rejected(client):
    client.post("/api/auth/demo")
    salon = client.get("/api/s/demo-salon").json
    r = client.post("/api/s/demo-salon/votes", json={
        "entry_id": salon["entries"][0]["id"], "voter": "x", "scores": {}})
    assert r.status_code == 400
