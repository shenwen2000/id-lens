"""Read raw JSON with Python's default JSON decoder."""

import json
import math
import platform
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
MAX_RAW_BYTES = 2 * 1024 * 1024
MAX_PATHS = 256
FIXTURES = object()


def at_path(value, path):
    if not isinstance(path, list):
        raise ValueError("Invalid path")
    for key in path:
        # Python also indexes strings and accepts negative or boolean indexes.
        # The adapter contract only allows object keys and unsigned array indexes.
        if isinstance(value, list):
            if type(key) is not int or not 0 <= key < len(value):
                raise ValueError("Invalid array index")
        elif not isinstance(value, dict) or not isinstance(key, str) or key not in value:
            raise ValueError("Missing object key")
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


def measure(raw, paths):
    doc = json.loads(raw)
    selected = [at_path(doc, path) for path in paths]
    return {
        "keys": len(set(selected)),
        "values": [describe(value) for value in selected],
    }


def run(request=FIXTURES):
    runtime = f"{platform.python_implementation()} {platform.python_version()}"
    if request is not FIXTURES:
        if not isinstance(request, dict) or not isinstance(request.get("raw"), str):
            raise ValueError("Invalid request")
        raw = request["raw"].removeprefix("\ufeff")
        paths = request.get("paths")
        if not isinstance(paths, list) or not 1 <= len(paths) <= MAX_PATHS:
            raise ValueError("Invalid paths")
        if len(raw.encode("utf-8")) > MAX_RAW_BYTES:
            raise ValueError("Input too large")
        return {"runtime": runtime, "cases": {"custom": measure(raw, paths)}}
    probes = json.loads((HERE / "probes.json").read_bytes())
    cases = {}
    for slug, paths in probes.items():
        if not re.fullmatch(r"[a-z0-9-]+", slug):
            raise ValueError("Invalid slug")
        raw = (HERE.parent / "cases" / f"{slug}.json").read_bytes()
        cases[slug] = measure(raw, paths)
    return {"runtime": runtime, "cases": cases}


def parse_index(token):
    # Only array indexes are numeric in the envelope. Python's decoder also
    # accepts NaN and infinities unless a parse_constant handler rejects them.
    if not token.isdigit():
        raise ValueError("Invalid index")
    return int(token)


if __name__ == "__main__":
    try:
        if sys.argv[1:] not in ([], ["--stdin"]):
            raise ValueError()
        if len(sys.argv) == 2:
            text = sys.stdin.buffer.read().decode("utf-8-sig")
            result = run(json.loads(
                text, parse_int=parse_index, parse_float=parse_index, parse_constant=parse_index
            ))
        else:
            result = run()
        print(json.dumps(result, indent=2, allow_nan=False))
    except (OSError, ValueError, IndexError, KeyError, TypeError, RecursionError):
        sys.exit("adapter_error")
