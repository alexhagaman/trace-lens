export function parseTraces(text) {
  const trimmed = text.trim();
  if (!trimmed) return [];

  const records = trimmed.startsWith("[")
    ? JSON.parse(trimmed)
    : trimmed.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));

  // If already grouped by trace (e.g. output of scripts/trace_export.py)
  if (records.length > 0 && Array.isArray(records[0].spans)) {
    return records.map(normalizeGroupedTrace);
  }

  // Otherwise group flat span events by trace_id
  const byTrace = new Map();
  for (const span of records) {
    const id = String(span.trace_id ?? "trace-0");
    if (!byTrace.has(id)) byTrace.set(id, []);
    byTrace.get(id).push(span);
  }

  return Array.from(byTrace.entries()).map(([trace_id, spans]) =>
    normalizeGroupedTrace({ trace_id, spans })
  );
}

function normalizeGroupedTrace(trace) {
  const rawSpans = trace.spans ?? [];
  const minStart = rawSpans.reduce((m, s) => Math.min(m, Number(s.start_ms ?? 0)), Infinity);
  const baseStart = Number.isFinite(minStart) ? minStart : 0;

  let cursor = 0;
  const spans = rawSpans.map((s, idx) => {
    const hasTimestamps = s.start_ms !== undefined && s.end_ms !== undefined;
    const duration_ms = hasTimestamps
      ? Math.max(0, Number(s.end_ms) - Number(s.start_ms))
      : Math.max(0, Number(s.duration_ms ?? 0));
    const offset_ms = hasTimestamps ? Math.max(0, Number(s.start_ms) - baseStart) : cursor;
    cursor += duration_ms;

    return {
      span_id: s.span_id ?? `span-${idx}`,
      parent_id: s.parent_id ?? null,
      name: s.name ?? "unnamed",
      offset_ms,
      duration_ms,
      tokens: Number(s.tokens ?? 0),
      status: s.status ?? "ok",
      payload: s.payload ?? s,
    };
  });

  const total_duration_ms = spans.reduce((m, s) => Math.max(m, s.offset_ms + s.duration_ms), 0);
  const total_tokens = spans.reduce((sum, s) => sum + s.tokens, 0);
  const error_count = spans.filter((s) => s.status === "error").length;

  return { trace_id: trace.trace_id, total_duration_ms, total_tokens, error_count, spans };
}