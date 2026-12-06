"""Inspiration search over open-access museum collections.

Only sources whose images may be reused are searched. The proof of concept
uses The Metropolitan Museum of Art's Open Access API: objects marked
``isPublicDomain`` have CC0 images (https://www.metmuseum.org/about-the-met/policies-and-documents/open-access).
Other public-domain sources (Art Institute of Chicago, Rijksmuseum) can be
added behind the same ``search()`` shape once their terms are checked.
"""
from __future__ import annotations

import json
import threading
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

MET = "https://collectionapi.metmuseum.org/public/collection"
USER_AGENT = "ArtStudio-POC/0.1"
_cache: dict[str, tuple[float, object]] = {}
_lock = threading.Lock()
TTL = 6 * 3600


def _get(url: str, timeout: float = 8.0):
    with _lock:
        hit = _cache.get(url)
        if hit and time.time() - hit[0] < TTL:
            return hit[1]
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    with _lock:
        _cache[url] = (time.time(), data)
    return data


def _object(object_id: int):
    try:
        d = _get(f"{MET}/v1/objects/{object_id}")
    except Exception:  # noqa: BLE001 — one bad object should not sink the search
        return None
    if not d.get("isPublicDomain") or not d.get("primaryImageSmall"):
        return None
    return {
        "source": "met",
        "source_id": str(object_id),
        "title": d.get("title") or "",
        "artist": d.get("artistDisplayName") or d.get("culture") or "",
        "date": d.get("objectDate") or "",
        "medium": d.get("medium") or "",
        "image_url": d["primaryImageSmall"],
        "link": d.get("objectURL") or "",
        "credit": f"The Metropolitan Museum of Art, {d.get('creditLine') or ''}".strip(", "),
        "license": "CC0 (Met Open Access)",
    }


def search(query: str, page: int = 0, per_page: int = 12) -> dict:
    query = (query or "").strip()
    if not query:
        return {"total": 0, "items": []}
    params = urllib.parse.urlencode({"q": query, "hasImages": "true", "isPublicDomain": "true"})
    found = _get(f"{MET}/v1.1/search?{params}")
    ids = (found.get("objectIDs") or [])
    # Not every hit is public domain with an image; look at a few more than we show.
    window = ids[page * per_page * 2:(page + 1) * per_page * 2]
    with ThreadPoolExecutor(max_workers=8) as pool:
        items = [o for o in pool.map(_object, window) if o]
    return {"total": found.get("total") or len(ids), "items": items[:per_page],
            "more": len(ids) > (page + 1) * per_page * 2}
