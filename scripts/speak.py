"""Speak text with Kokoro, an open text-to-speech model (Apache 2.0) that runs on this computer.

    python speak.py --check --dir MODEL_DIR
    python speak.py --batch batch.json --dir MODEL_DIR

batch.json: {"voice": "af_heart", "speed": 1.0, "items": [{"text": "One sentence.", "out": "line.wav"}]}

Needs the packages kokoro-onnx and soundfile, and the two model files (kokoro-v1.0.onnx, voices-v1.0.bin)
in MODEL_DIR. "hasami voice setup" installs all of it. Nothing is sent anywhere.

A voice's first letter is its language: a/b English (US/UK), e Spanish, f French, h Hindi, i Italian,
p Portuguese, j Japanese, z Chinese.
"""

import argparse
import json
import sys
from pathlib import Path

LANG = {"a": "en-us", "b": "en-gb", "e": "es", "f": "fr-fr", "h": "hi", "i": "it", "p": "pt-br", "j": "ja", "z": "cmn"}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dir", required=True)
    parser.add_argument("--batch")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    folder = Path(args.dir)
    model, voices = folder / "kokoro-v1.0.onnx", folder / "voices-v1.0.bin"
    try:
        import soundfile
        from kokoro_onnx import Kokoro
    except Exception as err:  # a missing package is the usual reason
        print(json.dumps({"ok": False, "error": f"package missing: {err}"}))
        return 2
    if not model.is_file() or not voices.is_file():
        print(json.dumps({"ok": False, "error": f"model files not found in {folder}"}))
        return 2
    if args.check:
        print(json.dumps({"ok": True}))
        return 0
    batch = json.loads(Path(args.batch).read_text(encoding="utf-8"))
    voice = batch.get("voice") or "af_heart"
    speed = float(batch.get("speed") or 1.0)
    engine = Kokoro(str(model), str(voices))
    known = set(engine.get_voices())
    if voice not in known:
        print(json.dumps({"ok": False, "error": f"unknown voice {voice}", "voices": sorted(known)}))
        return 3
    for item in batch["items"]:
        samples, rate = engine.create(item["text"], voice=voice, speed=speed, lang=LANG.get(voice[:1], "en-us"))
        Path(item["out"]).parent.mkdir(parents=True, exist_ok=True)
        soundfile.write(item["out"], samples, rate)
    print(json.dumps({"ok": True, "count": len(batch["items"])}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
