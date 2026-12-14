import { animate, stagger } from "motion";

export const DEFAULT_DURATION = "1d";

export const DURATION_OPTIONS = [
  {
    value: "1h",
    label: "1 hr",
    rangeLabel: "1 hour ago",
    endLabel: "Now",
    granularity: "time",
  },
  {
    value: "6h",
    label: "6 hr",
    rangeLabel: "6 hours ago",
    endLabel: "Now",
    granularity: "time",
  },
  {
    value: "12h",
    label: "12 hr",
    rangeLabel: "12 hours ago",
    endLabel: "Now",
    granularity: "time",
  },
  {
    value: "1d",
    label: "1 day",
    rangeLabel: "24 hours ago",
    endLabel: "Now",
    granularity: "time",
  },
  {
    value: "3d",
    label: "3 day",
    rangeLabel: "3 days ago",
    endLabel: "Now",
    granularity: "time",
  },
  {
    value: "7d",
    label: "7 day",
    rangeLabel: "7 days ago",
    endLabel: "Today",
    granularity: "time",
  },
  {
    value: "1m",
    label: "1 month",
    rangeLabel: "30 days ago",
    endLabel: "Now",
    granularity: "time",
  },
  {
    value: "3m",
    label: "3 month",
    rangeLabel: "90 days ago",
    endLabel: "Now",
    granularity: "time",
  },
  {
    value: "6m",
    label: "6 month",
    rangeLabel: "180 days ago",
    endLabel: "Now",
    granularity: "time",
  },
];

export function getDurationWindowMeta(durationKey, apiResponse) {
  const key = apiResponse?.duration || durationKey || DEFAULT_DURATION;
  const opt =
    DURATION_OPTIONS.find((item) => item.value === key) ??
    DURATION_OPTIONS.find((item) => item.value === DEFAULT_DURATION);

  return {
    duration: key,
    barLayout:
      apiResponse?.barLayout || (key === "1h" ? "horizontal" : "vertical"),
    rangeLabel: apiResponse?.rangeLabel || opt?.rangeLabel || "24 hours ago",
    endLabel: apiResponse?.endLabel || opt?.endLabel || "Now",
    granularity: opt?.granularity ?? "time",
  };
}

export const STATUS_META = {
  OPERATIONAL: {
    label: "Operational",
    description: "All checks passed normally.",
    barClass: "bg-brand hover:bg-brand-light",
    textClass: "text-brand-light",
    dotClass: "bg-brand-light",
  },
  DOWN: {
    label: "Down",
    description: "Target failed or was unreachable.",
    barClass: "bg-rose-500 hover:bg-rose-400",
    textClass: "text-rose-400",
    dotClass: "bg-rose-500",
  },
  MAINTENANCE: {
    label: "Maintenance",
    description: "Service is undergoing scheduled maintenance.",
    barClass: "bg-[#2563EB] hover:bg-[#3B82F6]",
    textClass: "text-[#60A5FA]",
    dotClass: "bg-[#2563EB]",
  },
  UNKNOWN: {
    label: "Unknown",
    description: "Monitoring data is missing or unavailable.",
    barClass: "bg-[#94A3B8] hover:bg-[#CBD5E1]",
    textClass: "text-[#CBD5E1]",
    dotClass: "bg-[#94A3B8]",
  },
};

/** Maps backend statuses into the 4 UI display statuses (OPERATIONAL, DOWN, MAINTENANCE, UNKNOWN). */
export function normalizeDisplayStatus(statusKey) {
  if (statusKey === "OPERATIONAL") {
    return "OPERATIONAL";
  }
  if (statusKey === "DOWN") {
    return "DOWN";
  }
  if (statusKey === "MAINTENANCE") {
    return "MAINTENANCE";
  }
  return "UNKNOWN";
}

/**
 * Resolves a bar's display status from its counts:
 * - MAINTENANCE stays MAINTENANCE
 * - total > 0 with success === 0 and failed === total -> DOWN
 * - total > 0 with success > 0 (even when failed > 0) -> OPERATIONAL
 * - total === 0 -> fallback to normalized status (UNKNOWN)
 */
