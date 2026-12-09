"""Import a Wonder Atlas content pack without running code from the pack."""

import argparse
import fcntl
import hashlib
import json
import os
from datetime import datetime
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory, gettempdir
from zipfile import BadZipFile, ZipFile


ROOT = Path(__file__).resolve().parent.parent
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
IMAGE_PATH = re.compile(r"media/(?:[a-z0-9][a-z0-9._-]*/)*[a-z0-9][a-z0-9._-]*\.(?:png|webp|jpe?g|avif)", re.I)
SECTION_FIELDS = {"id", "title", "intro", "parent", "order", "featured", "status", "shelves"}
CARD_FIELDS = {"id", "title", "description", "fact", "source", "image", "narration", "status", "provenance"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def put_json(path, data):
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def copy_image(archive, path, staged):
    require(isinstance(path, str) and IMAGE_PATH.fullmatch(path), f"Invalid image file {path!r}")
    destination = staged / "dist" / path
    try:
        image = archive.getinfo(path)
    except KeyError:
        require(destination.is_file(), f"Missing image in the pack: {path}")
        return
    with archive.open(image) as source:
        if destination.is_file():
            require(destination.read_bytes() == source.read(), f"Image already exists: {path}. Use a new filename.")
        else:
            destination.parent.mkdir(parents=True, exist_ok=True)
            with destination.open("wb") as output:
                shutil.copyfileobj(source, output)


def validate_provenance(value):
    require(isinstance(value, dict) and value.keys() == {"model", "generatedAt"},
            "Supply provenance with a specific model and a UTC generatedAt timestamp.")
    model, generated_at = value["model"], value["generatedAt"]
    require(isinstance(model, str) and model == model.strip()
            and re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9 ._+:/()-]{0,79}", model)
            and not re.fullmatch(r"unknown|unspecified|n/?a|chatgpt", model, re.I), "Invalid provenance model.")
    require(isinstance(generated_at, str)
            and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{3})?Z", generated_at),
            "Invalid UTC generatedAt timestamp.")
    return datetime.fromisoformat(generated_at.replace("Z", "+00:00"))


def merge_pack(archive, staged, allow_legacy=False):
    require(len(archive.namelist()) == len(set(archive.namelist())), "The ZIP contains duplicate paths.")
    pack = json.loads(archive.read("pack.json"))
    require(isinstance(pack, dict) and pack.get("version") == 1, "Expected content pack version 1.")
    provenance = pack.get("provenance")
    if "provenance" in pack or not allow_legacy:
        validate_provenance(provenance)
    sections = pack.get("sections")
    require(isinstance(sections, list) and sections, "The pack needs a nonempty sections array.")
    hubs = pack.get("hubs", [])
    require(isinstance(hubs, list), "Pack hubs must be a list.")
    for hub in hubs:
        require(isinstance(hub, dict) and hub.keys() <= {"id", "title", "cover"} and isinstance(hub.get("title"), str)
                and hub["title"].strip(), "A hub needs an id and a title, and optionally a cover.")
        hub_id = hub.get("id")
        require(isinstance(hub_id, str) and SLUG.fullmatch(hub_id), f"Invalid hub id: {hub_id!r}")
        require(not (staged / "content" / "sections" / f"{hub_id}.json").exists(), f"Hub {hub_id} is already a section.")
        hub_path = staged / "content" / "hubs" / f"{hub_id}.json"
        hub_path.parent.mkdir(parents=True, exist_ok=True)
        put_json(hub_path, {**(read_json(hub_path) if hub_path.is_file() else {}), **hub})
    seen_sections = set()
    seen_cards = set()
    for incoming in sections:
        require(isinstance(incoming, dict) and incoming.keys() <= SECTION_FIELDS, "Invalid section fields.")
        section_id = incoming.get("id")
        require(isinstance(section_id, str) and SLUG.fullmatch(section_id), f"Invalid section id: {section_id!r}")
        require(section_id not in seen_sections, f"Duplicate section in pack: {section_id}")
        seen_sections.add(section_id)
        path = staged / "content" / "sections" / f"{section_id}.json"
        section = read_json(path) if path.is_file() else {"id": section_id, "shelves": []}
        section.update({key: value for key, value in incoming.items() if key not in {"id", "shelves"}})
        shelves = incoming.get("shelves")
        require(isinstance(shelves, list) and shelves, f"Supply shelves for {section_id}.")
        by_name = {shelf["title"]: shelf for shelf in section["shelves"]}
        card_locations = {card["id"]: (shelf, card) for shelf in section["shelves"] for card in shelf["cards"]}
        for data in shelves:
            require(isinstance(data, dict) and data.keys() == {"title", "cards"}, "Invalid shelf fields.")
            title, cards = data["title"], data["cards"]
            require(isinstance(title, str) and title.strip() and isinstance(cards, list) and cards, "A shelf needs a title and cards.")
            if title not in by_name:
                by_name[title] = {"title": title, "cards": []}
                section["shelves"].append(by_name[title])
            shelf = by_name[title]
            for card in cards:
                require(isinstance(card, dict) and card.keys() <= CARD_FIELDS, "Invalid card fields.")
                card_id = card.get("id")
                require(isinstance(card_id, str) and SLUG.fullmatch(card_id), f"Invalid card id: {card_id!r}")
                require(card_id not in seen_cards, f"Duplicate card in pack: {card_id}")
                seen_cards.add(card_id)
                old_shelf, old_card = card_locations.get(card_id, (None, {}))
                incoming_provenance = card.get("provenance", provenance)
                if "provenance" in card:
                    validate_provenance(incoming_provenance)
                if old_provenance := old_card.get("provenance"):
                    if incoming_provenance is None or validate_provenance(incoming_provenance) < validate_provenance(old_provenance):
                        continue
                merged = {**old_card, **card}
                if incoming_provenance is not None:
                    merged["provenance"] = incoming_provenance
                if "image" in card:
                    require(isinstance(card["image"], dict), f"Invalid image for {card_id}")
                    merged["image"] = {**old_card.get("image", {}), **card["image"]}
                    copy_image(archive, merged["image"].get("file"), staged)
                if old_shelf is shelf:
                    shelf["cards"][shelf["cards"].index(old_card)] = merged
                else:
                    if old_shelf is not None:
                        old_shelf["cards"].remove(old_card)
                    shelf["cards"].append(merged)
        put_json(path, section)


