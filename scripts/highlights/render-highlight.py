#!/usr/bin/env python3
"""Offline, review-only Highlight MP4 renderer. No network, upload or database access."""
import argparse
import json
import math
import os
from pathlib import Path
import subprocess
import tempfile

MAX_BYTES = 50 * 1024 * 1024
BRAND = Path(__file__).resolve().with_name("highlight-wordmark.svg")
WIDTH, HEIGHT = 720, 1280
END_SECONDS = 2

def run(args, timeout=180):
    return subprocess.run(args, check=True, capture_output=True, text=True, timeout=timeout)

def probe(path):
    result = run(["ffprobe", "-v", "error", "-protocol_whitelist", "file", "-show_format", "-show_streams", "-of", "json", str(path)], 15)
    return json.loads(result.stdout)

def finite_duration(info):
    duration = float(info["format"]["duration"])
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError("Invalid duration")
    return duration

def render(input_path, output_path):
    src, dst = Path(input_path), Path(output_path)
    if src.is_symlink() or not src.is_file() or src.suffix.lower() not in {".mp4", ".mov"} or not 0 < src.stat().st_size <= MAX_BYTES:
        raise ValueError("Input must be a local MP4/MOV up to 50 MiB")
    if dst.suffix.lower() != ".mp4" or dst.exists() or dst.is_symlink() or not dst.parent.is_dir():
        raise ValueError("Output must be a new local MP4 path")
    src, dst = src.resolve(), dst.resolve()
    if src == dst:
        raise ValueError("Input and output must differ")
    info = probe(src)
    duration = finite_duration(info)
    video = [s for s in info["streams"] if s.get("codec_type") == "video" and not s.get("disposition", {}).get("attached_pic")]
    audio = [s for s in info["streams"] if s.get("codec_type") == "audio"]
    if duration > 60 or len(video) != 1 or len(audio) > 1:
        raise ValueError("Expected a clip of at most 60 seconds with one video stream")
    w, h = video[0].get("width", 0), video[0].get("height", 0)
    if not (16 <= w <= 4096 and 16 <= h <= 4096 and w*h <= 4096*2160):
        raise ValueError("Unsupported video dimensions")
    # Use a private temporary directory. Output is only published locally after probing.
    with tempfile.TemporaryDirectory(prefix="hoopcheck-highlight-", dir=dst.parent) as directory:
        temp = Path(directory)
        logo = temp / "wordmark.png"
        result = temp / "result.mp4"
        run(["ffmpeg", "-nostdin", "-v", "error", "-protocol_whitelist", "file", "-i", str(BRAND), "-frames:v", "1", "-threads", "1", str(logo)], 20)
        # Two seconds of branded end card, separate silent audio. Original clip is
        # padded, not cropped, so basketball action stays visible.
        graph = (
            f"[0:v]scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=decrease:force_divisible_by=2,"
            f"pad={WIDTH}:{HEIGHT}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,trim=duration={duration:.6f},setpts=PTS-STARTPTS[v];"
            "[1:v]format=rgba,split=2[logo1][logo2];"
            "[logo1]scale=220:-1[small];[v][small]overlay=W-w-24:H-h-32:shortest=1[branded];"
            "[logo2]scale=520:-1[large];[2:v][large]overlay=(W-w)/2:(H-h)/2:shortest=1,setsar=1[end];"
            "[branded][end]concat=n=2:v=1:a=0[outv]"
        )
        if audio:
            graph += f";[0:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=duration={duration:.6f},asetpts=PTS-STARTPTS[clipaudio]"
        else:
            graph += f";[3:a]atrim=duration={duration:.6f},asetpts=PTS-STARTPTS[clipaudio]"
        graph += ";[4:a]atrim=duration=2,asetpts=PTS-STARTPTS[endaudio];[clipaudio][endaudio]concat=n=2:v=0:a=1[outa]"
        args = ["ffmpeg", "-nostdin", "-v", "error", "-filter_complex_threads", "1",
            "-protocol_whitelist", "file", "-i", str(src),
            "-loop", "1", "-framerate", "30", "-protocol_whitelist", "file", "-i", str(logo),
            "-f", "lavfi", "-i", f"color=c=0x0B1220:s={WIDTH}x{HEIGHT}:r=30:d={END_SECONDS}",
            "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
            "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
            "-filter_complex", graph, "-map", "[outv]", "-map", "[outa]",
            "-map_metadata", "-1", "-map_chapters", "-1", "-c:v", "libx264", "-pix_fmt", "yuv420p",
            "-preset", "fast", "-crf", "23", "-maxrate", "4M", "-bufsize", "8M", "-threads", "2",
            "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-t", f"{duration+END_SECONDS:.6f}", str(result)]
        run(args)
        final = probe(result)
        streams = final["streams"]
        outv = [s for s in streams if s.get("codec_type") == "video"]
        outa = [s for s in streams if s.get("codec_type") == "audio"]
        if len(streams) != 2 or len(outv) != 1 or len(outa) != 1 or outv[0].get("codec_name") != "h264" or outa[0].get("codec_name") != "aac" or (outv[0].get("width"), outv[0].get("height")) != (WIDTH, HEIGHT) or abs(finite_duration(final) - (duration+END_SECONDS)) > 0.35 or not 0 < result.stat().st_size <= MAX_BYTES:
            raise ValueError("Rendered MP4 did not satisfy export checks")
        # Atomic no-clobber publication; the original remains untouched.
        os.link(result, dst)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input")
    parser.add_argument("output")
    args = parser.parse_args()
    try:
        render(args.input, args.output)
    except (OSError, ValueError, KeyError, subprocess.SubprocessError):
        parser.exit(1, "Highlight render failed; no unverified export was published.\n")

if __name__ == "__main__":
    main()
