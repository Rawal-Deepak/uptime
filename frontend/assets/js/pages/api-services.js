import { fetchApiUptime } from "../api/uptime.js";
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

function createApiRow(apiItem, windowMeta, tooltip) {
  const bars = Array.isArray(apiItem?.bars) ? apiItem.bars : [];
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
  header.append(
    leftGroup,
    createStatusBadge(resolveRealtimeBadgeStatus(apiItem.status, bars))
  );

  row.append(header);

  const maintenanceNotice = createMaintenanceNoticeElement(
    apiItem.activeMaintenance,
    apiItem.upcomingMaintenances
  );
  if (maintenanceNotice) {
    row.append(maintenanceNotice);
  }

  row.append(
    createUptimeBarsSection(
      apiItem.name,
      bars,
      windowMeta,
      tooltip,
      apiItem.uptime
    )
  );
  return row;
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

  let searchQuery = "";
  let selectedDuration = DEFAULT_DURATION;
  let windowMeta = getDurationWindowMeta(DEFAULT_DURATION);
  let controller = null;
  let searchTimer = null;
  const rowCache = new Map();

  const tooltip = createTooltipController(board, prefersReducedMotion);

  function updateSummaryAndPagination(visibleCount) {
    if (summaryEl) {
      summaryEl.textContent = `Showing ${visibleCount} of ${totalCount} endpoints`;
    }

    if (scrollSentinel) {
      scrollSentinel.classList.toggle("hidden", !hasMore || !nextCursor);
    }
  }

  function renderBoard(shouldAnimate) {
    tooltip.hide();
    board.innerHTML = "";
    rowCache.clear();

    updateSummaryAndPagination(services.length);

    if (services.length === 0) {
      const hasActiveSearch = searchQuery.trim().length > 0;
      renderBoardMessageState(
        board,
        hasActiveSearch ? "No API services match your search" : "No active API services",
        hasActiveSearch
          ? "Try adjusting your search query."
          : "No active API endpoints are currently configured for monitoring.",
        hasActiveSearch ? "Reset Search" : undefined,
        hasActiveSearch ? resetSearch : undefined
      );
      return;
    }

    const rows = [];
    for (const apiItem of services) {
      const row = createApiRow(apiItem, windowMeta, tooltip);
      board.appendChild(row);
      rowCache.set(apiItem.endpoint, {
        signature: buildBoardRowSignature(apiItem, windowMeta),
        el: row,
      });
      rows.push(row);
    }

    if (shouldAnimate) {
      animateBoardEntrance(board, rows, prefersReducedMotion);
    }
  }

  async function pollServices(signal) {
    if (isLoadingMore) return;
    const targetCount = Math.max(PAGE_LIMIT, services.length);
    const search = searchQuery.trim() || undefined;
    const durationAtStart = selectedDuration;
    const searchAtStart = searchQuery;

    const collected = [];
    let cursor = undefined;
    let lastData = null;

    while (collected.length < targetCount) {
      const batchLimit = Math.min(50, targetCount - collected.length);
      const data = await fetchApiUptime(
        {
          limit: batchLimit,
          cursor,
          search,
          duration: durationAtStart,
        },
        signal
      );
      if (!board.isConnected) return;
      if (selectedDuration !== durationAtStart || searchQuery !== searchAtStart) return;

      lastData = data;
      const incoming = Array.isArray(data?.services) ? data.services : [];
      collected.push(...incoming);
      cursor = data?.nextCursor ?? null;
      if (!data?.hasMore || !cursor) break;
    }

    if (!lastData) return;
    services = collected;
    nextCursor = lastData?.nextCursor ?? null;
    hasMore = Boolean(lastData?.hasMore && nextCursor);
    totalCount = typeof lastData?.total === "number" ? lastData.total : services.length;
    windowMeta = getDurationWindowMeta(durationAtStart, lastData);

    updateSummaryAndPagination(services.length);

    if (services.length === 0 || rowCache.size === 0) {
      renderBoard(false);
      return;
    }

    patchBoardRows({
      board,
      items: services,
      getKey: (item) => item.endpoint,
      createRow: createApiRow,
      windowMeta,
      rowCache,
      tooltip,
    });
  }

  const poller = createUptimePoller(board, pollServices, DEFAULT_POLL_INTERVAL_MS);

  async function loadServices({ append = false } = {}) {
    if (append) {
      if (isLoadingMore || !hasMore || !nextCursor) return;
      isLoadingMore = true;
      scrollLoader?.classList.remove("hidden");
    } else {
      poller.abortPoll();
      controller?.abort();
      controller = new AbortController();
      isLoadingMore = false;
      rowCache.clear();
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
          duration: selectedDuration,
        },
        controller?.signal
      );
      if (!board.isConnected) return;

      const incoming = Array.isArray(data?.services) ? data.services : [];
      services = append ? [...services, ...incoming] : incoming;
      nextCursor = data?.nextCursor ?? null;
      hasMore = Boolean(data?.hasMore && nextCursor);
      totalCount = typeof data?.total === "number" ? data.total : services.length;
      windowMeta = getDurationWindowMeta(selectedDuration, data);

      if (append) {
        updateSummaryAndPagination(services.length);
        const rows = [];
        for (const apiItem of incoming) {
          const row = createApiRow(apiItem, windowMeta, tooltip);
          board.appendChild(row);
          rowCache.set(apiItem.endpoint, {
            signature: buildBoardRowSignature(apiItem, windowMeta),
            el: row,
          });
          rows.push(row);
        }
        animateBoardEntrance(board, rows, prefersReducedMotion);
      } else {
        renderBoard(true);
      }
      poller.markFetched();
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

  createDropdownController({
    dropdownId: "api-duration-dropdown",
    triggerId: "api-duration-trigger",
    triggerLabelId: "api-duration-trigger-label",
    chevronId: "api-duration-chevron",
    menuId: "api-duration-menu",
    options: DURATION_OPTIONS,
    defaultValue: DEFAULT_DURATION,
    prefersReducedMotion,
    onChange: (nextDuration) => {
      selectedDuration = nextDuration;
      void loadServices({ append: false });
    },
  });

  function resetSearch() {
    const hadSearch = searchQuery.trim().length > 0;
    searchQuery = "";
    if (searchInput) searchInput.value = "";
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

  await loadServices({ append: false });
}
