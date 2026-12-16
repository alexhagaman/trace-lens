import { parseTraces } from "./parser.js";

const PRESETS = {
  rag: [
    { trace_id: "rag-baseline", span_id: "s1", name: "plan_query", start_ms: 0, end_ms: 110, tokens: 96, status: "ok" },
    { trace_id: "rag-baseline", span_id: "s2", parent_id: "s1", name: "bm25_search", start_ms: 115, end_ms: 155, tokens: 0, status: "ok" },
    { trace_id: "rag-baseline", span_id: "s3", parent_id: "s1", name: "dense_retrieve", start_ms: 115, end_ms: 260, tokens: 64, status: "ok" },
    { trace_id: "rag-baseline", span_id: "s4", parent_id: "s1", name: "rerank_chunks", start_ms: 265, end_ms: 360, tokens: 0, status: "ok" },
    { trace_id: "rag-baseline", span_id: "s5", parent_id: "s1", name: "generate_answer", start_ms: 365, end_ms: 780, tokens: 440, status: "ok" },
    { trace_id: "rag-spike", span_id: "s1", name: "plan_query", start_ms: 0, end_ms: 140, tokens: 128, status: "ok" },
    { trace_id: "rag-spike", span_id: "s2", parent_id: "s1", name: "bm25_search", start_ms: 145, end_ms: 190, tokens: 0, status: "ok" },
    { trace_id: "rag-spike", span_id: "s3", parent_id: "s1", name: "dense_retrieve", start_ms: 145, end_ms: 480, tokens: 64, status: "ok" },
    { trace_id: "rag-spike", span_id: "s4", parent_id: "s1", name: "rerank_chunks", start_ms: 485, end_ms: 910, tokens: 0, status: "error", error: "Reranker timeout after 400ms" },
    { trace_id: "rag-spike", span_id: "s5", parent_id: "s1", name: "generate_answer", start_ms: 915, end_ms: 1490, tokens: 512, status: "ok" },
  ],
  retry: [
    { trace_id: "agent-retry-loop", span_id: "r1", name: "plan_action", start_ms: 0, end_ms: 180, tokens: 210, status: "ok" },
    { trace_id: "agent-retry-loop", span_id: "r2", parent_id: "r1", name: "tool_call:sql", start_ms: 190, end_ms: 410, tokens: 95, status: "error", error: "Column 'user_id' not found" },
    { trace_id: "agent-retry-loop", span_id: "r3", parent_id: "r1", name: "reflect_error", start_ms: 420, end_ms: 610, tokens: 180, status: "ok" },
    { trace_id: "agent-retry-loop", span_id: "r4", parent_id: "r1", name: "tool_call:sql", start_ms: 620, end_ms: 830, tokens: 98, status: "error", error: "Syntax error near LIMIT" },
    { trace_id: "agent-retry-loop", span_id: "r5", parent_id: "r1", name: "reflect_error", start_ms: 840, end_ms: 1020, tokens: 175, status: "ok" },
    { trace_id: "agent-retry-loop", span_id: "r6", parent_id: "r1", name: "tool_call:sql", start_ms: 1030, end_ms: 1180, tokens: 102, status: "ok" },
    { trace_id: "agent-retry-loop", span_id: "r7", parent_id: "r1", name: "final_summary", start_ms: 1190, end_ms: 1510, tokens: 260, status: "ok" },
    { trace_id: "agent-clean-run", span_id: "c1", name: "plan_action", start_ms: 0, end_ms: 160, tokens: 190, status: "ok" },
    { trace_id: "agent-clean-run", span_id: "c2", parent_id: "c1", name: "tool_call:sql", start_ms: 170, end_ms: 310, tokens: 88, status: "ok" },
    { trace_id: "agent-clean-run", span_id: "c3", parent_id: "c1", name: "final_summary", start_ms: 320, end_ms: 610, tokens: 240, status: "ok" },
  ],
};

const els = {
  fileInput: document.getElementById("file-input"),
  presetSelect: document.getElementById("preset-select"),
  traceSelect: document.getElementById("trace-select"),
  compareSelect: document.getElementById("compare-select"),
  errorFilter: document.getElementById("error-filter"),
  spanSearch: document.getElementById("span-search"),
  summary: document.getElementById("summary"),
  grid: document.getElementById("waterfall-grid"),
  inspector: document.getElementById("inspector"),
};

let traces = [];
let activeRowIdx = -1;
let isCustomFile = false;

const escapeHtml = (str) =>
  String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function formatDelta(diff, unit = "") {
  if (diff === 0) return `<span class="muted">(0${unit})</span>`;
  const sign = diff > 0 ? "+" : "";
  const cls = diff > 0 ? "delta-up" : "delta-down";
  const val = Number.isInteger(diff) ? diff : diff.toFixed(1);
  return `<span class="${cls}">(${sign}${val}${unit})</span>`;
}

