"""Encode the edited local browser capture using Playwright's FFmpeg helper."""

import json
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
evidence = root / "data" / "workforce-evidence"
frames = evidence / "browser-capture"
timeline = json.loads((frames / "timeline.json").read_text(encoding="utf-8"))
duration = sum(frame["seconds"] for frame in timeline)
if not 300 <= duration <= 600:
    raise SystemExit(f"Expected a 5–10 minute demo, got {duration} seconds.")

ffmpeg = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else next(
    (root / "data" / "playwright").glob("ffmpeg-*/ffmpeg-win64.exe")
)
target = evidence / "OpenCrewBot-2.0-demo.webm"
pending = target.with_suffix(".webm.tmp")
command = [
    str(ffmpeg), "-hide_banner", "-loglevel", "error", "-y",
    "-framerate", "2", "-f", "image2pipe", "-c:v", "mjpeg", "-i", "pipe:0",
    "-vf", "scale=1280:800", "-c:v", "libvpx-vp9", "-deadline", "realtime",
    "-cpu-used", "8", "-crf", "22", "-b:v", "0", "-f", "webm", str(pending),
]
with subprocess.Popen(command, stdin=subprocess.PIPE) as process:
    assert process.stdin is not None
    for frame in timeline:
        image = (frames / Path(frame["path"]).name).read_bytes()
        for _ in range(round(frame["seconds"] * 2)):
            process.stdin.write(image)
    process.stdin.close()
    if process.wait():
        raise SystemExit("FFmpeg did not encode the complete demo.")
pending.replace(target)
print(f"{target} ({duration:g} seconds, {target.stat().st_size:,} bytes)")
