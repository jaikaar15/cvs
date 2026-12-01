#!/usr/bin/env python3
"""Fail if the separate storage-QA target leaked into an otherwise normal CVS bundle."""
import plistlib
import sys
from pathlib import Path

MARKERS = (b'CVSStorageQA', b'CVSQACommit', b'cvs.native-storage-qa.v1',
           b'/native-storage-qa/', b'CVS STORAGE QA', b'--disposable-account')
FORBIDDEN_NAMES = {'StorageHarness.swift', 'storage-ops.js', 'build-storage-qa.sh',
                   'check-storage.mjs', 'check-server.mjs', 'check-mac-gate.sh'}

def check_bundle(bundle):
    contents = Path(bundle) / 'Contents'
    info = plistlib.loads((contents / 'Info.plist').read_bytes())
    if info.get('CFBundleIdentifier') != 'local.cvs.simulator' or info.get('CFBundleExecutable') != 'CVS':
        raise ValueError('Expected a normal CVS app bundle')
    if any(key in info for key in ('CVSStorageQA', 'CVSQACommit')):
        raise ValueError('QA-only Info.plist key found')
    if not (contents / 'MacOS/CVS').is_file() or not (contents / 'Resources/site/index.html').is_file():
        raise ValueError('Missing CVS executable or packaged site')
    for path in contents.rglob('*'):
        if path.name in FORBIDDEN_NAMES:
            raise ValueError(f'QA-only file found: {path.relative_to(contents)}')
        if path.is_symlink() and not path.resolve().is_relative_to(contents.resolve()):
            raise ValueError(f'External bundle symlink found: {path.relative_to(contents)}')
        # Sparkle framework symlinks point within the bundle. Check each real file once.
        if not path.is_file() or path.is_symlink():
            continue
        with path.open('rb') as stream:
            tail = b''
            while chunk := stream.read(1024 * 1024):
                data = tail + chunk
                if any(marker in data for marker in MARKERS):
                    raise ValueError(f'QA marker found: {path.relative_to(contents)}')
                tail = data[-max(map(len, MARKERS)):]
    return info

if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('Usage: python3 native/qa/check-production-bundle.py /absolute/path/CVS.app')
    try:
        info = check_bundle(sys.argv[1])
        print(f"PASS: no storage-QA target in CVS {info.get('CFBundleShortVersionString')} build {info.get('CFBundleVersion')}")
    except (OSError, ValueError, plistlib.InvalidFileException) as error:
        sys.exit(f'FAIL: {error}')
