import { fetchHttpUptime } from "../api/uptime.js";
import {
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

function createPortalRow(portal, windowKey, tooltip, onDomainSelect) {
  const section = resolveWindowSection(portal, windowKey);
  const visibleDays = section.days;
  const labelDaysCount = visibleDays.length || WINDOW_DAYS_COUNT[windowKey];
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
  header.append(titleGroup, createStatusBadge(portal.status));

  row.append(
    header,
    createUptimeBarsSection(
      portal.name,
      visibleDays,
      labelDaysCount,
      tooltip,
      section.uptime
    )
  );
  return row;
}

function renderPortalsBoard(board, portals, windowKey, prefersReducedMotion) {
  const tooltip = createTooltipController(board, prefersReducedMotion);
  tooltip.hide();

  if (portals.length === 0) {
    renderBoardMessageState(
      board,
      "No active HTTP portals",
      "No active portals are currently configured for monitoring."
    );
    return;
  }

  board.innerHTML = "";

  const handleDomainSelect = (selectedLink) => {
    const allDomainLinks = board.querySelectorAll(".portal-domain-link");
    for (const link of allDomainLinks) {
      const isSelected = link === selectedLink;
      link.classList.toggle("text-brand-light", isSelected);
      link.classList.toggle("text-zinc-400", !isSelected);
    }
  };

  const rows = [];
  for (const portal of portals) {
    const row = createPortalRow(portal, windowKey, tooltip, handleDomainSelect);
    board.appendChild(row);
    rows.push(row);
  }

  animateBoardEntrance(board, rows, prefersReducedMotion);
}

export async function initHttpPortalsPage(prefersReducedMotion) {
  const board = document.getElementById("http-portals-board");
  if (!board) return;

  let portals = [];
  let activeWindowKey = getWindowKey();
  let controller = null;

  async function loadPortals() {
    controller?.abort();
    controller = new AbortController();

    renderBoardLoadingState(board, 3);

    try {
      const data = await fetchHttpUptime(controller.signal);
      if (!board.isConnected) return;

      portals = Array.isArray(data?.portals) ? data.portals : [];
      activeWindowKey = getWindowKey();
      renderPortalsBoard(board, portals, activeWindowKey, prefersReducedMotion);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      if (!board.isConnected) return;

      console.error("Failed to fetch HTTP portals uptime:", error);
      const message =
        error instanceof Error ? error.message : "Unable to load portal uptime data.";
      renderBoardMessageState(board, "Failed to load HTTP portals", message, "Retry", () => {
        void loadPortals();
      });
    }
  }

  bindBreakpointSync(board, () => {
    activeWindowKey = getWindowKey();
    if (portals.length > 0) {
      renderPortalsBoard(board, portals, activeWindowKey, prefersReducedMotion);
    }
  });

  await loadPortals();
}
