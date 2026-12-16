"""A constrained-choice model adapter. All outputs are checked against offered IDs."""
from dataclasses import dataclass
import os
import re

import httpx


class ModelError(RuntimeError):
    pass


@dataclass(frozen=True)
class Choice:
    index: int | None
    raw: str
    tokens: int = 0
    prompt_tokens: int = 0


class ChatModel:
    def __init__(self):
        self.url = os.environ.get("CONTINUITY_MODEL_URL", "").rstrip("/")
        self.name = os.environ.get("CONTINUITY_MODEL", "campus-qwen")
        self.backend = os.environ.get("CONTINUITY_MODEL_BACKEND", "llama.cpp")
        token = os.environ.get("CONTINUITY_MODEL_KEY")
        self.client = httpx.Client(
            timeout=float(os.environ.get("CONTINUITY_MODEL_TIMEOUT", "45")),
            headers={"Authorization": f"Bearer {token}"} if token else {},
        )

    @property
    def available(self):
        return bool(self.url)

    def choose(self, task, context, options, seed, temperature=0.25):
        if not options or len(options) > 9:
            raise ValueError("A model decision requires between one and nine choices.")
        lines = "\n".join(f"{index}. {option}" for index, option in enumerate(options, 1))
        prompt = f"{task}\n\nSituation:\n{context}\n\nChoices:\n{lines}\n\nReturn only the number of your selection."
        payload = {
            "model": self.name, "temperature": temperature, "seed": seed, "max_tokens": 8,
            "messages": [
                {"role": "system", "content": "You are a university exam operations planner. Never invent a choice. Select exactly one offered number."},
                {"role": "user", "content": prompt},
            ],
        }
        if self.backend == "llama.cpp":
            payload["grammar"] = "root ::= " + " | ".join(f'"{number}"' for number in range(1, len(options) + 1))
        try:
            response = self.client.post(self.url + "/chat/completions", json=payload)
            response.raise_for_status()
            result = response.json()
            content = result["choices"][0]["message"]["content"] or ""
        except (httpx.HTTPError, ValueError, TypeError, KeyError, IndexError) as error:
            info = f" (HTTP {error.response.status_code})" if isinstance(error, httpx.HTTPStatusError) else ""
            raise ModelError(f"The configured model endpoint could not complete the decision{info}.") from error
        match = re.fullmatch(r"\s*([1-9])[.)]?\s*", content)
        index = int(match[1]) - 1 if match and int(match[1]) <= len(options) else None
        usage = result.get("usage") or {}
        return Choice(index, content[:96], usage.get("completion_tokens", 0), usage.get("prompt_tokens", 0))
