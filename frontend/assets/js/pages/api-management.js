import { animate } from "motion";
import { ApiError } from "../api/client.js";
import {
  createAdminApi,
  deleteAdminApi,
  fetchAdminApiRequests,
  fetchAdminApis,
  scheduleApiMaintenance,
  updateAdminApi,
} from "../api/apis.js";
import { STATUS_META, renderBoardMessageState } from "../utils/uptime-board.js";

const API_BATCH_SIZE = 20;

const METHOD_BADGE_CLASSES = {
  GET: "border-brand/40 bg-brand/10 text-brand-light",
  POST: "border-amber-400/40 bg-amber-400/10 text-amber-300",
  PUT: "border-blue-400/40 bg-blue-400/10 text-blue-400",
  PATCH: "border-purple-400/40 bg-purple-400/10 text-purple-400",
  DELETE: "border-rose-400/40 bg-rose-400/10 text-rose-400",
  HEAD: "border-cyan-400/40 bg-cyan-400/10 text-cyan-400",
  OPTIONS: "border-zinc-700 bg-zinc-900 text-zinc-300",
};

function parseOptionalJsonObject(rawValue, fieldLabel) {
  const trimmed = String(rawValue ?? "").trim();
  if (!trimmed) return { ok: true, value: null };

  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: `${fieldLabel} must be a valid JSON object.` };
    }
    return { ok: true, value: parsed };
  } catch {
    return { ok: false, error: `${fieldLabel} must be valid JSON.` };
  }
}

function parseOptionalJsonValue(rawValue, fieldLabel) {
  const trimmed = String(rawValue ?? "").trim();
  if (!trimmed) return { ok: true, value: null };

  try {
    return { ok: true, value: JSON.parse(trimmed) };
  } catch {
    return { ok: false, error: `${fieldLabel} must be valid JSON.` };
  }
}

function formatJsonField(value) {
  if (value === null || value === undefined) return "";
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return "";
  }
}

