"""Download and convert reusable pictures for a Wonder Atlas JSON content pack."""

import argparse
import hashlib
import html
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from urllib.error import HTTPError
from urllib.parse import parse_qs, quote, unquote, urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zipfile import ZIP_DEFLATED, ZipFile


SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
LIMIT = 15 * 1024 * 1024
USER_AGENT = "WonderAtlas/1.1 (https://dj-wonder-atlas.vinm286.chatgpt.site/)"
COMMONS_CACHE = {}
LOCAL_WEBP = re.compile(r"media/(?:[a-z0-9_-]+/)*[a-z0-9_-]+\.webp")


def check_image_url(url):
    parts = urlsplit(url)
    if not (
        parts.scheme == "https" and parts.hostname and
        parts.username is None and parts.password is None and parts.port is None
    ):
        raise ValueError("Use an HTTPS image URL.")


class ProviderRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        check_image_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def commons_title(url):
    parts = urlsplit(url)
    path = unquote(parts.path)
    if parts.hostname == "commons.wikimedia.org":
        title = parse_qs(parts.query).get("title", [""])[0] if path == "/w/index.php" else path.removeprefix("/wiki/")
        for prefix in ("File:", "Special:FilePath/", "Special:Redirect/file/"):
            if title.casefold().startswith(prefix.casefold()):
                return "File:" + title[len(prefix):]
    if parts.hostname == "upload.wikimedia.org" and path.startswith("/wikipedia/commons/"):
        segments = path.removeprefix("/wikipedia/commons/").split("/")
        if segments[0] == "thumb":
            segments = segments[1:]
        if len(segments) >= 3 and re.fullmatch(r"[0-9a-f]{2}", segments[1]):
            return "File:" + segments[2]
    return None


def commons_info(url, opener):
    """Image info for a Commons file: download URLs, description page and extmetadata (author, license)."""
    title = commons_title(url)
    if not title:
        return None
    if title in COMMONS_CACHE:
        return COMMONS_CACHE[title]
    query = urlencode({"action": "query", "format": "json", "formatversion": 2,
                       "redirects": 1, "titles": title, "prop": "imageinfo",
                       "iiprop": "url|extmetadata", "iiurlwidth": 1280,
                       "iiextmetadatafilter": "Artist|Credit|LicenseShortName|UsageTerms"})
    request = Request("https://commons.wikimedia.org/w/api.php?" + query, headers={"User-Agent": USER_AGENT})
    try:
        with opener.open(request, timeout=12) as response:
            pages = json.loads(response.read(512 * 1024))["query"]["pages"]
        info = next((page["imageinfo"][0] for page in pages if page.get("imageinfo")), {})
    except (KeyError, OSError, ValueError):
        return {}
    COMMONS_CACHE[title] = info
    return info


def plain(value):
    text = re.sub(r"<[^>]+>", " ", value or "")
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def commons_credit(info):
    """(credit page, "Author, License") from Commons metadata, or (None, None)."""
    meta = info.get("extmetadata", {}) if info else {}
    author = plain(meta.get("Artist", {}).get("value")) or plain(meta.get("Credit", {}).get("value"))
    license_name = plain(meta.get("LicenseShortName", {}).get("value")) or plain(meta.get("UsageTerms", {}).get("value"))
    page = info.get("descriptionurl") if info else None
    if not page or urlsplit(page).scheme != "https" or not license_name:
        return None, None
    author = author[:160].rstrip()
    return page, f"{author}, {license_name}" if author else license_name


def fill_commons_credit(image, opener):
    """Fill missing image.source / image.credit for a Wikimedia Commons download."""
    if not isinstance(image, dict) or not isinstance(image.get("download"), str):
        return
    if all(isinstance(image.get(key), str) and image[key].strip() for key in ("source", "credit")):
        return
    if not commons_title(image["download"]):
        return
    page, credit = commons_credit(commons_info(image["download"], opener))
    if page and not (isinstance(image.get("source"), str) and image["source"].strip()):
        image["source"] = page
    if credit and not (isinstance(image.get("credit"), str) and image["credit"].strip()):
        image["credit"] = credit


