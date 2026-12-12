from scripts.trace_export import adapt_span, diff_traces, normalize_trace_spans


def test_adapt_span_converts_otel_nanoseconds():
    span = adapt_span(
        {
            "trace_id": "t1",
            "span_id": "s1",
            "start_time_ns": 1_000_000,
            "end_time_ns": 5_500_000,
        }
    )
    assert span["duration_ms"] == 4.5


def test_diff_traces_flags_latency_and_new_errors():
    traces = list(
        normalize_trace_spans(
            [
                {
                    "trace_id": "base",
                    "span_id": "a",
                    "name": "retrieve",
                    "start_ms": 0,
                    "end_ms": 50,
                    "tokens": 10,
                },
                {
                    "trace_id": "cand",
                    "span_id": "a",
                    "name": "retrieve",
                    "start_ms": 0,
                    "end_ms": 90,
                    "tokens": 25,
                    "status": "error",
                },
            ]
        )
    )
    diff = diff_traces(traces[0], traces[1])
    assert diff["duration_delta_ms"] == 40.0
    assert diff["token_delta"] == 15
    assert diff["new_errors"] == ["retrieve"]
