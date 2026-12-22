"""Remove the unused ImageMath implementation from the deployed wheel.

CVE-2026-137940 affects the native arithmetic operators. Keep the source and
notices in the source bundle. Retire this mitigation when upgrading Pillow.
"""
import importlib.util
from importlib import metadata
from pathlib import Path
import sys


def check():
    from PIL import Image, ImageOps
    if metadata.version("Pillow") != "13.0.0":
        raise RuntimeError("Reassess ImageMath and the two dependency audits on Pillow upgrade")
    for module in ("PIL.ImageMath", "PIL._imagingmath"):
        if importlib.util.find_spec(module) is not None:
            raise RuntimeError(f"{module} must be absent from the runtime")
    ImageOps.exif_transpose(Image.new("RGB", (1, 1)))


if __name__ == "__main__":
    if sys.argv[1:] == ["--remove"]:
        if metadata.version("Pillow") != "13.0.0":
            raise RuntimeError("Unexpected Pillow version")
        for module in ("PIL.ImageMath", "PIL._imagingmath"):
            target = Path(importlib.util.find_spec(module).origin)
            if target.parent.name != "PIL" or not target.is_relative_to(Path(sys.prefix)):
                raise RuntimeError("Unexpected install location")
            target.unlink()
    check()