export function resolveBarDisplayStatus(bar) {
  if (bar?.status === "MAINTENANCE") return "MAINTENANCE";
  const total = typeof bar?.total === "number" ? bar.total : 0;
  const success = Math.max(0, Number(bar?.success) || 0);
  const failed = Math.max(0, Number(bar?.failed) || 0);
  if (total > 0) {
    if (success === 0 && failed === total) {
      return "DOWN";
    }
    if (success > 0) {
      return "OPERATIONAL";
    }
    return "DOWN";
  }
  return normalizeDisplayStatus(bar?.status);
}

/** Resolves the top realtime status badge, falling back to the latest non-empty bar if needed. */
export function resolveRealtimeBadgeStatus(statusKey, bars) {
  const normalized = normalizeDisplayStatus(statusKey);
  if (normalized !== "UNKNOWN") return normalized;

  if (Array.isArray(bars)) {
    for (let i = bars.length - 1; i >= 0; i -= 1) {
      const bar = bars[i];
      if ((typeof bar?.total === "number" ? bar.total : 0) > 0) {
        return resolveBarDisplayStatus(bar);
      }
    }
  }

  return "UNKNOWN";
}

export function computeUptimePercentage(bars) {
  const knownBars = bars.filter((bar) => typeof bar.uptime === "number");
  if (knownBars.length === 0) return "0.00";
  const total = knownBars.reduce((sum, bar) => sum + bar.uptime, 0);
  return (total / knownBars.length).toFixed(2);
}

export function createStatusBadge(statusKey) {
  const statusMeta =
    STATUS_META[normalizeDisplayStatus(statusKey)] ?? STATUS_META.UNKNOWN;
  const statusWrap = document.createElement("div");
  statusWrap.className = `inline-flex shrink-0 items-center gap-1.5 text-xs font-medium leading-none sm:text-sm sm:leading-none ${statusMeta.textClass}`;

  const dotContainer = document.createElement("span");
  dotContainer.className =
    "relative flex size-2 shrink-0 items-center justify-center";

  const pingRing = document.createElement("span");
  pingRing.className = `absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${statusMeta.dotClass}`;
  pingRing.setAttribute("aria-hidden", "true");

  const statusDot = document.createElement("span");
  statusDot.className = `relative inline-flex size-1.5 rounded-full ${statusMeta.dotClass}`;

  dotContainer.append(pingRing, statusDot);

  const statusText = document.createElement("span");
  statusText.className = "leading-none";
  statusText.textContent = statusMeta.label;

  statusWrap.append(dotContainer, statusText);
  return statusWrap;
}

