import { parseTraces } from "./parser.js";

const SAMPLE_JSONL = [
  { trace_id: "demo-rag-01", span_id: "s1", name: "plan_query", start_ms: 0, end_ms: 140, tokens: 128, status: "ok" },
  { trace_id: "demo-rag-01", span_id: "s2", parent_id: "s1", name: "bm25_search", start_ms: 145, end_ms: 190, tokens: 0, status: "ok" },
  { trace_id: "demo-rag-01", span_id: "s3", parent_id: "s1", name: "dense_retrieve", start_ms: 145, end_ms: 310, tokens: 64, status: "ok" },
  { trace_id: "demo-rag-01", span_id: "s4", parent_id: "s1", name: "rerank_chunks", start_ms: 315, end_ms: 420, tokens: 0, status: "ok" },
  { trace_id: "demo-rag-01", span_id: "s5", parent_id: "s1", name: "generate_answer", start_ms: 425, end_ms: 980, tokens: 512, status: "ok" },
  { trace_id: "demo-rag-02", span_id: "s1", name: "plan_query", start_ms: 0, end_ms: 110, tokens: 96, status: "ok" },
  { trace_id: "demo-rag-02", span_id: "s2", parent_id: "s1", name: "bm25_search", start_ms: 115, end_ms: 155, tokens: 0, status: "ok" },
  { trace_id: "demo-rag-02", span_id: "s3", parent_id: "s1", name: "dense_retrieve", start_ms: 115, end_ms: 260, tokens: 64, status: "ok" },
  { trace_id: "demo-rag-02", span_id: "s4", parent_id: "s1", name: "rerank_chunks", start_ms: 265, end_ms: 480, tokens: 0, status: "error", error: "Reranker timeout" },
  { trace_id: "demo-rag-02", span_id: "s5", parent_id: "s1", name: "generate_answer", start_ms: 485, end_ms: 890, tokens: 440, status: "ok" },
].map((x) => JSON.stringify(x)).join("\n");

const els = {
  fileInput: document.getElementById("file-input"),
  traceSelect: document.getElementById("trace-select"),
  compareSelect: document.getElementById("compare-select"),
  errorFilter: document.getElementById("error-filter"),
  summary: document.getElementById("summary"),
  grid: document.getElementById("waterfall-grid"),
  inspector: document.getElementById("inspector"),
};

let traces = [];

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function formatDelta(diff, unit = "") {
  if (diff === 0) return `<span class="muted">(0${unit})</span>`;
  const sign = diff > 0 ? "+" : "";
  const cls = diff > 0 ? "delta-up" : "delta-down";
  const val = Number.isInteger(diff) ? diff : diff.toFixed(1);
  return `<span class="${cls}">(${sign}${val}${unit})</span>`;
}

function loadText(text) {
  traces = parseTraces(text);
  const options = traces
    .map((t, i) => `<option value="${i}">${escapeHtml(t.trace_id)} (${t.spans.length} spans)</option>`)
    .join("");
  els.traceSelect.innerHTML = options;
  els.compareSelect.innerHTML = `<option value="">Compare: None</option>${options}`;
  render();
}

function renderPanel(trace, scaleMs, baselineByName, label) {
  const errorsOnly = els.errorFilter.checked;
  const spans = errorsOnly ? trace.spans.filter((s) => s.status === "error") : trace.spans;

  const rowsHtml = spans.length === 0
    ? `<p class="empty">No error spans in this trace.</p>`
    : spans.map((s) => {
        const origIdx = trace.spans.indexOf(s);
        const leftPct = (s.offset_ms / scaleMs) * 100;
        const widthPct = Math.max((s.duration_ms / scaleMs) * 100, 0.5);
        const barClass = s.status === "error" ? "bar error" : "bar";
        const base = baselineByName?.get(s.name);
        const deltaHtml = base ? ` ${formatDelta(s.duration_ms - base.duration_ms, "ms")}` : "";
        return `
          <div class="row" data-trace="${escapeHtml(trace.trace_id)}" data-idx="${origIdx}">
            <span class="span-name" title="${escapeHtml(s.name)}">${escapeHtml(s.name)}</span>
            <div class="track"><div class="${barClass}" style="left:${leftPct}%;width:${widthPct}%"></div></div>
            <span class="duration">${s.duration_ms.toFixed(0)} ms${deltaHtml}</span>
          </div>
        `;
      }).join("");

  return `
    <div class="waterfall-panel">
      <div class="panel-title">${escapeHtml(label)}: ${escapeHtml(trace.trace_id)}</div>
      ${rowsHtml}
    </div>
  `;
}

function render() {
  if (traces.length === 0) return;
  const primary = traces[Number(els.traceSelect.value) || 0];
  const compareIdx = els.compareSelect.value;
  const compare = compareIdx !== "" ? traces[Number(compareIdx)] : null;
  const scaleMs = Math.max(primary.total_duration_ms, compare?.total_duration_ms ?? 0, 1);

  const durDelta = compare ? ` ${formatDelta(primary.total_duration_ms - compare.total_duration_ms, " ms")}` : "";
  const tokDelta = compare ? ` ${formatDelta(primary.total_tokens - compare.total_tokens)}` : "";
  const errDelta = compare ? ` ${formatDelta(primary.error_count - compare.error_count)}` : "";

  els.summary.innerHTML = `
    <span>Primary: <strong>${escapeHtml(primary.trace_id)}</strong></span>
    <span>Duration: <strong>${primary.total_duration_ms.toFixed(1)} ms</strong>${durDelta}</span>
    <span>Tokens: <strong>${primary.total_tokens}</strong>${tokDelta}</span>
    <span>Spans: <strong>${primary.spans.length}</strong></span>
    <span>Errors: <strong>${primary.error_count}</strong>${errDelta}</span>
  `;

  const baselineByName = compare ? new Map(compare.spans.map((s) => [s.name, s])) : null;
  els.grid.className = compare ? "waterfall-grid split" : "waterfall-grid";
  els.grid.innerHTML = compare
    ? renderPanel(primary, scaleMs, baselineByName, "Primary") + renderPanel(compare, scaleMs, null, "Baseline")
    : renderPanel(primary, scaleMs, null, "Trace");

  els.grid.querySelectorAll(".row").forEach((row) => {
    row.addEventListener("click", () => {
      els.grid.querySelectorAll(".row").forEach((r) => r.classList.remove("active"));
      row.classList.add("active");
      const trace = traces.find((t) => t.trace_id === row.dataset.trace);
      const span = trace?.spans[Number(row.dataset.idx)];
      if (!span) return;
      els.inspector.innerHTML = `
        <strong>${escapeHtml(span.name)}</strong> <span class="muted">(${escapeHtml(trace.trace_id)} · ${span.duration_ms.toFixed(1)} ms · ${span.tokens} tokens)</span>
        <pre>${escapeHtml(JSON.stringify(span.payload, null, 2))}</pre>
      `;
    });
  });
}

els.traceSelect.addEventListener("change", render);
els.compareSelect.addEventListener("change", render);
els.errorFilter.addEventListener("change", render);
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
