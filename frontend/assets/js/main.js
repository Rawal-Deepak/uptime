import { animate, stagger } from "motion";
import { fetchAdminSession, logoutAdmin } from "./api/auth.js";
import { initApiManagementPage } from "./pages/api-management.js";
import { initApiServicesPage } from "./pages/api-services.js";
import { initHttpPortalsPage } from "./pages/http-portals.js";
import { initPortalManagementPage } from "./pages/portal-management.js";

const HEADER_ACTIVE_CLASSES = ["text-white"];
const HEADER_INACTIVE_CLASSES = ["text-zinc-400", "hover:text-zinc-100"];

const MOBILE_ACTIVE_CLASSES = [
  "bg-brand/15",
  "border",
  "border-brand/35",
  "text-white",
];
const MOBILE_INACTIVE_CLASSES = [
  "text-zinc-400",
  "hover:bg-zinc-900",
  "hover:text-zinc-100",
];

const DEFAULT_TITLE = "Scaninfoga — HTTP Portals";
let hasPositionedIndicator = false;
let isAdminAuthenticated = false;

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function animatePageEntrance(container) {
  if (prefersReducedMotion()) return;

  const wrapper = container.firstElementChild;
  if (wrapper) {
    animate(
      wrapper,
      { opacity: [0, 1], y: [8, 0] },
      { duration: 0.25, ease: [0.16, 1, 0.3, 1] },
    );
  }

  const cards = container.querySelectorAll(".rounded-xl");
  if (cards.length > 0) {
    animate(
      cards,
      { opacity: [0, 1], y: [12, 0] },
      { duration: 0.3, delay: stagger(0.05), ease: [0.16, 1, 0.3, 1] },
    );
  }
}

function animateHeaderEntrance() {
  if (prefersReducedMotion()) return;

  const navLinks = document.querySelectorAll("#header-nav .header-nav-link");
  if (navLinks.length > 0) {
    animate(
      navLinks,
      { opacity: [0, 1], y: [-6, 0] },
      {
        duration: 0.28,
        delay: stagger(0.05, { startDelay: 0.04 }),
        ease: [0.16, 1, 0.3, 1],
      },
    );
  }
}

function moveActiveIndicator(activeLink, shouldAnimate) {
  const indicator = document.getElementById("header-active-indicator");
  if (!indicator) return;

  if (!activeLink || activeLink.offsetWidth === 0) {
    indicator.style.opacity = "0";
    return;
  }

  const targetX = activeLink.offsetLeft;
  const targetWidth = activeLink.offsetWidth;

  if (!shouldAnimate || !hasPositionedIndicator || prefersReducedMotion()) {
    animate(indicator, { x: targetX, width: targetWidth }, { duration: 0 });

    if (!hasPositionedIndicator && !prefersReducedMotion()) {
      animate(
        indicator,
        { opacity: [0, 1], scale: [0.94, 1] },
        { duration: 0.24, delay: 0.08, ease: [0.16, 1, 0.3, 1] },
      );
    } else {
      indicator.style.opacity = "1";
    }

    hasPositionedIndicator = true;
    return;
  }

  animate(
    indicator,
    { x: targetX, width: targetWidth, opacity: 1 },
    { type: "spring", stiffness: 420, damping: 32, mass: 0.8 },
  );
}

