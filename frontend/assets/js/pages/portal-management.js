import { animate } from "motion";
import { ApiError } from "../api/client.js";
import {
  createAdminPortal,
  deleteAdminPortal,
  fetchAdminPortals,
  schedulePortalMaintenance,
  updateAdminPortal,
} from "../api/portals.js";
import {
  renderBoardMessageState,
} from "../utils/uptime-board.js";

const PORTAL_BATCH_SIZE = 20;

function renderTableLoading(tbody) {
  tbody.innerHTML = "";
  for (let i = 0; i < 3; i += 1) {
    const tr = document.createElement("tr");
    tr.className = "animate-pulse";
    for (let c = 0; c < 6; c += 1) {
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

function createPortalTableRow(portal, { onEdit, onDelete, onMaintenance }) {
  const tr = document.createElement("tr");
  tr.className = "transition-colors hover:bg-zinc-900/40";

  // Name + description
  const nameTd = document.createElement("td");
  nameTd.className = "px-5 py-4";
  const nameP = document.createElement("p");
  nameP.className = "font-medium text-zinc-100";
  nameP.textContent = portal.name;
  nameTd.appendChild(nameP);
  if (portal.description) {
    const descP = document.createElement("p");
    descP.className = "mt-0.5 text-xs text-zinc-500";
    descP.textContent = portal.description;
    nameTd.appendChild(descP);
  }

  // URL
  const urlTd = document.createElement("td");
  urlTd.className = "px-5 py-4";
  const link = document.createElement("a");
  link.href = portal.url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.className = "font-mono text-xs text-zinc-300 transition-colors hover:text-brand-light";
  link.textContent = portal.url;
  urlTd.appendChild(link);

  // Degraded Threshold
  const degradedTd = document.createElement("td");
  degradedTd.className = "px-5 py-4 text-xs text-zinc-300";
  degradedTd.textContent = `${portal.degradedThresholdMs ?? 3000} ms`;

  // Timeout
  const timeoutTd = document.createElement("td");
  timeoutTd.className = "px-5 py-4 text-xs text-zinc-400";
  timeoutTd.textContent =
    typeof portal.timeoutMs === "number" ? `${portal.timeoutMs} ms` : "Default";

  // Active Status Badge
  const statusTd = document.createElement("td");
  statusTd.className = "px-5 py-4";
  const badge = document.createElement("span");
  const isActive = Boolean(portal.isActive);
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
  maintenanceBtn.setAttribute("aria-label", `Maintenance ${portal.name}`);
  maintenanceBtn.innerHTML =
    '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M21.75 6.75a4.5 4.5 0 0 1-4.884 4.484c-1.076-.091-2.264.071-2.95.904l-7.152 8.684a2.548 2.548 0 1 1-3.586-3.586l8.684-7.152c.833-.686.995-1.874.904-2.95a4.5 4.5 0 0 1 6.336-4.486l-3.276 3.276a3.004 3.004 0 0 0 2.25 2.25l3.276-3.276c.256.565.398 1.192.398 1.852Z" /></svg>';
  maintenanceBtn.addEventListener("click", () => onMaintenance?.(portal));

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className =
    "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-zinc-400 transition hover:bg-brand/10 hover:text-brand-light";
  editBtn.title = "Edit";
  editBtn.setAttribute("aria-label", `Edit ${portal.name}`);
  editBtn.innerHTML =
    '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125" /></svg>';
  editBtn.addEventListener("click", () => onEdit(portal));

  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.className =
    "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-zinc-400 transition hover:bg-rose-500/10 hover:text-rose-400";
  deleteBtn.title = "Delete";
  deleteBtn.setAttribute("aria-label", `Delete ${portal.name}`);
  deleteBtn.innerHTML =
    '<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" /></svg>';
  deleteBtn.addEventListener("click", () => onDelete(portal));

  actionsGroup.append(maintenanceBtn, editBtn, deleteBtn);
  actionsTd.appendChild(actionsGroup);

  tr.append(nameTd, urlTd, degradedTd, timeoutTd, statusTd, actionsTd);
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

function createPortalStatusDropdownController(prefersReducedMotion, onStatusChange) {
  const dropdown = document.getElementById("portal-status-dropdown");
  const trigger = document.getElementById("portal-status-trigger");
  const triggerDot = document.getElementById("portal-status-trigger-dot");
  const triggerLabel = document.getElementById("portal-status-trigger-label");
  const chevron = document.getElementById("portal-status-chevron");
  const menu = document.getElementById("portal-status-menu");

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

export async function initPortalManagementPage(prefersReducedMotion) {
  const tableWrapper = document.getElementById("portal-table-wrapper");
  const tableState = document.getElementById("portal-table-state");
  const tbody = document.getElementById("portal-table-body");
  const scrollSentinel = document.getElementById("portal-scroll-sentinel");
  const searchInput = document.getElementById("portal-search-input");
  const searchClear = document.getElementById("portal-search-clear");
  const summaryEl = document.getElementById("portal-results-summary");

  const addBtn = document.getElementById("add-portal-btn");
  const modal = document.getElementById("add-portal-modal");
  const dialog = document.getElementById("add-portal-dialog");
  const modalTitle = document.getElementById("add-portal-modal-title");
  const modalSubtitle = document.getElementById("add-portal-modal-subtitle");
  const closeBtn = document.getElementById("close-portal-modal-btn");
  const cancelBtn = document.getElementById("cancel-portal-modal-btn");
  const form = document.getElementById("add-portal-form");
  const submitBtn = document.getElementById("submit-portal-btn");
  const feedbackEl = document.getElementById("add-portal-feedback");

  const deleteModal = document.getElementById("delete-portal-modal");
  const deleteDialog = document.getElementById("delete-portal-dialog");
  const deletePortalNameEl = document.getElementById("delete-portal-name");
  const deleteFeedbackEl = document.getElementById("delete-portal-feedback");
  const closeDeleteBtn = document.getElementById("close-delete-modal-btn");
  const cancelDeleteBtn = document.getElementById("cancel-delete-modal-btn");
  const confirmDeleteBtn = document.getElementById("confirm-delete-modal-btn");

  const maintenanceModal = document.getElementById("maintenance-portal-modal");
  const maintenanceDialog = document.getElementById("maintenance-portal-dialog");
  const maintenancePortalNameEl = document.getElementById("maintenance-portal-name");
  const maintenanceDateInput = document.getElementById("maintenance-portal-date");
  const maintenanceFeedbackEl = document.getElementById("maintenance-portal-feedback");
  const closeMaintenanceBtn = document.getElementById("close-maintenance-portal-modal-btn");
  const cancelMaintenanceBtn = document.getElementById("cancel-maintenance-portal-modal-btn");
  const confirmMaintenanceBtn = document.getElementById("confirm-maintenance-portal-modal-btn");

  if (!tbody || !tableWrapper || !tableState) return;

  let controller = null;
  let allPortals = [];
  let filteredPortals = [];
  let renderedCount = 0;
  let selectedStatus = "all";
  let editingPortalId = null;
  let deletingPortal = null;
  let maintenancePortal = null;

  const statusDropdown = createPortalStatusDropdownController(
    prefersReducedMotion,
    (nextStatus) => {
      selectedStatus = nextStatus;
      renderFilteredPortals();
    }
  );

  function updateSummary(filteredCount) {
    if (summaryEl) {
      summaryEl.textContent = `Showing ${filteredCount} of ${allPortals.length} portals`;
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

  function renderFilteredPortals() {
    if (allPortals.length === 0) {
      updateSummary(0);
      showStateMessage(
        "No HTTP portals found",
        "Click 'Add Portal' to register your first portal monitor.",
        "Add Portal",
        () => setModalOpen(true)
      );
      return;
    }

    const query = String(searchInput?.value ?? "").trim().toLowerCase();
    searchClear?.classList.toggle("hidden", query.length === 0);

    const filtered = allPortals.filter((portal) => {
      const isActive = Boolean(portal.isActive);
      if (selectedStatus === "active" && !isActive) return false;
      if (selectedStatus === "inactive" && isActive) return false;

      if (!query) return true;
      const name = String(portal.name ?? "").toLowerCase();
      const url = String(portal.url ?? "").toLowerCase();
      const description = String(portal.description ?? "").toLowerCase();
      return (
        name.includes(query) ||
        url.includes(query) ||
        description.includes(query)
      );
    });

    updateSummary(filtered.length);

    if (filtered.length === 0) {
      filteredPortals = [];
      renderedCount = 0;
      scrollSentinel?.classList.add("hidden");
      showStateMessage(
        "No matching portals",
        "Try adjusting your search query or status filter.",
        "Clear Filters",
        () => {
          if (searchInput) searchInput.value = "";
          searchClear?.classList.add("hidden");
          selectedStatus = "all";
          statusDropdown.setValue("all");
          renderFilteredPortals();
        }
      );
      return;
    }

    filteredPortals = filtered;
    renderedCount = 0;
    tbody.innerHTML = "";
    tableWrapper.scrollTop = 0;
    showTable();
    appendNextBatch();
  }

  function appendNextBatch() {
    if (renderedCount >= filteredPortals.length) {
      scrollSentinel?.classList.add("hidden");
      return;
    }

    const nextSlice = filteredPortals.slice(
      renderedCount,
      renderedCount + PORTAL_BATCH_SIZE
    );
    const fragment = document.createDocumentFragment();
    for (const portal of nextSlice) {
      fragment.appendChild(
        createPortalTableRow(portal, {
          onEdit: (item) => setModalOpen(true, item),
          onDelete: (item) => setDeleteModalOpen(true, item),
          onMaintenance: (item) => setMaintenanceModalOpen(true, item),
        })
      );
    }
    tbody.appendChild(fragment);
    renderedCount += nextSlice.length;

    scrollSentinel?.classList.toggle(
      "hidden",
      renderedCount >= filteredPortals.length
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

  async function loadPortals() {
    controller?.abort();
    controller = new AbortController();

    scrollSentinel?.classList.add("hidden");
    showTable();
    renderTableLoading(tbody);

    try {
      const data = await fetchAdminPortals(controller.signal);
      if (!tbody.isConnected) return;

      allPortals = Array.isArray(data?.portals)
        ? data.portals
        : Array.isArray(data)
          ? data
          : [];

      renderFilteredPortals();
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (error instanceof ApiError && error.status === 401) {
        window.location.replace("/");
        return;
      }
      if (!tbody.isConnected) return;

      const message =
        error instanceof Error ? error.message : "Unable to load portals.";
      showStateMessage("Failed to load HTTP portals", message, "Retry", () => {
        void loadPortals();
      });
    }
  }

  function populateFormFields(portal) {
    const nameInput = document.getElementById("portal-name");
    const urlInput = document.getElementById("portal-url");
    const descInput = document.getElementById("portal-description");
    const degradedInput = document.getElementById("portal-degraded");
    const timeoutInput = document.getElementById("portal-timeout");
    const activeInput = document.getElementById("portal-active");

    if (nameInput) nameInput.value = portal?.name ?? "";
    if (urlInput) urlInput.value = portal?.url ?? "";
    if (descInput) descInput.value = portal?.description ?? "";
    if (degradedInput) {
      degradedInput.value = String(portal?.degradedThresholdMs ?? 3000);
    }
    if (timeoutInput) {
      timeoutInput.value =
        typeof portal?.timeoutMs === "number" ? String(portal.timeoutMs) : "";
    }
    if (activeInput) {
      activeInput.checked = portal ? Boolean(portal.isActive) : true;
    }
  }

  function setModalOpen(isOpen, portalToEdit = null) {
    if (!modal) return;
    modal.classList.toggle("hidden", !isOpen);
    modal.classList.toggle("flex", isOpen);
    feedbackEl?.classList.add("hidden");

    if (isOpen) {
      editingPortalId = portalToEdit?.id ?? null;
      const isEditing = Boolean(editingPortalId);

      if (modalTitle) {
        modalTitle.textContent = isEditing
          ? "Edit HTTP Portal"
          : "Add New HTTP Portal";
      }
      if (modalSubtitle) {
        modalSubtitle.textContent = isEditing
          ? "Update portal configuration and monitoring thresholds."
          : "Configure a new frontend portal URL to monitor.";
      }
      if (submitBtn) {
        submitBtn.textContent = isEditing ? "Save Changes" : "Create Portal";
      }

      if (isEditing) {
        populateFormFields(portalToEdit);
      } else {
        form?.reset();
      }

      if (dialog && !prefersReducedMotion) {
        animate(
          dialog,
          { opacity: [0, 1], y: [10, 0], scale: [0.98, 1] },
          { duration: 0.2, ease: [0.16, 1, 0.3, 1] }
        );
      }
      document.getElementById("portal-name")?.focus();
    } else {
      editingPortalId = null;
      form?.reset();
    }
  }

  function setDeleteModalOpen(isOpen, portalToDelete = null) {
    if (!deleteModal) return;
    deleteModal.classList.toggle("hidden", !isOpen);
    deleteModal.classList.toggle("flex", isOpen);
    deleteFeedbackEl?.classList.add("hidden");

    if (isOpen && portalToDelete) {
      deletingPortal = portalToDelete;
      if (deletePortalNameEl) {
        deletePortalNameEl.textContent = portalToDelete.name ?? portalToDelete.url ?? "this portal";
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
      deletingPortal = null;
    }
  }

  function getTodayDateString() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function setMaintenanceModalOpen(isOpen, portalToSchedule = null) {
    if (!maintenanceModal) return;
    maintenanceModal.classList.toggle("hidden", !isOpen);
    maintenanceModal.classList.toggle("flex", isOpen);
    maintenanceFeedbackEl?.classList.add("hidden");

    if (isOpen && portalToSchedule) {
      maintenancePortal = portalToSchedule;
      if (maintenancePortalNameEl) {
        maintenancePortalNameEl.textContent =
          portalToSchedule.name ?? portalToSchedule.url ?? "this portal";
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
      maintenancePortal = null;
    }
  }

  searchInput?.addEventListener("input", renderFilteredPortals);
  searchClear?.addEventListener("click", () => {
    if (searchInput) {
      searchInput.value = "";
      searchInput.focus();
    }
    searchClear.classList.add("hidden");
    renderFilteredPortals();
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

  confirmMaintenanceBtn?.addEventListener("click", async () => {
    if (!maintenancePortal?.url) return;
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
      await schedulePortalMaintenance(maintenancePortal.url, selectedDate);
      setMaintenanceModalOpen(false);
      await loadPortals();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        window.location.replace("/");
        return;
      }
      const message =
        error instanceof Error
          ? error.message
          : "Unable to schedule portal maintenance.";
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
    if (maintenanceModal && !maintenanceModal.classList.contains("hidden")) {
      setMaintenanceModalOpen(false);
    } else if (deleteModal && !deleteModal.classList.contains("hidden")) {
      setDeleteModalOpen(false);
    } else if (modal && !modal.classList.contains("hidden")) {
      setModalOpen(false);
    }
  };
  document.addEventListener("keydown", handleModalEscape);

  confirmDeleteBtn?.addEventListener("click", async () => {
    if (!deletingPortal?.id) return;

    confirmDeleteBtn.disabled = true;
    confirmDeleteBtn.textContent = "Deleting...";

    try {
      await deleteAdminPortal(deletingPortal.id);
      setDeleteModalOpen(false);
      await loadPortals();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        window.location.replace("/");
        return;
      }
      const message =
        error instanceof Error ? error.message : "Unable to delete portal.";
      showModalFeedback(deleteFeedbackEl, message, true);
    } finally {
      confirmDeleteBtn.disabled = false;
      confirmDeleteBtn.textContent = "Delete Portal";
    }
  });

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const formData = new FormData(form);
    const name = String(formData.get("name") ?? "").trim();
    const url = String(formData.get("url") ?? "").trim();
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
    const timeout_ms = parsedTimeout;
    const isActive = Boolean(document.getElementById("portal-active")?.checked);

    if (!name || !url) {
      showModalFeedback(feedbackEl, "Portal name and URL are required.", true);
      return;
    }

    try {
      const parsedUrl = new URL(url);
      if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
        throw new Error("Invalid protocol");
      }
    } catch {
      showModalFeedback(
        feedbackEl,
        "Please enter a valid http:// or https:// URL.",
        true
      );
      return;
    }

    const isEditing = Boolean(editingPortalId);
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = isEditing ? "Saving..." : "Creating...";
    }

    const payload = {
      name,
      url,
      description: description || null,
      degraded_threshold_ms,
      timeout_ms,
      isActive,
    };

    try {
      if (isEditing) {
        await updateAdminPortal(editingPortalId, payload);
      } else {
        await createAdminPortal(payload);
      }

      setModalOpen(false);
      await loadPortals();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        window.location.replace("/");
        return;
      }
      const message =
        error instanceof Error
          ? error.message
          : isEditing
            ? "Unable to update portal."
            : "Unable to create portal.";
      showModalFeedback(feedbackEl, message, true);
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = isEditing ? "Save Changes" : "Create Portal";
      }
    }
  });

  await loadPortals();
}
