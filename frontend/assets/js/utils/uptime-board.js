import { animate, stagger } from "motion";

export const WINDOW_DAYS_COUNT = {
  ninety: 90,
  sixty: 60,
  thirty: 30,
};

export const STATUS_META = {
  OPERATIONAL: {
    label: "Operational",
    description: "All checks passed within normal latency.",
    barClass: "bg-brand hover:bg-brand-light",
    textClass: "text-brand-light",
    dotClass: "bg-brand-light",
  },
  DEGRADED: {
    label: "Degraded",
    description: "Response time exceeded normal threshold.",
    barClass: "bg-amber-400 hover:bg-amber-300",
    textClass: "text-amber-400",
    dotClass: "bg-amber-400",
  },
  DOWN: {
    label: "Down",
    description: "Target returned an unexpected error status.",
    barClass: "bg-rose-500 hover:bg-rose-400",
    textClass: "text-rose-400",
    dotClass: "bg-rose-500",
  },
  TIMEOUT: {
    label: "Timeout",
    description: "Request exceeded the configured timeout.",
    barClass: "bg-[#F97316] hover:bg-[#FB923C]",
    textClass: "text-[#FB923C]",
    dotClass: "bg-[#F97316]",
  },
  NETWORK_ERROR: {
    label: "Network Error",
    description: "DNS, connection or network-level failure.",
    barClass: "bg-[#9333EA] hover:bg-[#A855F7]",
    textClass: "text-[#C084FC]",
    dotClass: "bg-[#9333EA]",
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

export function getWindowKey() {
  if (window.innerWidth >= 1024) return "ninety";
  if (window.innerWidth >= 640) return "sixty";
  return "thirty";
}

export function getVisibleDayCount() {
  if (window.innerWidth >= 1024) return 90;
  if (window.innerWidth >= 640) return 60;
  return 30;
}

export function resolveWindowSection(item, windowKey) {
  const section = item?.[windowKey];
  if (section && Array.isArray(section.days)) {
    return section;
  }
  return { uptime: 0, days: [] };
}

export function computeUptimePercentage(days) {
  const knownDays = days.filter((day) => typeof day.uptime === "number");
  if (knownDays.length === 0) return "0.00";
  const total = knownDays.reduce((sum, day) => sum + day.uptime, 0);
  return (total / knownDays.length).toFixed(2);
}

export function createStatusBadge(statusKey) {
  const statusMeta = STATUS_META[statusKey] ?? STATUS_META.UNKNOWN;
  const statusWrap = document.createElement("div");
  statusWrap.className = `inline-flex shrink-0 items-center gap-1.5 text-xs font-medium leading-none sm:text-sm sm:leading-none ${statusMeta.textClass}`;

  const dotContainer = document.createElement("span");
  dotContainer.className = "relative flex size-2 shrink-0 items-center justify-center";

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

  function show(targetBar, itemName, day, dayMeta) {
    if (!container.isConnected) return;

    if (!prefersReducedMotion) {
      if (activeBar && activeBar !== targetBar) {
        animate(activeBar, { scaleY: 1 }, { duration: 0.12 });
      }
      activeBar = targetBar;
      animate(
        targetBar,
        { scaleY: 1.18 },
        { duration: 0.14, ease: [0.16, 1, 0.3, 1] }
      );
    }

    const rect = targetBar.getBoundingClientRect();

    el.innerHTML = "";
    const dateLine = document.createElement("p");
    dateLine.className = "font-medium text-zinc-100";
    dateLine.textContent = `${itemName} • ${resolveDayLabel(day)}`;

    const detailLine = document.createElement("p");
    detailLine.className = `mt-1 font-medium ${dayMeta.textClass}`;
    const latencyText =
      typeof day.avgMs === "number" && day.avgMs > 0 ? ` • ${day.avgMs} ms avg` : "";
    const uptimeSummary =
      typeof day.uptime === "number"
        ? `${day.uptime.toFixed(2)}%${latencyText}`
        : "No data";
    detailLine.textContent = `${dayMeta.label} (${uptimeSummary})`;

    const descLine = document.createElement("p");
    descLine.className = "mt-0.5 text-[11px] text-zinc-400";
    descLine.textContent = dayMeta.description;

    el.append(dateLine, detailLine, descLine);
    el.classList.remove("hidden");

    const tipRect = el.getBoundingClientRect();
    const left = Math.min(
      window.innerWidth - tipRect.width - 12,
      Math.max(12, rect.left + rect.width / 2 - tipRect.width / 2)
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

export function createUptimeBarsSection(
  itemName,
  visibleDays,
  visibleDaysCount,
  tooltip,
  explicitUptime
) {
  const fragment = document.createDocumentFragment();

  const barsRow = document.createElement("div");
  barsRow.className = "mt-3.5 flex w-full items-center justify-between";
  barsRow.setAttribute("role", "list");
  barsRow.setAttribute("aria-label", `${itemName} ${visibleDaysCount} day uptime history`);

  for (const day of visibleDays) {
    const dayMeta = STATUS_META[day.status] ?? STATUS_META.UNKNOWN;
    const bar = document.createElement("button");
    bar.type = "button";
    bar.setAttribute("role", "listitem");

    const dayLabel = resolveDayLabel(day);
    const uptimeAria =
      typeof day.uptime === "number" ? `${day.uptime.toFixed(2)}% uptime` : "no data";
    bar.setAttribute("aria-label", `${dayLabel}: ${dayMeta.label}, ${uptimeAria}`);
    bar.className = `uptime-bar h-8 w-[6px] shrink-0 origin-bottom rounded-[2px] transition-colors duration-150 focus:outline-none focus:ring-1 focus:ring-brand-light lg:w-[5px] xl:w-[7px] ${dayMeta.barClass}`;

    const showTip = () => tooltip.show(bar, itemName, day, dayMeta);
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
  leftLabel.textContent = `${visibleDaysCount} days ago`;

  const leftLine = document.createElement("span");
  leftLine.className = "h-px flex-1 bg-zinc-700/70";
  leftLine.setAttribute("aria-hidden", "true");

  const centerLabel = document.createElement("span");
  centerLabel.className = "shrink-0 font-medium text-zinc-300";
  const formattedUptime =
    typeof explicitUptime === "number"
      ? explicitUptime.toFixed(2)
      : computeUptimePercentage(visibleDays);
  centerLabel.textContent = `${formattedUptime} % uptime`;

  const rightLine = document.createElement("span");
  rightLine.className = "h-px flex-1 bg-zinc-700/70";
  rightLine.setAttribute("aria-hidden", "true");

  const rightLabel = document.createElement("span");
  rightLabel.className = "shrink-0";
  rightLabel.textContent = "Today";

  footer.append(leftLabel, leftLine, centerLabel, rightLine, rightLabel);

  fragment.append(barsRow, footer);
  return fragment;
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
  onAction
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
    { duration: 0.28, delay: stagger(0.05), ease: [0.16, 1, 0.3, 1] }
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
        }
      );
    }
  }
}

export function bindBreakpointSync(board, onBreakpointChange) {
  let currentDayCount = getVisibleDayCount();

  const handler = () => {
    if (!board.isConnected) {
      window.removeEventListener("resize", handler);
      return;
    }

    const nextDayCount = getVisibleDayCount();
    if (nextDayCount !== currentDayCount) {
      currentDayCount = nextDayCount;
      onBreakpointChange(currentDayCount);
    }
  };

  window.addEventListener("resize", handler);
  return currentDayCount;
}
