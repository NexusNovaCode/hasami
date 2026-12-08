"""One matte tool, for MediaPipe: cut the person out of a video as a grey video, white where the person is.

Hasami installs nothing for this. You install mediapipe and a model yourself and point matte.command at this script
(docs/MATTING.md lists this and other tools, with their licences).

    python matte.py --check --model MODEL
    python matte.py --in talk.mp4 --out talk.matte.mp4 --model MODEL --ffmpeg FFMPEG --ffprobe FFPROBE

MODEL is a MediaPipe model file: the selfie segmenter (selfie_segmenter.tflite, small and fast) or a pose
landmarker (pose_landmarker_*.task, slower, also finds the body). Both are Apache 2.0 and run on this computer.
Needs the package mediapipe and numpy. Frames go through ffmpeg pipes, so nothing but the matte is written.
Prints one JSON line per progress step and a last line {"done": true, "frames": n}.
"""

import argparse
import json
import subprocess
import sys

import numpy as np


def segmenter(model):
    from mediapipe.tasks import python as mp_python
    from mediapipe.tasks.python import vision

    base = mp_python.BaseOptions(model_asset_path=model)
    if model.endswith(".task") and "pose" in model:
        opts = vision.PoseLandmarkerOptions(
            base_options=base, running_mode=vision.RunningMode.VIDEO, output_segmentation_masks=True, num_poses=1
        )
        lm = vision.PoseLandmarker.create_from_options(opts)

        def run(image, ms):
            res = lm.detect_for_video(image, ms)
            return res.segmentation_masks[0].numpy_view() if res.segmentation_masks else None

        return run
    opts = vision.ImageSegmenterOptions(
        base_options=base, running_mode=vision.RunningMode.VIDEO, output_confidence_masks=True
    )
    seg = vision.ImageSegmenter.create_from_options(opts)

    def run(image, ms):
        res = seg.segment_for_video(image, ms)
        # The selfie segmenter gives one mask: the person's confidence.
        return res.confidence_masks[-1].numpy_view() if res.confidence_masks else None

    return run


def probe(ffprobe, path):
    out = subprocess.run(
        [ffprobe, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate",
         "-of", "json", path],
        capture_output=True, text=True, check=True,
    ).stdout
    s = json.loads(out)["streams"][0]
    num, den = s["r_frame_rate"].split("/")
    return int(s["width"]), int(s["height"]), float(num) / float(den or 1)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--in", dest="src")
    p.add_argument("--out")
    p.add_argument("--model", required=True)
    p.add_argument("--ffmpeg", default="ffmpeg")
    p.add_argument("--ffprobe", default="ffprobe")
    p.add_argument("--check", action="store_true")
    a = p.parse_args()

    import mediapipe as mp

    run = segmenter(a.model)
    if a.check:
        print(json.dumps({"ok": True, "mediapipe": mp.__version__}))
        return

    w, h, fps = probe(a.ffprobe, a.src)
    # The model sees a smaller frame: faster, and its edge is soft anyway. The matte is scaled back up by ffmpeg.
    sw = 512 if w >= h else int(round(512 * w / h / 2) * 2)
    sh = int(round(sw * h / w / 2) * 2)
    dec = subprocess.Popen(
        [a.ffmpeg, "-v", "error", "-i", a.src, "-vf", f"scale={sw}:{sh}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        stdout=subprocess.PIPE,
    )
    enc = subprocess.Popen(
        [a.ffmpeg, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{sw}x{sh}", "-r", str(fps),
         "-i", "-", "-vf", f"scale={w}:{h}:flags=bicubic,gblur=sigma=1.2", "-c:v", "libx264", "-crf", "18",
         "-pix_fmt", "yuv420p", a.out],
        stdin=subprocess.PIPE,
    )
    size = sw * sh * 3
    n = 0
    prev = None
    while True:
        buf = dec.stdout.read(size)
        if len(buf) < size:
            break
        frame = np.frombuffer(buf, np.uint8).reshape(sh, sw, 3)
        image = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(frame))
        mask = run(image, int(n * 1000 / fps))
        m = np.zeros((sh, sw), np.float32) if mask is None else np.asarray(mask, np.float32).reshape(sh, sw)
        # A little memory from the frame before keeps the edge from flickering.
        prev = m if prev is None else 0.65 * m + 0.35 * prev
        enc.stdin.write((np.clip(prev, 0, 1) * 255).astype(np.uint8).tobytes())
        n += 1
        if n % 30 == 0:
            print(json.dumps({"frames": n}), flush=True)
    enc.stdin.close()
    enc.wait()
    dec.wait()
    if enc.returncode != 0:
        sys.exit("ffmpeg could not write the matte")
    print(json.dumps({"done": True, "frames": n}), flush=True)


if __name__ == "__main__":
    main()