def commons_thumbs(title, widths=(1280, 960, 500)):
    """Resized copies on thumb.wikimedia.org, by address (see scripts/wikimedia.mjs): no API call, never a
    huge original, and not rate-limited like the API and upload.wikimedia.org."""
    name = title.removeprefix("File:").replace(" ", "_")
    name = name[:1].upper() + name[1:]
    md5 = hashlib.md5(name.encode()).hexdigest()
    enc = quote(name, safe="")
    urls = []
    for width in widths:
        thumb = f"{width}px-{enc}"
        if name.lower().endswith(".svg"):
            thumb += ".png"
        elif re.search(r"\.tiff?$", name, re.I):
            thumb = f"lossy-page1-{thumb}.jpg"
        urls.append(f"https://thumb.wikimedia.org/wikipedia/commons/thumb/{md5[0]}/{md5[:2]}/{enc}/{thumb}")
    return urls


def image_candidates(url, opener):
    title = commons_title(url)
    if not title:
        return [url]
    thumbs = commons_thumbs(title)
    info = commons_info(url, opener) or {}
    resolved = [info[key] for key in ("thumburl", "url") if urlsplit(info.get(key, "")).hostname == "upload.wikimedia.org"]
    if urlsplit(url).hostname == "upload.wikimedia.org":
        resolved.append(url)
    return list(dict.fromkeys(thumbs + resolved))


def download_image(url, opener):
    check_image_url(url)
    request = Request(url, headers={"User-Agent": USER_AGENT, "Accept": "image/jpeg,image/png,image/webp,image/avif"})
    with opener.open(request, timeout=20) as response:
        if response.headers.get_content_type() not in {"image/jpeg", "image/png", "image/webp", "image/avif"}:
            raise ValueError("The download URL did not return a supported image.")
        raw = response.read(LIMIT + 1)
    if len(raw) > LIMIT:
        raise ValueError("Image exceeds 15 MiB. Choose a smaller source image.")
    return raw


def convert_image(url, directory):
    check_image_url(url)
    opener = build_opener(ProviderRedirect())
    for candidate in image_candidates(url, opener):
        try:
            return encode_image(download_image(candidate, opener), directory)
        except HTTPError as error:
            issue = f"Image provider returned HTTP {error.code}."
        except subprocess.SubprocessError:
            issue = "The image could not be decoded or converted."
        except ValueError as error:
            issue = str(error)
        except OSError:
            issue = "The image download could not be completed."
    raise ValueError(issue)


def encode_image(raw, directory):
    source = directory / "download"
    target = directory / "picture.webp"
    target.unlink(missing_ok=True)
    source.write_bytes(raw)
    subprocess.run([
        "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
        "-protocol_whitelist", "file", "-max_pixels", "36000000", "-i", str(source),
        "-frames:v", "1", "-vf", "scale=1600:1600:force_original_aspect_ratio=decrease",
        "-c:v", "libwebp", "-quality", "86", "-threads", "1", str(target),
    ], check=True, timeout=35, stderr=subprocess.PIPE)
    if not target.exists() or not target.stat().st_size:
        raise ValueError("The image did not contain a decodable frame.")
    return target.read_bytes()


def ident(value):
    if not isinstance(value, str) or len(value) > 96 or not SLUG.fullmatch(value):
        raise ValueError("Use stable lowercase IDs made of letters, numbers and hyphens.")
    return value


def read_local_webp(path, distribution):
    if not isinstance(path, str) or not LOCAL_WEBP.fullmatch(path):
        raise ValueError("Use a checked-in WebP path under dist/media.")
    file = (distribution / path).resolve()
    if not file.is_relative_to(distribution.resolve()) or not file.is_file() or file.stat().st_size > LIMIT:
        raise ValueError("The checked-in WebP is missing or too large.")
    content = file.read_bytes()
    if content[:4] != b"RIFF" or content[8:12] != b"WEBP":
        raise ValueError("The checked-in image is not a WebP file.")
    return content


