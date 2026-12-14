import { animate } from "motion";
import { ApiError } from "../api/client.js";
import { formatIstWindowRange } from "./uptime-board.js";

const IST_OFFSET_MS = 330 * 60_000;

function toIstDatetimeLocalValue(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return "";
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const yyyy = ist.getUTCFullYear();
  const mm = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(ist.getUTCDate()).padStart(2, "0");
  const hh = String(ist.getUTCHours()).padStart(2, "0");
  const min = String(ist.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

function istDatetimeLocalToIso(localValue) {
  const trimmed = String(localValue ?? "").trim();
  if (!trimmed) return "";
  const normalized = trimmed.length === 16 ? `${trimmed}:00` : trimmed;
  const parsed = new Date(`${normalized}+05:30`);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
}

function showFeedback(el, message, isError) {
  if (!el) return;
  el.textContent = message;
  el.classList.remove(
    "hidden",
    "border-rose-500/40",
    "bg-rose-500/10",
    "text-rose-300",
    "border-brand/40",
    "bg-brand/10",
    "text-brand-light",
  );
  if (isError) {
    el.classList.add("border-rose-500/40", "bg-rose-500/10", "text-rose-300");
  } else {
    el.classList.add("border-brand/40", "bg-brand/10", "text-brand-light");
  }
}

const PHASE_BADGE_STYLES = {
  ACTIVE: {
    label: "Active",
    classes: "border-[#2563EB]/50 bg-[#2563EB]/20 text-[#93C5FD]",
  },
  UPCOMING: {
    label: "Upcoming",
    classes: "border-cyan-500/40 bg-cyan-500/10 text-cyan-300",
  },
  PAST: {
    label: "Past",
    classes: "border-zinc-700 bg-zinc-900 text-zinc-400",
  },
};

/**
 * Shared controller for the Portal & API Maintenance modal (schedule, list, edit, delete
 * past/present/future maintenance windows in IST).
 */
export function createMaintenanceModalController({
  modal,
  dialog,
  targetNameEl,
  titleInput,
  startInput,
  endInput,
  feedbackEl,
  closeBtn,
  cancelBtn,
  cancelEditBtn,
  submitBtn,
  listEl,
  listCountEl,
  getTargetKey,
  getTargetLabel,
  fetchWindows,
  createWindow,
  updateWindow,
  deleteWindow,
  prefersReducedMotion,
  onChanged,
}) {
  let currentTarget = null;
  let editingWindowId = null;
  let listController = null;

  function resetFormDefaults() {
    editingWindowId = null;
    const now = new Date();
    const oneHourLater = new Date(now.getTime() + 60 * 60_000);
    if (titleInput) titleInput.value = "";
    if (startInput) {
      startInput.removeAttribute("min");
      startInput.value = toIstDatetimeLocalValue(now);
    }
    if (endInput) {
      endInput.removeAttribute("min");
      endInput.value = toIstDatetimeLocalValue(oneHourLater);
    }
    if (submitBtn) submitBtn.textContent = "Schedule Maintenance";
    cancelEditBtn?.classList.add("hidden");
  }

  function startEditWindow(win) {
    editingWindowId = win.id;
    feedbackEl?.classList.add("hidden");
    if (titleInput) titleInput.value = win.title ?? "";
    if (startInput) startInput.value = toIstDatetimeLocalValue(win.startAt);
    if (endInput) endInput.value = toIstDatetimeLocalValue(win.endAt);
    if (submitBtn) submitBtn.textContent = "Save Maintenance";
    cancelEditBtn?.classList.remove("hidden");
    startInput?.focus();
  }

  function renderWindowsList(windows) {
    if (!listEl) return;
    listEl.innerHTML = "";
    if (listCountEl) {
      listCountEl.textContent = `${windows.length} ${windows.length === 1 ? "window" : "windows"}`;
    }

    if (windows.length === 0) {
      const empty = document.createElement("p");
      empty.className = "py-4 text-center text-xs text-zinc-500";
      empty.textContent = "No maintenance windows scheduled or recorded yet.";
      listEl.appendChild(empty);
      return;
    }

    for (const win of windows) {
      const row = document.createElement("div");
      row.className =
        "flex flex-col gap-2 rounded-xl border border-zinc-800/90 bg-black/70 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between";

      const info = document.createElement("div");
      info.className = "min-w-0 space-y-1";

      const topLine = document.createElement("div");
      topLine.className = "flex flex-wrap items-center gap-2";

      const phaseMeta = PHASE_BADGE_STYLES[win.phase] ?? PHASE_BADGE_STYLES.PAST;
      const phaseBadge = document.createElement("span");
      phaseBadge.className = `inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${phaseMeta.classes}`;
      phaseBadge.textContent = phaseMeta.label;

      const rangeSpan = document.createElement("span");
      rangeSpan.className = "font-mono text-[11px] text-zinc-200";
      rangeSpan.textContent = formatIstWindowRange(win.startAt, win.endAt);

      topLine.append(phaseBadge, rangeSpan);
      info.appendChild(topLine);

      if (win.title) {
        const titleP = document.createElement("p");
        titleP.className = "truncate text-xs text-zinc-400";
        titleP.textContent = win.title;
        info.appendChild(titleP);
      }

      const actions = document.createElement("div");
      actions.className = "flex shrink-0 items-center gap-1.5";

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className =
        "cursor-pointer rounded-lg border border-zinc-700/80 bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-brand/60 hover:text-brand-light";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => startEditWindow(win));

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className =
        "cursor-pointer rounded-lg border border-zinc-700/80 bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-rose-500/60 hover:text-rose-400 disabled:cursor-not-allowed disabled:opacity-50";
      deleteBtn.textContent = "Delete";
      deleteBtn.addEventListener("click", async () => {
        deleteBtn.disabled = true;
        deleteBtn.textContent = "Deleting...";
        feedbackEl?.classList.add("hidden");
        try {
          await deleteWindow(win.id);
          if (editingWindowId === win.id) resetFormDefaults();
          await loadWindows();
          await onChanged?.();
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
            window.location.replace("/");
            return;
          }
          showFeedback(
            feedbackEl,
            error instanceof Error ? error.message : "Unable to delete maintenance window.",
            true,
          );
          deleteBtn.disabled = false;
          deleteBtn.textContent = "Delete";
        }
      });

      actions.append(editBtn, deleteBtn);
      row.append(info, actions);
      listEl.appendChild(row);
    }
  }

  async function loadWindows() {
    const key = currentTarget ? getTargetKey(currentTarget) : "";
    if (!key || !listEl) return;

    listController?.abort();
    listController = new AbortController();
    listEl.innerHTML =
      '<p class="py-4 text-center text-xs text-zinc-500">Loading maintenance windows...</p>';

    try {
      const data = await fetchWindows(key, listController.signal);
      if (!listEl.isConnected || !currentTarget) return;
      renderWindowsList(Array.isArray(data?.windows) ? data.windows : []);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (error instanceof ApiError && error.status === 401) {
        window.location.replace("/");
        return;
      }
      if (!listEl.isConnected) return;
      listEl.innerHTML = `<p class="py-4 text-center text-xs text-rose-400">${
        error instanceof Error ? error.message : "Unable to load maintenance windows."
      }</p>`;
    }
  }

  function setOpen(isOpen, target = null) {
    if (!modal) return;
    modal.classList.toggle("hidden", !isOpen);
    modal.classList.toggle("flex", isOpen);
    feedbackEl?.classList.add("hidden");

    if (isOpen && target) {
      currentTarget = target;
      if (targetNameEl) targetNameEl.textContent = getTargetLabel(target);
      resetFormDefaults();
      if (dialog && !prefersReducedMotion) {
        animate(
          dialog,
          { opacity: [0, 1], y: [10, 0], scale: [0.98, 1] },
          { duration: 0.2, ease: [0.16, 1, 0.3, 1] },
        );
      }
      void loadWindows();
      startInput?.focus();
    } else {
      listController?.abort();
      listController = null;
      currentTarget = null;
      resetFormDefaults();
    }
  }

  closeBtn?.addEventListener("click", () => setOpen(false));
  cancelBtn?.addEventListener("click", () => setOpen(false));
  cancelEditBtn?.addEventListener("click", resetFormDefaults);
  modal?.addEventListener("click", (event) => {
    if (event.target === modal) setOpen(false);
  });

  submitBtn?.addEventListener("click", async () => {
    const key = currentTarget ? getTargetKey(currentTarget) : "";
    if (!key) return;

    const startIso = istDatetimeLocalToIso(startInput?.value);
    const endIso = istDatetimeLocalToIso(endInput?.value);
    const title = String(titleInput?.value ?? "").trim() || null;

    if (!startIso || !endIso) {
      showFeedback(feedbackEl, "Please select both start and end date & time.", true);
      return;
    }

    if (Date.parse(endIso) <= Date.parse(startIso)) {
      showFeedback(
        feedbackEl,
        "End date & time must be after start date & time.",
        true,
      );
      return;
    }

    submitBtn.disabled = true;
    const isEditing = Boolean(editingWindowId);
    submitBtn.textContent = isEditing ? "Saving..." : "Scheduling...";
    feedbackEl?.classList.add("hidden");

    try {
      if (isEditing) {
        await updateWindow(editingWindowId, { startAt: startIso, endAt: endIso, title });
      } else {
        await createWindow(key, { startAt: startIso, endAt: endIso, title });
      }
      resetFormDefaults();
      showFeedback(
        feedbackEl,
        isEditing ? "Maintenance window updated." : "Maintenance window scheduled.",
        false,
      );
      await loadWindows();
      await onChanged?.();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        window.location.replace("/");
        return;
      }
      showFeedback(
        feedbackEl,
        error instanceof Error ? error.message : "Unable to save maintenance window.",
        true,
      );
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = editingWindowId ? "Save Maintenance" : "Schedule Maintenance";
    }
  });

  return {
    setOpen,
    isOpen: () => Boolean(modal && !modal.classList.contains("hidden")),
  };
}
