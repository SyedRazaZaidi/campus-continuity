"""Persistent run history, episodic memory, and local policy retrieval."""
from collections import Counter
from contextlib import closing, contextmanager
import hashlib
import json
from math import sqrt
from pathlib import Path
import re
import sqlite3

import chromadb

from .domain import POLICIES


class Store:
    def __init__(self, directory):
        self.path = Path(directory)
        self.path.mkdir(parents=True, exist_ok=True)
        with self.connect() as db:
            db.executescript("""
                PRAGMA journal_mode = WAL;
                CREATE TABLE IF NOT EXISTS runs (
                    id TEXT PRIMARY KEY, recorded TEXT NOT NULL, payload TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS episodes (
                    scope TEXT NOT NULL, run_id TEXT NOT NULL, kind TEXT NOT NULL,
                    lesson TEXT NOT NULL, recorded TEXT NOT NULL, PRIMARY KEY (scope, run_id, kind)
                );
            """)

    @contextmanager
    def connect(self):
        with closing(sqlite3.connect(self.path / "continuity.sqlite3", timeout=15)) as db, db:
            yield db

    def save(self, result, scope, episodes):
        with self.connect() as db:
            db.execute("INSERT INTO runs VALUES (?, ?, ?)",
                       (result["id"], result["created"], json.dumps(result)))
            db.executemany("INSERT INTO episodes VALUES (?, ?, ?, ?, ?)", [
                (scope, result["id"], kind, lesson, result["created"]) for kind, lesson in episodes.items()
            ])

    def history(self):
        with self.connect() as db:
            rows = db.execute("SELECT payload FROM runs ORDER BY recorded DESC LIMIT 50").fetchall()
        keys = ("id", "created", "scenario", "method", "engine", "assessment", "metrics", "staged")
        results = (json.loads(payload) for (payload,) in rows)
        return [{key: result[key] for key in keys} for result in results]

    def get(self, run_id):
        with self.connect() as db:
            row = db.execute("SELECT payload FROM runs WHERE id = ?", (run_id,)).fetchone()
        return json.loads(row[0]) if row else None

    def lessons(self, scope, kind):
        with self.connect() as db:
            rows = db.execute(
                "SELECT run_id, lesson FROM episodes WHERE scope = ? AND kind = ? ORDER BY recorded DESC LIMIT 2",
                (scope, kind),
            ).fetchall()
        return [{"runId": run_id, "lesson": lesson} for run_id, lesson in rows]


def embed(text):
    """A deterministic hashed unigram/bigram vector for a small, inspectable corpus."""
    words = re.findall(r"[a-z0-9]+", text.lower())
    terms = words + [" ".join(pair) for pair in zip(words, words[1:])]
    vector = [0.0] * 192
    for term, count in Counter(terms).items():
        digest = hashlib.blake2b(term.encode(), digest_size=4).digest()
        index = int.from_bytes(digest, "little") % len(vector)
        vector[index] += sqrt(count) * (1 if digest[-1] % 2 else -1)
    norm = sqrt(sum(value * value for value in vector)) or 1
    return [value / norm for value in vector]


class Policies:
    def __init__(self, directory):
        self.client = chromadb.PersistentClient(path=str(Path(directory) / "policy-index"))
        self.collection = self.client.get_or_create_collection(
            "campus-policy-v1", embedding_function=None, metadata={"hnsw:space": "cosine"},
        )
        self.collection.upsert(
            ids=[policy["id"] for policy in POLICIES],
            documents=[policy["text"] for policy in POLICIES],
            metadatas=[{"title": policy["title"]} for policy in POLICIES],
            embeddings=[embed(policy["title"] + " " + policy["text"]) for policy in POLICIES],
        )

    def search(self, query, n=2):
        result = self.collection.query(query_embeddings=[embed(query)], n_results=n)
        return [{"id": key, "title": meta["title"], "text": text} for key, meta, text in
                zip(result["ids"][0], result["metadatas"][0], result["documents"][0])]
