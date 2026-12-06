# ArtStudio（ArtChess）— 概念验证 / MVP

给美术老师和艺术家用的作品与学生管理平台。需求见 ChessClinic 仓库里的 `docs/artchess-plan.md`。
这一版是**演示用的 POC**：没有订阅、没有付费，重点是把功能做出来看得见。

## 已经能演示的

| 计划里的功能 | 这一版 |
|---|---|
| 课后拍照上传（2.2，最核心） | 手机优先：选班级 → 点学生头像 → 拍照 → 新开始 / 继续 / 已完成 → 一句话点评；也可以批量选照片再指定学生。上传在浏览器里压缩，弱网时排队并自动重试。 |
| 自动归档、作品进度线 | 同一件未完成的作品每节课的照片自动串成一条进度线。 |
| 学生档案、成长时间线 | 档案、班级、按月的时间线。 |
| 家长分享页 | 不用注册、可撤销的链接；只显示昵称（或姓 + 同学）；家长可以给老师留言。 |
| 作品集（2.1） | 作品集 → 作品 → 多张过程图；图上圈点批注；前后对比；评论；作品集只读分享。 |
| 沙龙评审（2.3） | 选作品、设评审维度；学生用昵称通过链接打星和写评语；老师先审核再显示；排名和老师总评。 |
| 灵感实验室（2.4） | 搜索大都会艺术博物馆开放获取（CC0）藏品，收进主题板，写注释，上传自己的参考图，变成教案，挂到某一节课上。 |
| 中英双语 | 沿用 ChessClinic 的 `tr()`：中文原文就是 key，英文在 `frontend/src/locales/en.ts`。 |

**隐私**：照片在服务器上重新编码，去掉 EXIF（包括 GPS），长边 2000px，另存缩略图。图片不公开，只有登录的老师本人或对应分享链接能访问。演示数据全部是虚构人名和程序画出来的画。

**这一版没有做**：订阅和付费、邮箱验证、AI 点评（页面上有占位说明）、学期成长报告、拍照作业、对象存储（现在存在本地磁盘，`images.LocalStore` 换成 Tigris/S3 即可）。

## 本地运行

```bash
python3 -m venv .venv && .venv/bin/pip install -e '.[dev]'
cd frontend && npm install && npm run build && cd ..
.venv/bin/python -m artstudio --port 8000        # http://127.0.0.1:8000
```

打开后点「进入演示画室」，会生成一个演示画室（8 位虚构学生、2 个班、约 70 张图），第一次约 10 秒。
演示账号：`demo@artstudio.example` / `artstudio-demo`。数据在 `./data`，删掉这个目录就能重置。

开发前端时：`python -m artstudio` 跑在 8000，另开 `cd frontend && npm run dev`（5173，会把 `/api` 转到 8000）。手机上测试拍照：`npm run dev` 已监听局域网，用手机打开电脑的局域网地址 `:5173`。

测试：`.venv/bin/python -m pytest`

## 代码结构

- `src/artstudio/app.py` — Flask JSON API（`/api/...`）和前端页面
- `src/artstudio/db.py` — SQLite 表结构（每行带 `owner_id`）
- `src/artstudio/images.py` — 照片处理和存储
- `src/artstudio/museum.py` — 开放获取博物馆素材搜索
- `src/artstudio/seed.py` — 演示数据和程序生成的画
- `frontend/` — React + Vite + TypeScript

## 部署

线上地址：https://artstudio.fly.dev ，Fly 应用 `artstudio`（区域 iad，存储卷 `artstudio_data` 挂在 `/data`），和 ChessClinic 完全分开。从 GitHub 仓库部署；本地也可以运行 `fly deploy`。
