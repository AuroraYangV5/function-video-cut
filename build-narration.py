#!/usr/bin/env python3
"""按 scenes.json 的 text / voice 参数重新合成旁白。

用法：
  python3 build-narration.py <scenes.json> <输出的 narration.wav> [fps]

scenes.json 与输出路径由调用方（update-and-render.mjs）按当前项目传进来，
产物写在 public/build/<buildId>/ 下，不写死任何路径。

每步用 edge-tts 生成语音，按该步在时间线中的时长自动调速（只在超长时加速），
最后拼成与视频时间线等长的 narration.wav。总时长取最后一步的 end 帧，
换视频/增减步骤/换项目都不用改本文件。
"""
import hashlib
import json
import math
import subprocess
import sys
import wave
from pathlib import Path

BASE = Path(__file__).resolve().parent
DEFAULT_FPS = 30
SR = 48000

# 网页上只暴露“男声 / 女声”，这里映射到 Edge TTS 音色。
VOICES = {
    "female": "zh-CN-XiaoxiaoNeural",
    "male": "zh-CN-YunxiNeural",
}


def duration(path: Path) -> float:
    r = subprocess.run(
        [
            "ffprobe", "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=nw=1:nk=1", str(path),
        ],
        capture_output=True, text=True, check=True,
    )
    return float(r.stdout.strip())


def resolve_voice(scene: dict) -> str:
    v = str(scene.get("voice") or "male")
    if v in VOICES:
        return VOICES[v]
    if v.startswith("zh-CN-"):
        return v
    return VOICES["male"]


def tts(text: str, voice: str, raw: Path) -> None:
    if raw.exists() and raw.stat().st_size > 0:
        return
    cmd = [
        "edge-tts", "--voice", voice,
        "--text", text, "--write-media", str(raw),
    ]
    last = None
    for _ in range(2):
        try:
            subprocess.run(cmd, check=True, capture_output=True)
            return
        except subprocess.CalledProcessError as e:
            last = e
    raise RuntimeError(f"edge-tts 失败：{last.stderr.decode(errors='ignore') if last else ''}")


def main() -> int:
    config = Path(sys.argv[1]) if len(sys.argv) > 1 else BASE / "config" / "scenes.json"
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else BASE / "public" / "narration.wav"
    try:
        fps = float(sys.argv[3]) if len(sys.argv) > 3 else float(DEFAULT_FPS)
    except ValueError:
        fps = float(DEFAULT_FPS)
    fps = fps if fps > 0 else 30.0
    scenes = json.loads(config.read_text(encoding="utf-8"))
    if not scenes:
        raise SystemExit("✗ scenes.json 为空")
    # 成片总长 = 最后一步的 end 帧；不再写死 917
    total_seconds = max(int(s["end"]) for s in scenes) / fps

    cache = BASE / "voice_cache"
    cache.mkdir(parents=True, exist_ok=True)

    placed = []
    info = []
    for s in scenes:
        text = str(s.get("text") or "").strip() or " "
        voice = resolve_voice(s)
        key = hashlib.sha1(f"{voice}|{text}".encode("utf-8")).hexdigest()[:12]
        raw = cache / f"{key}.mp3"
        tts(text, voice, raw)

        slot = (int(s["end"]) - int(s["start"])) / fps
        target = max(0.6, slot - 0.30)
        d = duration(raw)
        # 只在文案比该步时长长时加速，短文案保持自然语速，多余时间留作停顿。
        tempo = min(2.5, max(0.5, d / target)) if d > target else 1.0
        # 反推建议帧数：让该步倍速正好落在 1.0（与网页「按文案算」同一个公式）
        suggest = math.ceil((d + 0.30) * fps)
        gap = target - d
        if tempo >= 1.05:
            note = f"  ⚠ 文案超出该步时长，已加速 {tempo:.2f}x（建议该步给 {suggest} 帧）"
        elif gap >= 0.9:
            note = f"  ⚠ 句末空 {gap:.2f}s（{suggest} 帧即可），可缩短该步或补文案"
        else:
            note = ""
        seg = cache / f"{key}_{tempo:.3f}.wav"
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error", "-i", str(raw),
                "-af", f"atempo={tempo:.6f},aresample={SR}",
                "-ac", "1", "-c:a", "pcm_s16le", str(seg),
            ],
            check=True,
        )
        offset = int((int(s["start"]) / fps + 0.12) * SR)
        placed.append((offset, seg))
        info.append((s.get("step"), voice, text, round(d, 2), round(tempo, 2), note))

    total = int(total_seconds * SR)
    buf = bytearray(total * 2)
    for offset, seg in placed:
        with wave.open(str(seg), "rb") as w:
            assert w.getframerate() == SR and w.getnchannels() == 1
            frames = w.readframes(w.getnframes())
        start = min(offset * 2, len(buf))
        end = min(start + len(frames), len(buf))
        buf[start:end] = frames[: end - start]

    out.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(bytes(buf))

    print(f"✓ 旁白已生成：{out}（{total_seconds:.2f}s / {fps:g}fps）")
    for step, voice, text, d, tempo, note in info:
        print(f"   step {step}: {voice} | {text} | 原长 {d}s | 倍速 {tempo}x{note}")
    tempos = [t for _, _, _, _, t, _ in info]
    if tempos and max(tempos) - min(tempos) >= 0.15:
        print(
            f"⚠ 本片语速在 {min(tempos)}x–{max(tempos)}x 之间波动，听感会忽快忽慢；"
            "用网页上「全片对齐语速」按文案重排每步时长"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
