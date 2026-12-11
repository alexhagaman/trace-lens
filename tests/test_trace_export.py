from scripts.trace_export import normalize_trace_spans


def test_normalize_trace_spans_groups_and_sums():
    raw = [
        {
            "trace_id": "t1",
            "span_id": "b",
            "name": "llm",
            "start_ms": 100,
            "end_ms": 350,
            "tokens": 200,
        },
        {
            "trace_id": "t1",
            "span_id": "a",
            "name": "retrieve",
            "start_ms": 0,
            "end_ms": 80,
            "tokens": 0,
        },
    ]
    traces = list(normalize_trace_spans(raw))
    assert len(traces) == 1
    assert traces[0]["total_duration_ms"] == 330.0
    assert traces[0]["total_tokens"] == 200
    assert [s["span_id"] for s in traces[0]["spans"]] == ["a", "b"]