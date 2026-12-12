import json
import argparse
from typing import Any
from pathlib import Path
from collections import defaultdict
from collections.abc import Iterable, Iterator, Sequence


def adapt_span(raw: dict[str, Any], idx: int = 0) -> dict[str, Any]:
    """Normalize MLflow, OpenTelemetry (ns), or flat span dicts."""
    if "start_time_ns" in raw and "end_time_ns" in raw:
        start_ms = float(raw["start_time_ns"]) / 1_000_000.0
        end_ms = float(raw["end_time_ns"]) / 1_000_000.0
    else:
        start_ms = float(raw.get("start_ms", 0.0))
        end_ms = float(raw.get("end_ms", start_ms + float(raw.get("duration_ms", 0.0))))

    return {
        "trace_id": str(raw.get("trace_id", "trace-0")),
        "span_id": str(raw.get("span_id", f"span-{idx}")),
        "parent_id": raw.get("parent_id"),
        "name": str(raw.get("name", "unnamed")),
        "start_ms": start_ms,
        "end_ms": max(start_ms, end_ms),
        "duration_ms": round(max(0.0, end_ms - start_ms), 3),
        "tokens": int(raw.get("tokens", 0)),
        "status": str(raw.get("status", "ok")),
    }


def normalize_trace_spans(
    raw_spans: Iterable[dict[str, Any]],
) -> Iterator[dict[str, Any]]:
    """Group flat span events by trace_id and yield normalized trace timelines."""
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)

    for span in raw_spans:
        trace_id = str(span.get("trace_id", "unknown"))
        start_ms = float(span.get("start_ms", 0.0))
        end_ms = float(span.get("end_ms", start_ms))
        grouped[trace_id].append(
            {
                "span_id": span["span_id"],
                "parent_id": span.get("parent_id"),
                "name": span.get("name", "unnamed"),
                "duration_ms": round(max(0.0, end_ms - start_ms), 3),
                "tokens": int(span.get("tokens", 0)),
                "status": span.get("status", "ok"),
            }
        )

    for trace_id, spans in grouped.items():
        spans.sort(key=lambda s: s["span_id"])
        yield {
            "trace_id": trace_id,
            "total_duration_ms": round(sum(s["duration_ms"] for s in spans), 3),
            "total_tokens": sum(s["tokens"] for s in spans),
            "span_count": len(spans),
            "spans": spans,
        }


def diff_traces(
    baseline: dict[str, Any],
    candidate: dict[str, Any],
) -> dict[str, Any]:
    """Compare a candidate trace against a baseline trace by span name."""
    base_by_name = {s["name"]: s for s in baseline.get("spans", [])}
    span_deltas = []
    new_errors = []

    for span in candidate.get("spans", []):
        name = span["name"]
        prev = base_by_name.get(name)
        delta_ms = round(span["duration_ms"] - prev["duration_ms"], 3) if prev else None
        span_deltas.append({"name": name, "delta_ms": delta_ms})
        if span["status"] == "error" and (not prev or prev["status"] != "error"):
            new_errors.append(name)

    return {
        "duration_delta_ms": round(
            candidate["total_duration_ms"] - baseline["total_duration_ms"], 3
        ),
        "token_delta": candidate["total_tokens"] - baseline["total_tokens"],
        "new_errors": new_errors,
        "span_deltas": span_deltas,
    }


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Normalize trace logs to JSONL.")
    parser.add_argument("input", type=Path, help="Input JSONL trace file")
    parser.add_argument("-o", "--output", type=Path, required=True, help="Output JSONL")
    args = parser.parse_args(argv)

    raw = [
        json.loads(line) for line in args.input.read_text().splitlines() if line.strip()
    ]
    traces = list(normalize_trace_spans(raw))
    args.output.write_text("\n".join(json.dumps(t) for t in traces) + "\n")


if __name__ == "__main__":
    main()