def pack_images(pack, output, sections_dir, warnings, distribution=None):
    if pack.get("version") != 1 or not 1 <= len(pack["sections"]) <= 8:
        raise ValueError("A version-one pack needs one to eight sections.")
    cards = [(ident(section["id"]), card) for section in pack["sections"]
             for shelf in section["shelves"] for card in shelf["cards"]]
    if not 1 <= len(cards) <= 60:
        raise ValueError("A pack needs one to sixty cards.")
    seen = set()
    for _, card in cards:
        card_id = ident(card["id"])
        if card_id in seen:
            raise ValueError(f"Duplicate card ID {card_id}.")
        seen.add(card_id)
    published = []
    with TemporaryDirectory(prefix="atlas-image-") as temporary, ZipFile(output, "w", ZIP_DEFLATED) as archive:
        for section in pack["sections"]:
            section_id = ident(section["id"])
            path = sections_dir / f"{section_id}.json"
            old = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {"shelves": []}
            existing = {card["id"] for shelf in old["shelves"] for card in shelf["cards"] if card.get("image", {}).get("file")}
            skipped = set()
            for shelf in section["shelves"]:
                retained = []
                for card in shelf["cards"]:
                    card_id = card["id"]
                    image = card.get("image")
                    if image is None and card_id in existing:
                        retained.append(card)
                        continue
                    try:
                        fill_commons_credit(image, build_opener(ProviderRedirect()))
                        if not isinstance(image, dict) or not all(isinstance(image.get(key), str) and image[key].strip()
                            for key in ("alt", "source", "credit")):
                            raise ValueError("An image URL, alt text, source and credit are required "
                                             "(source and credit are read from Wikimedia Commons when it is the download).")
                        if ("download" in image) == ("file" in image):
                            raise ValueError("Provide one image download or a checked-in WebP file.")
                        credit = urlsplit(image["source"])
                        if credit.scheme != "https" or not credit.hostname or credit.username or credit.password:
                            raise ValueError("The image credit needs a valid HTTPS source.")
                        if "file" in image and distribution is not None:
                            read_local_webp(image["file"], distribution)
                            retained.append(card)
                            continue
                        elif isinstance(image.get("download"), str) and image["download"].strip():
                            picture = convert_image(image["download"], Path(temporary))
                        else:
                            raise ValueError("An image download URL is required.")
                    except (ValueError, OSError, subprocess.SubprocessError) as error:
                        if card_id in existing:
                            card.pop("image", None)
                            retained.append(card)
                            warnings.append(f"{card_id}: kept its existing image. {error}")
                        else:
                            skipped.add(card_id)
                            warnings.append(f"{card_id}: skipped. {error}")
                        continue
                    checksum = hashlib.sha256(picture).hexdigest()[:12]
                    image.pop("download", None)
                    image["file"] = f"media/{section_id}/{card_id}-{checksum}.webp"
                    archive.writestr(image["file"], picture)
                    retained.append(card)
                shelf["cards"] = retained
            section["shelves"] = [shelf for shelf in section["shelves"] if shelf["cards"]]
            if section.get("featured") and skipped:
                remaining = [card_id for card_id in section["featured"] if card_id not in skipped]
                section.pop("featured")
                if remaining:
                    section["featured"] = remaining
            if section["shelves"]:
                published.append(section)
        if not published:
            raise ValueError("No cards could be imported. " + " ".join(warnings)[:650])
        pack["sections"] = published
        archive.writestr("pack.json", json.dumps(pack, ensure_ascii=False))
    return len(cards), sum(len(shelf["cards"]) for section in published for shelf in section["shelves"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pack", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--report", type=Path)
    parser.add_argument("--allow-repo-images", action="store_true")
    parser.add_argument("--distribution", type=Path)
    args = parser.parse_args()
    warnings = []
    try:
        root = Path(__file__).resolve().parent.parent
        submitted, retained = pack_images(json.loads(args.pack.read_text(encoding="utf-8")), args.output,
                                          root / "content" / "sections", warnings,
                                          args.distribution or (root / "dist" if args.allow_repo_images else None))
    except (ValueError, KeyError, TypeError, OSError) as error:
        parser.exit(1, f"Content pack failed: {error}\n")
    print(f"Image ingestion retained {retained} of {submitted} cards. {len(warnings)} image warning(s).")
    for warning in warnings:
        print(warning)
    if args.report is not None:
        args.report.write_text("\n".join(warnings), encoding="utf-8")


if __name__ == "__main__":
    main()
