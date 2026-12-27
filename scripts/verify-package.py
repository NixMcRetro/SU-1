#!/usr/bin/env python3
"""Verify the complete archive against the exact checked-out Git tree."""
import hashlib
import pathlib
import subprocess
import sys
import zipfile

prefix = "StepUp-SU-1/"
commit = subprocess.check_output(["git", "rev-parse", "HEAD"]).strip()
entries = subprocess.check_output(["git", "ls-tree", "-r", "-z", "HEAD"]).split(b"\0")
expected = {}
for entry in filter(None, entries):
    meta, raw = entry.split(b"\t", 1)
    mode, kind, digest = meta.split()
    if kind != b"blob" or mode not in (b"100644", b"100755"):
        raise SystemExit("Unexpected non-regular Git entry")
    expected[prefix + raw.decode("utf-8")] = digest.decode()
with zipfile.ZipFile(sys.argv[1]) as z:
    if z.comment != commit or z.testzip() is not None:
        raise SystemExit("Archive commit or CRC mismatch")
    files = [i for i in z.infolist() if not i.is_dir()]
    if len(files) != len(expected) or {i.filename for i in files} != set(expected):
        raise SystemExit("Archive file list differs from tested Git tree")
    for info in files:
        data = z.read(info)
        digest = hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()
        if digest != expected[info.filename]:
            raise SystemExit("Git blob mismatch: " + info.filename)
    required = ["LICENSE", "README.md", "index.html", "style.css", "studio.css", "studio.js", "sounds.js", "src/exchange.browser.js", "src/assets.js", "src/borb-bank.js", "src/preview.js", "src/midi-export.js", "src/soundfont-export.js", "src/performance-export.js", "src/interface.js"]
    if not all(prefix + p in expected for p in required):
        raise SystemExit("Missing runtime or licence")
print("PASS: exact tested source archive, commit, CRC, all Git blobs, licence and runtime")