export function resolveDayLabel(day) {
  if (day.dateLabel) return day.dateLabel;
  if (!day.date) return "";

  const parsed = new Date(`${day.date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return String(day.date);

  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

const IST_TIME_ZONE = "Asia/Kolkata";

function formatIstDatePart(date) {
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: IST_TIME_ZONE,
  });
}

function formatIstDateWithYear(date) {
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: IST_TIME_ZONE,
  });
}

function formatIstTimePart(date) {
  return date.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: IST_TIME_ZONE,
  });
}

function formatIstDateTimeWithYear(date) {
  return `${formatIstDateWithYear(date)}, ${formatIstTimePart(date)}`;
}

export function formatIstWindowRange(startAt, endAt) {
  const startDate = new Date(startAt);
  const endDate = new Date(endAt);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return "";
  }
  const startDay = formatIstDateWithYear(startDate);
  const endDay = formatIstDateWithYear(endDate);
  if (startDay === endDay) {
    return `${startDay}, ${formatIstTimePart(startDate)} – ${formatIstTimePart(endDate)} IST`;
  }
  return `${formatIstDateTimeWithYear(startDate)} – ${formatIstDateTimeWithYear(endDate)} IST`;
}

export function createMaintenanceNoticeElement(
  activeMaintenance,
  upcomingMaintenances,
) {
  const hasActive = Boolean(activeMaintenance);
  const upcomingList = Array.isArray(upcomingMaintenances)
    ? upcomingMaintenances
    : [];
  if (!hasActive && upcomingList.length === 0) return null;

  const wrap = document.createElement("div");
  wrap.className = "mt-2.5 flex flex-col gap-1.5";

  if (hasActive) {
    const banner = document.createElement("div");
    banner.className =
      "flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-[#2563EB]/40 bg-[#2563EB]/10 px-3 py-1.5 text-xs text-[#93C5FD]";

    const dot = document.createElement("span");
    dot.className = "size-1.5 shrink-0 animate-pulse rounded-full bg-[#60A5FA]";

    const label = document.createElement("span");
    label.className = "font-semibold text-[#BFDBFE]";
    label.textContent = "Ongoing Maintenance:";

    const range = document.createElement("span");
    range.className = "font-mono text-[11px]";
    range.textContent = formatIstWindowRange(
      activeMaintenance.startAt,
      activeMaintenance.endAt,
    );

    banner.append(dot, label, range);

    if (activeMaintenance.title) {
      const sep = document.createElement("span");
      sep.className = "text-[#60A5FA]/60";
      sep.textContent = "•";
      const reason = document.createElement("span");
      reason.className = "text-zinc-200";
      reason.textContent = activeMaintenance.title;
      banner.append(sep, reason);
    }

    wrap.appendChild(banner);
  }

  if (upcomingList.length > 0) {
    const next = upcomingList[0];
    const banner = document.createElement("div");
    banner.className =
      "flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-1.5 text-xs text-zinc-300";

    const icon = document.createElement("span");
    icon.className = "size-1.5 shrink-0 rounded-full bg-[#60A5FA]";

    const label = document.createElement("span");
    label.className = "font-medium text-[#93C5FD]";
    label.textContent = "Scheduled Maintenance:";

    const range = document.createElement("span");
    range.className = "font-mono text-[11px] text-zinc-200";
    range.textContent = formatIstWindowRange(next.startAt, next.endAt);

    banner.append(icon, label, range);

    if (next.title) {
      const sep = document.createElement("span");
      sep.className = "text-zinc-600";
      sep.textContent = "•";
      const reason = document.createElement("span");
      reason.className = "text-zinc-300";
      reason.textContent = next.title;
      banner.append(sep, reason);
    }

    if (upcomingList.length > 1) {
      const more = document.createElement("span");
      more.className = "text-[11px] text-zinc-400";
      more.textContent = `(+${upcomingList.length - 1} more)`;
      banner.appendChild(more);
    }

    wrap.appendChild(banner);
  }

  return wrap;
}

export function resolveBarRangeLabel(bar, windowMeta) {
  if (bar.startAt && bar.endAt) {
    const startDate = new Date(bar.startAt);
    const endDate = new Date(bar.endAt);
    if (
      !Number.isNaN(startDate.getTime()) &&
      !Number.isNaN(endDate.getTime())
    ) {
      if (windowMeta?.granularity === "day") {
        const inclusiveEnd = new Date(
          Math.max(startDate.getTime(), endDate.getTime() - 1),
        );
        const startStr = formatIstDateWithYear(startDate);
        const endStr = formatIstDateWithYear(inclusiveEnd);
        if (startStr === endStr) return startStr;
        return `${formatIstDatePart(startDate)} – ${endStr}`;
      }

      const startDay = formatIstDatePart(startDate);
      const endDay = formatIstDatePart(endDate);
      const startTime = formatIstTimePart(startDate);
      const endTime = formatIstTimePart(endDate);
      if (startDay === endDay) {
        return `${startDay}, ${startTime} – ${endTime} IST`;
      }
      return `${startDay} ${startTime} – ${endDay} ${endTime} IST`;
    }
  }

  return resolveDayLabel(bar);
}

export function createTooltipController(container, prefersReducedMotion) {
  let activeBar = null;
  let el = document.getElementById("uptime-bar-tooltip");
  if (!el) {
    el = document.createElement("div");
    el.id = "uptime-bar-tooltip";
    el.className =
      "pointer-events-none fixed z-50 hidden rounded-lg border border-zinc-700 bg-black/95 px-3 py-2 text-xs shadow-xl backdrop-blur";
    document.body.appendChild(el);
  }

  function show(targetBar, itemName, bar, barMeta, windowMeta) {
    if (!container.isConnected) return;

    if (!prefersReducedMotion) {
      if (activeBar && activeBar !== targetBar) {
        animate(activeBar, { scaleY: 1 }, { duration: 0.12 });
      }
      activeBar = targetBar;
      animate(
        targetBar,
        { scaleY: 1.18 },
        { duration: 0.14, ease: [0.16, 1, 0.3, 1] },
      );
    }

    const rect = targetBar.getBoundingClientRect();
    const rangeLabel = resolveBarRangeLabel(bar, windowMeta);
    const total = typeof bar.total === "number" ? bar.total : 0;
    const success = Math.max(0, typeof bar.success === "number" ? bar.success : 0);
    const failed = Math.max(0, typeof bar.failed === "number" ? bar.failed : 0);
    const resolvedStatus = resolveBarDisplayStatus(bar);
    const effectiveMeta = STATUS_META[resolvedStatus] ?? barMeta ?? STATUS_META.UNKNOWN;

    el.innerHTML = "";
    const dateLine = document.createElement("p");
    dateLine.className = "font-medium text-zinc-100";
    dateLine.textContent = `${itemName} • ${rangeLabel}`;

    const detailLine = document.createElement("p");
    detailLine.className = `mt-1 font-medium ${effectiveMeta.textClass}`;
    const latencyText =
      typeof bar.avgMs === "number" && bar.avgMs > 0
        ? ` • ${bar.avgMs} ms avg`
        : "";
    const computedPct =
      typeof bar.uptime === "number"
        ? bar.uptime
        : total > 0
          ? (success / total) * 100
          : null;
    const uptimeSummary =
      typeof computedPct === "number"
        ? `${computedPct.toFixed(2)}%${latencyText}`
        : "No data";
    detailLine.textContent =
      resolvedStatus === "MAINTENANCE"
        ? bar.maintenanceTitle
          ? `Maintenance • ${bar.maintenanceTitle}`
          : "Maintenance"
        : `${effectiveMeta.label} (${uptimeSummary})`;

    el.append(dateLine, detailLine);

    if (total > 0 && resolvedStatus !== "MAINTENANCE") {
      const countsLine = document.createElement("p");
      countsLine.className = "mt-0.5 text-[11px] text-zinc-300";
      countsLine.textContent = `Success: ${success} • Failed: ${failed} • Total: ${total}`;
      el.appendChild(countsLine);
    }

    const descLine = document.createElement("p");
    descLine.className = "mt-0.5 text-[11px] text-zinc-400";
    descLine.textContent = effectiveMeta.description;
    el.appendChild(descLine);
    el.classList.remove("hidden");

    const tipRect = el.getBoundingClientRect();
    const left = Math.min(
      window.innerWidth - tipRect.width - 12,
      Math.max(12, rect.left + rect.width / 2 - tipRect.width / 2),
    );
    const top = Math.max(12, rect.top - tipRect.height - 10);

    el.style.left = `${left}px`;
    el.style.top = `${top}px`;

    if (!prefersReducedMotion) {
      animate(el, { opacity: [0, 1], y: [4, 0] }, { duration: 0.14 });
    }
  }

  function hide() {
    el.classList.add("hidden");
    if (!prefersReducedMotion && activeBar) {
      animate(activeBar, { scaleY: 1 }, { duration: 0.14 });
      activeBar = null;
    }
  }

  return { show, hide };
}

function applyBarFill(barEl, bar, barMeta, isHorizontal) {
  if (bar.status === "MAINTENANCE") {
    barEl.classList.add("bg-[#2563EB]", "hover:bg-[#3B82F6]");
    return;
  }

  const total = typeof bar.total === "number" ? bar.total : 0;
  if (total <= 0) {
    const fallbackClasses =
      bar.status === "OPERATIONAL"
        ? ["bg-brand", "hover:bg-brand-light"]
        : bar.status === "DOWN"
          ? ["bg-rose-500", "hover:bg-rose-400"]
          : ["bg-[#94A3B8]", "hover:bg-[#CBD5E1]"];
    barEl.classList.add(...fallbackClasses);
    return;
  }

  const success = Math.max(0, Number(bar.success) || 0);
  const failed = Math.max(0, Number(bar.failed) || 0);
  const denom = Math.max(total, success + failed);
  const failedPct = (failed / denom) * 100;

  if (failed > 0 && success > 0) {
    if (isHorizontal) {
      const redPct = Math.min(96, Math.max(failedPct, 4));
      const greenPct = (100 - redPct).toFixed(2);
      barEl.style.backgroundImage = `linear-gradient(to right, #17b978 0%, #17b978 ${greenPct}%, #f43f5e ${greenPct}%, #f43f5e 100%)`;
    } else {
      const redPct = Math.min(93.75, Math.max(failedPct, 6.25)).toFixed(2);
      barEl.style.backgroundImage = `linear-gradient(to bottom, #f43f5e 0%, #f43f5e ${redPct}%, #17b978 ${redPct}%, #17b978 100%)`;
    }
  } else if (failed > 0) {
    barEl.classList.add("bg-rose-500", "hover:bg-rose-400");
  } else if (success > 0) {
    barEl.classList.add("bg-brand", "hover:bg-brand-light");
  } else {
    barEl.classList.add("bg-[#94A3B8]", "hover:bg-[#CBD5E1]");
  }
}

