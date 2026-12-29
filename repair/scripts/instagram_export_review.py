"""Offline Factory Instagram evidence review. No archive upload or publication writes."""
import hashlib
import json
import re
import zipfile
from pathlib import Path


def caption_key(title):
    try:
        title = title.encode("latin1").decode("utf8")
    except UnicodeError:
        pass
    body = re.sub("[^a-z0-9]", "", title.lower().split("#")[0])
    if not body:
        raise ValueError("Missing caption evidence")
    return hashlib.sha256(body.encode()).hexdigest()


def read_posts(path, username):
    if not re.fullmatch(r"[a-z0-9_.]+", username) or not Path(path).name.startswith(
            "instagram-" + username + "-"):
        raise ValueError("Unexpected export account")
    with zipfile.ZipFile(path) as archive:
        names = archive.namelist()
        if len(names) > 5000 or sum(x.file_size for x in archive.infolist()) > 4_000_000_000:
            raise ValueError("Archive exceeds inspection budget")
        if len(names) != len(set(names)) or archive.testzip() is not None:
            raise ValueError("Duplicate or corrupt archive members")
        pages = {}
        for name in names:
            match = re.fullmatch(r"your_instagram_activity/media/posts_([1-9][0-9]*)\.json", name)
            if match:
                pages[int(match[1])] = name
        if not pages or sorted(pages) != list(range(1, len(pages) + 1)):
            raise ValueError("Missing post pages")
        posts = []
        for name in pages.values():
            if archive.getinfo(name).file_size > 16000000:
                raise ValueError("Post metadata exceeds inspection budget")
            for post in json.loads(archive.read(name)):
                media = post["media"]
                if not media or any(item["uri"] not in names for item in media):
                    raise ValueError("Missing media")
                posts.append((post["creation_timestamp"],
                              caption_key(post.get("title") or media[0]["title"])))
        return posts


def reconcile(posts, published, start, end):
    """Use one profile's canonical published carousel rows for [start,end) UTC."""
    if start >= end or not published or not posts:
        raise ValueError("Insufficient coverage")
    known = {row["n"]: row for row in published}
    if len(known) != len(published) or len({row["owner"] for row in published}) != 1:
        raise ValueError("Ambiguous output or account")
    if any(not start <= r["t"] < end for r in published):
        raise ValueError("Unexpected publication window")
    matched = set()
    unresolved = 0
    for timestamp, key in posts:
        candidates = [n for n, r in known.items()
                      if r["c"] == key and abs(timestamp - r["t"]) <= 300]
        if (not start <= timestamp < end or len(candidates) != 1
                or candidates[0] in matched):
            unresolved += 1
        else:
            matched.add(candidates[0])
    return {"matched": len(matched), "unresolved": unresolved,
            "missing": sorted(set(known) - matched),
            "inventory_balanced": not unresolved and len(matched) == len(known),
            "retry_authorized": False}


def assess(path, inventory):
    """Keep account inventory and the target's dispatch evidence independent."""
    owner = inventory["owner"]
    rows = inventory["published"]
    if not owner or any(row["owner"] != owner for row in rows):
        raise ValueError("Wrong profile")
    posts = read_posts(path, inventory["username"])
    result = reconcile(posts, rows, inventory["start"], inventory["end"])
    targets = {}
    for target in inventory["targets"]:
        n = target["n"]
        if n in targets or target["owner"] != owner:
            raise ValueError("Duplicate or cross-profile target")
        blocks = []
        if not result["inventory_balanced"]:
            blocks.append("incomplete_export_inventory")
        if not inventory["start"] <= target["first"] <= target["last"] < inventory["end"]:
            blocks.append("outside_export_window")
        if not target["captions"] or any(key in target["captions"] for _, key in posts):
            blocks.append("caption_unresolved")
        if n in {r["n"] for r in rows}:
            blocks.append("already_published")
        if target.get("ambiguous_child") is not False:
            blocks.append("child_receipts_unresolved")
        if target.get("slides_verified") is not True:
            blocks.append("slide_evidence_incomplete")
        if target.get("history_verified") is not True:
            blocks.append("provider_history_unresolved")
        targets[n] = blocks
    if not targets:
        raise ValueError("No targets")
    with open(path, "rb") as source:
        result["archive_sha256"] = hashlib.file_digest(source, "sha256").hexdigest()
    result["review_blockers"] = targets
    return result


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("inventory", type=Path, help="Local canonical profile snapshot (JSON)")
    args = parser.parse_args()
    print(json.dumps(assess(args.archive, json.loads(args.inventory.read_text(encoding="utf8")))))
