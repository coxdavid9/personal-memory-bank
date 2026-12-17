"""Optional local speaker gate using OpenUltron. No audio files or cloud calls."""
import base64
import sys


def permitted(audio, voice):
    score = voice.score(audio)
    return score is not None and voice.THRESHOLD <= score <= 1.001


def main():
    import numpy as np
    from ultron import voice_id
    rate = int(sys.argv[1])
    if not 8000 <= rate <= 96000 or not voice_id.active():
        return 1
    raw = base64.b64decode(sys.stdin.readline(8000000).strip(), validate=True)
    signal = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768
    if not 0.4 * rate <= len(signal) <= 30 * rate:
        return 1
    samples = np.interp(np.arange(0, len(signal), rate / 16000), np.arange(len(signal)), signal)
    return 0 if permitted(samples.astype(np.float32), voice_id) else 1


if __name__ == "__main__":
    sys.exit(main())
