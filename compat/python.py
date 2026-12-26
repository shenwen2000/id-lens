"""Read the original fixtures with Python's default JSON decoder."""

import json
import math
import platform
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent


def at_path(value, path):
    for key in path:
        value = value[key]
    return value


def describe(value):
    if type(value) in (int, str):
        return {"type": type(value).__name__, "stored": str(value)}
    if isinstance(value, float):
        if math.isinf(value):
            stored = "-Infinity" if value < 0 else "Infinity"
        elif value.is_integer():
            stored = str(int(value))
        else:
            raise ValueError("Choose an integer or string field")
        result = {"type": "float", "stored": stored}
        if str(value) != stored:
            result["display"] = str(value)
        return result
    raise ValueError("Choose an integer or string field")


def run():
    probes = json.loads((HERE / "probes.json").read_bytes())
    cases = {}
    for slug, paths in probes.items():
        if not re.fullmatch(r"[a-z0-9-]+", slug):
            raise ValueError("Invalid slug")
        raw = (HERE.parent / "cases" / f"{slug}.json").read_bytes()
        doc = json.loads(raw)
        selected = [at_path(doc, path) for path in paths]
        cases[slug] = {
            "keys": len(set(selected)),
            "values": [describe(value) for value in selected],
        }
    runtime = f"{platform.python_implementation()} {platform.python_version()}"
    return {"runtime": runtime, "cases": cases}


if __name__ == "__main__":
    print(json.dumps(run(), indent=2, allow_nan=False))