async function fetchHtml(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load ${url}: ${response.status}`);
  }
  return response.text();
}

async function loadComponent(targetId, url) {
  const container = document.getElementById(targetId);
  if (!container) return;

  try {
    container.innerHTML = await fetchHtml(url);
  } catch (error) {
    console.error("Component load error:", error);
  }
}

function normalizePath(pathname) {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

function findMatchingNavLink(pathname) {
  const normalized = normalizePath(pathname);
  const links = Array.from(document.querySelectorAll(".header-nav-link[href]"));

  return (
    links.find((link) => {
      const href = normalizePath(
        new URL(link.href, window.location.origin).pathname,
      );
      return href === normalized;
    }) ?? null
  );
}

function resolvePageTarget(pathname) {
  const normalized = normalizePath(pathname);
  const matchedLink = findMatchingNavLink(normalized);

  if (matchedLink) {
    return {
      navKey: matchedLink.dataset.nav ?? "http-portals",
      pageSrc: matchedLink.dataset.pageSrc ?? "/pages/http-portals.html",
      title: matchedLink.dataset.title ?? DEFAULT_TITLE,
      requiresAuth: matchedLink.dataset.requiresAuth === "true",
    };
  }

  if (normalized === "/" || normalized === "/http-portals") {
    return {
      navKey: "http-portals",
      pageSrc: "/pages/http-portals.html",
      title: DEFAULT_TITLE,
      requiresAuth: false,
    };
  }

  const slug = normalized.replace(/^\//, "");
  return {
    navKey: slug,
    pageSrc: `/pages/${slug}.html`,
    title: DEFAULT_TITLE,
    requiresAuth: slug === "portal-management" || slug === "api-management",
  };
}

function highlightActiveNavLink(activeNavKey, shouldAnimate = true) {
  const desktopLinks = Array.from(
    document.querySelectorAll(".header-nav-link[data-nav]"),
  );
  let activeDesktopLink = null;

  for (const link of desktopLinks) {
    const isActive = link.dataset.nav === activeNavKey;
    link.classList.remove(...HEADER_ACTIVE_CLASSES, ...HEADER_INACTIVE_CLASSES);
    link.classList.add(
      ...(isActive ? HEADER_ACTIVE_CLASSES : HEADER_INACTIVE_CLASSES),
    );

    const icon = link.querySelector(".header-nav-icon");
    if (icon) {
      icon.classList.toggle("text-brand-light", isActive);
    }

    if (isActive) {
      link.setAttribute("aria-current", "page");
      activeDesktopLink = link;
    } else {
      link.removeAttribute("aria-current");
    }
  }

  const mobileLinks = Array.from(
    document.querySelectorAll(".mobile-nav-link[data-nav]"),
  );
  for (const link of mobileLinks) {
    const isActive = link.dataset.nav === activeNavKey;
    link.classList.remove(...MOBILE_ACTIVE_CLASSES, ...MOBILE_INACTIVE_CLASSES);
    link.classList.add(
      ...(isActive ? MOBILE_ACTIVE_CLASSES : MOBILE_INACTIVE_CLASSES),
    );

    const icon = link.querySelector(".header-nav-icon");
    if (icon) {
      icon.classList.toggle("text-brand-light", isActive);
    }

    if (isActive) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  }

  moveActiveIndicator(activeDesktopLink, shouldAnimate);
}

async function renderPage(
  pathname,
  pushHistory = false,
  shouldAnimateIndicator = true,
) {
  const contentContainer = document.getElementById("page-content");
  if (!contentContainer) return;

  document.getElementById("uptime-bar-tooltip")?.classList.add("hidden");

  const { navKey, pageSrc, title, requiresAuth } = resolvePageTarget(pathname);
  if (requiresAuth && !isAdminAuthenticated) {
    window.location.replace("/");
    return;
  }

  highlightActiveNavLink(navKey, shouldAnimateIndicator);
  document.title = title;

  if (
    pushHistory &&
    normalizePath(window.location.pathname) !== normalizePath(pathname)
  ) {
    history.pushState(null, "", pathname);
  }

  try {
    contentContainer.innerHTML = await fetchHtml(pageSrc);
    contentContainer.scrollTop = 0;
    if (navKey === "http-portals") {
      initHttpPortalsPage(prefersReducedMotion());
    } else if (navKey === "api-services") {
      initApiServicesPage(prefersReducedMotion());
    } else if (navKey === "portal-management") {
      initPortalManagementPage(prefersReducedMotion());
    } else if (navKey === "api-management") {
      initApiManagementPage(prefersReducedMotion());
    }
    animatePageEntrance(contentContainer);
  } catch (error) {
    console.error("Page load error:", error);
    contentContainer.innerHTML = `
      <div class="mx-auto max-w-6xl rounded-xl border border-zinc-700 bg-zinc-950 p-6">
        <h1 class="text-lg font-semibold text-white">Page Not Found</h1>
        <p class="mt-2 text-sm text-zinc-400">Could not load page section from <code class="page-error-src text-zinc-200"></code>.</p>
      </div>
    `;
    const codeEl = contentContainer.querySelector(".page-error-src");
    if (codeEl) codeEl.textContent = pageSrc;
    animatePageEntrance(contentContainer);
  }
}

function wireNavigation() {
  const navbar = document.getElementById("navbar-slot");
  const mobileToggle = document.getElementById("mobile-nav-toggle");
  const mobileMenu = document.getElementById("mobile-nav-menu");
  const supportDropdown = document.getElementById("support-dropdown");
  const supportTrigger = document.getElementById("support-dropdown-trigger");
  const supportMenu = document.getElementById("support-dropdown-menu");
  const supportChevron = document.getElementById("support-dropdown-chevron");

  let supportMenuAnim = null;
  let supportMenuOpen = false;

  function setSupportMenuOpen(isOpen) {
    if (!supportTrigger || !supportMenu) return;
    if (supportMenuOpen === isOpen) return;
    supportMenuOpen = isOpen;

    supportMenuAnim?.stop?.();
    supportMenuAnim = null;

    supportTrigger.setAttribute("aria-expanded", String(isOpen));
    supportChevron?.classList.toggle("rotate-180", isOpen);

    if (isOpen) {
      supportMenu.classList.remove("hidden", "pointer-events-none");
      if (!prefersReducedMotion()) {
        supportMenuAnim = animate(
          supportMenu,
          { opacity: [0, 1], y: [-10, 0], scale: [0.96, 1] },
          { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
        );
      } else {
        supportMenu.style.opacity = "1";
        supportMenu.style.transform = "none";
      }
      return;
    }

    if (prefersReducedMotion()) {
      supportMenu.classList.add("hidden");
      return;
    }

    supportMenu.classList.add("pointer-events-none");
    const anim = animate(
      supportMenu,
      { opacity: [1, 0], y: [0, -8], scale: [1, 0.96] },
      { duration: 0.18, ease: [0.4, 0, 1, 1] },
    );
    supportMenuAnim = anim;
    anim.finished
      .then(() => {
        if (!supportMenuOpen && supportMenuAnim === anim) {
          supportMenu.classList.add("hidden");
          supportMenu.classList.remove("pointer-events-none");
          supportMenuAnim = null;
        }
      })
      .catch(() => {});
  }

  let mobileMenuAnim = null;
  let mobileMenuOpen = false;

  function setMobileMenuOpen(isOpen) {
    if (!mobileToggle || !mobileMenu) return;
    if (mobileMenuOpen === isOpen) return;
    mobileMenuOpen = isOpen;

    mobileMenuAnim?.stop?.();
    mobileMenuAnim = null;
    mobileToggle.setAttribute("aria-expanded", String(isOpen));

    if (isOpen) {
      mobileMenu.classList.remove("hidden", "pointer-events-none");
      if (!prefersReducedMotion()) {
        mobileMenuAnim = animate(
          mobileMenu,
          { opacity: [0, 1], y: [-8, 0] },
          { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
        );
      }
      return;
    }

    if (prefersReducedMotion()) {
      mobileMenu.classList.add("hidden");
      return;
    }

    mobileMenu.classList.add("pointer-events-none");
    const anim = animate(
      mobileMenu,
      { opacity: [1, 0], y: [0, -6] },
      { duration: 0.16, ease: [0.4, 0, 1, 1] },
    );
    mobileMenuAnim = anim;
    anim.finished
      .then(() => {
        if (!mobileMenuOpen && mobileMenuAnim === anim) {
          mobileMenu.classList.add("hidden");
          mobileMenu.classList.remove("pointer-events-none");
          mobileMenuAnim = null;
        }
      })
      .catch(() => {});
  }

  function handleNavClick(event) {
    const link = event.target.closest("a[href]");
    if (!link) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;

    const url = new URL(link.href, window.location.origin);
    if (url.protocol !== "http:" && url.protocol !== "https:") return;
    if (url.origin !== window.location.origin) return;
    if (normalizePath(url.pathname) === "/login") return;

    event.preventDefault();
    setMobileMenuOpen(false);
    setSupportMenuOpen(false);
    void renderPage(url.pathname, true, true);
  }

  navbar?.addEventListener("click", handleNavClick);

  supportTrigger?.addEventListener("click", (event) => {
    event.stopPropagation();
    const isOpen = supportTrigger.getAttribute("aria-expanded") === "true";
    if (!isOpen) setMobileMenuOpen(false);
    setSupportMenuOpen(!isOpen);
  });

  mobileToggle?.addEventListener("click", (event) => {
    event.stopPropagation();
    const isOpen = mobileToggle.getAttribute("aria-expanded") === "true";
    if (!isOpen) setSupportMenuOpen(false);
    setMobileMenuOpen(!isOpen);
  });

  document.addEventListener("click", (event) => {
    if (
      mobileMenu &&
      !mobileMenu.classList.contains("hidden") &&
      !navbar?.contains(event.target)
    ) {
      setMobileMenuOpen(false);
    }
    if (
      supportMenu &&
      !supportMenu.classList.contains("hidden") &&
      !supportDropdown?.contains(event.target)
    ) {
      setSupportMenuOpen(false);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      setMobileMenuOpen(false);
      if (supportTrigger?.getAttribute("aria-expanded") === "true") {
        setSupportMenuOpen(false);
        supportTrigger.focus();
      }
    }
  });

  window.addEventListener("popstate", () => {
    void renderPage(window.location.pathname, false, true);
  });

  window.addEventListener("resize", () => {
    const activeLink = document.querySelector(
      '#header-nav .header-nav-link[aria-current="page"]',
    );
    moveActiveIndicator(activeLink, false);
  });
}

async function checkAdminSession() {
  try {
    const data = await fetchAdminSession();
    return Boolean(data && (data.authenticated === true || data.user));
  } catch {
    return false;
  }
}

async function initApp() {
  const [authenticated] = await Promise.all([
    checkAdminSession(),
    loadComponent("navbar-slot", "/pages/components/navbar.html"),
  ]);

  isAdminAuthenticated = authenticated;

  const headerMgmtGroup = document.getElementById("header-management-group");
  if (headerMgmtGroup) {
    headerMgmtGroup.classList.toggle("hidden", !isAdminAuthenticated);
    headerMgmtGroup.classList.toggle("flex", isAdminAuthenticated);
  }

  const mobileMgmtGroup = document.getElementById("mobile-management-group");
  if (mobileMgmtGroup) {
    mobileMgmtGroup.classList.toggle("hidden", !isAdminAuthenticated);
    mobileMgmtGroup.classList.toggle("flex", isAdminAuthenticated);
  }

  const logoutBtn = document.getElementById("admin-logout-btn");
  if (logoutBtn) {
    logoutBtn.classList.toggle("hidden", !isAdminAuthenticated);
    logoutBtn.classList.toggle("inline-flex", isAdminAuthenticated);
    logoutBtn.addEventListener("click", async () => {
      logoutBtn.disabled = true;
      try {
        await logoutAdmin();
      } catch (error) {
        console.error("Logout error:", error);
      } finally {
        window.location.replace("/");
      }
    });
  }

  wireNavigation();
  animateHeaderEntrance();
  await renderPage(window.location.pathname, false, false);
}

document.addEventListener("DOMContentLoaded", () => {
  void initApp();
});