function renderTableLoading(tbody) {
  tbody.innerHTML = "";
  for (let i = 0; i < 3; i += 1) {
    const tr = document.createElement("tr");
    tr.className = "animate-pulse";
    for (let c = 0; c < 8; c += 1) {
      const td = document.createElement("td");
      td.className = "px-5 py-4";
      const bar = document.createElement("div");
      bar.className = "h-3.5 w-20 rounded bg-zinc-800";
      td.appendChild(bar);
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
}

function formatRequestTimestamp(rawDate) {
  if (!rawDate) return "—";
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return String(rawDate);
  return parsed.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function renderRequestLogsLoading(container) {
  container.innerHTML = "";
  const wrap = document.createElement("div");
  wrap.className = "divide-y divide-zinc-800/80";
  for (let i = 0; i < 4; i += 1) {
    const row = document.createElement("div");
    row.className = "flex animate-pulse items-center justify-between gap-4 px-4 py-3.5";
    row.innerHTML =
      '<div class="h-3.5 w-32 rounded bg-zinc-800"></div>' +
      '<div class="h-3.5 w-20 rounded bg-zinc-800"></div>' +
      '<div class="h-3.5 w-12 rounded bg-zinc-800"></div>' +
      '<div class="h-3.5 flex-1 rounded bg-zinc-800"></div>';
    wrap.appendChild(row);
  }
  container.appendChild(wrap);
}

function renderRequestLogsTable(container, requests, errorsOnly) {
  container.innerHTML = "";

  if (!Array.isArray(requests) || requests.length === 0) {
    renderBoardMessageState(
      container,
      errorsOnly ? "No error logs found" : "No request logs found",
      errorsOnly
        ? "All recent checks for this endpoint succeeded without errors."
        : "No monitoring checks have been recorded for this endpoint yet."
    );
    return;
  }

  const table = document.createElement("table");
  table.className = "w-full min-w-[680px] border-collapse text-left text-xs";

  const thead = document.createElement("thead");
  thead.className =
    "sticky top-0 z-10 bg-zinc-950/95 shadow-[inset_0_-1px_0_0_rgb(39,39,42)]";
  thead.innerHTML =
    '<tr class="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">' +
    '<th scope="col" class="px-4 py-3">Checked At</th>' +
    '<th scope="col" class="px-4 py-3">Status</th>' +
    '<th scope="col" class="px-4 py-3">Code</th>' +
    '<th scope="col" class="px-4 py-3">Latency</th>' +
    '<th scope="col" class="px-4 py-3">Error / Details</th>' +
    "</tr>";

  const tbody = document.createElement("tbody");
  tbody.className = "divide-y divide-zinc-800/80";

  for (const logItem of requests) {
    const tr = document.createElement("tr");
    tr.className = logItem.isSuccess
      ? "transition-colors hover:bg-zinc-900/30"
      : "bg-rose-950/15 transition-colors hover:bg-rose-950/25";

    const timeTd = document.createElement("td");
    timeTd.className = "whitespace-nowrap px-4 py-3 font-mono text-[11px] text-zinc-300";
    timeTd.textContent = formatRequestTimestamp(logItem.checkedAt);

    const statusTd = document.createElement("td");
    statusTd.className = "whitespace-nowrap px-4 py-3";
    const meta = STATUS_META[logItem.status] ?? STATUS_META.UNKNOWN;
    const statusPill = document.createElement("span");
    statusPill.className = `inline-flex items-center gap-1.5 font-medium ${meta.textClass}`;
    const dot = document.createElement("span");
    dot.className = `size-1.5 rounded-full ${meta.dotClass}`;
    const label = document.createElement("span");
    label.textContent = meta.label;
    statusPill.append(dot, label);
    statusTd.appendChild(statusPill);

    const codeTd = document.createElement("td");
    codeTd.className = "whitespace-nowrap px-4 py-3 font-mono text-zinc-300";
    codeTd.textContent =
      typeof logItem.statusCode === "number" ? String(logItem.statusCode) : "—";

    const latencyTd = document.createElement("td");
    latencyTd.className = "whitespace-nowrap px-4 py-3 font-mono text-zinc-400";
    latencyTd.textContent =
      typeof logItem.responseTimeMs === "number" ? `${logItem.responseTimeMs} ms` : "—";

    const errorTd = document.createElement("td");
    errorTd.className = "px-4 py-3 break-words";
    if (logItem.errorMessage) {
      const errSpan = document.createElement("span");
      errSpan.className = "font-mono text-[11px] text-rose-300";
      errSpan.textContent = logItem.errorMessage;
      errorTd.appendChild(errSpan);
    } else {
      const okSpan = document.createElement("span");
      okSpan.className = "text-zinc-500";
      okSpan.textContent = logItem.status === "DEGRADED" ? "Latency exceeded threshold" : "—";
      errorTd.appendChild(okSpan);
    }

    tr.append(timeTd, statusTd, codeTd, latencyTd, errorTd);
    tbody.appendChild(tr);
  }

  table.append(thead, tbody);
  container.appendChild(table);
}

function createApiTableRow(apiItem, { onEdit, onDelete, onMaintenance, onInspect }) {
  const tr = document.createElement("tr");
  tr.className = "cursor-pointer transition-colors hover:bg-zinc-900/60";
  tr.title = "Click row to view recent request logs & errors";
  tr.addEventListener("click", () => onInspect?.(apiItem));

  // Name
  const nameTd = document.createElement("td");
  nameTd.className = "px-5 py-4";
  const nameP = document.createElement("p");
  nameP.className = "font-medium text-zinc-100";
  nameP.textContent = apiItem.name;
  nameTd.appendChild(nameP);

  // Method
  const methodTd = document.createElement("td");
  methodTd.className = "px-5 py-4";
  const methodBadge = document.createElement("span");
  const method = String(apiItem.method ?? "GET").toUpperCase();
  const methodClass =
    METHOD_BADGE_CLASSES[method] ?? "border-zinc-700 bg-zinc-900 text-zinc-300";
  methodBadge.className = `inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase ${methodClass}`;
  methodBadge.textContent = method;
  methodTd.appendChild(methodBadge);

  // Endpoint
  const endpointTd = document.createElement("td");
  endpointTd.className = "px-5 py-4";
  const link = document.createElement("a");
  link.href = apiItem.endpoint;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.className =
    "font-mono text-xs text-zinc-300 transition-colors hover:text-brand-light";
  link.textContent = apiItem.endpoint;
  link.addEventListener("click", (event) => event.stopPropagation());
  endpointTd.appendChild(link);

  // Degraded Threshold
  const degradedTd = document.createElement("td");
  degradedTd.className = "px-5 py-4 text-xs text-zinc-300";
  degradedTd.textContent = `${apiItem.degradedThresholdMs ?? 3000} ms`;

  // Timeout
  const timeoutTd = document.createElement("td");
  timeoutTd.className = "px-5 py-4 text-xs text-zinc-400";
  timeoutTd.textContent =
    typeof apiItem.timeoutMs === "number" ? `${apiItem.timeoutMs} ms` : "Default";

  // Active Status Badge
  const statusTd = document.createElement("td");
  statusTd.className = "px-5 py-4";
  const badge = document.createElement("span");
  const isActive = Boolean(apiItem.isActive);
  if (isActive) {
    badge.className =
      "inline-flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand/15 px-2.5 py-0.5 text-xs font-medium text-brand-light";
  } else {
    badge.className =
      "inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-xs font-medium text-zinc-400";
  }
  const dot = document.createElement("span");
  dot.className = `size-1.5 rounded-full ${
    isActive ? "bg-brand-light" : "bg-zinc-500"
  }`;
  const statusText = document.createElement("span");
  statusText.textContent = isActive ? "Active" : "Inactive";
  badge.append(dot, statusText);
  statusTd.appendChild(badge);

  // Actions
  const actionsTd = document.createElement("td");
  actionsTd.className = "px-5 py-4 text-center";

  const actionsGroup = document.createElement("div");
  actionsGroup.className = "inline-flex items-center justify-center gap-1.5";

  const maintenanceBtn = document.createElement("button");
  maintenanceBtn.type = "button";
  maintenanceBtn.className =
    "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-zinc-400 transition hover:bg-[#2563EB]/10 hover:text-[#60A5FA]";
  maintenanceBtn.title = "Maintenance";
  maintenanceBtn.setAttribute("aria-label", `Maintenance ${apiItem.name}`);
  maintenanceBtn.innerHTML =
    '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M21.75 6.75a4.5 4.5 0 0 1-4.884 4.484c-1.076-.091-2.264.071-2.95.904l-7.152 8.684a2.548 2.548 0 1 1-3.586-3.586l8.684-7.152c.833-.686.995-1.874.904-2.95a4.5 4.5 0 0 1 6.336-4.486l-3.276 3.276a3.004 3.004 0 0 0 2.25 2.25l3.276-3.276c.256.565.398 1.192.398 1.852Z" /></svg>';
  maintenanceBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    onMaintenance?.(apiItem);
  });

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className =
    "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-zinc-400 transition hover:bg-brand/10 hover:text-brand-light";
  editBtn.title = "Edit";
  editBtn.setAttribute("aria-label", `Edit ${apiItem.name}`);
  editBtn.innerHTML =
    '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125" /></svg>';
  editBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    onEdit(apiItem);
  });

  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.className =
    "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-zinc-400 transition hover:bg-rose-500/10 hover:text-rose-400";
  deleteBtn.title = "Delete";
  deleteBtn.setAttribute("aria-label", `Delete ${apiItem.name}`);
  deleteBtn.innerHTML =
    '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" /></svg>';
  deleteBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    onDelete(apiItem);
  });

  actionsGroup.append(maintenanceBtn, editBtn, deleteBtn);
  actionsTd.appendChild(actionsGroup);

  tr.append(
    nameTd,
    methodTd,
    endpointTd,
    degradedTd,
    timeoutTd,
    statusTd,
    actionsTd
  );
  return tr;
}

