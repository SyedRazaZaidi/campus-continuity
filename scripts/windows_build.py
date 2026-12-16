"""Assemble a private, offline Windows x64 runtime without running Windows installers."""
import hashlib
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zipfile import ZipFile, ZIP_DEFLATED, ZIP_STORED

ROOT = Path(__file__).resolve().parents[1]
PYTHON = "https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip"
PYTHON_HASH = "4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3"
LOCK = ROOT / "backend" / "requirements-windows.txt"


def add_runtime(archive):
    runtime = "campus-continuity/runtime/"
    fingerprint = hashlib.sha256(LOCK.read_text().encode()).hexdigest()[:12]
    with TemporaryDirectory(dir=ROOT / "dist") as temp:
        directory = Path(temp)
        binary = directory / "python.zip"
        with urlopen(PYTHON, timeout=90) as response:
            binary.write_bytes(response.read())
        if hashlib.sha256(binary.read_bytes()).hexdigest() != PYTHON_HASH:
            raise RuntimeError("Unexpected Windows Python archive hash.")
        with ZipFile(binary) as python:
            for name in python.namelist():
                archive.writestr(runtime + name, python.read(name))
        target = directory / "packages"
        subprocess.run([
            "uv", "pip", "install", "--target", str(target), "--link-mode", "copy",
            "--python-platform", "x86_64-pc-windows-msvc", "--python-version", "3.12",
            "--only-binary", ":all:", "-r", str(LOCK),
        ], check=True)
        bundle = directory / ("lib-" + fingerprint + ".zip")
        with ZipFile(bundle, "w", ZIP_DEFLATED, compresslevel=5) as libraries:
            for path in sorted(target.rglob("*")):
                relative = path.relative_to(target)
                if (not path.is_file() or relative.parts[0] in {"bin", "Scripts", ".lock"}
                        or "__pycache__" in relative.parts):
                    continue
                libraries.write(path, relative)
        archive.write(bundle, runtime + bundle.name, compress_type=ZIP_STORED)