function readHashState() {
  const params = new URLSearchParams(location.hash.replace(/^#/, ""));
  return {
    preset: params.get("preset") || "rag",
    trace: params.get("trace") || "",
    compare: params.get("compare") || "",
    errors: params.get("errors") === "1",
    q: params.get("q") || "",
  };
}

function writeHashState() {
  const params = new URLSearchParams();
  if (!isCustomFile) params.set("preset", els.presetSelect.value);
  if (els.traceSelect.value) params.set("trace", els.traceSelect.value);
  if (els.compareSelect.value !== "") params.set("compare", els.compareSelect.value);
  if (els.errorFilter.checked) params.set("errors", "1");
  if (els.spanSearch.value.trim()) params.set("q", els.spanSearch.value.trim());
  const next = `#${params.toString()}`;
  if (location.hash !== next) history.replaceState(null, "", next);
}

function loadText(text, state = null) {
  traces = parseTraces(text);
  const options = traces
    .map((t, i) => `<option value="${i}">${escapeHtml(t.trace_id)} (${t.spans.length} spans)</option>`)
    .join("");
  els.traceSelect.innerHTML = options;
  els.compareSelect.innerHTML = `<option value="">Compare: None</option>${options}`;

  if (state) {
    if (state.trace && Number(state.trace) < traces.length) els.traceSelect.value = state.trace;
    if (state.compare && Number(state.compare) < traces.length) els.compareSelect.value = state.compare;
    els.errorFilter.checked = state.errors;
    els.spanSearch.value = state.q;
  } else if (traces.length > 1) {
    els.traceSelect.value = "1";
    els.compareSelect.value = "0";
  }

  activeRowIdx = -1;
  render();
}

function selectRow(rowIndex) {
  const rows = Array.from(els.grid.querySelectorAll(".row"));
  if (rows.length === 0) return;
  activeRowIdx = Math.max(0, Math.min(rowIndex, rows.length - 1));
  rows.forEach((r, i) => r.classList.toggle("active", i === activeRowIdx));
  const row = rows[activeRowIdx];
  row.scrollIntoView({ block: "nearest" });

  const trace = traces.find((t) => t.trace_id === row.dataset.trace);
  const span = trace?.spans[Number(row.dataset.idx)];
  if (!span) return;
  els.inspector.innerHTML = `
    <strong>${escapeHtml(span.name)}</strong> <span class="muted">(${escapeHtml(trace.trace_id)} · ${span.duration_ms.toFixed(1)} ms · ${span.tokens} tokens)</span>
    <pre>${escapeHtml(JSON.stringify(span.payload, null, 2))}</pre>
  `;
}

function renderPanel(trace, scaleMs, baselineByName, label) {
  const errorsOnly = els.errorFilter.checked;
  const query = els.spanSearch.value.trim().toLowerCase();
  const spans = trace.spans.filter((s) => {
    if (errorsOnly && s.status !== "error") return false;
    if (query && !s.name.toLowerCase().includes(query)) return false;
    return true;
  });

  const rowsHtml = spans.length === 0
    ? `<p class="empty">No matching spans in this trace.</p>`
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
  writeHashState();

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

  const rows = Array.from(els.grid.querySelectorAll(".row"));
  rows.forEach((row, i) => row.addEventListener("click", () => selectRow(i)));
  if (activeRowIdx >= 0 && activeRowIdx < rows.length) selectRow(activeRowIdx);
}

els.presetSelect.addEventListener("change", () => {
  isCustomFile = false;
  const data = PRESETS[els.presetSelect.value] ?? PRESETS.rag;
  loadText(data.map((x) => JSON.stringify(x)).join("\n"));
});
els.traceSelect.addEventListener("change", () => { activeRowIdx = -1; render(); });
els.compareSelect.addEventListener("change", () => { activeRowIdx = -1; render(); });
els.errorFilter.addEventListener("change", () => { activeRowIdx = -1; render(); });
els.spanSearch.addEventListener("input", () => { activeRowIdx = -1; render(); });

els.fileInput.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (file) { isCustomFile = true; loadText(await file.text()); }
});

window.addEventListener("keydown", (e) => {
  const tag = document.activeElement?.tagName;
  const inInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

  if (e.key === "/" && !inInput) {
    e.preventDefault();
    els.spanSearch.focus();
  } else if (e.key === "Escape" && document.activeElement === els.spanSearch) {
    els.spanSearch.value = "";
    els.spanSearch.blur();
    activeRowIdx = -1;
    render();
  } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !inInput) {
    e.preventDefault();
    const delta = e.key === "ArrowDown" ? 1 : -1;
    selectRow(activeRowIdx === -1 ? 0 : activeRowIdx + delta);
  }
});

window.addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("dragover"); });
window.addEventListener("dragleave", () => document.body.classList.remove("dragover"));
window.addEventListener("drop", async (e) => {
  e.preventDefault();
  document.body.classList.remove("dragover");
  const file = e.dataTransfer?.files?.[0];
  if (file) { isCustomFile = true; loadText(await file.text()); }
});

const init = readHashState();
els.presetSelect.value = PRESETS[init.preset] ? init.preset : "rag";
loadText((PRESETS[els.presetSelect.value]).map((x) => JSON.stringify(x)).join("\n"), init);
