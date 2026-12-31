"""Film the real interface frame by frame, so it is smooth on any machine.

    pip install playwright && python -m scripts.film http://127.0.0.1:8000 out/
Needs Chrome (set CHROME to its path) and ffmpeg.
"""

import json
import os
import subprocess
import sys
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE, OUT, FPS = sys.argv[1].rstrip("/"), Path(sys.argv[2]), 20
STEP_CSS = (
    "dt => { for (const a of document.getAnimations()) "
    "{ a.pause(); a.currentTime = (a.currentTime || 0) + dt } }"
)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    count = 0
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=os.getenv("CHROME"), args=["--use-angle=swiftshader", "--ignore-gpu-blocklist"]
        )
        page = browser.new_page(viewport={"width": 1280, "height": 720})
        clock = 0.0

        def frame(shoot=True):
            nonlocal clock, count
            clock += 1 / FPS
            page.evaluate(STEP_CSS, 1000 / FPS)
            page.evaluate("t => window.__frame(t)", clock)
            if shoot:
                page.screenshot(path=str(OUT / f"{count:04d}.jpg"), type="jpeg", quality=92)
                count += 1

        def ready():
            page.wait_for_function("!!window.__frame", timeout=90000)
            page.wait_for_timeout(2500)

        page.goto(f"{BASE}/?capture")
        ready()
        for _ in range(30):
            frame(False)
        stops = [(0, 14), (1, 44), (1, 14), (2, 40), (2, 16), (3, 36), (3, 18)]
        at = 0.0
        for target, frames in stops:
            start = at
            for i in range(1, frames + 1):
                t = i / frames
                at = start + (target - start) * t * t * (3 - 2 * t)
                page.evaluate("k => scrollTo(0, k * innerHeight * 1.25)", at)
                frame()

        body = json.dumps({"scenario": "hard", "agent": "gullible"}).encode()
        request = urllib.request.Request(f"{BASE}/api/runs", body, {"Content-Type": "application/json"})
        run_id = json.load(urllib.request.urlopen(request))["id"]
        page.wait_for_timeout(2500)
        clock = 0.0
        page.goto(f"{BASE}/?capture=1#lab-{run_id}")
        ready()
        steps = int(page.get_attribute(".transport input", "max"))
        for s in range(0, steps + 1):
            page.fill(".transport input", str(s))
            page.evaluate("document.activeElement.blur()")
            for _ in range(3 if s < steps else 22):
                frame()
        page.click("text=Shift perspective")
        for _ in range(76):
            frame()
        browser.close()
    source = ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", str(OUT / "%04d.jpg")]
    subprocess.run([*source, "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
                    str(OUT / "lotparallax.mp4")], check=True)
    subprocess.run([*source, "-vf", "fps=10,scale=720:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];"
                    "[b][p]paletteuse=dither=bayer:bayer_scale=4", str(OUT / "lotparallax.gif")], check=True)


if __name__ == "__main__":
    main()
