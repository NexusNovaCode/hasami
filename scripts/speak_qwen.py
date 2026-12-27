"""Speak text with Qwen3-TTS, an open text-to-speech model (Apache 2.0), in a voice made from a description.

    python speak_qwen.py --batch batch.json

batch.json: {"describe": "A warm woman in her thirties...", "ref": "voice.wav", "items": [{"text": "...", "out": "a.wav"}]}

The first time, the description is turned into a voice: one line is recorded to "ref". Every video after that is
spoken in the voice of that recording, so it stays the same person. Delete the file to get a new one.

Needs the packages qwen-tts and soundfile, and torch for your graphics card. The two models (about 4 GB each) are
downloaded from Hugging Face the first time. The words are not sent anywhere.
"""

import argparse
import json
import sys
from pathlib import Path

LINE = (
    "Okay, here is something I never noticed until last week. It was right there the whole time, "
    "and once you see it, you can't stop seeing it. So, how does it actually work?"
)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--batch", required=True)
    args = parser.parse_args()
    batch = json.loads(Path(args.batch).read_text(encoding="utf-8"))
    try:
        import soundfile
        import torch
        from qwen_tts import Qwen3TTSModel
    except Exception as err:
        print(json.dumps({"ok": False, "error": f"package missing: {err}"}))
        return 2
    gpu = torch.cuda.is_available()
    options = {"device_map": "cuda:0" if gpu else "cpu", "dtype": torch.bfloat16 if gpu else torch.float32}
    ref = Path(batch["ref"])
    if not ref.is_file():
        model = Qwen3TTSModel.from_pretrained("Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", **options)
        wavs, rate = model.generate_voice_design(text=LINE, instruct=batch["describe"], language="English")
        ref.parent.mkdir(parents=True, exist_ok=True)
        part = ref.with_suffix(".part.wav")
        soundfile.write(str(part), wavs[0], rate)
        part.replace(ref)
        del model
        if gpu:
            torch.cuda.empty_cache()
    model = Qwen3TTSModel.from_pretrained("Qwen/Qwen3-TTS-12Hz-1.7B-Base", **options)
    voice = model.create_voice_clone_prompt(ref_audio=str(ref), ref_text=LINE)
    # "Auto" lets the model hear which language the words are in.
    wavs, rate = model.generate_voice_clone(
        text=[i["text"] for i in batch["items"]],
        language=["Auto"] * len(batch["items"]),
        voice_clone_prompt=voice,
    )
    for item, wav in zip(batch["items"], wavs):
        soundfile.write(item["out"], wav, rate)
    print(json.dumps({"ok": True, "count": len(batch["items"])}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
