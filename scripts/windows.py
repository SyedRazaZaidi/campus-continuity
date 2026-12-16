"""Windows launcher for the portable distribution and a fresh GitHub checkout."""
import argparse
import asyncio
import hashlib
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import time
from urllib.request import build_opener, ProxyHandler
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = ROOT / "runtime"
STATE = ROOT / "var"
LOCK = ROOT / "backend" / "requirements-windows.txt"
UV = ("https://github.com/astral-sh/uv/releases/download/0.10.2/uv-x86_64-pc-windows-msvc.zip",
      "493ebbe0e06128d6ee4905e1ed5e2a433fb0f7cfc08b0eaca9fab4ca76778ae1")
LLAMA = ("https://github.com/ggml-org/llama.cpp/releases/download/b13171/llama-b13171-bin-win-cpu-x64.zip",
         "5d91f747a77f5418ba825ec7f6b7a51c31fdbada720a51ad6ba3c3982525fbef")
QWEN = ("https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/"
        "9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf?download=true",
        "74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db")
LOCAL = build_opener(ProxyHandler({}))


def checksum(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def download(source, destination):
    url, expected = source
    if destination.is_file() and checksum(destination) == expected:
        return
    partial = destination.with_suffix(".partial")
    print(f"  Downloading {destination.name} ...")
    subprocess.run(["curl.exe", "--fail", "--location", "--retry", "2", "--progress-bar",
                    "--proto", "=https", "--output", str(partial), url], check=True)
    if checksum(partial) != expected:
        raise RuntimeError(f"Checksum mismatch for {destination.name}. Please retry.")
    partial.replace(destination)


def dependencies():
    # A portable ZIP contains the wheels already installed in a single compressed tree.
    # Keeping it in one file avoids thousands of long paths in Explorer's Extract All.
    fingerprint = hashlib.sha256(LOCK.read_text().encode()).hexdigest()[:12]
    folder = RUNTIME / ("lib-" + fingerprint)
    marker = folder / ".ready"
    if not marker.is_file():
        bundle = RUNTIME / (folder.name + ".zip")
        if bundle.is_file():
            print("  Unpacking local libraries on first start. This can take a minute ...")
            with ZipFile(bundle) as archive:
                archive.extractall(folder)
        else:
            print("  First start from source. Downloading the Windows libraries ...")
            archive_path = RUNTIME / "uv.zip"
            download(UV, archive_path)
            with ZipFile(archive_path) as archive:
                archive.extract("uv.exe", RUNTIME)
            subprocess.run([str(RUNTIME / "uv.exe"), "pip", "install", "--python", sys.executable,
                            "--target", str(folder), "--only-binary", ":all:", "--link-mode", "copy",
                            "-r", str(LOCK)], check=True)
        marker.touch()
    sys.path[:0] = [str(ROOT / "backend"), str(folder)]
    # Keep the DLL directory handle alive through shutdown for late native imports.
    return os.add_dll_directory(str(folder))


def read_local(url, timeout=0.75):
    try:
        with LOCAL.open(url, timeout=timeout) as response:
            return json.load(response)
    except (ValueError, OSError):
        return None


def open_app(url):
    print(f"  Open {url} in your browser.")
    if os.environ.get("CONTINUITY_NO_BROWSER") != "1":
        try:
            os.startfile(url)
        except OSError:
            print("  Windows could not open the browser. Copy the address above.")


def free_socket(preferred):
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        listener.bind(("127.0.0.1", preferred))
    except OSError:
        listener.bind(("127.0.0.1", 0))
    return listener


def start_model():
    directory = STATE / "model"
    directory.mkdir(exist_ok=True)
    archive = directory / "llama-b13171.zip"
    weights = directory / "qwen.gguf"
    print("  Local AI mode. First use downloads about 520 MB of model files.")
    download(LLAMA, archive)
    download(QWEN, weights)
    binaries = directory / "b13171"
    if not (binaries / ".ready").is_file():
        with ZipFile(archive) as bundle:
            bundle.extractall(binaries)
        (binaries / ".ready").touch()
    with free_socket(3011) as reserve:
        port = reserve.getsockname()[1]
    base = f"http://127.0.0.1:{port}"
    print("  Loading the Qwen model on the CPU ...")
    with (STATE / "model.log").open("wb") as log:
        process = subprocess.Popen([
            str(binaries / "llama-server.exe"), "--model", str(weights), "--alias", "campus-qwen",
            "--host", "127.0.0.1", "--port", str(port), "--ctx-size", "4096", "--parallel", "2",
            "--threads", "3", "--n-gpu-layers", "0",
        ], cwd=binaries, stdout=log, stderr=subprocess.STDOUT)
    try:
        until = time.monotonic() + 120
        while process.poll() is None and time.monotonic() < until:
            if (read_local(base + "/health") or {}).get("status") == "ok":
                os.environ.update(CONTINUITY_MODEL_URL=base + "/v1", CONTINUITY_MODEL="campus-qwen",
                                  CONTINUITY_MODEL_BACKEND="llama.cpp")
                os.environ.pop("CONTINUITY_MODEL_KEY", None)
                return process
            time.sleep(.4)
        raise RuntimeError("Could not start Qwen. Check var/model.log or use START.bat for offline mode.")
    except BaseException:
        stop_model(process)
        raise


def stop_model(process):
    if process and process.poll() is None:
        process.terminate()
        process.wait(timeout=8)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--ai", action="store_true", help="Run the optional local Qwen model")
    args = parser.parse_args()
    os.chdir(ROOT)
    STATE.mkdir(exist_ok=True)
    os.environ.update(ANONYMIZED_TELEMETRY="false", CONTINUITY_DATA=str(STATE))
    active = STATE / "launcher-port.txt"
    if active.exists():
        try:
            port = int(active.read_text())
            if 1 <= port <= 65535:
                url = f"http://127.0.0.1:{port}"
                health = read_local(url + "/api/health")
                if isinstance(health, dict) and health.get("app") == "campus-continuity":
                    if args.ai and not health["modelConfigured"]:
                        raise RuntimeError("Close the running offline window before starting AI mode.")
                    print("  Campus Continuity is already running.")
                    open_app(url)
                    return
        except (ValueError, OSError):
            pass
    handle = dependencies()
    model = None
    try:
        if args.ai:
            model = start_model()
        # The interface has a Download project action. Prepare its source-only ZIP
        # without including this folder's runtime, saved sessions or model files.
        if not (ROOT / "dist" / "campus-continuity.zip").exists():
            subprocess.run([sys.executable, "-X", "utf8", "-B", str(ROOT / "scripts" / "package.py")],
                           check=False, stdout=subprocess.DEVNULL)
        print("  Starting the simulation ...")
        import uvicorn
        from continuity.api import app

        with free_socket(3000) as listener:
            port = listener.getsockname()[1]
            url = f"http://127.0.0.1:{port}"

            class LocalServer(uvicorn.Server):
                async def startup(self, sockets=None):
                    await super().startup(sockets=sockets)
                    if self.started:
                        active.write_text(str(port))
                        print("  Ready. Press Ctrl+C in this window to stop.")
                        await asyncio.to_thread(open_app, url)

            config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning", access_log=False)
            LocalServer(config).run(sockets=[listener])
    finally:
        stop_model(model)
        handle.close()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("  Campus Continuity stopped.")