export function createUptimeBarsSection(
  itemName,
  bars,
  windowMeta,
  tooltip,
  explicitUptime,
) {
  const fragment = document.createDocumentFragment();
  const safeBars = Array.isArray(bars) ? bars : [];
  const orderedBars = [...safeBars].reverse();
  const isHorizontal = windowMeta?.barLayout === "horizontal";
  const rangeLabel = windowMeta?.rangeLabel || "24 hours ago";
  const endLabel = windowMeta?.endLabel || "Now";

  const barsRow = document.createElement("div");
  barsRow.className = isHorizontal
    ? "mt-3.5 flex w-full items-center gap-1.5"
    : "mt-3.5 flex w-full items-center justify-between";
  barsRow.setAttribute("role", "list");
  barsRow.setAttribute("aria-label", `${itemName} uptime history`);

  for (const barData of orderedBars) {
    const barMeta =
      STATUS_META[resolveBarDisplayStatus(barData)] ??
      STATUS_META.UNKNOWN;
    const bar = document.createElement("button");
    bar.type = "button";
    bar.setAttribute("role", "listitem");

    const rangeText = resolveBarRangeLabel(barData, windowMeta);
    const uptimeAria =
      typeof barData.uptime === "number"
        ? `${barData.uptime.toFixed(2)}% uptime`
        : "no data";
    bar.setAttribute(
      "aria-label",
      `${rangeText}: ${barMeta.label}, ${uptimeAria}`,
    );
    bar.className = isHorizontal
      ? "uptime-bar h-5 min-w-0 flex-1 origin-bottom rounded-[3px] transition-opacity duration-150 hover:opacity-90 focus:outline-none focus:ring-1 focus:ring-brand-light"
      : "uptime-bar h-8 w-[6px] shrink-0 origin-bottom rounded-[2px] transition-colors duration-150 hover:opacity-90 focus:outline-none focus:ring-1 focus:ring-brand-light lg:w-[5px] xl:w-[7px]";

    applyBarFill(bar, barData, barMeta, isHorizontal);

    const showTip = () =>
      tooltip.show(bar, itemName, barData, barMeta, windowMeta);
    const hideTip = () => tooltip.hide();

    bar.addEventListener("mouseenter", showTip);
    bar.addEventListener("focus", showTip);
    bar.addEventListener("mouseleave", hideTip);
    bar.addEventListener("blur", hideTip);

    barsRow.appendChild(bar);
  }

  const footer = document.createElement("div");
  footer.className = "mt-3 flex items-center gap-3 text-xs text-zinc-400";

  const leftLabel = document.createElement("span");
  leftLabel.className = "shrink-0";
  leftLabel.textContent = endLabel;

  const leftLine = document.createElement("span");
  leftLine.className = "h-px flex-1 bg-zinc-700/70";
  leftLine.setAttribute("aria-hidden", "true");

  const centerLabel = document.createElement("span");
  centerLabel.className = "shrink-0 font-medium text-zinc-300";
  const formattedUptime =
    typeof explicitUptime === "number"
      ? explicitUptime.toFixed(2)
      : computeUptimePercentage(safeBars);
  centerLabel.textContent = `${formattedUptime} % uptime`;

  const rightLine = document.createElement("span");
  rightLine.className = "h-px flex-1 bg-zinc-700/70";
  rightLine.setAttribute("aria-hidden", "true");

  const rightLabel = document.createElement("span");
  rightLabel.className = "shrink-0";
  rightLabel.textContent = rangeLabel;

  footer.append(leftLabel, leftLine, centerLabel, rightLine, rightLabel);

  fragment.append(barsRow, footer);
  return fragment;
}

