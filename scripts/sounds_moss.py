"""Sounds from words with MOSS-SoundEffect v2 (Apache-2.0), on this computer. Run it with the model's own Python.

    python sounds_moss.py MODEL_FOLDER LIST.json        LIST: [{"out": "a.wav", "prompt": "...", "seconds": 2, "seed": 1}]
"""
import json
import os
import sys
import wave

os.environ.setdefault("TORCHDYNAMO_DISABLE", "1")


def main():
    import numpy as np
    import torch
    from moss_soundeffect_v2 import MossSoundEffectPipeline

    with open(sys.argv[2], encoding="utf-8") as f:
        asked = json.load(f)
    pipe = MossSoundEffectPipeline.from_pretrained(sys.argv[1], torch_dtype=torch.bfloat16, device="cuda")
    for a in asked:
        torch.manual_seed(int(a["seed"]))
        audio = pipe(prompt=a["prompt"], seconds=float(a["seconds"]), num_inference_steps=50, cfg_scale=4.0)
        audio = audio.detach().cpu().float()
        samples = np.clip((audio[0] if audio.ndim == 3 else audio).numpy().T, -1, 1)
        with wave.open(a["out"], "wb") as w:
            w.setnchannels(samples.shape[1])
            w.setsampwidth(2)
            w.setframerate(pipe.sample_rate)
            w.writeframes((samples * 32767).astype("<i2").tobytes())


if __name__ == "__main__":
    main()
