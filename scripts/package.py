"""Create the portable source and evidence bundle without including local run state."""
import argparse
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / "dist" / "campus-continuity.zip"
REQUIRED = (
    "START.bat", "START-WITH-AI.bat", "scripts/windows.py", "backend/requirements-windows.txt",
    "README.md", "web/dist/index.html", "docs/technical-report.pdf", "docs/architecture.svg", "docs/presentation-guide.md",
    "evidence/benchmark-model.csv", "evidence/benchmark-model.json",
    "evidence/hall-closure-model.json", "evidence/memory-control.json",
    "evidence/memory-recall.json", "evidence/console-view.png", "evidence/reflection-trace.png",
    "web/public/assets/campus-tour.mp4", "web/dist/assets/campus-tour.mp4",
    "evidence/room-inspection.png", "evidence/direct-message.png", "evidence/mobile-campus.png",
    "evidence/overview.png", "evidence/agent-network.png", "evidence/benchmark-view.png",
    "evidence/campus-atlas.png", "evidence/analytics-view.png", "evidence/communication-flow.png",
    "evidence/infrastructure-cascade-comparison.json", "evidence/south-transfer-comparison.json",
    "evidence/portal-outage-comparison.json",
)
EXCLUDED = {"node_modules", "__pycache__", ".DS_Store", ".env", ".venv", "runtime"}

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--windows", action="store_true", help="Bundle offline Python and Windows dependencies")
args = parser.parse_args()

missing = [name for name in REQUIRED if not (ROOT / name).is_file()]
if missing:
    raise SystemExit("Missing package inputs: " + ", ".join(missing))

DESTINATION.parent.mkdir(exist_ok=True)
temporary = DESTINATION.with_suffix(".tmp")
entries = [ROOT / name for name in ("README.md", ".gitignore", ".gitattributes", "START.bat", "START-WITH-AI.bat")]
for directory in ("backend", "web", "docs", "evidence", "scripts"):
    entries.extend(
        file for file in (ROOT / directory).rglob("*")
        if file.is_file() and not file.is_symlink() and not file.name.startswith(".env")
        and not EXCLUDED.intersection(file.relative_to(ROOT).parts)
    )
with ZipFile(temporary, "w", compression=ZIP_DEFLATED, compresslevel=6) as archive:
    for file in sorted(entries):
        archive.write(file, Path("campus-continuity") / file.relative_to(ROOT))
    if args.windows:
        from windows_build import add_runtime
        add_runtime(archive)
temporary.replace(DESTINATION)
print(DESTINATION)