function showModalFeedback(el, message, isError) {
  if (!el) return;
  el.textContent = message;
  el.classList.remove(
    "hidden",
    "border-rose-500/40",
    "bg-rose-500/10",
    "text-rose-300",
    "border-brand/40",
    "bg-brand/10",
    "text-brand-light"
  );
  if (isError) {
    el.classList.add("border-rose-500/40", "bg-rose-500/10", "text-rose-300");
  } else {
    el.classList.add("border-brand/40", "bg-brand/10", "text-brand-light");
  }
}

function createApiStatusDropdownController(prefersReducedMotion, onStatusChange) {
  const dropdown = document.getElementById("api-mgmt-status-dropdown");
  const trigger = document.getElementById("api-mgmt-status-trigger");
  const triggerDot = document.getElementById("api-mgmt-status-trigger-dot");
  const triggerLabel = document.getElementById("api-mgmt-status-trigger-label");
  const chevron = document.getElementById("api-mgmt-status-chevron");
  const menu = document.getElementById("api-mgmt-status-menu");

  const options = [
    { value: "all", label: "All Statuses", dotClass: "bg-zinc-400" },
    { value: "active", label: "Active", dotClass: "bg-brand-light" },
    { value: "inactive", label: "Inactive", dotClass: "bg-zinc-500" },
  ];

  let selectedValue = "all";
  let isOpen = false;

  function syncTrigger() {
    const active = options.find((opt) => opt.value === selectedValue) ?? options[0];
    if (!active) return;

    if (triggerDot) {
      triggerDot.className = `h-2.5 w-2.5 shrink-0 rounded-full ${active.dotClass}`;
    }
    if (triggerLabel) {
      triggerLabel.textContent = active.label;
    }

    if (!menu) return;
    const optionButtons = Array.from(menu.querySelectorAll("[data-status-value]"));
    for (const btn of optionButtons) {
      const isSelected = btn.dataset.statusValue === selectedValue;
      btn.setAttribute("aria-selected", String(isSelected));
      btn.classList.toggle("bg-zinc-900", isSelected);
      btn.classList.toggle("text-white", isSelected);
      btn.classList.toggle("text-zinc-300", !isSelected);
    }
  }

  function setMenuOpen(nextOpen) {
    if (!menu || !trigger) return;
    isOpen = nextOpen;
    trigger.setAttribute("aria-expanded", String(isOpen));
    chevron?.classList.toggle("rotate-180", isOpen);

    if (isOpen) {
      menu.classList.remove("hidden");
      if (!prefersReducedMotion) {
        animate(
          menu,
          { opacity: [0, 1], y: [-6, 0], scale: [0.98, 1] },
          { duration: 0.16, ease: [0.16, 1, 0.3, 1] }
        );
      }
    } else {
      menu.classList.add("hidden");
    }
  }

  if (menu) {
    menu.innerHTML = "";
    for (const opt of options) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.role = "option";
      btn.dataset.statusValue = opt.value;
      btn.className =
        "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition hover:bg-zinc-900/80 hover:text-white sm:text-sm";

      const dot = document.createElement("span");
      dot.className = `h-2.5 w-2.5 shrink-0 rounded-full ${opt.dotClass}`;

      const text = document.createElement("span");
      text.textContent = opt.label;
      btn.append(dot, text);

      btn.addEventListener("click", () => {
        selectedValue = opt.value;
        syncTrigger();
        setMenuOpen(false);
        onStatusChange(selectedValue);
      });

      menu.appendChild(btn);
    }
  }

  trigger?.addEventListener("click", (event) => {
    event.stopPropagation();
    setMenuOpen(!isOpen);
  });

  const handleDocumentClick = (event) => {
    if (!dropdown?.isConnected) {
      document.removeEventListener("click", handleDocumentClick);
      document.removeEventListener("keydown", handleEscapeKey);
      return;
    }
    if (isOpen && !dropdown.contains(event.target)) {
      setMenuOpen(false);
    }
  };

  const handleEscapeKey = (event) => {
    if (!dropdown?.isConnected) {
      document.removeEventListener("click", handleDocumentClick);
      document.removeEventListener("keydown", handleEscapeKey);
      return;
    }
    if (isOpen && event.key === "Escape") {
      setMenuOpen(false);
      trigger?.focus();
    }
  };

  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("keydown", handleEscapeKey);

  syncTrigger();

  return {
    setValue(nextValue) {
      selectedValue = nextValue;
      syncTrigger();
    },
  };
}