export const DEFAULT_POLL_INTERVAL_MS = 180_000;

/** Computes a lightweight deterministic signature for a portal/service row to skip unchanged DOM patches. */
export function buildBoardRowSignature(item, windowMeta) {
  const bars = Array.isArray(item?.bars) ? item.bars : [];
  const barSig = bars
    .map(
      (b) =>
        `${b.startAt}:${b.status}:${b.total ?? 0}:${b.success ?? 0}:${b.failed ?? 0}:${b.avgMs ?? 0}:${b.maintenanceTitle ?? ""}`,
    )
    .join("|");
  const active = item?.activeMaintenance
    ? `${item.activeMaintenance.id}:${item.activeMaintenance.endAt}`
    : "";
  const upcoming = Array.isArray(item?.upcomingMaintenances)
    ? item.upcomingMaintenances.map((m) => `${m.id}:${m.startAt}`).join(",")
    : "";
  return `${item?.name ?? ""}|${item?.status ?? ""}|${item?.uptime ?? ""}|${windowMeta?.duration ?? ""}|${active}|${upcoming}|${barSig}`;
}

/**
 * Incrementally patches board rows in-place during background polling so unchanged rows,
 * scroll offset, hover state, and DOM nodes remain untouched.
 */
export function patchBoardRows({
  board,
  items,
  getKey,
  createRow,
  windowMeta,
  rowCache,
  tooltip,
}) {
  if (!board.isConnected) return;

  const nextKeys = items.map(getKey);
  const existingKeys = Array.from(rowCache.keys());
  const sameOrder =
    existingKeys.length === nextKeys.length &&
    existingKeys.every((key, idx) => key === nextKeys[idx]);

  if (sameOrder) {
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      const key = nextKeys[i];
      const sig = buildBoardRowSignature(item, windowMeta);
      const cached = rowCache.get(key);
      if (cached && cached.signature === sig) continue;

      const nextRow = createRow(item, windowMeta, tooltip);
      if (cached?.el.isConnected) {
        cached.el.replaceWith(nextRow);
      } else {
        board.appendChild(nextRow);
      }
      rowCache.set(key, { signature: sig, el: nextRow });
    }
    return;
  }

  // Reconcile added/removed/reordered rows while reusing unchanged DOM elements.
  const nextKeySet = new Set(nextKeys);
  for (const [oldKey, entry] of rowCache.entries()) {
    if (!nextKeySet.has(oldKey)) {
      entry.el.remove();
      rowCache.delete(oldKey);
    }
  }

  let cursorNode = board.firstElementChild;
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const key = nextKeys[i];
    const sig = buildBoardRowSignature(item, windowMeta);
    const cached = rowCache.get(key);

    let targetEl;
    if (cached && cached.signature === sig) {
      targetEl = cached.el;
    } else {
      targetEl = createRow(item, windowMeta, tooltip);
      if (cached?.el.isConnected) {
        cached.el.replaceWith(targetEl);
        if (cursorNode === cached.el) cursorNode = targetEl;
      }
      rowCache.set(key, { signature: sig, el: targetEl });
    }

    if (targetEl !== cursorNode) {
      board.insertBefore(targetEl, cursorNode);
    } else {
      cursorNode = cursorNode?.nextElementSibling ?? null;
    }
  }
}

