"""Pack the built ESM bundles and the declarations used by SDK consumers."""
import io
import json
from pathlib import Path
import tarfile

if __name__ == "__main__":
    package = json.loads(Path("package.json").read_text())
    package["dependencies"] = {"@types/d3": package["devDependencies"]["@types/d3"]}
    del package["scripts"], package["devDependencies"]
    payload = json.dumps(package, indent=2).encode()
    with tarfile.open("newmap-sdk.tgz", "w:gz") as archive:
        info = tarfile.TarInfo("package/package.json")
        info.size = len(payload)
        archive.addfile(info, io.BytesIO(payload))
        for path in [Path("LICENSE"), Path("NOTICE"), *sorted(Path("dist").rglob("*"))]:
            if path.name in {"LICENSE", "NOTICE"} or path.match("dist/data/*.json") or (path.name.endswith((".mjs", ".d.ts")) and ".test." not in path.name and path.name != "storage.d.ts" and not {"studio", "learn"} & set(path.parts)):
                archive.add(path, "package/" + str(path))
    # Everything needed to host the viewer and SDK from one folder.
    with tarfile.open("newmap-selfhost.tgz", "w:gz") as archive:
        for path in [Path("LICENSE"), Path("NOTICE"), *sorted(Path("dist").rglob("*"))]:
            if path.is_file() and path.name != "offline.html" and not path.name.endswith(".d.ts") and path.name != "SHA256SUMS":
                archive.add(path, "newmap/" + (path.name if path.name in {"LICENSE", "NOTICE"} else str(path.relative_to("dist"))))