export async function initApiManagementPage(prefersReducedMotion) {
  const tableWrapper = document.getElementById("api-mgmt-table-wrapper");
  const tableState = document.getElementById("api-mgmt-table-state");
  const tbody = document.getElementById("api-mgmt-table-body");
  const scrollSentinel = document.getElementById("api-mgmt-scroll-sentinel");
  const searchInput = document.getElementById("api-mgmt-search-input");
  const searchClear = document.getElementById("api-mgmt-search-clear");
  const summaryEl = document.getElementById("api-mgmt-results-summary");

  const addBtn = document.getElementById("add-api-btn");
  const modal = document.getElementById("add-api-modal");
  const dialog = document.getElementById("add-api-dialog");
  const modalTitle = document.getElementById("add-api-modal-title");
  const modalSubtitle = document.getElementById("add-api-modal-subtitle");
  const closeBtn = document.getElementById("close-api-modal-btn");
  const cancelBtn = document.getElementById("cancel-api-modal-btn");
  const form = document.getElementById("add-api-form");
  const submitBtn = document.getElementById("submit-api-btn");
  const feedbackEl = document.getElementById("add-api-feedback");

  const deleteModal = document.getElementById("delete-api-modal");
  const deleteDialog = document.getElementById("delete-api-dialog");
  const deleteApiNameEl = document.getElementById("delete-api-name");
  const deleteFeedbackEl = document.getElementById("delete-api-feedback");
  const closeDeleteBtn = document.getElementById("close-delete-api-modal-btn");
  const cancelDeleteBtn = document.getElementById("cancel-delete-api-modal-btn");
  const confirmDeleteBtn = document.getElementById("confirm-delete-api-modal-btn");

  const maintenanceModal = document.getElementById("maintenance-api-modal");
  const maintenanceDialog = document.getElementById("maintenance-api-dialog");
  const maintenanceApiNameEl = document.getElementById("maintenance-api-name");
  const maintenanceDateInput = document.getElementById("maintenance-api-date");
  const maintenanceFeedbackEl = document.getElementById("maintenance-api-feedback");
  const closeMaintenanceBtn = document.getElementById("close-maintenance-api-modal-btn");
  const cancelMaintenanceBtn = document.getElementById("cancel-maintenance-api-modal-btn");
  const confirmMaintenanceBtn = document.getElementById("confirm-maintenance-api-modal-btn");

  const requestsModal = document.getElementById("api-requests-modal");
  const requestsDialog = document.getElementById("api-requests-dialog");
  const requestsTitleEl = document.getElementById("api-requests-modal-title");
  const requestsMethodBadgeEl = document.getElementById("api-requests-method-badge");
  const requestsEndpointEl = document.getElementById("api-requests-endpoint-label");
  const requestsFilterAllBtn = document.getElementById("api-requests-filter-all");
  const requestsFilterErrorsBtn = document.getElementById("api-requests-filter-errors");
  const requestsCountEl = document.getElementById("api-requests-count");
  const refreshRequestsBtn = document.getElementById("refresh-api-requests-btn");
  const requestsBodyEl = document.getElementById("api-requests-body");
  const closeRequestsBtn = document.getElementById("close-api-requests-modal-btn");
  const footerCloseRequestsBtn = document.getElementById("footer-close-api-requests-btn");

  if (!tbody || !tableWrapper || !tableState) return;

  let controller = null;
  let requestsController = null;
  let allApis = [];
  let filteredApis = [];
  let renderedCount = 0;
  let selectedStatus = "all";
  let editingApiId = null;
  let deletingApi = null;
  let maintenanceApi = null;
  let inspectingApi = null;
  let requestsErrorsOnly = false;

  const statusDropdown = createApiStatusDropdownController(
    prefersReducedMotion,
    (nextStatus) => {
      selectedStatus = nextStatus;
      renderFilteredApis();
    }
  );

  function updateSummary(filteredCount) {
    if (summaryEl) {
      summaryEl.textContent = `Showing ${filteredCount} of ${allApis.length} APIs`;
    }
  }

  function showTable() {
    tableState.classList.add("hidden");
    tableWrapper.classList.remove("hidden");
  }

  function showStateMessage(title, desc, actionLabel, onAction) {
    tableWrapper.classList.add("hidden");
    tableState.classList.remove("hidden");
    renderBoardMessageState(tableState, title, desc, actionLabel, onAction);
  }

  function appendNextBatch() {
    if (renderedCount >= filteredApis.length) {
      scrollSentinel?.classList.add("hidden");
      return;
    }

    const nextSlice = filteredApis.slice(
      renderedCount,
      renderedCount + API_BATCH_SIZE
    );
    const fragment = document.createDocumentFragment();
    for (const apiItem of nextSlice) {
      fragment.appendChild(
        createApiTableRow(apiItem, {
          onEdit: (item) => setModalOpen(true, item),
          onDelete: (item) => setDeleteModalOpen(true, item),
          onMaintenance: (item) => setMaintenanceModalOpen(true, item),
          onInspect: (item) => setRequestsModalOpen(true, item),
        })
      );
    }
    tbody.appendChild(fragment);
    renderedCount += nextSlice.length;

    scrollSentinel?.classList.toggle(
      "hidden",
      renderedCount >= filteredApis.length
    );
  }

  if (scrollSentinel && typeof IntersectionObserver !== "undefined") {
    const scrollObserver = new IntersectionObserver(
      (entries) => {
        if (!tbody.isConnected) {
          scrollObserver.disconnect();
          return;
        }
        if (entries.some((entry) => entry.isIntersecting)) {
          appendNextBatch();
        }
      },
      { root: tableWrapper, rootMargin: "120px" }
    );
    scrollObserver.observe(scrollSentinel);
  }

  function renderFilteredApis() {
    if (allApis.length === 0) {
      updateSummary(0);
      showStateMessage(
        "No API endpoints found",
        "Click 'Add API' to register your first API endpoint monitor.",
        "Add API",
        () => setModalOpen(true)
      );
      return;
    }

    const query = String(searchInput?.value ?? "").trim().toLowerCase();
    searchClear?.classList.toggle("hidden", query.length === 0);

    const filtered = allApis.filter((apiItem) => {
      const isActive = Boolean(apiItem.isActive);
      if (selectedStatus === "active" && !isActive) return false;
      if (selectedStatus === "inactive" && isActive) return false;

      if (!query) return true;
      const name = String(apiItem.name ?? "").toLowerCase();
      const endpoint = String(apiItem.endpoint ?? "").toLowerCase();
      const method = String(apiItem.method ?? "").toLowerCase();
      const description = String(apiItem.description ?? "").toLowerCase();
      return (
        name.includes(query) ||
        endpoint.includes(query) ||
        method.includes(query) ||
        description.includes(query)
      );
    });

    updateSummary(filtered.length);

    if (filtered.length === 0) {
      filteredApis = [];
      renderedCount = 0;
      scrollSentinel?.classList.add("hidden");
      showStateMessage(
        "No matching APIs",
        "Try adjusting your search query or status filter.",
        "Clear Filters",
        () => {
          if (searchInput) searchInput.value = "";
          searchClear?.classList.add("hidden");
          selectedStatus = "all";
          statusDropdown.setValue("all");
          renderFilteredApis();
        }
      );
      return;
    }

    filteredApis = filtered;
    renderedCount = 0;
    tbody.innerHTML = "";
    tableWrapper.scrollTop = 0;
    showTable();
    appendNextBatch();
  }

  async function loadApis() {
    controller?.abort();
    controller = new AbortController();

    scrollSentinel?.classList.add("hidden");
    showTable();
    renderTableLoading(tbody);

    try {
      const data = await fetchAdminApis(controller.signal);
      if (!tbody.isConnected) return;

      allApis = Array.isArray(data?.apis)
        ? data.apis
        : Array.isArray(data)
          ? data
          : [];

      renderFilteredApis();
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (error instanceof ApiError && error.status === 401) {
        window.location.replace("/");
        return;
      }
      if (!tbody.isConnected) return;

      const message =
        error instanceof Error ? error.message : "Unable to load APIs.";
      showStateMessage("Failed to load API endpoints", message, "Retry", () => {
        void loadApis();
      });
    }
  }

  const BODY_METHODS = new Set(["POST"]);
  const methodSelect = document.getElementById("api-method");
  const queryParamsGroup = document.getElementById("api-query-params-group");
  const requestBodyGroup = document.getElementById("api-request-body-group");

  function syncPayloadFieldByMethod() {
    const method = String(methodSelect?.value ?? "GET").trim().toUpperCase();
    const showRequestBody = BODY_METHODS.has(method);
    queryParamsGroup?.classList.toggle("hidden", showRequestBody);
    queryParamsGroup?.classList.toggle("flex", !showRequestBody);
    requestBodyGroup?.classList.toggle("hidden", !showRequestBody);
    requestBodyGroup?.classList.toggle("flex", showRequestBody);
  }

  methodSelect?.addEventListener("change", syncPayloadFieldByMethod);

  function populateFormFields(apiItem) {
    const nameInput = document.getElementById("api-name");
    const endpointInput = document.getElementById("api-endpoint");
    const descInput = document.getElementById("api-description");
    const degradedInput = document.getElementById("api-degraded");
    const timeoutInput = document.getElementById("api-timeout");
    const queryParamsInput = document.getElementById("api-query-params");
    const requestBodyInput = document.getElementById("api-request-body");
    const activeInput = document.getElementById("api-active");

    if (nameInput) nameInput.value = apiItem?.name ?? "";
    if (methodSelect) methodSelect.value = apiItem?.method ?? "GET";
    if (endpointInput) endpointInput.value = apiItem?.endpoint ?? "";
    if (descInput) descInput.value = apiItem?.description ?? "";
    if (degradedInput) {
      degradedInput.value = String(apiItem?.degradedThresholdMs ?? 3000);
    }
    if (timeoutInput) {
      timeoutInput.value =
        typeof apiItem?.timeoutMs === "number" ? String(apiItem.timeoutMs) : "";
    }
    if (queryParamsInput) queryParamsInput.value = formatJsonField(apiItem?.queryParams);
    if (requestBodyInput) requestBodyInput.value = formatJsonField(apiItem?.requestBody);
    if (activeInput) {
      activeInput.checked = apiItem ? Boolean(apiItem.isActive) : true;
    }
  }

  function setModalOpen(isOpen, apiToEdit = null) {
    if (!modal) return;
    modal.classList.toggle("hidden", !isOpen);
    modal.classList.toggle("flex", isOpen);
    feedbackEl?.classList.add("hidden");

    if (isOpen) {
      editingApiId = apiToEdit?.id ?? null;
      const isEditing = Boolean(editingApiId);

      if (modalTitle) {
        modalTitle.textContent = isEditing
          ? "Edit API Endpoint"
          : "Add New API Endpoint";
      }
      if (modalSubtitle) {
        modalSubtitle.textContent = isEditing
          ? "Update API endpoint configuration and monitoring thresholds."
          : "Configure a new API endpoint URL to monitor.";
      }
      if (submitBtn) {
        submitBtn.textContent = isEditing ? "Save Changes" : "Create API";
      }

      if (isEditing) {
        populateFormFields(apiToEdit);
      } else {
        form?.reset();
      }
      syncPayloadFieldByMethod();

      if (dialog && !prefersReducedMotion) {
        animate(
          dialog,
          { opacity: [0, 1], y: [10, 0], scale: [0.98, 1] },
          { duration: 0.2, ease: [0.16, 1, 0.3, 1] }
        );
      }
      document.getElementById("api-name")?.focus();
    } else {
      editingApiId = null;
      form?.reset();
    }
  }

  function setDeleteModalOpen(isOpen, apiToDelete = null) {
    if (!deleteModal) return;
    deleteModal.classList.toggle("hidden", !isOpen);
    deleteModal.classList.toggle("flex", isOpen);
    deleteFeedbackEl?.classList.add("hidden");

    if (isOpen && apiToDelete) {
      deletingApi = apiToDelete;
      if (deleteApiNameEl) {
        deleteApiNameEl.textContent =
          apiToDelete.name ?? apiToDelete.endpoint ?? "this API";
      }
      if (deleteDialog && !prefersReducedMotion) {
        animate(
          deleteDialog,
          { opacity: [0, 1], y: [10, 0], scale: [0.98, 1] },
          { duration: 0.2, ease: [0.16, 1, 0.3, 1] }
        );
      }
      confirmDeleteBtn?.focus();
    } else {
      deletingApi = null;
    }
  }

  function getTodayDateString() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function setMaintenanceModalOpen(isOpen, apiToSchedule = null) {
    if (!maintenanceModal) return;
    maintenanceModal.classList.toggle("hidden", !isOpen);
    maintenanceModal.classList.toggle("flex", isOpen);
    maintenanceFeedbackEl?.classList.add("hidden");

    if (isOpen && apiToSchedule) {
      maintenanceApi = apiToSchedule;
      if (maintenanceApiNameEl) {
        maintenanceApiNameEl.textContent =
          apiToSchedule.name ?? apiToSchedule.endpoint ?? "this API";
      }
      if (maintenanceDateInput) {
        maintenanceDateInput.removeAttribute("min");
        maintenanceDateInput.value = getTodayDateString();
      }
      if (maintenanceDialog && !prefersReducedMotion) {
        animate(
          maintenanceDialog,
          { opacity: [0, 1], y: [10, 0], scale: [0.98, 1] },
          { duration: 0.2, ease: [0.16, 1, 0.3, 1] }
        );
      }
      maintenanceDateInput?.focus();
    } else {
      maintenanceApi = null;
    }
  }

  function syncRequestsFilterButtons() {
    if (requestsFilterAllBtn) {
      requestsFilterAllBtn.classList.toggle("bg-zinc-900", !requestsErrorsOnly);
      requestsFilterAllBtn.classList.toggle("text-white", !requestsErrorsOnly);
      requestsFilterAllBtn.classList.toggle("text-zinc-400", requestsErrorsOnly);
    }
    if (requestsFilterErrorsBtn) {
      requestsFilterErrorsBtn.classList.toggle("bg-zinc-900", requestsErrorsOnly);
      requestsFilterErrorsBtn.classList.toggle("text-white", requestsErrorsOnly);
      requestsFilterErrorsBtn.classList.toggle("text-zinc-400", !requestsErrorsOnly);
    }
  }

  async function loadApiRequestLogs() {
    if (!inspectingApi?.endpoint || !requestsBodyEl) return;

    requestsController?.abort();
    requestsController = new AbortController();

    if (refreshRequestsBtn) refreshRequestsBtn.disabled = true;
    if (requestsCountEl) requestsCountEl.textContent = "Loading...";
    renderRequestLogsLoading(requestsBodyEl);

    try {
      const data = await fetchAdminApiRequests(
        inspectingApi.endpoint,
        { limit: 50, errorsOnly: requestsErrorsOnly },
        requestsController.signal
      );
      if (!requestsBodyEl.isConnected || !inspectingApi) return;

      const requests = Array.isArray(data?.requests) ? data.requests : [];
      if (requestsCountEl) {
        requestsCountEl.textContent = `${requests.length} ${
          requests.length === 1 ? "request" : "requests"
        }`;
      }
      renderRequestLogsTable(requestsBodyEl, requests, requestsErrorsOnly);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (error instanceof ApiError && error.status === 401) {
        window.location.replace("/");
        return;
      }
      if (!requestsBodyEl.isConnected) return;

      const message =
        error instanceof Error ? error.message : "Unable to load API request logs.";
      if (requestsCountEl) requestsCountEl.textContent = "Failed to load";
      renderBoardMessageState(
        requestsBodyEl,
        "Failed to load request logs",
        message,
        "Retry",
        () => {
          void loadApiRequestLogs();
        }
      );
    } finally {
      if (refreshRequestsBtn) refreshRequestsBtn.disabled = false;
    }
  }

  function setRequestsModalOpen(isOpen, apiToInspect = null) {
    if (!requestsModal) return;
    requestsModal.classList.toggle("hidden", !isOpen);
    requestsModal.classList.toggle("flex", isOpen);

    if (isOpen && apiToInspect) {
      inspectingApi = apiToInspect;
      requestsErrorsOnly = false;
      syncRequestsFilterButtons();

      if (requestsTitleEl) {
        requestsTitleEl.textContent =
          apiToInspect.name ? `${apiToInspect.name} — Request Logs` : "API Request Logs";
      }
      if (requestsEndpointEl) {
        requestsEndpointEl.textContent = apiToInspect.endpoint ?? "";
      }
      if (requestsMethodBadgeEl) {
        const method = String(apiToInspect.method ?? "GET").toUpperCase();
        const methodClass =
          METHOD_BADGE_CLASSES[method] ?? "border-zinc-700 bg-zinc-900 text-zinc-300";
        requestsMethodBadgeEl.className = `inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase ${methodClass}`;
        requestsMethodBadgeEl.textContent = method;
      }

      if (requestsDialog && !prefersReducedMotion) {
        animate(
          requestsDialog,
          { opacity: [0, 1], y: [10, 0], scale: [0.98, 1] },
          { duration: 0.2, ease: [0.16, 1, 0.3, 1] }
        );
      }

      void loadApiRequestLogs();
    } else {
      requestsController?.abort();
      requestsController = null;
      inspectingApi = null;
    }
  }

  searchInput?.addEventListener("input", renderFilteredApis);
  searchClear?.addEventListener("click", () => {
    if (searchInput) {
      searchInput.value = "";
      searchInput.focus();
    }
    searchClear.classList.add("hidden");
    renderFilteredApis();
  });

  addBtn?.addEventListener("click", () => setModalOpen(true));
  closeBtn?.addEventListener("click", () => setModalOpen(false));
  cancelBtn?.addEventListener("click", () => setModalOpen(false));

  modal?.addEventListener("click", (event) => {
    if (event.target === modal) setModalOpen(false);
  });

  closeDeleteBtn?.addEventListener("click", () => setDeleteModalOpen(false));
  cancelDeleteBtn?.addEventListener("click", () => setDeleteModalOpen(false));
  deleteModal?.addEventListener("click", (event) => {
    if (event.target === deleteModal) setDeleteModalOpen(false);
  });

  closeMaintenanceBtn?.addEventListener("click", () => setMaintenanceModalOpen(false));
  cancelMaintenanceBtn?.addEventListener("click", () => setMaintenanceModalOpen(false));
  maintenanceModal?.addEventListener("click", (event) => {
    if (event.target === maintenanceModal) setMaintenanceModalOpen(false);
  });

  closeRequestsBtn?.addEventListener("click", () => setRequestsModalOpen(false));
  footerCloseRequestsBtn?.addEventListener("click", () => setRequestsModalOpen(false));
  requestsModal?.addEventListener("click", (event) => {
    if (event.target === requestsModal) setRequestsModalOpen(false);
  });

  requestsFilterAllBtn?.addEventListener("click", () => {
    if (!requestsErrorsOnly) return;
    requestsErrorsOnly = false;
    syncRequestsFilterButtons();
    void loadApiRequestLogs();
  });

  requestsFilterErrorsBtn?.addEventListener("click", () => {
    if (requestsErrorsOnly) return;
    requestsErrorsOnly = true;
    syncRequestsFilterButtons();
    void loadApiRequestLogs();
  });

  refreshRequestsBtn?.addEventListener("click", () => {
    void loadApiRequestLogs();
  });

  confirmMaintenanceBtn?.addEventListener("click", async () => {
    if (!maintenanceApi?.endpoint) return;
    const selectedDate = String(maintenanceDateInput?.value ?? "").trim();
    if (!selectedDate) {
      showModalFeedback(
        maintenanceFeedbackEl,
        "Please select a maintenance date.",
        true
      );
      return;
    }

    confirmMaintenanceBtn.disabled = true;
    confirmMaintenanceBtn.textContent = "Scheduling...";

    try {
      await scheduleApiMaintenance(maintenanceApi.endpoint, selectedDate);
      setMaintenanceModalOpen(false);
      await loadApis();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        window.location.replace("/");
        return;
      }
      const message =
        error instanceof Error
          ? error.message
          : "Unable to schedule API maintenance.";
      showModalFeedback(maintenanceFeedbackEl, message, true);
    } finally {
      confirmMaintenanceBtn.disabled = false;
      confirmMaintenanceBtn.textContent = "Confirm Maintenance";
    }
  });

  const handleModalEscape = (event) => {
    if (!tbody.isConnected) {
      document.removeEventListener("keydown", handleModalEscape);
      return;
    }
    if (event.key !== "Escape") return;
    if (requestsModal && !requestsModal.classList.contains("hidden")) {
      setRequestsModalOpen(false);
    } else if (maintenanceModal && !maintenanceModal.classList.contains("hidden")) {
      setMaintenanceModalOpen(false);
    } else if (deleteModal && !deleteModal.classList.contains("hidden")) {
      setDeleteModalOpen(false);
    } else if (modal && !modal.classList.contains("hidden")) {
      setModalOpen(false);
    }
  };
  document.addEventListener("keydown", handleModalEscape);

  confirmDeleteBtn?.addEventListener("click", async () => {
    if (!deletingApi?.id) return;

    confirmDeleteBtn.disabled = true;
    confirmDeleteBtn.textContent = "Deleting...";

    try {
      await deleteAdminApi(deletingApi.id);
      setDeleteModalOpen(false);
      await loadApis();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        window.location.replace("/");
        return;
      }
      const message =
        error instanceof Error ? error.message : "Unable to delete API endpoint.";
      showModalFeedback(deleteFeedbackEl, message, true);
    } finally {
      confirmDeleteBtn.disabled = false;
      confirmDeleteBtn.textContent = "Delete API";
    }
  });

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const formData = new FormData(form);
    const name = String(formData.get("name") ?? "").trim();
    const method = String(formData.get("method") ?? "GET").trim().toUpperCase();
    const endpoint = String(formData.get("endpoint") ?? "").trim();
    const description = String(formData.get("description") ?? "").trim();
    const degraded_threshold_ms =
      Number.parseInt(String(formData.get("degradedThresholdMs") ?? "3000"), 10) || 3000;
    const rawTimeout = String(formData.get("timeoutMs") ?? "").trim();
    const parsedTimeout = rawTimeout ? Number.parseInt(rawTimeout, 10) : null;
    if (rawTimeout && (!Number.isInteger(parsedTimeout) || parsedTimeout < 500)) {
      showModalFeedback(
        feedbackEl,
        "Timeout must be an integer >= 500 ms or left empty.",
        true
      );
      return;
    }

    const showRequestBody = BODY_METHODS.has(method);
    const parsedQueryParams = showRequestBody
      ? { ok: true, value: null }
      : parseOptionalJsonObject(formData.get("queryParams"), "Query Params");
    if (!parsedQueryParams.ok) {
      showModalFeedback(feedbackEl, parsedQueryParams.error, true);
      return;
    }

    const parsedRequestBody = showRequestBody
      ? parseOptionalJsonValue(formData.get("requestBody"), "Request Body")
      : { ok: true, value: null };
    if (!parsedRequestBody.ok) {
      showModalFeedback(feedbackEl, parsedRequestBody.error, true);
      return;
    }

    const isActive = Boolean(document.getElementById("api-active")?.checked);

    if (!name || !endpoint) {
      showModalFeedback(
        feedbackEl,
        "API name and endpoint URL are required.",
        true
      );
      return;
    }

    const isRelativeEndpoint =
      endpoint.startsWith("/") && !endpoint.startsWith("//") && !/\s/.test(endpoint);
    if (!isRelativeEndpoint) {
      try {
        const parsedUrl = new URL(endpoint);
        if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
          throw new Error("Invalid protocol");
        }
      } catch {
        showModalFeedback(
          feedbackEl,
          "API endpoint must start with '/' or be a valid http:// or https:// URL.",
          true
        );
        return;
      }
    }

    const isEditing = Boolean(editingApiId);
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = isEditing ? "Saving..." : "Creating...";
    }

    const payload = {
      name,
      method,
      endpoint,
      description: description || null,
      query_params: parsedQueryParams.value,
      request_body: parsedRequestBody.value,
      expected_body_contains: null,
      degraded_threshold_ms,
      timeout_ms: parsedTimeout,
      isActive,
    };

    try {
      if (isEditing) {
        await updateAdminApi(editingApiId, payload);
      } else {
        await createAdminApi(payload);
      }

      setModalOpen(false);
      await loadApis();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        window.location.replace("/");
        return;
      }
      const message =
        error instanceof Error
          ? error.message
          : isEditing
            ? "Unable to update API endpoint."
            : "Unable to create API endpoint.";
      showModalFeedback(feedbackEl, message, true);
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = isEditing ? "Save Changes" : "Create API";
      }
    }
  });

  await loadApis();
}
