import { animate } from "motion";
import { fetchApiUptime } from "../api/uptime.js";
import {
  STATUS_META,
  WINDOW_DAYS_COUNT,
  animateBoardEntrance,
  bindBreakpointSync,
  createStatusBadge,
  createTooltipController,
  createUptimeBarsSection,
  getWindowKey,
  renderBoardLoadingState,
  renderBoardMessageState,
  resolveWindowSection,
} from "../utils/uptime-board.js";

const PAGE_LIMIT = 10;
const SEARCH_DEBOUNCE_MS = 250;

const METHOD_TEXT_CLASSES = {
  GET: "text-brand-light",
  POST: "text-amber-300",
  PUT: "text-blue-400",
  PATCH: "text-purple-400",
  DELETE: "text-rose-400",
  HEAD: "text-cyan-400",
  OPTIONS: "text-zinc-400",
};

function createApiRow(apiItem, windowKey, tooltip) {
  const section = resolveWindowSection(apiItem, windowKey);
  const visibleDays = section.days;
  const labelDaysCount = visibleDays.length || WINDOW_DAYS_COUNT[windowKey];
  const row = document.createElement("div");
  row.className = "portal-row px-5 py-5 sm:px-6";

  // Header: Title + Endpoint Box (with colored Method inside) + Status
  const header = document.createElement("div");
  header.className = "flex flex-wrap items-center justify-between gap-3";

  const leftGroup = document.createElement("div");
  leftGroup.className = "flex min-w-0 flex-wrap items-center gap-2.5";

  const titleSpan = document.createElement("span");
  titleSpan.className = "text-sm font-medium text-zinc-100 sm:text-[15px]";
  titleSpan.textContent = apiItem.name;

  const endpointBox = document.createElement("div");
  endpointBox.className =
    "inline-flex max-w-full items-center gap-2 rounded border border-zinc-800 bg-black px-2 py-0.5 font-mono text-xs";

  const endpointCode = document.createElement("code");
  endpointCode.className = "truncate text-zinc-400";
  endpointCode.textContent = apiItem.endpoint;

  const boxDivider = document.createElement("span");
  boxDivider.className = "h-3 w-px shrink-0 bg-zinc-800";
  boxDivider.setAttribute("aria-hidden", "true");

  const methodLabel = document.createElement("span");
  const methodColor = METHOD_TEXT_CLASSES[apiItem.method] ?? "text-zinc-400";
  methodLabel.className = `shrink-0 text-[11px] font-semibold tracking-wide uppercase ${methodColor}`;
  methodLabel.textContent = apiItem.method;

  endpointBox.append(endpointCode, boxDivider, methodLabel);
  leftGroup.append(titleSpan, endpointBox);
  header.append(leftGroup, createStatusBadge(apiItem.status));

  row.append(
    header,
    createUptimeBarsSection(
      apiItem.name,
      visibleDays,
      labelDaysCount,
      tooltip,
      section.uptime
    )
  );
  return row;
}

