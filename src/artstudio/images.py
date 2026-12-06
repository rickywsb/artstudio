"""Photo storage.

Every upload is re-encoded on the server: rotated upright from its EXIF
orientation, shrunk to a long edge of 2000px, and saved as JPEG **without any
metadata** (no GPS, no camera details — these are photos of children's work).
A 480px thumbnail is saved next to it.

The proof of concept keeps files on local disk under ``<data>/images``. The
plan's production setup is a private Tigris (S3) bucket with time-limited
URLs; only ``LocalStore`` needs replacing for that — callers use keys.
"""
from __future__ import annotations

import io
import os
from dataclasses import dataclass

from PIL import Image, ImageOps

MAX_EDGE = 2000
THUMB_EDGE = 480
MAX_UPLOAD_BYTES = 15 * 1024 * 1024


class ImageError(ValueError):
    pass


@dataclass
class Stored:
    key: str
    thumb_key: str
    width: int
    height: int


def _encode(img: Image.Image, edge: int, quality: int) -> bytes:
    copy = img.copy()
    copy.thumbnail((edge, edge), Image.LANCZOS)
    out = io.BytesIO()
    # No exif= argument: Pillow writes no metadata at all.
    copy.save(out, "JPEG", quality=quality, optimize=True, progressive=True)
    return out.getvalue()


def normalize(data: bytes) -> tuple[bytes, bytes, int, int]:
    """Return (full jpeg, thumbnail jpeg, width, height) with metadata removed."""
    if len(data) > MAX_UPLOAD_BYTES:
        raise ImageError("图片太大（最多 15MB）")
    try:
        img = Image.open(io.BytesIO(data))
        img.load()
    except Exception as exc:  # noqa: BLE001 — any decoder failure is "not an image"
        raise ImageError("无法识别的图片文件") from exc
    img = ImageOps.exif_transpose(img)
    if img.mode not in ("RGB", "L"):
        background = Image.new("RGB", img.size, "white")
        if img.mode in ("RGBA", "LA", "P"):
            rgba = img.convert("RGBA")
            background.paste(rgba, mask=rgba.split()[-1])
            img = background
        else:
            img = img.convert("RGB")
    full = _encode(img, MAX_EDGE, 85)
    thumb = _encode(img, THUMB_EDGE, 78)
    width, height = Image.open(io.BytesIO(full)).size
    return full, thumb, width, height


class LocalStore:
    def __init__(self, root: str) -> None:
        self.root = root
        os.makedirs(root, exist_ok=True)

    def _path(self, key: str) -> str:
        if "/" in key or ".." in key:
            raise ImageError("bad key")
        return os.path.join(self.root, key)

    def put(self, image_id: str, data: bytes) -> Stored:
        full, thumb, width, height = normalize(data)
        key, thumb_key = f"{image_id}.jpg", f"{image_id}_t.jpg"
        with open(self._path(key), "wb") as f:
            f.write(full)
        with open(self._path(thumb_key), "wb") as f:
            f.write(thumb)
        return Stored(key, thumb_key, width, height)

    def path(self, key: str) -> str:
        return self._path(key)

    def delete(self, *keys: str) -> None:
        for key in keys:
            try:
                os.remove(self._path(key))
            except FileNotFoundError:
                pass
