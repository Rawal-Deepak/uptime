import { fetchHttpUptime } from "../api/uptime.js";
import {
  DEFAULT_DURATION,
  DEFAULT_POLL_INTERVAL_MS,
  DURATION_OPTIONS,
  animateBoardEntrance,
  buildBoardRowSignature,
  createDropdownController,
  createMaintenanceNoticeElement,
  createStatusBadge,
  createTooltipController,
  createUptimeBarsSection,
  createUptimePoller,
  getDurationWindowMeta,
  patchBoardRows,
  renderBoardLoadingState,
  renderBoardMessageState,
  resolveRealtimeBadgeStatus,
} from "../utils/uptime-board.js";

function createPortalRow(portal, windowMeta, tooltip, onDomainSelect) {
  const bars = Array.isArray(portal?.bars) ? portal.bars : [];
  const row = document.createElement("div");
  row.className = "portal-row px-5 py-5 sm:px-6";

  const header = document.createElement("div");
  header.className = "flex items-center justify-between gap-4";

  const titleGroup = document.createElement("div");
  titleGroup.className = "min-w-0 truncate text-sm sm:text-[15px]";

  const nameSpan = document.createElement("span");
  nameSpan.className = "font-medium text-zinc-100";
  nameSpan.textContent = `${portal.name} `;

  const parenOpen = document.createElement("span");
  parenOpen.className = "text-zinc-400";
  parenOpen.textContent = "(";

  const domainLink = document.createElement("a");
  domainLink.href = portal.url;
  domainLink.target = "_blank";
  domainLink.rel = "noopener noreferrer";
  domainLink.textContent = portal.host;
  domainLink.className =
    "portal-domain-link text-zinc-400 no-underline transition-colors duration-150 hover:text-brand-light active:text-brand-light focus:text-brand-light focus:outline-none";

  domainLink.addEventListener("click", () => {
    onDomainSelect(domainLink);
  });

  const parenClose = document.createElement("span");
  parenClose.className = "text-zinc-400";
  parenClose.textContent = ")";

  titleGroup.append(nameSpan, parenOpen, domainLink, parenClose);
  header.append(
    titleGroup,
    createStatusBadge(resolveRealtimeBadgeStatus(portal.status, bars))
  );

  row.append(header);

  const maintenanceNotice = createMaintenanceNoticeElement(
    portal.activeMaintenance,
    portal.upcomingMaintenances
  );
  if (maintenanceNotice) {
    row.append(maintenanceNotice);
  }

  row.append(
    createUptimeBarsSection(
      portal.name,
      bars,
      windowMeta,
      tooltip,
      portal.uptime
    )
  );
  return row;
}

