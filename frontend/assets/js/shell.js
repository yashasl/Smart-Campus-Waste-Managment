import { logout, requireUser } from "./auth.js";
import { APP_NAME, APP_SUBTITLE, NAVIGATION, ROLES } from "./config.js";
import { escapeHtml, initials } from "./util.js";
import { icon } from "./components.js";

function sidebarMarkup(user, active) {
  const groups = NAVIGATION[user.role] || [];
  const groupsHtml = groups
    .map((group) => {
      const links = group.items
        .map((item) => {
          const isActive = item.key === active;
          return `<a class="sidebar-link${isActive ? " active" : ""}" href="${item.href}"${
            isActive ? ' aria-current="page"' : ""
          }>
            <span class="icon">${icon(item.icon, 18)}</span>
            <span>${escapeHtml(item.label)}</span>
          </a>`;
        })
        .join("");
      return `<div class="sidebar-section-label">${escapeHtml(group.label)}</div>
        <nav class="sidebar-nav" aria-label="${escapeHtml(group.label)}">${links}</nav>`;
    })
    .join("");

  return `
    <a class="sidebar-brand" href="${roleHome(user.role)}">
      <span class="brand-mark">${icon("recycle", 22)}</span>
      <span class="brand-text"><span>${APP_NAME}</span><small>${APP_SUBTITLE}</small></span>
    </a>
    <div class="grow" style="overflow-y:auto">${groupsHtml}</div>
    <div class="sidebar-footer">
      <div class="sidebar-user">
        <span class="avatar">${escapeHtml(initials(user.full_name))}</span>
        <div class="sidebar-user-meta">
          <div class="sidebar-user-name">${escapeHtml(user.full_name)}</div>
          <div class="sidebar-user-role">${escapeHtml(ROLES[user.role] || user.role)}</div>
        </div>
        <button type="button" class="sidebar-logout" data-action="logout" title="Sign out" aria-label="Sign out">
          ${icon("logout", 17)}
        </button>
      </div>
    </div>`;
}

function roleHome(role) {
  const groups = NAVIGATION[role] || [];
  return groups[0]?.items[0]?.href || "/";
}

function topbarMarkup({ title, subtitle, actionsHtml }) {
  return `
    <button type="button" class="menu-toggle" data-action="menu" aria-label="Open navigation" aria-expanded="false">
      ${icon("menu", 20)}
    </button>
    <div class="topbar-left">
      <div class="topbar-title">
        <h1>${escapeHtml(title)}</h1>
        ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ""}
      </div>
    </div>
    <div class="topbar-actions">
      ${actionsHtml || ""}
      <a class="btn btn-ghost btn-sm" href="/" title="Open public site" aria-label="Open public site">
        ${icon("external-link", 16)}<span class="btn-label">Public site</span>
      </a>
    </div>`;
}

export function mountShell(user, { active = "", title = "Dashboard", subtitle = "", actionsHtml = "" } = {}) {
  const sidebar = document.getElementById("sidebar-root");
  const topbar = document.getElementById("topbar-root");
  const shell = document.querySelector(".app-shell");

  if (sidebar) {
    sidebar.className = "sidebar";
    sidebar.innerHTML = sidebarMarkup(user, active);
  }

  if (shell && !shell.querySelector(".sidebar-backdrop")) {
    const backdrop = document.createElement("div");
    backdrop.className = "sidebar-backdrop";
    backdrop.dataset.action = "backdrop";
    shell.insertBefore(backdrop, shell.firstChild);
  }

  if (topbar) {
    topbar.innerHTML = topbarMarkup({ title, subtitle, actionsHtml });
  }

  const menuButton = topbar?.querySelector('[data-action="menu"]');
  const closeNav = () => {
    document.body.classList.remove("nav-open");
    menuButton?.setAttribute("aria-expanded", "false");
  };
  const openNav = () => {
    document.body.classList.add("nav-open");
    menuButton?.setAttribute("aria-expanded", "true");
  };

  menuButton?.addEventListener("click", () => {
    if (document.body.classList.contains("nav-open")) closeNav();
    else openNav();
  });

  shell?.querySelector('[data-action="backdrop"]')?.addEventListener("click", closeNav);
  sidebar?.querySelectorAll("a.sidebar-link").forEach((link) => {
    link.addEventListener("click", closeNav);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeNav();
  });

  sidebar?.querySelector('[data-action="logout"]')?.addEventListener("click", () => logout());

  document.title = `${title} · ${APP_NAME}`;
  return {
    sidebar,
    topbar,
    closeNav,
    setTitle(nextTitle, nextSubtitle = "") {
      const heading = topbar?.querySelector("h1");
      const sub = topbar?.querySelector(".topbar-title p");
      if (heading) heading.textContent = nextTitle;
      if (sub && nextSubtitle) sub.textContent = nextSubtitle;
      document.title = `${nextTitle} · ${APP_NAME}`;
    },
  };
}

export async function initProtectedPage({
  active = "",
  roles = null,
  title = "Dashboard",
  subtitle = "",
  actionsHtml = "",
} = {}) {
  let user;
  try {
    user = await requireUser(roles);
  } catch {
    return null;
  }
  const shell = mountShell(user, { active, title, subtitle, actionsHtml });
  return { user, shell };
}
