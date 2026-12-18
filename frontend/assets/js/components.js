import {
  PRIORITY_LABELS,
  ROLES,
  STATUS_LABELS,
} from "./config.js";
import { escapeHtml, initials, titleCase } from "./util.js";

const ICON_PATHS = {
  "layout-dashboard":
    '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  "plus-circle": '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  users:
    '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  "clipboard-list":
    '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M8 11h8M8 15h8M8 19h5"/>',
  "building-2":
    '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v8h4M18 9h2a2 2 0 0 1 2 2v11h-4"/><path d="M10 6h4M10 10h4M10 14h4M10 18h4"/>',
  tags:
    '<path d="M12 2H2v10l9.3 9.3a2 2 0 0 0 2.8 0l7.2-7.2a2 2 0 0 0 0-2.8Z"/><circle cx="7" cy="7" r="1.4"/>',
  "map-pin":
    '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  "bar-chart-3":
    '<path d="M3 3v18h18"/><path d="M8 17V9M13 17V5M18 17v-5"/>',
  leaf:
    '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  recycle:
    '<path d="M7 19H4.8a1.8 1.8 0 0 1-1.55-2.7l1.6-2.8M11 5l1.2-2a1.8 1.8 0 0 1 3.1 0l1.6 2.8M16.7 9H20a1.8 1.8 0 0 1 1.55 2.7L20 14.5"/><path d="m9 17-2 2 2 2M15 7l-2-2-2 2M7 9l-1.5 2.5M17 15l-1.5 2.5"/>',
  "trash-2":
    '<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>',
  "trash": '<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  route:
    '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  "check-circle": '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m22 4-10 10-3-3"/>',
  "check-check": '<path d="m2 12 5 5L18 6"/><path d="m11 17 3 3L23 8"/>',
  check: '<path d="m20 6-11 11-5-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  "alert-triangle":
    '<path d="M10.3 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.7 3.86a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
  "alert-circle": '<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  filter: '<path d="M22 3H2l8 9.46V19l4 2v-8.54Z"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  "log-in": '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>',
  "chevron-left": '<path d="m15 18-6-6 6-6"/>',
  "chevron-right": '<path d="m9 18 6-6-6-6"/>',
  "chevron-down": '<path d="m6 9 6 6 6-6"/>',
  "arrow-right": '<path d="M5 12h14M13 6l6 6-6 6"/>',
  "arrow-left": '<path d="M19 12H5M11 18l-6-6 6-6"/>',
  "arrow-up-right": '<path d="M7 17 17 7M7 7h10v10"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  "upload-cloud":
    '<path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2"/><path d="M12 12v9M8 17l4-4 4 4"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3Z"/><circle cx="12" cy="13" r="3"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  "eye-off":
    '<path d="M9.9 4.24A9.1 9.1 0 0 1 12 4c6.5 0 10 7 10 7a17 17 0 0 1-2.16 3.19M6.6 6.6A17 17 0 0 0 2 11s3.5 7 10 7a9.1 9.1 0 0 0 4.4-1.1"/><path d="M14.1 14.1a3 3 0 1 1-4.2-4.2M2 2l20 20"/>',
  "edit-3":
    '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  "shield-check": '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
  lock: '<rect x="3" y="11" width="18" height="10" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  "file-text": '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  "refresh-cw": '<path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/>',
  "external-link": '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6M10 14 21 3"/>',
  play: '<path d="m5 3 14 9-14 9Z"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  sparkles: '<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8Z"/>',
  "more-horizontal": '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  package: '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/>',
  "trending-up": '<path d="m23 6-9.5 9.5-5-5L1 18"/><path d="M17 6h6v6"/>',
  "pie-chart": '<path d="M21.2 15.9A10 10 0 1 1 8 2.8"/><path d="M22 12A10 10 0 0 0 12 2v10Z"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  "user-plus": '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
  "file-down": '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M12 18v-6M9 15l3 3 3-3"/>',
  "scan": '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/>',
  "circle-help": '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>',
};

