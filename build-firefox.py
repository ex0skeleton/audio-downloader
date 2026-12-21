"""Build Firefox AMO-ready MV3 package from extension/."""
import json
import os
import zipfile

ROOT = os.path.dirname(os.path.abspath(__file__))
EXT_DIR = os.path.join(ROOT, "extension")

manifest = json.load(open(os.path.join(EXT_DIR, "manifest.json"), encoding="utf-8"))
version = manifest["version"]
manifest["background"] = {"scripts": ["service-worker.js"]}
manifest["browser_specific_settings"] = {
    "gecko": {
        "id": "audio-catcher@ex0skeleton.github.io",
        "strict_min_version": "142.0",
        "data_collection_permissions": {"required": ["none"]},
    }
}

out_zip = os.path.join(ROOT, f"audio-catcher-firefox-v{version}.zip")
with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for root, _, files in sorted(os.walk(EXT_DIR)):
        for name in sorted(files):
            full = os.path.join(root, name)
            rel = os.path.relpath(full, EXT_DIR).replace(os.sep, "/")
            if rel == "manifest.json":
                zf.writestr("manifest.json", json.dumps(manifest, indent=2) + "\n")
            else:
                zf.write(full, rel)

print(f"Built {out_zip} ({os.path.getsize(out_zip)} bytes)")
