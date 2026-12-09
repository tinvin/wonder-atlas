"""Exchange GitHub workflow identity for a bounded Wonder Atlas release or intake operation."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


ORIGIN = "https://dj-wonder-atlas.vinm286.chatgpt.site"
AUDIENCE = ORIGIN + "/atlas-release"
CHUNK_SIZE = 10 * 1024 * 1024
ASSET_TYPES = {"html", "css", "js", "webmanifest", "png", "webp", "jpg", "jpeg",
               "avif", "svg", "mp3", "m4a", "ico", "json", "gif", "woff2", "txt"}


def read_response(request):
    try:
        with urlopen(request, timeout=80) as response:
            return json.load(response)
    except HTTPError as error:
        body = error.read(2048)
        try:
            detail = json.loads(body).get("error")
        except (ValueError, AttributeError):
            detail = None
        raise RuntimeError(f"HTTP {error.code}: {detail or 'request rejected'}") from None


def auth_token():
    url = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"] + "&" + urlencode({"audience": AUDIENCE})
    return read_response(Request(url, headers={
        "Authorization": "Bearer " + os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]
    }))["value"]


def api(path, method="GET", data=None, token=None):
    body_type = "application/octet-stream" if isinstance(data, (bytes, bytearray)) else "application/json"
    if data is not None and body_type == "application/json":
        data = json.dumps(data, separators=(",", ":")).encode()
    return read_response(Request(ORIGIN + "/api/atlas-ci/" + path, data=data, method=method, headers={
        "Authorization": "Bearer " + (token or auth_token()), "Content-Type": body_type,
        "User-Agent": "WonderAtlasCI/1.0 (GitHub Actions; tinvin/wonder-atlas)"
    }))


def public_files(directory):
    for file in sorted(directory.rglob("*")):
        route = file.relative_to(directory)
        if any(part.startswith(".") for part in route.parts) or route.parts[0] in {"server", "client"}:
            continue
        if file.is_file() and not file.is_symlink() and file.suffix.lower().lstrip(".") in ASSET_TYPES:
            yield route, file


def pack(directory, destination):
    destination.mkdir(parents=True, exist_ok=True)
    manifest = {}
    chunk = bytearray()
    items = []

    def flush():
        if not items:
            return
        checksum = hashlib.sha256(chunk).hexdigest()
        (destination / checksum).write_bytes(chunk)
        for path, offset, length in items:
            manifest[path] = {"shard": checksum, "offset": offset, "length": length}
        chunk.clear()
        items.clear()

    for route, file in public_files(directory):
        data = file.read_bytes()
        if not 0 < len(data) <= CHUNK_SIZE:
            raise ValueError(f"Unsupported asset size: {route}")
        if len(chunk) + len(data) > CHUNK_SIZE:
            flush()
        items.append(("/" + route.as_posix(), len(chunk), len(data)))
        chunk.extend(data)
    flush()
    (destination / "manifest.json").write_text(json.dumps({"files": manifest}, separators=(",", ":")))
    print(f"Packaged {len(manifest)} public files.")


def publish(directory):
    manifest = json.loads((directory / "manifest.json").read_text())
    for checksum in sorted({entry["shard"] for entry in manifest["files"].values()}):
        api("shards/" + checksum, "PUT", (directory / checksum).read_bytes())
    epoch = api("publish", "POST", manifest)
    if epoch["source"] != os.environ["GITHUB_SHA"]:
        raise RuntimeError("Production did not report the expected source commit.")
    print(f"Published GitHub run {epoch['run']} at {epoch['publishedAt']}.")


def sync_feedback():
    items = api("feedback")["items"]
    if not items:
        print("No pending feedback.")
        return

    def gh(*args, **kwargs):
        return subprocess.run(["gh", *args], text=True, check=True, capture_output=True, **kwargs).stdout

    gh("label", "create", "atlas-feedback", "--color", "7057ff",
       "--description", "Photo and narration feedback from Wonder Atlas", "--force")
    pages = gh("api", "--paginate", "--slurp",
               "repos/tinvin/wonder-atlas/issues?state=all&labels=atlas-feedback&per_page=100")
    existing = {}
    for page in json.loads(pages):
        for issue in page:
            marker = re.search(r"(?m)^<!-- atlas-feedback:([a-f0-9]{32}) -->$", issue.get("body") or "")
            if marker:
                existing[marker[1]] = issue["number"]

    for report in items:
        report_id = report["id"]
        if report_id not in existing:
            label = f"{report['kind'].capitalize()} {report['reason']}"
            name = " ".join(report["title"].split())
            route = report.get("route", "")
            link = f"\n\n[Open in Wonder Atlas]({ORIGIN}/{route})" if route else ""
            # Indent the JSON as code so reporter notes render as literal text.
            details = "\n".join("    " + line for line in json.dumps(report, ensure_ascii=False, indent=2).splitlines())
            body = f"<!-- atlas-feedback:{report_id} -->\n\n{details}{link}\n"
            result = gh("issue", "create", "--title", f"{label} — {name}"[:220],
                        "--label", "atlas-feedback", "--body-file", "-", input=body)
            existing[report_id] = int(result.strip().rsplit("/", 1)[-1])
        api("feedback/" + report_id, "POST", {"issue": existing[report_id]})
        print(f"Feedback delivered to issue #{existing[report_id]}.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    task = parser.add_subparsers(dest="action", required=True)
    task.add_parser("feedback")
    build = task.add_parser("pack")
    build.add_argument("directory", type=Path)
    build.add_argument("destination", type=Path)
    for action in ("publish", "queue"):
        command = task.add_parser(action)
        command.add_argument("directory", type=Path)
        if action == "queue":
            command.add_argument("--id", default="")
    receipt = task.add_parser("receipt")
    receipt.add_argument("id")
    receipt.add_argument("status", choices=("importing", "publishing", "live", "failed"))
    receipt.add_argument("--detail", default="")
    args = parser.parse_args()
    if args.action == "pack":
        pack(args.directory, args.destination)
    elif args.action == "publish":
        publish(args.directory)
    elif args.action == "feedback":
        sync_feedback()
    elif args.action == "queue":
        if args.id and not re.fullmatch(r"[a-f0-9]{64}", args.id):
            parser.error("--id must be a Wonder Atlas receipt ID")
        items = api("queue/" + args.id if args.id else "queue")["items"]
        args.directory.mkdir(parents=True, exist_ok=True)
        for item in items:
            (args.directory / (item["id"] + ".json")).write_text(json.dumps(item["pack"]))
        print(f"{len(items)} queued content pack(s).")
    else:
        api("queue/" + args.id, "POST", {
            "status": args.status, "run": os.environ["GITHUB_RUN_ID"], "detail": args.detail
        })


if __name__ == "__main__":
    main()
