"""
Adds an English (India) neural voice-over to the silent demo video.

Setup (once, in PowerShell):
    winget install Gyan.FFmpeg        # then reopen the terminal
    pip install edge-tts

Run:
    python make_voiceover_en_in.py demo_silent.mp4
    python make_voiceover_en_in.py demo_silent.mp4 --voice en-IN-PrabhatNeural   # male voice

Output: demo_final.mp4 next to the input (video copied untouched), plus vo_en_in.wav.
Needs internet (edge-tts talks to Microsoft's speech service). No API key needed.
Edit the SEGMENTS below if your video timings change (start second, latest end second, text).
"""
import argparse
import asyncio
import json
import subprocess
import sys
from pathlib import Path

import edge_tts

# (start_seconds, must_finish_by_seconds, text)
SEGMENTS = [
    (0.4, 9.2, "This is the Winter Smog Family Assistant. It turns live air quality into daily decisions for a family."),
    (9.6, 29.2, "I describe my household: kids and elders at home, a two-wheeler commute, LPG cooking. A rules engine decides the advice. With very unhealthy air, everyone gets an N95 rule, a purifier priority, and honest guidance on ventilation."),
    (29.6, 46.8, "Then Gemini turns those rules into an hour-by-hour plan for this household, in English, Hindi, or Marathi. The server fetches the air data itself, so the model never invents numbers, and if it fails, the rules still show."),
    (47.3, 53.9, "Forty-two unit tests cover the rules, the forecast windows, and the plan endpoint."),
    (54.3, 57.5, "Live on Vercel. Thank you."),
]
MAX_SPEEDUP = 1.12  # never squash a line more than this; warn instead


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit(f"Command failed: {' '.join(cmd)}\n{r.stderr[-1500:]}")
    return r.stdout


def duration(path):
    out = run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)])
    return float(json.loads(out)["format"]["duration"])


async def synth(text, voice, rate, out):
    await edge_tts.Communicate(text, voice, rate=rate).save(str(out))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("--voice", default="en-IN-NeerjaNeural")
    ap.add_argument("--rate", default="+0%", help='e.g. "-5%%" for slightly slower')
    a = ap.parse_args()

    video = Path(a.video).resolve()
    work = video.parent / "vo_work"
    work.mkdir(exist_ok=True)
    vdur = duration(video)

    inputs, filters, labels, problems = [], [], [], []
    for i, (start, end, text) in enumerate(SEGMENTS):
        mp3 = work / f"seg{i + 1}.mp3"
        asyncio.run(synth(text, a.voice, a.rate, mp3))
        d = duration(mp3)
        slot = end - start
        tempo = 1.0
        if d > slot:
            tempo = d / slot
            if tempo > MAX_SPEEDUP:
                problems.append(f"seg{i + 1}: speech {d:.1f}s, slot {slot:.1f}s - shorten the text or use --rate '+8%'")
                tempo = MAX_SPEEDUP
        print(f"seg{i + 1}: start {start:5.1f}s  speech {d:5.1f}s  slot {slot:5.1f}s  tempo {tempo:.2f}")
        inputs += ["-i", str(mp3)]
        chain = f"[{i}]"
        if tempo > 1.0:
            chain += f"atempo={tempo:.3f},"
        chain += f"adelay={int(start * 1000)}:all=1[a{i}]"
        filters.append(chain)
        labels.append(f"[a{i}]")

    mix = "".join(labels) + f"amix=inputs={len(labels)}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,apad,atrim=0:{vdur:.2f}[m]"
    wav = video.parent / "vo_en_in.wav"
    run(["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", ";".join(filters + [mix]), "-map", "[m]", str(wav)])

    out = video.parent / "demo_final.mp4"
    run(["ffmpeg", "-v", "error", "-y", "-i", str(video), "-i", str(wav), "-map", "0:v", "-map", "1:a",
         "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(out)])

    print(f"\nDone: {out}")
    if problems:
        print("\nWARNINGS (these lines run into the next scene):")
        for p in problems:
            print("  -", p)


if __name__ == "__main__":
    main()