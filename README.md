# Campus Continuity

An exam hall closes 20 minutes before 120 students are due to sit an exam. Eight minutes later, the lift in the proposed replacement building fails. Can the campus still give everyone an accessible seat?

Campus Continuity is a multi-agent simulation for **Agent Based Modeling, Assignment 3** at the University of Central Punjab. Follow nine agents as they verify routes, allocate rooms and staff, and revise the timetable on a Three.js campus.

[Watch the offline demo](web/public/assets/campus-tour.mp4) · [Read the classroom guide](docs/presentation-guide.md) · [Technical report](docs/technical-report.pdf)

![The campus after Cedar Hall and Grove Hall receive the two displaced exam sections](evidence/campus-atlas.png)

The [benchmark](evidence/benchmark-model.csv) compares nine reasoning methods across eight incidents and three seeds per incident. In 216 trials, adding reflection to ReAct increased the number of valid plans from 10 to 24 out of 24. Only 12 matched the best available plan. The [report](docs/technical-report.pdf) explains how timing and capacity affect that distinction.

## Run on Windows 10 or 11 (64-bit Intel or AMD)

1. Choose **Code → Download ZIP** on GitHub, then **Extract All** into a short, writable path such as `C:\Campus`. Open the folder containing `START.bat`. Keep the entire folder together.
2. Double-click **START.bat**. The first run prepares the libraries. Your default browser opens when the server is ready. If it does not open, copy the address printed in the window.
3. Choose **Start guided demo** for the recorded presentation or **Scenarios** for a new run. Keep the command window open. Press **Ctrl+C** in it to stop.

The portable Windows ZIP includes Python and all 104 backend packages. The standard launcher runs offline. The smaller GitHub source ZIP uses the same launcher and downloads the verified Python runtime, uv and pinned dependencies at first start. Neither version needs a separate Node.js installation. Use a local folder with at least 1 GB free and a current browser.

**Live AI is optional.** Stop the standard launcher first, then double-click **START-WITH-AI.bat**. First use downloads about 520 MB from the official llama.cpp and Qwen releases and checks both SHA-256 hashes. Future runs reuse the files. In **Scenarios → Advanced settings**, select the local model. The ordinary launcher still runs the recorded Qwen demo, full rule engine and all analytics without a model download.

The server listens on this computer only. It prefers port 3000 and will print an available alternative if that port is busy. It keeps history in `var` and dependencies in `runtime`. If a file is missing, extract the full archive again. Never open the BAT from inside the ZIP.

## Start on Linux or macOS

**Requirements** — Python 3.11 or newer. To rebuild the frontend, use Node 20.19+ or 22.12+ and npm. The distribution includes the compiled frontend.

On Linux or macOS, run:

```bash
./scripts/serve.sh
```

Open `http://127.0.0.1:3000` on the machine running the app. Select **Start guided demo** on the home page to open the recorded hall-closure run. To run a fresh incident, open **Scenarios**, select a case, and continue to **Simulation**. The rule engine is available without a model server.

### Run the local LLM

The benchmark used **Qwen2.5-0.5B-Instruct Q4_K_M** with llama.cpp b13171. On Linux x86-64 the model script downloads and verifies the pinned public model and server binary. Allow roughly 550 MB of disk space for the download and additional space for dependencies. Use two terminals:

```bash
# Terminal 1
./scripts/local-model.sh

# Terminal 2
CONTINUITY_MODEL_URL=http://127.0.0.1:3011/v1 CONTINUITY_MODEL=campus-qwen ./scripts/serve.sh
```

On other platforms, obtain the llama.cpp server for your system and start it with the same model, alias, and loopback port. For an OpenAI-compatible endpoint, set `CONTINUITY_MODEL_BACKEND=compatible`, `CONTINUITY_MODEL_URL` to its API root, `CONTINUITY_MODEL` to the endpoint's model ID, and `CONTINUITY_MODEL_KEY` when required. Configure the key in the server process environment. After changing the frontend source, run `npm ci` and `npm run build` inside `web` to refresh the bundled interface.

Use `CONTINUITY_DATA` to select a different directory for SQLite and the Chroma policy index. The FastAPI schema is at `/docs`.

## First simulation

1. Select **Start guided demo** on the home page. The recorded example starts when Atlas Hall closes.
2. Use **Focus view → Play all** to see the automatic tour, or move one step at a time with **Next**, **Back**, or the arrow keys. Press **Esc** to leave focus view. Switch to **Agent messages** to inspect a sender or recipient. Moving envelopes follow a trace event. Each campus announcement reaches all nine agents.
3. Open **Campus map** and select a building or label. Use **Zoom to room** for a close view. Select **Show campus** to return. Select **See room assignments** at the end to inspect the seating and staff. Expand **Technical details** for the full execution trace and export.
4. To run your own exercise, choose an incident in **Scenarios**. Open **Advanced settings** to change the reasoning method, execution engine, or memory controls. Select **Continue to simulation**, then run the chosen case.
5. Use **Experiment Lab** to replay a controlled support comparison and **Analytics** to inspect the benchmark, scenario heatmap, cost charts, and individual run diagnostics.

The campus view supports orbit, zoom, expansion, and four data layers. **Site status** colors room state. **Seat load** uses a capacity tower with assigned seats as the solid fill. **Step-free access** shows the selected route. **A/B difference** shows Run B minus Run A at the selected shared replay position.

