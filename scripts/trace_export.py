from collections import defaultdict
from collections.abc import Iterable, Iterator
from typing import Any


def normalize_trace_spans(
    raw_spans: Iterable[dict[str, Any]],
) -> Iterator[dict[str, Any]]:
    """Group flat span events by trace_id and yield normalized trace timelines."""
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)

    for span in raw_spans:
        trace_id = str(span.get("trace_id", "unknown"))
        start_ms = float(span.get("start_ms", 0.0))
        end_ms = float(span.get("end_ms", start_ms))
        grouped[trace_id].append({
            "span_id": span["span_id"],
            "parent_id": span.get("parent_id"),
            "name": span.get("name", "unnamed"),
            "duration_ms": round(max(0.0, end_ms - start_ms), 3),
            "tokens": int(span.get("tokens", 0)),
            "status": span.get("status", "ok"),
        })

    for trace_id, spans in grouped.items():
        spans.sort(key=lambda s: s["span_id"])
        yield {
            "trace_id": trace_id,
            "total_duration_ms": round(sum(s["duration_ms"] for s in spans), 3),
            "total_tokens": sum(s["tokens"] for s in spans),
            "span_count": len(spans),
            "spans": spans,
        }