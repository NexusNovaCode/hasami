"""Word-level transcript as JSON on stdout. Uses faster-whisper if installed, else openai-whisper.

usage: transcribe.py AUDIO [--model small] [--language en]
Prints {"engine", "language", "words": [{"w", "s", "e"}]}.
"""
import argparse
import json
import sys


def with_faster_whisper(path, model_name, language):
    from faster_whisper import WhisperModel

    try:
        model = WhisperModel(model_name, device="auto", compute_type="auto")
        segments, info = model.transcribe(path, word_timestamps=True, language=language, vad_filter=True)
        segments = list(segments)
    except Exception:
        # No usable GPU, or a GPU library is missing: fall back to the processor.
        model = WhisperModel(model_name, device="cpu", compute_type="int8")
        segments, info = model.transcribe(path, word_timestamps=True, language=language, vad_filter=True)
        segments = list(segments)
    words = []
    for seg in segments:
        for w in seg.words or []:
            words.append({"w": w.word.strip(), "s": round(w.start, 3), "e": round(w.end, 3)})
    return {"engine": "faster-whisper", "language": info.language, "words": words}


def with_openai_whisper(path, model_name, language):
    import whisper

    model = whisper.load_model(model_name)
    result = model.transcribe(path, word_timestamps=True, language=language)
    words = []
    for seg in result.get("segments", []):
        for w in seg.get("words", []):
            words.append({"w": w["word"].strip(), "s": round(w["start"], 3), "e": round(w["end"], 3)})
    return {"engine": "openai-whisper", "language": result.get("language"), "words": words}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("audio")
    ap.add_argument("--model", default="small")
    ap.add_argument("--language", default=None)
    ap.add_argument("--check", action="store_true", help="only report which engine is installed")
    args = ap.parse_args()
    engine = None
    try:
        import faster_whisper  # noqa: F401

        engine = "faster-whisper"
    except ImportError:
        try:
            import whisper  # noqa: F401

            engine = "openai-whisper"
        except ImportError:
            pass
    if args.check:
        print(json.dumps({"engine": engine}))
        return 0 if engine else 3
    if not engine:
        print("No transcriber installed. Run: pip install faster-whisper", file=sys.stderr)
        return 3
    fn = with_faster_whisper if engine == "faster-whisper" else with_openai_whisper
    sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(fn(args.audio, args.model, args.language), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