Ambient pedestrians, traffic, sailboats and water bring the scene to life. They do not represent counted agents or individual students. Building states, paths, assignment counts and message participants come from the replay. Pause map motion or hide the labels with the controls at the right. The app respects the system reduced-motion preference. Where WebGL 2 is unavailable, it provides a 2D room diagram.

## Expanded exercises

Use Tree of Thoughts on both sides of a paired run and disable support for Method A to isolate the service interventions.

| Exercise | Isolated intervention | Seats with support off / on |
|---|---|---:|
| Infrastructure cascade | The single backup uplink restores Byte Lab for 10:30 | 34 / 80 |
| South campus transfer | A reserve accessible shuttle restores the route to South Atrium for 10:30 | 0 / 82 |
| Portal outage | SMS and email have cumulative notification capacities of 80 and 160 across the two windows | 76 / 196 |

These are matched rule-engine control runs. The local-model benchmark covers nine methods across all eight scenarios. Live model outputs can vary by method and seed.

## Workflow and stopping rules

- LangGraph advances through **observe → prepare services → coordinate → adapt when staged → review → finalize**. Every incident advances the authoritative state revision.
- Direct messages carry room requests, route audits, staffing offers, and reviews. Incident announcements are broadcast. Each recorded run contains the full event stream and timestamps. Infrastructure and Mobility send readiness reports to Facilities and Accessibility. Registry supplies approved windows. Communications checks delivery capacity before commitment and queues simulated notices after validation.
- The Coordinator selects from a shared, scenario-generated plan menu. Direct modes choose once. Structured CoT modes first select a constraint focus and emit a concise decision summary. Few-shot modes inject worked examples.
- Self-consistency runs three independent attempts, shuffles the option order, and votes on normalized complete assignments. Ties use feasibility, seated coverage, delay, and moves in order.
- Tree of Thoughts examines four plan families with up to two scored options per family. It selects a top-scoring finalist. Its rule evaluation is part of the method and is included in the interpretation.
- ReAct performs at least one tool call and at most four distinct tools. The loop ends when the coordinator elects to propose after an observation, the tool budget is spent, or an invalid action is returned after an observation. Reflection requests at most one revision from a menu of validator-approved improvements.
- The final validator guards commitment. A feasible partial plan explicitly lists the number awaiting intervention. An invalid proposal is retained in the trace and produces no committed assignments.

## Deliverables and reproduction

- `docs/technical-report.pdf` and `docs/technical-report.md` — design, evaluation, findings and limitations.
- `docs/presentation-guide.md` — five-minute classroom walkthrough and evidence-based answers.
- `docs/architecture.svg` — system diagram. The Graphviz source is beside it.
- `evidence/benchmark-model.csv` and `evidence/benchmark-model.json` — 216 measured LLM trials and summary.
- `evidence/hall-closure-model.json`, matched `evidence/memory-control.json` and `evidence/memory-recall.json`, three intervention-control comparisons, and screenshots — workflow evidence.

```bash
export PYTHONPATH=backend ANONYMIZED_TELEMETRY=false
.venv/bin/python -m unittest discover -s backend/tests -v

# After starting and configuring the local model
.venv/bin/python -m continuity.benchmark --engine model --repeats 3 --workers 2 \
  --output evidence/benchmark-model.json
```

The benchmark resets episodic memory for every trial and applies all scenario incidents before planning. Runs use seed IDs 1 to 3. The app loads the measured results from the evidence directory. Model timings depend on hardware, cache state, and benchmark concurrency.

## Source layout

| Path | Responsibility |
|---|---|
| `backend/continuity/domain.py` and `planning.py` | Scenario fixtures, simulator, route graph, candidate plans, and validator |
| `backend/continuity/agents.py` and `workflow.py` | Agent responsibilities, communication, graph, adaptation, and trace |
| `backend/continuity/strategies.py` and `model.py` | Nine methods and model adapter |
| `backend/continuity/storage.py` | SQLite history, recall, and Chroma policy retrieval |
| `web/src` | Guided replay, animated agent communications, Three.js campus, live traces, and analytics |

The campus data and policy rules are fictional. The overview uses generated campus artwork, while the live Three.js model is built from the simulator’s room and route geometry. Policy embeddings use deterministic feature hashing over a small curated corpus. The simulator studies exam logistics with pre-authorized cohort sections, a campus-wide staff pool, finite backup assets, and bounded notification capacity. Staff allocation checks both overlapping assignments and transfer time between successive rooms.

[Qwen model card](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) · [llama.cpp b13171](https://github.com/ggml-org/llama.cpp/releases/tag/b13171)

## Optional browser checks

Start the app locally, then run the commands below in a separate terminal from the project root. The test uses a fresh Chromium profile and saves one infrastructure exercise in its own local scope.

```bash
python -m pip install playwright
python -m playwright install chromium
python scripts/ui_smoke.py
```

The check exercises the guided tour, map expansion, keyboard controls, agent messages, room access, final seating, a new rules-based run, the analytics summary, an A/B comparison and all eight routes at phone width. Set `CHROMIUM_PATH` to use an existing Chromium executable.


## Packaging

`python scripts/package.py` builds the source ZIP including the prebuilt web app. `python scripts/package.py --windows` creates the offline Windows distribution at the same path, `dist/campus-continuity.zip`. Use Python 3.12 and uv for this build. The package excludes local history, virtual environments and model weights. When updating Windows dependencies, regenerate the lock with `uv pip compile --python-platform x86_64-pc-windows-msvc --python-version 3.12 --only-binary :all: --no-header --no-annotate -o backend/requirements-windows.txt backend/requirements-windows.in`.