# Pictures and clips are content-addressed and never rewritten in place (new files get new names), so
# the staging copy hardlinks them instead of copying ~200 MB per import. Everything else is copied,
# because the import rewrites JSON and scripts in place.
LINKED = ("dist/audio", "dist/media")


def stage_checkout(staged):
    def copy(source, target):
        if any(Path(source).is_relative_to(ROOT / directory) for directory in LINKED):
            try:
                os.link(source, target)
                return target
            except OSError:
                pass
        return shutil.copy2(source, target)
    for directory in ("content", "dist", "scripts"):
        shutil.copytree(ROOT / directory, staged / directory, copy_function=copy)


def unchanged(path, original):
    try:
        if os.path.samefile(path, original):
            return True
    except OSError:
        return False
    return path.read_bytes() == original.read_bytes()


def changed_paths(staged):
    paths = [staged / filename for filename in (
        "dist/index.html", "dist/atlas-content.js", "content/narration-lock.json", "content/catalog-index.tsv"
    )]
    for directory in ("content/sections", "content/hubs", "dist/media", "dist/audio"):
        paths.extend(path for path in (staged / directory).rglob("*") if path.is_file())
    for path in paths:
        relative = path.relative_to(staged)
        original = ROOT / relative
        if not original.is_file() or not unchanged(path, original):
            yield relative


def apply(staged, changes):
    originals = {}
    try:
        for relative in changes:
            target = ROOT / relative
            originals[target] = target.read_bytes() if target.exists() else None
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(staged / relative, target)
    except OSError:
        for target, previous in originals.items():
            if previous is None:
                target.unlink(missing_ok=True)
            else:
                target.write_bytes(previous)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pack", type=Path, help="ZIP with pack.json and any referenced media files")
    parser.add_argument("--check", action="store_true", help="Render and validate without copying changes into the checkout")
    parser.add_argument("--allow-legacy-provenance", action="store_true",
                        help="Replay GitHub packs grandfathered by the content check")
    args = parser.parse_args()
    lock_name = hashlib.sha256(str(ROOT).encode()).hexdigest()[:16]
    lock_path = Path(gettempdir()) / f"wonder-atlas-import-{lock_name}.lock"
    try:
        with lock_path.open("a") as lock, TemporaryDirectory(prefix="wonder-atlas-pack-") as temp, ZipFile(args.pack) as archive:
            fcntl.flock(lock, fcntl.LOCK_EX)
            staged = Path(temp)
            stage_checkout(staged)
            merge_pack(archive, staged, args.allow_legacy_provenance)
            for command in ("narrate", "check"):
                subprocess.run(["node", "scripts/content.mjs", command], cwd=staged, check=True)
            changes = list(changed_paths(staged))
            if not args.check:
                apply(staged, changes)
            print(f"{'Validated' if args.check else 'Imported'} {len(changes)} changed files.")
            for relative in changes:
                print(relative)
    except (ValueError, KeyError, BadZipFile, OSError, subprocess.CalledProcessError) as error:
        print(f"Content pack failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
