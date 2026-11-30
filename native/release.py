#!/usr/bin/env python3
"""Build a signed CVS release and delta updates, then optionally publish to GitHub."""
import argparse
import json
import os
import re
import subprocess
import shutil
import tempfile
import urllib.parse
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPARKLE = ROOT / "native/vendor/Sparkle/bin"
CONFIG = ROOT / "native/updates.json"
NS = "{http://www.andymatuschak.org/xml-namespaces/sparkle}"

def run(*args, capture=False, **kwargs):
    return subprocess.run([str(arg) for arg in args], check=True, text=True,
                          stdout=subprocess.PIPE if capture else None, cwd=ROOT, **kwargs)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("version", help="New version, e.g. 0.2.1")
    parser.add_argument("notes", type=Path, help="Release notes text file")
    parser.add_argument("--publish", action="store_true", help="Publish the prepared release on GitHub")
    args = parser.parse_args()
    if not re.fullmatch(r"\d+\.\d+\.\d+", args.version):
        parser.error("Use a three-part numeric version.")
    notes = args.notes.resolve()
    if not notes.is_file():
        parser.error("Release notes file is missing.")
    config = json.loads(CONFIG.read_text())
    repo = config["repository"]
    if not re.fullmatch(r"[\w.-]+/[\w.-]+", repo):
        parser.error("Configure the downloads repository in native/updates.json first.")
    gh = ROOT / "native/vendor/gh"
    if not gh.is_file():
        gh = Path("gh")
    run(gh, "auth", "status")
    run(ROOT / "native/fetch-sparkle.sh")
    public_key = run(SPARKLE / "generate_keys", "--account", config["signingAccount"], "-p", capture=True).stdout.strip()
    if public_key != config["publicKey"]:
        raise RuntimeError("The Keychain signing key does not match the app's public key.")
    releases = json.loads(run(gh, "api", f"repos/{repo}/releases?per_page=100", capture=True).stdout)
    stable = [release for release in releases if not release["draft"] and not release["prerelease"]]
    if any(release["tag_name"] == "v" + args.version for release in stable):
        raise RuntimeError("This version is already published. Choose a newer version.")
    cache = ROOT / ".releases"
    cache.mkdir(exist_ok=True)
    # Regenerate from the published feed, never a stale local preview.
    old_feed = cache / "appcast.xml"
    if not stable and old_feed.exists():
        old_feed.unlink()
    if stable:
        latest = stable[0]["tag_name"].removeprefix("v")
        if tuple(map(int, args.version.split("."))) <= tuple(map(int, latest.split("."))):
            raise RuntimeError("The new version must be newer than the current release.")
        run(gh, "release", "download", stable[0]["tag_name"], "--repo", repo,
            "--pattern", "appcast.xml", "--dir", cache, "--clobber")
    for release in stable[:5]:
        for asset in release["assets"]:
            name = asset["name"]
            if re.fullmatch(r"CVS-\d+\.\d+\.\d+\.zip", name) and not (cache / name).exists():
                run(gh, "release", "download", release["tag_name"], "--repo", repo, "--pattern", name, "--dir", cache)
    previous_builds = [int(item.text) for item in ET.parse(old_feed).iter(NS + "version")] if old_feed.exists() else []
    build = max(previous_builds + [int(config["build"]) - 1]) + 1
    env = dict(os.environ, CVS_VERSION=args.version, CVS_BUILD=str(build))
    env["PATH"] = str(Path.home() / ".local/node/bin") + os.pathsep + env["PATH"]
    run("npm", "test", env=env)
    app = cache / "build/CVS.app"
    run(ROOT / "native/build.sh", app, env=env)
    archive = cache / f"CVS-{args.version}.zip"
    if archive.exists():
        archive.unlink()
    run("ditto", "-c", "-k", "--keepParent", app, archive)
    prefix = f"https://github.com/{repo}/releases/download/v{args.version}/"
    # Use only published baselines and this version. An abandoned local build
    # must never become a feed entry or a patch baseline.
    with tempfile.TemporaryDirectory(prefix=".feed-", dir=cache) as temporary:
        feed_dir = Path(temporary)
        if old_feed.exists():
            shutil.copy2(old_feed, feed_dir / "appcast.xml")
        selected = {archive.name}
        selected.update(asset["name"] for release in stable[:5] for asset in release["assets"]
                        if re.fullmatch(r"CVS-\d+\.\d+\.\d+\.zip", asset["name"]))
        for name in selected:
            os.link(cache / name, feed_dir / name)
        (feed_dir / f"CVS-{args.version}.txt").write_text(notes.read_text())
        run(SPARKLE / "generate_appcast", "--account", config["signingAccount"],
            "--download-url-prefix", prefix, "--maximum-deltas", "5",
            "--maximum-versions", "6", "--embed-release-notes", feed_dir)
        feed = ET.parse(feed_dir / "appcast.xml")
        current = [item for item in feed.iter("item") if item.findtext(NS + "version") == str(build)]
        if len(current) != 1 or current[0].findtext(NS + "shortVersionString") != args.version:
            raise RuntimeError("Generated feed does not contain exactly one matching release.")
        assets = [old_feed]
        for enclosure in feed.iter("enclosure"):
            url = enclosure.attrib["url"]
            if url.startswith(prefix):
                file = feed_dir / Path(urllib.parse.urlparse(url).path).name
                signature = enclosure.attrib[NS + "edSignature"]
                run("xcrun", "swift", ROOT / "native/verify-update.swift", config["publicKey"],
                    file, signature)
                destination = cache / file.name
                if file.name not in selected:
                    shutil.copy2(file, destination)
                assets.append(destination)
        if archive not in assets:
            raise RuntimeError("The new archive is missing from the release feed.")
        shutil.copy2(feed_dir / "appcast.xml", old_feed)
    run(ROOT / "native/build-installer.sh")
    assets.append(cache / "CVS-Installer.zip")
    print("Verified release assets")
    for file in assets:
        print(f"  {file.name}  {file.stat().st_size / 1024**2:.2f} MiB")
    if args.publish:
        tag = "v" + args.version
        drafts = {release["tag_name"]: release for release in releases if release["draft"]}
        if tag not in drafts:
            run(gh, "release", "create", tag, "--repo", repo, "--draft",
                "--title", f"CVS {args.version}", "--notes-file", notes)
        run(gh, "release", "upload", tag, *assets, "--repo", repo, "--clobber")
        run(gh, "release", "edit", tag, "--repo", repo, "--draft=false", "--latest",
            "--title", f"CVS {args.version}", "--notes-file", notes)
        config.update(version=args.version, build=build)
        CONFIG.write_text(json.dumps(config, indent=2) + "\n")
        print(f"Published https://github.com/{repo}/releases/tag/{tag}")
    else:
        print("Prepared locally. Re-run with --publish to upload and activate this release.")

if __name__ == "__main__":
    main()