export function icon(name, size = 20, className = "") {
  const body = ICON_PATHS[name] || ICON_PATHS.info;
  return `<svg class="${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function statusBadge(status) {
  const key = String(status || "submitted");
  return `<span class="badge status-${escapeHtml(key)}"><span class="dot"></span>${escapeHtml(
    STATUS_LABELS[key] || titleCase(key)
  )}</span>`;
}

export function priorityBadge(priority) {
  const key = String(priority || "medium");
  return `<span class="badge priority-${escapeHtml(key)}">${escapeHtml(
    PRIORITY_LABELS[key] || titleCase(key)
  )}</span>`;
}

export function roleBadge(role) {
  const key = String(role || "user");
  return `<span class="badge role-${escapeHtml(key)}">${escapeHtml(
    ROLES[key] || titleCase(key)
  )}</span>`;
}

export function avatar(name, sizeClass = "") {
  return `<span class="avatar ${sizeClass}" aria-hidden="true">${escapeHtml(initials(name))}</span>`;
}

export function optionsHtml(
  items = [],
  { valueKey = "id", labelKey = "name", selected = null, placeholder = "" } = {}
) {
  const parts = [];
  if (placeholder) {
    parts.push(`<option value="">${escapeHtml(placeholder)}</option>`);
  }
  items.forEach((item) => {
    const value = item?.[valueKey];
    const label = item?.[labelKey] ?? item?.name ?? "";
    const isSelected = String(selected ?? "") === String(value ?? "");
    parts.push(
      `<option value="${escapeHtml(value)}"${isSelected ? " selected" : ""}>${escapeHtml(
        label
      )}</option>`
    );
  });
  return parts.join("");
}

export function emptyState({ iconName = "inbox", title, text, actionHtml = "" }) {
  return `<div class="empty-state">
    <div class="empty-icon">${icon(iconName, 24)}</div>
    <h3>${escapeHtml(title)}</h3>
    ${text ? `<p>${escapeHtml(text)}</p>` : ""}
    ${actionHtml}
  </div>`;
}

export function errorState(message, { retry = true } = {}) {
  return `<div class="error-state" role="alert">
    <div class="row" style="align-items:flex-start">
      <span class="icon">${icon("alert-circle")}</span>
      <div>
        <strong style="display:block">Something went wrong</strong>
        <span>${escapeHtml(message)}</span>
      </div>
    </div>
    ${
      retry
        ? `<button type="button" class="btn btn-secondary btn-sm" data-action="retry">${icon(
            "refresh-cw",
            15
          )}<span>Try again</span></button>`
        : ""
    }
  </div>`;
}

export function renderError(container, message, onRetry) {
  if (!container) return;
  container.innerHTML = errorState(message, { retry: Boolean(onRetry) });
  if (onRetry) {
    container.querySelector('[data-action="retry"]')?.addEventListener("click", onRetry);
  }
}

export function skeletonCards(count = 4) {
  return Array.from({ length: count })
    .map(() => '<div class="skeleton skeleton-card"></div>')
    .join("");
}

export function friendlyError(error) {
  if (!error) return "An unexpected error occurred.";
  if (error.code === "network_error") {
    return "Cannot reach the server. Check your connection and try again.";
  }
  if (error.status === 403 && error.code === "csrf_failed") {
    return "Your security token expired. Refresh the page and try again.";
  }
  return error.message || "An unexpected error occurred.";
}

let toastContainer = null;

function ensureToastContainer() {
  if (!toastContainer || !toastContainer.isConnected) {
    toastContainer = document.createElement("div");
    toastContainer.className = "toast-container";
    toastContainer.setAttribute("aria-live", "polite");
    document.body.appendChild(toastContainer);
  }
  return toastContainer;
}

export function toast(message, type = "success", title = "") {
  const container = ensureToastContainer();
  const node = document.createElement("div");
  node.className = `toast toast-${type}`;
  node.setAttribute("role", type === "error" ? "alert" : "status");

  const symbol = type === "success" ? "✓" : type === "error" ? "!" : "i";
  const text = document.createElement("div");
  text.className = "toast-message";
  if (title) {
    const strong = document.createElement("strong");
    strong.textContent = title;
    strong.style.display = "block";
    strong.style.marginBottom = "2px";
    text.appendChild(strong);
  }
  const body = document.createElement("span");
  body.textContent = message;
  text.appendChild(body);

  const iconBox = document.createElement("span");
  iconBox.className = "toast-icon";
  iconBox.textContent = symbol;

  const close = document.createElement("button");
  close.type = "button";
  close.className = "toast-close";
  close.setAttribute("aria-label", "Dismiss notification");
  close.textContent = "×";

  node.append(iconBox, text, close);
  container.appendChild(node);

  const remove = () => {
    if (!node.isConnected) return;
    node.style.opacity = "0";
    node.style.transform = "translateY(6px)";
    node.style.transition = "opacity 150ms ease, transform 150ms ease";
    setTimeout(() => node.remove(), 160);
  };

  close.addEventListener("click", remove);
  setTimeout(remove, 5200);
  return node;
}

export function confirmDialog({
  title = "Are you sure?",
  message = "",
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
} = {}) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "modal";

    const header = document.createElement("div");
    header.className = "modal-header";
    const headingWrap = document.createElement("div");
    const heading = document.createElement("h2");
    heading.textContent = title;
    headingWrap.appendChild(heading);
    header.appendChild(headingWrap);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "modal-close";
    closeBtn.setAttribute("aria-label", "Close dialog");
    closeBtn.innerHTML = icon("x", 18);
    header.appendChild(closeBtn);

    const body = document.createElement("div");
    body.className = "modal-body";
    const paragraph = document.createElement("p");
    paragraph.className = "muted";
    paragraph.style.fontSize = "0.9rem";
    paragraph.textContent = message;
    body.appendChild(paragraph);

    const footer = document.createElement("div");
    footer.className = "modal-footer";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "btn btn-secondary";
    cancel.textContent = cancelLabel;
    const confirm = document.createElement("button");
    confirm.type = "button";
    confirm.className = `btn ${danger ? "btn-danger" : "btn-primary"}`;
    confirm.textContent = confirmLabel;
    footer.append(cancel, confirm);

    dialog.append(header, body, footer);
    document.body.appendChild(dialog);

    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
      dialog.close();
      setTimeout(() => dialog.remove(), 0);
    };

    closeBtn.addEventListener("click", () => finish(false));
    cancel.addEventListener("click", () => finish(false));
    confirm.addEventListener("click", () => finish(true));
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      finish(false);
    });
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) finish(false);
    });

    dialog.showModal();
    cancel.focus();
  });
}

export function openModal({
  title,
  subtitle = "",
  content,
  footer = null,
  size = "",
  onClose = null,
} = {}) {
  const dialog = document.createElement("dialog");
  dialog.className = `modal ${size}`.trim();

  const header = document.createElement("div");
  header.className = "modal-header";
  const wrap = document.createElement("div");
  const h2 = document.createElement("h2");
  h2.textContent = title;
  wrap.appendChild(h2);
  if (subtitle) {
    const p = document.createElement("p");
    p.textContent = subtitle;
    wrap.appendChild(p);
  }
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "modal-close";
  closeBtn.setAttribute("aria-label", "Close dialog");
  closeBtn.innerHTML = icon("x", 18);
  header.append(wrap, closeBtn);

  const body = document.createElement("div");
  body.className = "modal-body";
  if (content instanceof Node) {
    body.appendChild(content);
  } else if (typeof content === "string") {
    body.innerHTML = content;
  }

  dialog.append(header, body);
  if (footer instanceof Node) {
    const foot = document.createElement("div");
    foot.className = "modal-footer";
    foot.appendChild(footer);
    dialog.appendChild(foot);
  } else if (typeof footer === "string") {
    const foot = document.createElement("div");
    foot.className = "modal-footer";
    foot.innerHTML = footer;
    dialog.appendChild(foot);
  }

  document.body.appendChild(dialog);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    dialog.close();
    setTimeout(() => dialog.remove(), 0);
    if (typeof onClose === "function") onClose();
  };

  closeBtn.addEventListener("click", close);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) close();
  });

  dialog.showModal();
  const focusable = body.querySelector("input, select, textarea, button");
  focusable?.focus();

  return { dialog, body, close };
}

export function renderPagination(container, meta, onChange) {
  if (!container) return;
  if (!meta || !meta.total) {
    container.innerHTML = "";
    container.classList.add("hidden");
    return;
  }
  container.classList.remove("hidden");

  const { page = 1, pages = 1, total = 0, page_size: pageSize = 10 } = meta;
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);

  const numbers = [];
  const pushPage = (value) => {
    if (!numbers.includes(value) && value >= 1 && value <= pages) numbers.push(value);
  };
  pushPage(1);
  for (let i = page - 1; i <= page + 1; i += 1) pushPage(i);
  pushPage(pages);
  numbers.sort((a, b) => a - b);

  const buttons = [];
  let previous = 0;
  numbers.forEach((value) => {
    if (previous && value - previous > 1) {
      buttons.push('<span class="page-btn" aria-hidden="true">…</span>');
    }
    buttons.push(
      `<button type="button" class="page-btn" data-page="${value}"${
        value === page ? ' aria-current="page"' : ""
      } aria-label="Page ${value}">${value}</button>`
    );
    previous = value;
  });

  container.innerHTML = `
    <span class="pagination-info">Showing ${first}–${last} of ${total}</span>
    <div class="pagination-controls">
      <button type="button" class="page-btn" data-page="${page - 1}" ${
    page <= 1 ? "disabled" : ""
  } aria-label="Previous page">${icon("chevron-left", 15)}</button>
      ${buttons.join("")}
      <button type="button" class="page-btn" data-page="${page + 1}" ${
    page >= pages ? "disabled" : ""
  } aria-label="Next page">${icon("chevron-right", 15)}</button>
    </div>`;

  container.querySelectorAll("button[data-page]").forEach((button) => {
    button.addEventListener("click", () => {
      const target = Number(button.dataset.page);
      if (!Number.isFinite(target) || target < 1 || target > pages || target === page) return;
      onChange?.(target);
    });
  });
}

export function barChart(items, { labelKey = "name", valueKey = "total", max = null } = {}) {
  if (!items?.length) {
    return emptyState({
      iconName: "bar-chart-3",
      title: "No data yet",
      text: "Activity will appear here once complaints are recorded.",
    });
  }
  const safeMax = max || Math.max(...items.map((item) => Number(item[valueKey]) || 0), 1);
  const rows = items.map((item) => {
    const value = Number(item[valueKey]) || 0;
    const width = Math.max(value > 0 ? 3 : 0, Math.round((value / safeMax) * 100));
    return `<div class="chart-row">
      <span class="chart-label" title="${escapeHtml(item[labelKey] || "")}">${escapeHtml(
      item[labelKey] || "Unassigned"
    )}</span>
      <span class="chart-track"><span class="chart-fill" style="width:${width}%"></span></span>
      <span class="chart-value">${value}</span>
    </div>`;
  });
  return `<div class="chart-bars">${rows.join("")}</div>`;
}

export function donutChart(
  items,
  { labelKey = "name", valueKey = "total", colors = [], centerLabel = "Total" } = {}
) {
  const total = items.reduce((sum, item) => sum + (Number(item[valueKey]) || 0), 0);
  if (!items?.length || total === 0) {
    return emptyState({
      iconName: "pie-chart",
      title: "Nothing to chart yet",
      text: "Category distribution will appear once reports are submitted.",
    });
  }

  let cursor = 0;
  const stops = items.map((item, index) => {
    const value = Number(item[valueKey]) || 0;
    const start = cursor;
    cursor += (value / total) * 100;
    const color = colors[index % colors.length] || "#0d5c44";
    return `${color} ${start.toFixed(2)}% ${cursor.toFixed(2)}%`;
  });

  const legend = items
    .map((item, index) => {
      const color = colors[index % colors.length] || "#0d5c44";
      return `<div class="legend-item">
        <span class="legend-dot" style="background:${color}"></span>
        <span>${escapeHtml(item[labelKey] || "")}</span>
        <span class="legend-value">${Number(item[valueKey]) || 0}</span>
      </div>`;
    })
    .join("");

  return `<div class="donut-wrap">
    <div class="donut" style="background: conic-gradient(${stops.join(",")})">
      <div class="donut-center"><div><strong>${total}</strong><span>${escapeHtml(
    centerLabel
  )}</span></div></div>
    </div>
    <div class="donut-legend">${legend}</div>
  </div>`;
}

export function legendItems(items, { labelKey = "name", valueKey = "total", colors = [] } = {}) {
  return items
    .map((item, index) => {
      const color = colors[index % colors.length] || "#0d5c44";
      return `<div class="legend-item">
        <span class="legend-dot" style="background:${color}"></span>
        <span>${escapeHtml(item[labelKey] || "")}</span>
        <span class="legend-value">${Number(item[valueKey]) || 0}</span>
      </div>`;
    })
    .join("");
}

export function detailRows(rows) {
  return rows
    .map(
      ([label, value]) => `<div class="stat-line">
        <span class="stat-name"><span>${escapeHtml(label)}</span></span>
        <strong>${value}</strong>
      </div>`
    )
    .join("");
}
