"""Pack the built ESM bundles and the declarations used by SDK consumers."""
import io
import json
from pathlib import Path
import tarfile

if __name__ == "__main__":
    package = json.loads(Path("package.json").read_text())
    package["dependencies"] = {"@types/d3": package["devDependencies"]["@types/d3"]}
    # The repository root is private so that it cannot be published by accident; this package can be.
    del package["scripts"], package["devDependencies"], package["private"]
    package |= {
        "description": "Interactive maps for any page: flat map, globe and streets in one engine. No account or API key.",
        "keywords": ["map", "maps", "globe", "geojson", "routes", "travel", "maplibre", "d3", "embed", "offline"],
        "homepage": "https://newmap.online/",
        "repository": {"type": "git", "url": "git+https://github.com/HiAi-gg/newmap.git"},
        "bugs": {"url": "https://github.com/HiAi-gg/newmap/issues"},
        "publishConfig": {"access": "public"},
    }
    payload = json.dumps(package, indent=2).encode()
    with tarfile.open("newmap-sdk.tgz", "w:gz") as archive:
        info = tarfile.TarInfo("package/package.json")
        info.size = len(payload)
        archive.addfile(info, io.BytesIO(payload))
        for path in [Path("LICENSE"), Path("NOTICE"), Path("README.md"), *sorted(Path("dist").rglob("*"))]:
            if path.name in {"LICENSE", "NOTICE", "README.md"} or (path.match("dist/data/*.json") and path.name != "examples.json") or (path.name.endswith((".mjs", ".d.ts")) and ".test." not in path.name and path.name != "storage.d.ts" and not {"studio", "learn"} & set(path.parts)):
                if path.name == "README.md":
                    readme = path.read_text().replace("https://github.com/HiAi-gg/newmap/releases/latest/download/newmap-sdk.tgz", package["name"]).encode()
                    info = tarfile.TarInfo("package/README.md")
                    info.size = len(readme)
                    archive.addfile(info, io.BytesIO(readme))
                    continue
                archive.add(path, "package/" + str(path))
    # Everything needed to host the viewer and SDK from one folder.
    with tarfile.open("newmap-selfhost.tgz", "w:gz") as archive:
        for path in [Path("LICENSE"), Path("NOTICE"), *sorted(Path("dist").rglob("*"))]:
            if path.is_file() and path.name not in {"offline.html", "native.mjs", "react-native.mjs"} and not path.name.endswith(".d.ts") and path.name != "SHA256SUMS":
                archive.add(path, "newmap/" + (path.name if path.name in {"LICENSE", "NOTICE"} else str(path.relative_to("dist"))))