/**
 * Production-ready 3-minute uptime API poller:
 * - Non-overlapping `setTimeout` scheduling (next 3m timer starts after poll settles)
 * - Resets countdown on manual loads (`markFetched`) so user actions never double-fetch
 * - Aborts in-flight poll on manual fetch or unmount (`abortPoll` / `!board.isConnected`)
 * - Tab-visibility catch-up only fires if `>= intervalMs` elapsed since last fetch
 */
export function createUptimePoller(
  board,
  onPoll,
  intervalMs = DEFAULT_POLL_INTERVAL_MS,
) {
  let stopped = false;
  let timer = null;
  let activeController = null;
  let inFlight = false;
  let lastFetchedAt = Date.now();

  function clearTimer() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function cleanup() {
    stopped = true;
    clearTimer();
    activeController?.abort();
    activeController = null;
    document.removeEventListener("visibilitychange", handleVisibility);
  }

  function scheduleNext() {
    clearTimer();
    if (stopped || !board.isConnected) {
      cleanup();
      return;
    }
    const elapsed = Date.now() - lastFetchedAt;
    const delay = Math.max(5_000, intervalMs - elapsed);
    timer = setTimeout(() => {
      void runPoll();
    }, delay);
  }

  async function runPoll() {
    if (stopped || !board.isConnected) {
      cleanup();
      return;
    }
    if (document.hidden || inFlight) {
      scheduleNext();
      return;
    }

    inFlight = true;
    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;

    try {
      await onPoll(controller.signal);
      if (!controller.signal.aborted) {
        lastFetchedAt = Date.now();
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        console.warn("Uptime poll skipped:", error);
      }
    } finally {
      if (activeController === controller) {
        activeController = null;
      }
      inFlight = false;
      scheduleNext();
    }
  }

  function handleVisibility() {
    if (stopped || !board.isConnected) {
      cleanup();
      return;
    }
    if (!document.hidden && !inFlight && Date.now() - lastFetchedAt >= intervalMs) {
      void runPoll();
    }
  }

  document.addEventListener("visibilitychange", handleVisibility);
  scheduleNext();

  return {
    abortPoll() {
      activeController?.abort();
      activeController = null;
    },
    markFetched() {
      lastFetchedAt = Date.now();
      scheduleNext();
    },
    stop: cleanup,
  };
}