export async function initHttpPortalsPage(prefersReducedMotion) {
  const board = document.getElementById("http-portals-board");
  const searchInput = document.getElementById("http-search-input");
  const searchClear = document.getElementById("http-search-clear");
  const summaryEl = document.getElementById("http-results-summary");
  if (!board) return;

  let portals = [];
  let searchQuery = "";
  let selectedDuration = DEFAULT_DURATION;
  let windowMeta = getDurationWindowMeta(DEFAULT_DURATION);
  let controller = null;
  const rowCache = new Map();

  const tooltip = createTooltipController(board, prefersReducedMotion);

  const handleDomainSelect = (selectedLink) => {
    const allDomainLinks = board.querySelectorAll(".portal-domain-link");
    for (const link of allDomainLinks) {
      const isSelected = link === selectedLink;
      link.classList.toggle("text-brand-light", isSelected);
      link.classList.toggle("text-zinc-400", !isSelected);
    }
  };

  const buildRowElement = (portal, meta, tip) =>
    createPortalRow(portal, meta, tip, handleDomainSelect);

  function matchesSearch(portal, normalizedQuery) {
    if (!normalizedQuery) return true;
    const name = String(portal?.name ?? "").toLowerCase();
    const host = String(portal?.host ?? "").toLowerCase();
    const url = String(portal?.url ?? "").toLowerCase();
    return (
      name.includes(normalizedQuery) ||
      host.includes(normalizedQuery) ||
      url.includes(normalizedQuery)
    );
  }

  function updateSummary(filteredCount) {
    if (summaryEl) {
      summaryEl.textContent = `Showing ${filteredCount} of ${portals.length} portals`;
    }
  }

  function renderBoard(shouldAnimate) {
    tooltip.hide();
    board.innerHTML = "";
    rowCache.clear();

    const normalizedQuery = searchQuery.trim().toLowerCase();
    const filtered = portals.filter((portal) => matchesSearch(portal, normalizedQuery));

    updateSummary(filtered.length);

    if (filtered.length === 0) {
      const hasSearch = normalizedQuery.length > 0;
      renderBoardMessageState(
        board,
        hasSearch ? "No HTTP portals match your search" : "No active HTTP portals",
        hasSearch
          ? "Try adjusting your search query."
          : "No active portals are currently configured for monitoring.",
        hasSearch ? "Reset Search" : undefined,
        hasSearch ? resetSearch : undefined
      );
      return;
    }

    const rows = [];
    for (const portal of filtered) {
      const row = buildRowElement(portal, windowMeta, tooltip);
      board.appendChild(row);
      rowCache.set(portal.url, {
        signature: buildBoardRowSignature(portal, windowMeta),
        el: row,
      });
      rows.push(row);
    }

    if (shouldAnimate) {
      animateBoardEntrance(board, rows, prefersReducedMotion);
    }
  }

  function resetSearch() {
    searchQuery = "";
    if (searchInput) searchInput.value = "";
    searchClear?.classList.add("hidden");
    renderBoard(false);
  }

  createDropdownController({
    dropdownId: "http-duration-dropdown",
    triggerId: "http-duration-trigger",
    triggerLabelId: "http-duration-trigger-label",
    chevronId: "http-duration-chevron",
    menuId: "http-duration-menu",
    options: DURATION_OPTIONS,
    defaultValue: DEFAULT_DURATION,
    prefersReducedMotion,
    onChange: (nextDuration) => {
      selectedDuration = nextDuration;
      void loadPortals();
    },
  });

  searchInput?.addEventListener("input", () => {
    searchQuery = searchInput.value;
    searchClear?.classList.toggle("hidden", searchQuery.length === 0);
    if (portals.length > 0 || searchQuery.trim().length > 0) {
      renderBoard(false);
    }
  });

  searchClear?.addEventListener("click", () => {
    searchQuery = "";
    if (searchInput) {
      searchInput.value = "";
      searchInput.focus();
    }
    searchClear.classList.add("hidden");
    renderBoard(false);
  });

  async function pollPortals(signal) {
    const durationAtStart = selectedDuration;
    const data = await fetchHttpUptime({ duration: durationAtStart }, signal);
    if (!board.isConnected || selectedDuration !== durationAtStart) return;

    portals = Array.isArray(data?.portals) ? data.portals : [];
    windowMeta = getDurationWindowMeta(durationAtStart, data);

    const normalizedQuery = searchQuery.trim().toLowerCase();
    const filtered = portals.filter((portal) => matchesSearch(portal, normalizedQuery));
    updateSummary(filtered.length);

    if (filtered.length === 0 || rowCache.size === 0) {
      renderBoard(false);
      return;
    }

    patchBoardRows({
      board,
      items: filtered,
      getKey: (item) => item.url,
      createRow: buildRowElement,
      windowMeta,
      rowCache,
      tooltip,
    });
  }

  const poller = createUptimePoller(board, pollPortals, DEFAULT_POLL_INTERVAL_MS);

  async function loadPortals() {
    poller.abortPoll();
    controller?.abort();
    controller = new AbortController();
    rowCache.clear();
    renderBoardLoadingState(board, 3);

    try {
      const data = await fetchHttpUptime({ duration: selectedDuration }, controller.signal);
      if (!board.isConnected) return;

      portals = Array.isArray(data?.portals) ? data.portals : [];
      windowMeta = getDurationWindowMeta(selectedDuration, data);
      renderBoard(true);
      poller.markFetched();
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      if (!board.isConnected) return;

      console.error("Failed to fetch HTTP portals uptime:", error);
      if (summaryEl) summaryEl.textContent = "Unable to load portals";
      const message =
        error instanceof Error ? error.message : "Unable to load portal uptime data.";
      renderBoardMessageState(board, "Failed to load HTTP portals", message, "Retry", () => {
        void loadPortals();
      });
    }
  }

  await loadPortals();
}