function createStatusDropdownController(prefersReducedMotion, onStatusChange) {
  const dropdown = document.getElementById("api-status-dropdown");
  const trigger = document.getElementById("api-status-trigger");
  const triggerDot = document.getElementById("api-status-trigger-dot");
  const triggerLabel = document.getElementById("api-status-trigger-label");
  const chevron = document.getElementById("api-status-chevron");
  const menu = document.getElementById("api-status-menu");

  const options = [
    {
      value: "ALL",
      label: "All Statuses",
      dotClass: "bg-zinc-400",
    },
    ...Object.entries(STATUS_META).map(([key, meta]) => ({
      value: key,
      label: meta.label,
      dotClass: meta.dotClass,
    })),
  ];

  let selectedValue = "ALL";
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
        "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition hover:bg-zinc-900/80 hover:text-white sm:text-sm";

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

export async function initApiServicesPage(prefersReducedMotion) {
  const board = document.getElementById("api-services-board");
  const searchInput = document.getElementById("api-search-input");
  const searchClear = document.getElementById("api-search-clear");
  const summaryEl = document.getElementById("api-results-summary");
  const scrollSentinel = document.getElementById("api-scroll-sentinel");
  const scrollLoader = document.getElementById("api-scroll-loader");
  if (!board) return;

  let services = [];
  let totalCount = 0;
  let nextCursor = null;
  let hasMore = false;
  let isLoadingMore = false;

  let activeWindowKey = getWindowKey();
  let searchQuery = "";
  let selectedStatus = "ALL";
  let controller = null;
  let searchTimer = null;

  const tooltip = createTooltipController(board, prefersReducedMotion);

  function updateSummaryAndPagination(filteredCount) {
    if (summaryEl) {
      if (selectedStatus !== "ALL" && hasMore) {
        summaryEl.textContent = `Showing ${filteredCount} matching of ${services.length} loaded (${totalCount} total)`;
      } else {
        summaryEl.textContent = `Showing ${filteredCount} of ${totalCount} endpoints`;
      }
    }

    if (scrollSentinel) {
      scrollSentinel.classList.toggle("hidden", !hasMore || !nextCursor);
    }
  }

  function renderBoard(shouldAnimate) {
    tooltip.hide();
    board.innerHTML = "";

    const filtered = services.filter(
      (api) => selectedStatus === "ALL" || api.status === selectedStatus
    );

    updateSummaryAndPagination(filtered.length);

    if (filtered.length === 0) {
      const hasActiveFilters = searchQuery.trim().length > 0 || selectedStatus !== "ALL";
      renderBoardMessageState(
        board,
        hasActiveFilters ? "No API services match your filter" : "No active API services",
        hasActiveFilters
          ? "Try adjusting your search query or status filter."
          : "No active API endpoints are currently configured for monitoring.",
        hasActiveFilters ? "Reset Filters" : undefined,
        hasActiveFilters ? resetFilters : undefined
      );
      return;
    }

    const rows = [];
    for (const apiItem of filtered) {
      const row = createApiRow(apiItem, activeWindowKey, tooltip);
      board.appendChild(row);
      rows.push(row);
    }

    if (shouldAnimate) {
      animateBoardEntrance(board, rows, prefersReducedMotion);
    }
  }

  async function loadServices({ append = false } = {}) {
    if (append) {
      if (isLoadingMore || !hasMore || !nextCursor) return;
      isLoadingMore = true;
      scrollLoader?.classList.remove("hidden");
    } else {
      controller?.abort();
      controller = new AbortController();
      isLoadingMore = false;
      renderBoardLoadingState(board, 3);
      scrollSentinel?.classList.add("hidden");
      scrollLoader?.classList.add("hidden");
    }

    try {
      const data = await fetchApiUptime(
        {
          limit: PAGE_LIMIT,
          cursor: append ? nextCursor : undefined,
          search: searchQuery.trim() || undefined,
        },
        controller?.signal
      );
      if (!board.isConnected) return;

      const incoming = Array.isArray(data?.services) ? data.services : [];
      services = append ? [...services, ...incoming] : incoming;
      nextCursor = data?.nextCursor ?? null;
      hasMore = Boolean(data?.hasMore && nextCursor);
      totalCount = typeof data?.total === "number" ? data.total : services.length;

      activeWindowKey = getWindowKey();
      renderBoard(!append);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      if (!board.isConnected) return;

      console.error("Failed to fetch API services uptime:", error);
      const message =
        error instanceof Error ? error.message : "Unable to load API service uptime data.";

      if (!append) {
        if (summaryEl) summaryEl.textContent = "Unable to load endpoints";
        renderBoardMessageState(board, "Failed to load API services", message, "Retry", () => {
          void loadServices({ append: false });
        });
      }
    } finally {
      if (append) {
        isLoadingMore = false;
        scrollLoader?.classList.add("hidden");
      }
    }
  }

  const dropdown = createStatusDropdownController(
    prefersReducedMotion,
    (nextStatus) => {
      selectedStatus = nextStatus;
      renderBoard(false);
    }
  );

  function resetFilters() {
    const hadSearch = searchQuery.trim().length > 0;
    searchQuery = "";
    selectedStatus = "ALL";
    if (searchInput) searchInput.value = "";
    dropdown.setValue("ALL");
    searchClear?.classList.add("hidden");

    if (hadSearch) {
      void loadServices({ append: false });
    } else {
      renderBoard(false);
    }
  }

  searchInput?.addEventListener("input", () => {
    searchQuery = searchInput.value;
    searchClear?.classList.toggle("hidden", searchQuery.length === 0);

    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (board.isConnected) {
        void loadServices({ append: false });
      }
    }, SEARCH_DEBOUNCE_MS);
  });

  searchClear?.addEventListener("click", () => {
    if (searchTimer) clearTimeout(searchTimer);
    searchQuery = "";
    if (searchInput) {
      searchInput.value = "";
      searchInput.focus();
    }
    searchClear.classList.add("hidden");
    void loadServices({ append: false });
  });

  const scrollObserver =
    scrollSentinel && "IntersectionObserver" in window
      ? new IntersectionObserver(
          (entries) => {
            if (!board.isConnected) {
              scrollObserver.disconnect();
              return;
            }
            if (entries.some((entry) => entry.isIntersecting)) {
              if (hasMore && nextCursor && !isLoadingMore) {
                void loadServices({ append: true });
              }
            }
          },
          { rootMargin: "240px 0px" }
        )
      : null;

  if (scrollObserver && scrollSentinel) {
    scrollObserver.observe(scrollSentinel);
  }

  bindBreakpointSync(board, () => {
    activeWindowKey = getWindowKey();
    if (services.length > 0) {
      renderBoard(true);
    }
  });

  await loadServices({ append: false });
}
