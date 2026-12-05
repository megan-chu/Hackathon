"""One-off Tagger script (Agent 1) for Closet Kaki.

1. Resizes all photos in data/Wardrobe Items/ to <=1024px into data/thumbs/ (originals untouched).
2. Tags each item with gemini-4-hydrogen (up to 5 parallel calls) using structured JSON output.
3. Saves data/tags.json.
4. Builds a 6x6 numbered data/contact_sheet.jpg for Outfit Scanner.
5. Prints a spot-check summary table with ⚠️ on needs_review items.
"""

from __future__ import annotations

import json
import math
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

# Ensure project root is on sys.path when invoked as `python scripts/tag_wardrobe.py`
ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.config import (
    CONTACT_SHEET_PATH,
    FAST_MODEL,
    MAX_IMAGE_PX,
    RAW_WARDROBE_DIR,
    TAGS_PATH,
    THUMBS_DIR,
)
from app.gemini import generate_json
from app.prompts import TAGGING_PROMPT
from app.schemas import WardrobeItemTag

SUPPORTED_EXTS = {".jpg", ".jpeg", ".png", ".heic", ".webp"}


def discover_photos(folder: Path) -> list[Path]:
    if not folder.exists():
        raise FileNotFoundError(f"Wardrobe folder not found: {folder}")
    photos = sorted(
        [p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in SUPPORTED_EXTS],
        key=lambda p: p.name.lower(),
    )
    if not photos:
        raise RuntimeError(f"No supported photos found in {folder}")
    return photos


def resize_to_thumb(src: Path, dest: Path, max_px: int = MAX_IMAGE_PX) -> Path:
    try:
        with Image.open(src) as img:
            img = ImageOps.exif_transpose(img)
            if img.mode != "RGB":
                img = img.convert("RGB")
            img.thumbnail((max_px, max_px), Image.Resampling.LANCZOS)
            img.save(dest, format="JPEG", quality=88, optimize=True)
    except Exception as exc:
        if src.suffix.lower() == ".heic":
            raise RuntimeError(f"HEIC not supported natively for {src.name}; please convert to JPG.") from exc
        raise
    return dest


def tag_one(idx: int, src_path: Path, thumb_path: Path) -> dict:
    item_id = f"item-{idx:02d}"
    tag_obj, meta = generate_json(
        step_name=f"Tagger:{item_id}",
        prompt=TAGGING_PROMPT,
        schema=WardrobeItemTag,
        model=FAST_MODEL,
        images=[thumb_path],
        store=False,
    )
    record = {"id": item_id, "file": src_path.name, **tag_obj.model_dump()}
    return record


def build_contact_sheet(item_records: list[dict], thumbs_dir: Path, out_path: Path) -> None:
    count = len(item_records)
    cols = 6
    rows = max(1, math.ceil(count / cols))
    tile = 300
    pad = 10
    sheet_w = cols * tile + (cols + 1) * pad
    sheet_h = rows * tile + (rows + 1) * pad

    sheet = Image.new("RGB", (sheet_w, sheet_h), (245, 246, 248))
    draw = ImageDraw.Draw(sheet)

    try:
        font = ImageFont.truetype("arialbd.ttf", 36)
    except Exception:
        try:
            font = ImageFont.truetype("arial.ttf", 36)
        except Exception:
            font = ImageFont.load_default()

    for idx, rec in enumerate(item_records):
        row = idx // cols
        col = idx % cols
        x0 = pad + col * (tile + pad)
        y0 = pad + row * (tile + pad)

        thumb_path = thumbs_dir / f"{rec['id']}.jpg"
        with Image.open(thumb_path) as im:
            im = ImageOps.fit(im.convert("RGB"), (tile, tile), method=Image.Resampling.LANCZOS)
            sheet.paste(im, (x0, y0))

        label = str(int(rec["id"].split("-")[1]))  # the item's own number, so gaps (removed items) never shift labels
        badge_w = 64 if len(label) == 2 else 46
        badge_h = 48
        draw.rectangle([x0 + 6, y0 + 6, x0 + 6 + badge_w, y0 + 6 + badge_h], fill=(17, 24, 39))
        draw.text((x0 + 16, y0 + 10), label, fill=(255, 255, 255), font=font)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, format="JPEG", quality=88, optimize=True)


def print_summary(records: list[dict]) -> None:
    print("\n" + "=" * 110)
    print(f"{'ID':<8} {'CATEGORY':<10} {'SUBTYPE':<20} {'COLOUR':<12} {'FORMALITY':<13} {'BUCKETS':<26} {'CONF':<5} REV")
    print("-" * 110)
    flagged = 0
    for r in records:
        buckets = ", ".join(r.get("buckets", []))
        rev = "⚠️" if r.get("needs_review") else ""
        if r.get("needs_review"):
            flagged += 1
        print(
            f"{r['id']:<8} {r['category']:<10} {r['subtype'][:19]:<20} {r['colour_main'][:11]:<12} "
            f"{r['formality']:<13} {buckets[:25]:<26} {r['confidence']:.2f}  {rev}"
        )
    print("=" * 110)
    print(f"Total tagged: {len(records)} | Flagged for review (⚠️): {flagged}")


def main() -> None:
    THUMBS_DIR.mkdir(parents=True, exist_ok=True)
    photos = discover_photos(RAW_WARDROBE_DIR)
    print(f"Found {len(photos)} wardrobe photos in {RAW_WARDROBE_DIR}")

    # Step 1: Resize all photos to data/thumbs/
    jobs: list[tuple[int, Path, Path]] = []
    for idx, photo in enumerate(photos, start=1):
        item_id = f"item-{idx:02d}"
        thumb_path = THUMBS_DIR / f"{item_id}.jpg"
        resize_to_thumb(photo, thumb_path, MAX_IMAGE_PX)
        jobs.append((idx, photo, thumb_path))
    print(f"Resized {len(jobs)} thumbnails into {THUMBS_DIR} (max {MAX_IMAGE_PX}px)")

    # Step 2: Tag in parallel (up to 5 workers)
    results: dict[int, dict] = {}
    with ThreadPoolExecutor(max_workers=5) as pool:
        future_map = {pool.submit(tag_one, idx, src, thumb): idx for idx, src, thumb in jobs}
        for fut in as_completed(future_map):
            idx = future_map[fut]
            rec = fut.result()
            results[idx] = rec

    ordered_records = [results[idx] for idx in sorted(results)]

    # Step 3: Save data/tags.json
    TAGS_PATH.parent.mkdir(parents=True, exist_ok=True)
    with TAGS_PATH.open("w", encoding="utf-8") as f:
        json.dump(ordered_records, f, indent=2, ensure_ascii=False)
    print(f"Saved {len(ordered_records)} tags to {TAGS_PATH}")

    # Step 4: Build 6x6 contact sheet
    build_contact_sheet(ordered_records, THUMBS_DIR, CONTACT_SHEET_PATH)
    print(f"Saved contact sheet to {CONTACT_SHEET_PATH}")

    # Step 5: Summary table
    print_summary(ordered_records)


if __name__ == "__main__":
    main()
