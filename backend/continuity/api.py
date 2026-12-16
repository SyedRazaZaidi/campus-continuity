"""HTTP entry point for live execution, replay, and comparison evidence."""
from asyncio import Queue, get_running_loop, to_thread
from dataclasses import asdict
import json
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from typing import Literal

from .domain import EDGES, POLICIES, ROOMS, SCENARIOS, STAFF
from .model import ChatModel, ModelError
from .storage import Policies, Store
from .strategies import METHODS
from .workflow import execute

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "web" / "dist"
DATA = Path(os.environ.get("CONTINUITY_DATA", str(ROOT / "var")))
store = Store(DATA)
policies = Policies(DATA)
model = ChatModel()
app = FastAPI(title="Campus Continuity", version="3.0.0", description="Multi-agent exam recovery simulator.")


class RunRequest(BaseModel):
    scenario: str = "hall-closure"
    method: str = "reflect"
    engine: Literal["model", "rules"] = "rules"
    staged: bool = True
    memory: bool = True
    support: bool = True
    seed: int = Field(default=31, ge=0, le=100000)
    scope: str = Field(default="console", pattern=r"^[a-zA-Z0-9_-]{1,64}$")


@app.get("/api/config")
def config():
    return {
        "scenarios": [{**asdict(case), "studentCount": sum(c.total for c in case.cohorts)} for case in SCENARIOS.values()],
        "rooms": [asdict(room) for room in ROOMS.values()],
        "staff": STAFF, "edges": EDGES, "policies": POLICIES,
        "methods": [{"id": key, "name": label, "description": description}
                    for key, (label, description) in METHODS.items()],
        "modelAvailable": model.available, "model": model.name if model.available else None,
    }


@app.get("/api/health")
def health():
    return {"status": "ok", "app": "campus-continuity", "modelConfigured": model.available}


def check_request(request):
    if request.scenario not in SCENARIOS or request.method not in METHODS:
        raise HTTPException(422, "Choose a supported scenario and reasoning method.")
    if request.engine == "model" and not model.available:
        raise HTTPException(409, "The server has no model endpoint configured.")


def run_request(request, sink=None):
    case = SCENARIOS[request.scenario]
    return execute(case, request.method, request.engine, request.seed, request.staged and case.staggable, request.memory,
                   store, policies, model, request.scope, sink=sink, support=request.support)


@app.post("/api/runs")
def create_run(request: RunRequest):
    check_request(request)
    try:
        return run_request(request)
    except ModelError as error:
        raise HTTPException(502, str(error)) from error


@app.post("/api/run-stream")
async def stream_run(request: RunRequest):
    check_request(request)
    loop = get_running_loop()
    queue = Queue()

    def publish(record):
        loop.call_soon_threadsafe(queue.put_nowait, record)

    def worker():
        try:
            result = run_request(request, lambda event: publish({"event": event}))
            publish({"result": result})
        except ModelError as error:
            publish({"error": str(error)})
        except Exception:
            import logging
            logging.exception("Simulation error")
            publish({"error": "The simulator stopped unexpectedly. Check the server log."})
        finally:
            publish(None)

    async def generate():
        import asyncio
        task = asyncio.create_task(to_thread(worker))
        try:
            while (record := await queue.get()) is not None:
                yield json.dumps(record, ensure_ascii=False) + "\n"
        finally:
            await task

    return StreamingResponse(generate(), media_type="application/x-ndjson",
                             headers={"X-Accel-Buffering": "no", "Cache-Control": "no-store"})


@app.get("/api/runs")
def history():
    return store.history()


@app.get("/api/runs/{run_id}")
def get_run(run_id: str):
    result = store.get(run_id)
    if result is None:
        raise HTTPException(404, "Run not found.")
    return result


@app.get("/api/benchmark")
def benchmark():
    for name in ("benchmark-model.json", "benchmark-rules.json"):
        result = ROOT / "evidence" / name
        if result.is_file():
            return json.loads(result.read_text())
    return {"summary": [], "runs": [], "cases": [], "repeats": 0, "engine": None, "model": None}


@app.get("/api/benchmark.csv")
def benchmark_csv():
    for name in ("benchmark-model.csv", "benchmark-rules.csv"):
        result = ROOT / "evidence" / name
        if result.is_file():
            return FileResponse(result, filename=name, media_type="text/csv")
    raise HTTPException(404, "Benchmark results are unavailable.")


EXAMPLES = {
    "reflection": "hall-closure-model.json",
    "infrastructure": "infrastructure-cascade-comparison.json",
    "mobility": "south-transfer-comparison.json",
    "notification": "portal-outage-comparison.json",
}


def example_data(key):
    path = ROOT / "evidence" / EXAMPLES[key]
    if not path.is_file():
        raise HTTPException(404, "This archived example is unavailable.")
    return json.loads(path.read_text())


@app.get("/api/examples/{example}")
def example(example: Literal["reflection", "infrastructure", "mobility", "notification"]):
    return example_data(example)


@app.get("/api/impact")
def impact():
    controls = []
    for key in ("infrastructure", "mobility", "notification"):
        path = ROOT / "evidence" / EXAMPLES[key]
        if not path.is_file():
            continue
        pair = example_data(key)["pair"]
        before, after = pair["disabled"], pair["enabled"]
        controls.append({
            "id": key, "scenario": after["scenario"], "baseline": before["assessment"]["seated"],
            "enabled": after["assessment"]["seated"], "total": after["assessment"]["total"],
            "action": next((item["title"] for item in after["interventions"]), None),
        })
    return controls


@app.get("/api/presenter-guide")
def presenter_guide():
    guide = ROOT / "docs" / "presentation-guide.md"
    if not guide.is_file():
        raise HTTPException(404, "The presentation guide is unavailable.")
    return FileResponse(guide, filename="campus-continuity-presentation.md", media_type="text/markdown")


@app.get("/api/report.pdf")
def technical_report():
    report = ROOT / "docs" / "technical-report.pdf"
    if not report.is_file():
        raise HTTPException(404, "The technical report is unavailable.")
    return FileResponse(report, filename="campus-continuity-report.pdf", media_type="application/pdf")


@app.get("/api/project-package")
def project_package():
    archive = Path(os.environ.get("CONTINUITY_PACKAGE", str(ROOT / "dist" / "campus-continuity.zip")))
    if not archive.is_file():
        raise HTTPException(404, "The project package is unavailable on this server.")
    return FileResponse(archive, filename="campus-continuity.zip", media_type="application/zip")


if (DIST / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")


@app.get("/{path:path}", include_in_schema=False)
def dashboard(path: str):
    if path.startswith("api/"):
        raise HTTPException(404, "Endpoint not found.")
    index = DIST / "index.html"
    if not index.is_file():
        raise HTTPException(503, "Build the browser app with npm ci and npm run build in web/.")
    return FileResponse(index)
