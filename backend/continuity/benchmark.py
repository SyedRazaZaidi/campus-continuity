"""Paired cases, isolated memory, and measured results for all nine strategies."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import csv
from datetime import datetime, timezone
import json
import os
from pathlib import Path
from statistics import mean, median
from tempfile import TemporaryDirectory

from .domain import SCENARIOS
from .model import ChatModel
from .storage import Policies, Store
from .strategies import METHODS
from .workflow import execute


def summarize(results):
    summary = []
    for key in METHODS:
        rows = [row for row in results if row["method"] == key]
        if not rows:
            continue
        cases = []
        for scenario in SCENARIOS:
            repeats = [row for row in rows if row["scenario"] == scenario]
            if repeats:
                counts = Counter(row["decisionKey"] for row in repeats)
                cases.append(max(counts.values()) / len(repeats))
        summary.append({
            "method": key, "runs": len(rows), "correctness": mean(row["optimal"] for row in rows),
            "validRate": mean(row["valid"] for row in rows),
            "coverage": mean(row["seated"] / row["total"] for row in rows),
            "consistency": mean(cases), "medianMs": median(row["runtimeMs"] for row in rows),
            "steps": mean(row["steps"] for row in rows), "toolCalls": mean(row["toolCalls"] for row in rows),
            "modelCalls": mean(row["modelCalls"] for row in rows),
            "inputTokens": mean(row["inputTokens"] for row in rows),
            "outputTokens": mean(row["outputTokens"] for row in rows),
            "invalidReplies": sum(row["invalidReplies"] for row in rows),
            "revisions": sum(row["revisions"] for row in rows),
        })
    return summary


def flatten(result):
    grade = result["assessment"]
    return {
        "scenario": result["scenario"], "method": result["method"], "seed": result["seed"],
        "valid": grade["valid"], "optimal": result["optimal"],
        "seated": grade["seated"] if grade["valid"] else 0, "total": grade["total"],
        "referenceSeated": result["reference"]["seated"], "issues": len(grade["issues"]),
        "beforeValid": result["beforeReview"]["valid"], "decisionKey": json.dumps(result["decisionKey"]),
        **result["metrics"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--engine", choices=["rules", "model"], default="rules")
    parser.add_argument("--repeats", type=int, default=3)
    parser.add_argument("--workers", type=int, default=1)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if not 1 <= args.repeats <= 30 or not 1 <= args.workers <= 4:
        parser.error("Use 1–30 repeats and 1–4 workers.")
    model = ChatModel()
    if args.engine == "model" and not model.available:
        parser.error("Set CONTINUITY_MODEL_URL before running the model benchmark.")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    cases = [(case, method, repeat + 1) for case in SCENARIOS.values() for method in METHODS
             for repeat in range(args.repeats)]
    with TemporaryDirectory(prefix="campus-bench-", dir=os.environ.get("CONTINUITY_BENCH_TEMP")) as directory:
        store, policies = Store(directory), Policies(directory)
        def trial(spec):
            case, method, seed = spec
            return flatten(execute(case, method, args.engine, seed, False, False, store, policies, model,
                                   "benchmark", persist=False))
        with ThreadPoolExecutor(max_workers=args.workers) as pool:
            rows = []
            for row in pool.map(trial, cases):
                rows.append(row)
                print(f"{len(rows):>3}/{len(cases)} {row['scenario']} {row['method']} seed={row['seed']} "
                      f"valid={row['valid']} optimal={row['optimal']} {row['runtimeMs']:.1f}ms", flush=True)
    bundle = {
        "created": datetime.now(timezone.utc).isoformat(), "engine": args.engine,
        "model": model.name if args.engine == "model" else None,
        "repeats": args.repeats, "workers": args.workers, "cases": list(SCENARIOS),
        "summary": summarize(rows), "runs": rows,
    }
    args.output.write_text(json.dumps(bundle, indent=2) + "\n")
    with args.output.with_suffix(".csv").open("w", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


if __name__ == "__main__":
    main()
