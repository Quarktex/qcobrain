"""Model backends. Each takes (model, system, messages) and returns (reply, {"in": n, "out": n}).

    ollama:<name>   local or remote Ollama at $OLLAMA_URL (default http://localhost:11434)
    claude:<name>   the claude CLI in headless mode, no tools of its own
"""
from __future__ import annotations

import json
import os
import subprocess
import urllib.request

NUM_CTX = 32768


def ollama_chat(model: str, system: str, msgs: list[dict]) -> tuple[str, dict]:
    url = os.environ.get("OLLAMA_URL", "http://localhost:11434") + "/api/chat"
    body = {"model": model, "stream": False, "messages": [{"role": "system", "content": system}] + msgs,
            "options": {"num_ctx": NUM_CTX, "temperature": 0}}
    req = urllib.request.Request(url, json.dumps(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=600) as r:
        j = json.load(r)
    return j["message"]["content"], {"in": j.get("prompt_eval_count", 0), "out": j.get("eval_count", 0)}


def claude_chat(model: str, system: str, msgs: list[dict]) -> tuple[str, dict]:
    convo = "\n\n".join(f"### {'PROFESSOR' if m['role'] == 'user' else 'YOU'}\n{m['content']}" for m in msgs)
    convo += "\n\n### YOU (reply with one tool block, or FINAL:)\n"
    r = subprocess.run(["claude", "-p", "--tools", "", "--setting-sources", "", "--no-session-persistence",
                        "--model", model, "--system-prompt", system, "--output-format", "json"],
                       input=convo, capture_output=True, text=True, timeout=600,
                       cwd=os.environ.get("BENCH_CLAUDE_CWD", "/tmp"))
    j = json.loads(r.stdout)
    u = j.get("usage", {})
    return j.get("result", ""), {"in": u.get("input_tokens", 0) + u.get("cache_read_input_tokens", 0)
                                 + u.get("cache_creation_input_tokens", 0), "out": u.get("output_tokens", 0)}


def chat(spec: str, system: str, msgs: list[dict]) -> tuple[str, dict]:
    kind, model = spec.split(":", 1)
    return (ollama_chat if kind == "ollama" else claude_chat)(model, system, msgs)