export function renderBoardLoadingState(board, rowCount = 3) {
  board.innerHTML = "";
  for (let i = 0; i < rowCount; i += 1) {
    const row = document.createElement("div");
    row.className = "animate-pulse px-5 py-5 sm:px-6";

    const top = document.createElement("div");
    top.className = "flex items-center justify-between";
    const titleBar = document.createElement("div");
    titleBar.className = "h-4 w-48 rounded bg-zinc-800";
    const statusBar = document.createElement("div");
    statusBar.className = "h-4 w-20 rounded bg-zinc-800";
    top.append(titleBar, statusBar);

    const barsBar = document.createElement("div");
    barsBar.className = "mt-3.5 h-8 w-full rounded bg-zinc-900";

    const bottomBar = document.createElement("div");
    bottomBar.className = "mt-3 h-3 w-full rounded bg-zinc-900";

    row.append(top, barsBar, bottomBar);
    board.appendChild(row);
  }
}

export function renderBoardMessageState(
  board,
  titleText,
  descText,
  actionLabel,
  onAction,
) {
  board.innerHTML = "";
  const wrap = document.createElement("div");
  wrap.className = "px-6 py-10 text-center";

  const title = document.createElement("p");
  title.className = "text-sm font-medium text-zinc-200";
  title.textContent = titleText;

  const desc = document.createElement("p");
  desc.className = "mt-1 text-xs text-zinc-400";
  desc.textContent = descText;

  wrap.append(title, desc);

  if (actionLabel && onAction) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className =
      "mt-4 inline-flex cursor-pointer items-center rounded-lg border border-zinc-700 bg-black px-3.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-brand hover:text-brand-light";
    btn.textContent = actionLabel;
    btn.addEventListener("click", onAction);
    wrap.appendChild(btn);
  }

  board.appendChild(wrap);
}

