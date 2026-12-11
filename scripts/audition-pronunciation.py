"""Generate baseline/candidate pairs using the unchanged production recorder."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
from pronunciation import load_entries, resolve

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--name", action="append", default=[])
    args = parser.parse_args()
    engine = Path(os.environ.get("ATLAS_KOKORO_DIR", Path.home()/".cache/wonder-atlas-kokoro"))
    python = os.environ.get("ATLAS_KOKORO_PYTHON", str(engine/"venv/bin/python"))
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    jobs = []
    manifest = []
    for i, entry in enumerate(load_entries()):
        name = entry[0]
        if args.name and name.casefold() not in {n.casefold() for n in args.name}:
            continue
        contexts = (("name", name), ("sentence", f"You can learn about {name} in the Atlas."))
        for context, original in contexts:
            for variant in ("baseline", "candidate"):
                filename = f"{i:02d}-{context}-{variant}.mp3"
                job = {"id": "section:audition-"+filename, "file": filename, "text": original}
                if variant == "candidate":
                    job["phonemeParts"] = resolve(original, (entry,), audition=True)
                jobs.append(job)
                manifest.append({"name": name, "context": context, "variant": variant, **job})
    if not jobs:
        parser.error("No dictionary names matched")
    subprocess.run([python, str(Path(__file__).with_name("narrate.py")), str(engine), str(output)],
                   input=json.dumps(jobs), text=True, check=True)
    (output/"manifest.json").write_text(json.dumps(manifest, indent=2)+"\n")
    print(f"Recorded {len(jobs)} comparison clips in {output}")

if __name__ == "__main__":
    main()
