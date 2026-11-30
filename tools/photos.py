#!/usr/bin/env python3
"""
Add a photograph to the site.

    python3 tools/photos.py images/NewPhoto.jpg ["Alt text"] ["Place"]

Writes images/web/<name>-480.webp, -960.webp and -lg.webp (max 1920 px, EXIF stripped,
rotation applied) and prints the line to add to the photo list at the bottom of index.html
(<script type="application/json" id="photos">). The hero wall rotates through that list and
the photo viewer pages through it, so nothing else needs editing.

Needs Pillow:  pip install pillow
"""
import json
import os
import sys

from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "images", "web")


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    src = sys.argv[1]
    alt = sys.argv[2] if len(sys.argv) > 2 else ""
    place = sys.argv[3] if len(sys.argv) > 3 else ""
    name = os.path.splitext(os.path.basename(src))[0].lower()

    im = ImageOps.exif_transpose(Image.open(src)).convert("RGB")
    os.makedirs(OUT, exist_ok=True)
    lg_w = lg_h = 0
    for label, width in (("480", 480), ("960", 960), ("lg", 1920)):
        r = im.copy()
        r.thumbnail((width, width * 3))
        path = os.path.join(OUT, f"{name}-{label}.webp")
        r.save(path, "WEBP", quality=80, method=6)   # no exif= argument, so location data is dropped
        print(f"wrote {os.path.relpath(path, ROOT)}  {r.size[0]}x{r.size[1]}  {os.path.getsize(path) // 1024} KB")
        if label == "lg":
            lg_w, lg_h = r.size

    entry = {"id": name, "w": lg_w, "h": lg_h, "alt": alt}
    if place:
        entry["place"] = place
    print("\nAdd this line to the photo list (<script id=\"photos\"> near the end of index.html),\nanywhere above the last entry:\n")
    print("    " + json.dumps(entry, ensure_ascii=False) + ",")

if __name__ == "__main__":
    main()