export function animateBoardEntrance(board, rows, prefersReducedMotion) {
  if (prefersReducedMotion || rows.length === 0) return;

  animate(
    rows,
    { opacity: [0, 1], y: [10, 0] },
    { duration: 0.28, delay: stagger(0.05), ease: [0.16, 1, 0.3, 1] },
  );

  for (let i = 0; i < rows.length; i += 1) {
    const bars = rows[i]?.querySelectorAll(".uptime-bar");
    if (bars && bars.length > 0) {
      animate(
        bars,
        { opacity: [0, 1], scaleY: [0.25, 1] },
        {
          duration: 0.24,
          delay: stagger(0.008, { startDelay: 0.05 + i * 0.05 }),
          ease: [0.16, 1, 0.3, 1],
        },
      );
    }
  }
}

function createCheckIcon() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2.25");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add(
    "h-3.5",
    "w-3.5",
    "shrink-0",
    "text-brand-light",
    "transition-opacity",
  );

  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  path.setAttribute("d", "m4.5 12.75 6 6 9-13.5");
  svg.appendChild(path);
  return svg;
}

/** Creates an accessible custom listbox dropdown controller with motion animations. */
export function createDropdownController({
  dropdownId,
  triggerId,
  triggerDotId,
  triggerLabelId,
  chevronId,
  menuId,
  options,
  defaultValue,
  prefersReducedMotion,
  onChange,
}) {
  const dropdown = document.getElementById(dropdownId);
  const trigger = document.getElementById(triggerId);
  const triggerDot = triggerDotId
    ? document.getElementById(triggerDotId)
    : null;
  const triggerLabel = document.getElementById(triggerLabelId);
  const chevron = document.getElementById(chevronId);
  const menu = document.getElementById(menuId);

  let selectedValue = defaultValue;
  let isOpen = false;

  function syncTrigger() {
    const active =
      options.find((opt) => opt.value === selectedValue) ?? options[0];
    if (!active) return;

    if (triggerDot && active.dotClass) {
      triggerDot.className = `h-2.5 w-2.5 shrink-0 rounded-full ${active.dotClass}`;
    }
    if (triggerLabel) {
      triggerLabel.textContent = active.label;
    }

    if (!menu) return;
    const optionButtons = Array.from(
      menu.querySelectorAll("[data-option-value]"),
    );
    for (const btn of optionButtons) {
      const isSelected = btn.dataset.optionValue === selectedValue;
      btn.setAttribute("aria-selected", String(isSelected));
      btn.classList.toggle("bg-zinc-900", isSelected);
      btn.classList.toggle("text-white", isSelected);
      btn.classList.toggle("text-zinc-300", !isSelected);

      const checkIcon = btn.querySelector("[data-check-icon]");
      if (checkIcon) {
        checkIcon.classList.toggle("opacity-100", isSelected);
        checkIcon.classList.toggle("opacity-0", !isSelected);
      }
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
          { duration: 0.16, ease: [0.16, 1, 0.3, 1] },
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
      btn.dataset.optionValue = opt.value;
      btn.className =
        "flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition hover:bg-zinc-900/80 hover:text-white sm:text-sm";

      const leftWrap = document.createElement("span");
      leftWrap.className = "flex min-w-0 items-center gap-2.5";

      if (opt.dotClass) {
        const dot = document.createElement("span");
        dot.className = `h-2.5 w-2.5 shrink-0 rounded-full ${opt.dotClass}`;
        leftWrap.appendChild(dot);
      }

      const text = document.createElement("span");
      text.className = "truncate";
      text.textContent = opt.label;
      leftWrap.appendChild(text);
      btn.appendChild(leftWrap);

      if (!opt.dotClass) {
        const check = createCheckIcon();
        check.dataset.checkIcon = "true";
        btn.appendChild(check);
      }

      btn.addEventListener("click", () => {
        selectedValue = opt.value;
        syncTrigger();
        setMenuOpen(false);
        onChange?.(selectedValue);
      });

      menu.appendChild(btn);
    }
  }

  trigger?.addEventListener("click", () => {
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
    getValue() {
      return selectedValue;
    },
    setValue(nextValue) {
      selectedValue = nextValue;
      syncTrigger();
    },
  };
}
