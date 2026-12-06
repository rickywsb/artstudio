// JSON API client. Errors come back as Chinese message keys; `tr()` them.
import { tr } from "./i18n";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, credentials: "same-origin", headers: {} };
  if (body instanceof FormData) {
    init.body = body;
  } else if (body !== undefined) {
    init.body = JSON.stringify(body);
    (init.headers as Record<string, string>)["Content-Type"] = "application/json";
  }
  let resp: Response;
  try {
    resp = await fetch(url, init);
  } catch {
    throw new ApiError(tr("网络连接失败"), 0);
  }
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new ApiError(tr(data.error || "出错了"), resp.status);
  return data as T;
}

export const api = {
  get: <T = any>(url: string) => call<T>("GET", url),
  post: <T = any>(url: string, body?: unknown) => call<T>("POST", url, body ?? {}),
  patch: <T = any>(url: string, body: unknown) => call<T>("PATCH", url, body),
  del: <T = any>(url: string) => call<T>("DELETE", url),
};

export interface User { id: string; email: string; name: string }

export interface Person {
  id: string; name: string; nickname: string; age: number | null; started_on: string | null;
  goals: string; parent_contact: string; color: string;
  works?: number; in_progress?: number; last_thumb?: string | null; class_names?: string | null;
}

export interface ClassRow {
  id: string; name: string; schedule: string; members?: number; lessons?: number; last_lesson?: string | null;
}

export interface Annotation { id: string; image_id: string; x: number; y: number; text: string; author: string }

export interface WorkImage {
  id: string; thumb: string; full: string; width: number; height: number; taken_at: string;
  stage_note: string; note: string; progress: "new" | "continue" | "done" | null;
  lesson_id: string | null; lesson_date: string | null; annotations?: Annotation[];
}

export interface Comment {
  id: string; work_id: string; author_name: string; author_kind: "teacher" | "parent"; text: string; created_at: string;
}

export interface Work {
  id: string; title: string; medium: string; size: string; year: string; tags: string; description: string;
  status: "in_progress" | "done"; person_id: string | null; collection_id: string | null;
  created_at: string; updated_at: string; images: WorkImage[]; cover: string | null; comments?: Comment[];
}

export interface Share { token: string; created_at: string }

export interface LessonPlan {
  id: string; theme_id: string | null; title: string; goals: string; steps: string; materials: string;
  theme_title?: string | null;
}

export interface ThemeItem {
  id: string; source: string; source_id: string; title: string; artist: string; date: string;
  image_url: string; link: string; credit: string; license: string; note: string; medium?: string;
}

export const PROGRESS_LABEL: Record<string, string> = { new: "新开始", continue: "继续", done: "已完成" };

export function shareUrl(token: string): string {
  return `${window.location.origin}/s/${token}`;
}

/** "12月5日" / "Dec 5": for captions under a stage photo. */
export function fmtDay(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso.length <= 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(document.documentElement.lang, { month: "short", day: "numeric" });
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso.length <= 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(document.documentElement.lang, { month: "short", day: "numeric", year: "numeric" });
}
