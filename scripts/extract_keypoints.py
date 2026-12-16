#!/usr/bin/env python3
"""Extract hand keypoints from an MP4 video into the app's MediaPipe JSON format.

Free / open-source stack: MediaPipe Hands + OpenCV. The output JSON is loaded
as-is by the mobile app ("Load keypoints / video export…") and by the importer
in ``src/adapters/keypointImport.ts``.

Install (one-off):
    pip install mediapipe opencv-python

Usage:
    python scripts/extract_keypoints.py --input my_test.mp4 --output out.json
    python scripts/extract_keypoints.py -i clip.mp4 -o out.json --hand Right --max-frames 300

Output format (array, one object per processed frame):
    [
      {
        "frameIndex": 0,
        "timestampMs": 0,
        "landmarks": [ {"x": .., "y": .., "z": .., "visibility": ..}, ... 21 ]
      },
      ...
    ]

Coordinates are normalized to 0..1 (MediaPipe's native space). The app can
further normalize pixel data, fill gaps and correct orientation, so this script
keeps the raw tracker output faithful.
"""

import argparse
import json
import sys


def eprint(*args):
    print(*args, file=sys.stderr)


def extract(input_path, output_path, hand_pref, max_frames, min_det_conf, min_track_conf):
    try:
        import cv2  # type: ignore
        import mediapipe as mp  # type: ignore
    except ImportError as exc:  # pragma: no cover - runtime dependency
        eprint("Missing dependency. Install with: pip install mediapipe opencv-python")
        eprint(f"Import error: {exc}")
        return 2

    cap = cv2.VideoCapture(input_path)
    if not cap.isOpened():
        eprint(f"Could not open video: {input_path}")
        return 1

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    mp_hands = mp.solutions.hands

    frames = []
    frame_index = 0
    processed = 0

    with mp_hands.Hands(
        static_image_mode=False,
        max_num_hands=2,
        min_detection_confidence=min_det_conf,
        min_tracking_confidence=min_track_conf,
    ) as hands:
        while True:
            ok, frame_bgr = cap.read()
            if not ok:
                break

            timestamp_ms = int(round((frame_index / fps) * 1000.0))
            frame_rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
            result = hands.process(frame_rgb)

            chosen = None
            if result.multi_hand_landmarks:
                if (
                    hand_pref in ("Left", "Right")
                    and result.multi_handedness
                    and len(result.multi_handedness) == len(result.multi_hand_landmarks)
                ):
                    for lm, handed in zip(
                        result.multi_hand_landmarks, result.multi_handedness
                    ):
                        label = handed.classification[0].label
                        if label == hand_pref:
                            chosen = lm
                            break
                if chosen is None:
                    chosen = result.multi_hand_landmarks[0]

            if chosen is not None:
                landmarks = [
                    {
                        "x": round(float(p.x), 6),
                        "y": round(float(p.y), 6),
                        "z": round(float(p.z), 6),
                        "visibility": 1.0,
                    }
                    for p in chosen.landmark
                ]
                frames.append(
                    {
                        "frameIndex": frame_index,
                        "timestampMs": timestamp_ms,
                        "landmarks": landmarks,
                    }
                )
                processed += 1

            frame_index += 1
            if max_frames and processed >= max_frames:
                break

    cap.release()

    if not frames:
        eprint("No hand detected in any frame; nothing written.")
        return 1

    with open(output_path, "w", encoding="utf-8") as fh:
        json.dump(frames, fh, indent=2)
        fh.write("\n")

    eprint(
        f"Wrote {len(frames)} frame(s) at ~{fps:.1f} fps "
        f"(scanned {frame_index}) -> {output_path}"
    )
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("-i", "--input", required=True, help="Input MP4 video path")
    parser.add_argument("-o", "--output", required=True, help="Output JSON path")
    parser.add_argument(
        "--hand",
        choices=["Left", "Right", "any"],
        default="any",
        help="Prefer a specific hand (MediaPipe handedness label); default: any",
    )
    parser.add_argument(
        "--max-frames",
        type=int,
        default=0,
        help="Stop after N frames with a detected hand (0 = all)",
    )
    parser.add_argument("--min-detection-confidence", type=float, default=0.5)
    parser.add_argument("--min-tracking-confidence", type=float, default=0.5)
    args = parser.parse_args()

    return extract(
        args.input,
        args.output,
        args.hand,
        args.max_frames,
        args.min_detection_confidence,
        args.min_tracking_confidence,
    )


if __name__ == "__main__":
    raise SystemExit(main())
