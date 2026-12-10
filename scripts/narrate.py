"""Render only requested clips with the Atlas's existing Kokoro Heart voice."""
import ctypes
import errno
import io
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
from tempfile import NamedTemporaryFile
from pronunciation import phonemize_parts

PROFILE = json.loads(Path(__file__).with_name('narration-voice.json').read_text())


def block_network():
    """Apply a local-only syscall policy before loading the inference engine."""
    seccomp = ctypes.CDLL('libseccomp.so.2')
    seccomp.seccomp_init.argtypes = [ctypes.c_uint32]
    seccomp.seccomp_init.restype = ctypes.c_void_p
    seccomp.seccomp_syscall_resolve_name.argtypes = [ctypes.c_char_p]
    seccomp.seccomp_rule_add.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.c_int, ctypes.c_uint]
    seccomp.seccomp_load.argtypes = [ctypes.c_void_p]
    seccomp.seccomp_release.argtypes = [ctypes.c_void_p]
    rules = seccomp.seccomp_init(0x7FFF0000)
    if not rules:
        raise RuntimeError('Could not initialize offline narration.')
    try:
        for operation in (b'socket', b'connect', b'sendto', b'sendmsg', b'sendmmsg'):
            number = seccomp.seccomp_syscall_resolve_name(operation)
            if seccomp.seccomp_rule_add(rules, 0x00050000 | errno.EPERM, number, 0):
                raise RuntimeError('Could not restrict ' + operation.decode())
        if seccomp.seccomp_load(rules):
            raise RuntimeError('Could not enable offline narration.')
    finally:
        seccomp.seccomp_release(rules)
    try:
        test_socket = socket.socket()
    except PermissionError:
        return
    test_socket.close()
    raise RuntimeError('Narration requires offline execution.')


def render(model_dir, output_dir):
    block_network()
    import numpy as np
    import onnxruntime as ort
    ort.disable_telemetry_events()
    from kokoro_onnx import Kokoro

    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(
        str(model_dir / PROFILE['model']), sess_options=options, providers=['CPUExecutionProvider'])
    narrator = Kokoro.from_session(session, str(model_dir / PROFILE['voices']))

    for job in json.load(sys.stdin):
        lang = PROFILE['language']
        parts = job.get('phonemeParts')
        speech = phonemize_parts(parts, narrator.tokenizer, lang) if parts else job['text']
        waveform, rate = narrator.create(
            speech, voice=PROFILE['voice'], speed=PROFILE['speed'], lang=lang,
            is_phonemes=bool(parts))
        minimum_seconds = 0.35 if job['id'].startswith(('section:', 'heading:', 'reading:', 'quiz-', 'passport-')) else 1
        if len(waveform) < minimum_seconds * rate or not np.isfinite(waveform).all():
            raise ValueError('Invalid or incomplete clip for ' + job['id'])
        destination = output_dir / job['file']
        with NamedTemporaryFile(dir=destination.parent, suffix='.mp3', delete=False) as temp:
            temporary = Path(temp.name)
        try:
            subprocess.run([
                'ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(rate),
                '-ac', '1', '-i', '-', '-af', 'loudnorm=I=-22.5:TP=-2.5:LRA=9',
                '-ar', '24000', '-codec:a', 'libmp3lame', '-b:a', '48k', str(temporary)
            ], input=waveform.astype(np.float32).tobytes(), check=True)
            temporary.replace(destination)
        finally:
            temporary.unlink(missing_ok=True)


def worker_count(jobs):
    """Each engine uses two threads, so run one worker per two cores (override: ATLAS_NARRATION_WORKERS)."""
    wanted = os.environ.get('ATLAS_NARRATION_WORKERS')
    workers = int(wanted) if wanted and wanted.isdigit() else (os.cpu_count() or 2) // 2
    return max(1, min(workers, len(jobs) // 4))


if __name__ == '__main__':
    model_dir, output_dir = Path(sys.argv[1]), Path(sys.argv[2])
    if '--worker' in sys.argv:
        render(model_dir, output_dir)
    else:
        jobs = json.load(sys.stdin)
        workers = worker_count(jobs)
        if workers == 1:
            sys.stdin = io.StringIO(json.dumps(jobs))
            render(model_dir, output_dir)
        else:
            # Share the clips round-robin between engines; every clip still gets its own file.
            children = [subprocess.Popen(
                [sys.executable, __file__, str(model_dir), str(output_dir), '--worker'],
                stdin=subprocess.PIPE, text=True) for _ in range(workers)]
            for index, child in enumerate(children):
                child.stdin.write(json.dumps(jobs[index::workers]))
                child.stdin.close()
            sys.exit(1 if any([child.wait() for child in children]) else 0)
