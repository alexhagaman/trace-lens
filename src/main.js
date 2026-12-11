import { parseTraces } from "./parser.js";

const SAMPLE_JSONL = [
  { trace_id: "demo-rag-01", span_id: "s1", name: "plan_query", start_ms: 0, end_ms: 140, tokens: 128, status: "ok" },
  { trace_id: "demo-rag-01", span_id: "s2", parent_id: "s1", name: "bm25_search", start_ms: 145, end_ms: 190, tokens: 0, status: "ok" },
  { trace_id: "demo-rag-01", span_id: "s3", parent_id: "s1", name: "dense_retrieve", start_ms: 145, end_ms: 310, tokens: 64, status: "ok" },
  { trace_id: "demo-rag-01", span_id: "s4", parent_id: "s1", name: "rerank_chunks", start_ms: 315, end_ms: 420, tokens: 0, status: "ok" },
  { trace_id: "demo-rag-01", span_id: "s5", parent_id: "s1", name: "generate_answer", start_ms: 425, end_ms: 980, tokens: 512, status: "ok" },
  { trace_id: "demo-err-02", span_id: "e1", name: "tool_call:sql", start_ms: 0, end_ms: 210, tokens: 95, status: "error", error: "Timeout after 200ms" },
].map((x) => JSON.stringify(x)).join("\n");

const els = {
  fileInput: document.getElementById("file-input"),
  traceSelect: document.getElementById("trace-select"),
  summary: document.getElementById("summary"),
  waterfall: document.getElementById("waterfall"),
  inspector: document.getElementById("inspector"),
};

let traces = [];

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function loadText(text) {
  traces = parseTraces(text);
  els.traceSelect.innerHTML = traces
    .map((t, i) => `<option value="${i}">${escapeHtml(t.trace_id)} (${t.spans.length} spans)</option>`)
    .join("");
  if (traces.length > 0) renderTrace(traces[0]);
}

function renderTrace(trace) {
  const totalMs = Math.max(trace.total_duration_ms, 1);
  els.summary.innerHTML = `
    <span>Trace: <strong>${escapeHtml(trace.trace_id)}</strong></span>
    <span>Duration: <strong>${trace.total_duration_ms.toFixed(1)} ms</strong></span>
    <span>Tokens: <strong>${trace.total_tokens}</strong></span>
    <span>Spans: <strong>${trace.spans.length}</strong></span>
    <span>Errors: <strong>${trace.error_count}</strong></span>
  `;

  els.waterfall.innerHTML = trace.spans.map((s, idx) => {
    const leftPct = (s.offset_ms / totalMs) * 100;
    const widthPct = Math.max((s.duration_ms / totalMs) * 100, 0.5);
    const barClass = s.status === "error" ? "bar error" : "bar";
    return `
      <div class="row" data-idx="${idx}">
        <span class="span-name" title="${escapeHtml(s.name)}">${escapeHtml(s.name)}</span>
        <div class="track"><div class="${barClass}" style="left:${leftPct}%;width:${widthPct}%"></div></div>
        <span class="duration">${s.duration_ms.toFixed(0)} ms</span>
      </div>
    `;
  }).join("");

  els.waterfall.querySelectorAll(".row").forEach((row) => {
    row.addEventListener("click", () => {
      els.waterfall.querySelectorAll(".row").forEach((r) => r.classList.remove("active"));
      row.classList.add("active");
      const span = trace.spans[Number(row.dataset.idx)];
      els.inspector.innerHTML = `
        <strong>${escapeHtml(span.name)}</strong> <span class="muted">(${span.duration_ms.toFixed(1)} ms · ${span.tokens} tokens)</span>
        <pre>${escapeHtml(JSON.stringify(span.payload, null, 2))}</pre>
      `;
    });
  });
}

els.traceSelect.addEventListener("change", (e) => renderTrace(traces[Number(e.target.value)]));
els.fileInput.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (file) loadText(await file.text());
});

window.addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("dragover"); });
window.addEventListener("dragleave", () => document.body.classList.remove("dragover"));
window.addEventListener("drop", async (e) => {
  e.preventDefault();
  document.body.classList.remove("dragover");
  const file = e.dataTransfer?.files?.[0];
  if (file) loadText(await file.text());
});

loadText(SAMPLE_JSONL);
