import { api } from "./api.js";
import {
  barChart,
  donutChart,
  emptyState,
  friendlyError,
  icon,
  priorityBadge,
  renderError,
  renderPagination,
  statusBadge,
} from "./components.js";
import {
  CATEGORY_COLORS,
  PAGE_TITLES,
  PRIORITY_LABELS,
  PRIORITY_ORDER,
  STATUS_COLORS,
  STATUS_LABELS,
  STATUS_ORDER,
} from "./config.js";
import { initProtectedPage } from "./shell.js";
import {
  openRejectDialog,
  openResolveDialog,
  openReviewDialog,
  openWorkAssignmentDialog,
} from "./complaints.js";
import {
  debounce,
  escapeHtml,
  formatDate,
  formatDateTime,
  formatMinutes,
  timeAgo,
} from "./util.js";

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function locationText(complaint) {
  return [
    complaint.building?.name,
    complaint.campus_area?.name,
    complaint.floor?.name,
    complaint.room_area,
  ]
    .filter(Boolean)
    .join(" · ");
}

function complaintTable(items, { emptyTitle, emptyText, actionLabel = "View" } = {}) {
  if (!items?.length) {
    return emptyState({
      iconName: "clipboard-list",
      title: emptyTitle || "No reports yet",
      text: emptyText || "New reports will appear here as they are submitted.",
    });
  }
  return `<div class="table-wrap">
    <table class="data-table">
      <thead>
        <tr>
          <th>Report</th>
          <th>Location</th>
          <th>Status</th>
          <th>Priority</th>
          <th>Submitted</th>
          <th><span class="sr-only">Actions</span></th>
        </tr>
      </thead>
      <tbody>
        ${items
          .map(
            (item) => `<tr>
              <td>
                <a class="cell-main" href="/pages/complaint-detail.html?id=${item.id}">${escapeHtml(
              item.title
            )}</a>
                <div class="cell-sub mono">${escapeHtml(item.reference)}</div>
              </td>
              <td>
                <div style="font-size:0.82rem">${escapeHtml(item.building?.name || "—")}</div>
                <div class="cell-sub">${escapeHtml(
                  [item.campus_area?.name, item.floor?.name, item.room_area]
                    .filter(Boolean)
                    .join(" · ") || "—"
                )}</div>
              </td>
              <td>${statusBadge(item.status)}</td>
              <td>${priorityBadge(item.priority)}</td>
              <td>
                <div style="font-size:0.82rem" title="${escapeHtml(formatDateTime(item.created_at))}">${escapeHtml(
              formatDate(item.created_at)
            )}</div>
                <div class="cell-sub">${escapeHtml(timeAgo(item.created_at))}</div>
              </td>
              <td>
                <a class="btn btn-ghost btn-sm" href="/pages/complaint-detail.html?id=${item.id}">${escapeHtml(
              actionLabel
            )} ${icon("arrow-right", 14)}</a>
              </td>
            </tr>`
          )
          .join("")}
      </tbody>
    </table>
  </div>`;
}

function statusChips(counts) {
  return `<div class="summary-chips">
    ${STATUS_ORDER.map(
      (status) => `<span class="summary-chip">
        <span class="legend-dot" style="background:${STATUS_COLORS[status]}"></span>
        ${escapeHtml(STATUS_LABELS[status])} <strong>${Number(counts[status]) || 0}</strong>
      </span>`
    ).join("")}
  </div>`;
}

/* --------------------------------------------------------------------------
   User dashboard
-------------------------------------------------------------------------- */

async function initUserDashboard() {
  const ctx = await initProtectedPage({
    active: "user-dashboard",
    roles: ["user"],
    title: PAGE_TITLES["user-dashboard"][0],
    subtitle: PAGE_TITLES["user-dashboard"][1],
    actionsHtml: `<a class="btn btn-primary btn-sm" href="/pages/complaint-create.html">${icon(
      "plus",
      16
    )}<span class="btn-label">Report waste</span></a>`,
  });
  if (!ctx) return;
  const { user } = ctx;

  const welcome = document.getElementById("welcome-root");
  const statsRoot = document.getElementById("stats-root");
  const overviewRoot = document.getElementById("status-overview");
  const listRoot = document.getElementById("reports-root");
  const paginationRoot = document.getElementById("reports-pagination");
  const filterBar = document.getElementById("reports-filters");
  const statusFilter = document.getElementById("filter-status");
  const searchInput = document.getElementById("filter-search");
  const clearFilter = document.getElementById("clear-filters");

  const state = { page: 1, pageSize: 8, status: "", search: "" };
  let stats = null;

  if (welcome) {
    welcome.innerHTML = `<div>
      <h2>${greeting()}, ${escapeHtml(user.full_name.split(" ")[0])}</h2>
      <p>Spotted waste on campus? Report it and follow the cleanup from start to finish.</p>
    </div>
    <a class="btn btn-primary" href="/pages/complaint-create.html">${icon(
      "camera",
      17
    )}<span>Report an issue</span></a>`;
  }

  const loadStats = async () => {
    try {
      stats = await api.get("/dashboard/user");
    } catch (error) {
      if (statsRoot) renderError(statsRoot, friendlyError(error), loadStats);
      return;
    }
    if (!statsRoot) return;
    const open = stats.submitted + stats.under_review + stats.in_progress;
    statsRoot.innerHTML = `
      <article class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">Total reports</span><span class="kpi-icon">${icon(
          "clipboard-list",
          17
        )}</span></div>
        <div class="kpi-value">${stats.total}</div>
        <div class="kpi-foot">All reports you have submitted</div>
      </article>
      <article class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">Open</span><span class="kpi-icon amber">${icon(
          "clock",
          17
        )}</span></div>
        <div class="kpi-value">${open}</div>
        <div class="kpi-foot">${stats.submitted} awaiting review · ${stats.under_review} under review</div>
      </article>
      <article class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">In progress</span><span class="kpi-icon blue">${icon(
          "activity",
          17
        )}</span></div>
        <div class="kpi-value">${stats.in_progress}</div>
        <div class="kpi-foot">Work currently underway</div>
      </article>
      <article class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">Resolved</span><span class="kpi-icon green">${icon(
          "check-circle",
          17
        )}</span></div>
        <div class="kpi-value">${stats.resolved}</div>
        <div class="kpi-foot">Cleaned up and closed</div>
      </article>`;

    if (overviewRoot) {
      const items = STATUS_ORDER.map((status) => ({
        name: STATUS_LABELS[status],
        total: stats[status],
      }));
      const colors = STATUS_ORDER.map((status) => STATUS_COLORS[status]);
      overviewRoot.innerHTML = `${donutChart(items, {
        colors,
        centerLabel: "Reports",
      })}
        <div class="summary-chips" style="margin:16px 0 0">
          <span class="summary-chip">${icon("inbox", 14)} ${stats.total} total</span>
          <span class="summary-chip">${icon("check-check", 14)} ${stats.resolved} resolved</span>
        </div>`;
    }
  };

  const loadReports = async () => {
    if (!listRoot) return;
    listRoot.innerHTML = `<div class="stack">${Array.from({ length: 4 })
      .map(
        () =>
          '<div class="skeleton-row"><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span></div>'
      )
      .join("")}</div>`;
    try {
      const params = new URLSearchParams({
        page: state.page,
        page_size: state.pageSize,
      });
      if (state.status) params.set("status", state.status);
      if (state.search) params.set("search", state.search);
      const data = await api.get(`/complaints/mine?${params.toString()}`);
      listRoot.innerHTML = complaintTable(data.items, {
        emptyTitle: state.search || state.status ? "No matching reports" : "No reports yet",
        emptyText:
          state.search || state.status
            ? "Try clearing the filters to see all of your reports."
            : "When you report a waste issue, it will appear here with live status updates.",
      });
      renderPagination(paginationRoot, data, (page) => {
        state.page = page;
        loadReports();
      });
    } catch (error) {
      renderError(listRoot, friendlyError(error), loadReports);
      if (paginationRoot) paginationRoot.innerHTML = "";
    }
  };

  await Promise.all([loadStats(), loadReports()]);

  const applyFilters = () => {
    state.status = statusFilter?.value || "";
    state.search = searchInput?.value.trim() || "";
    state.page = 1;
    loadReports();
  };

  statusFilter?.addEventListener("change", applyFilters);
  searchInput?.addEventListener("input", debounce(applyFilters, 320));
  filterBar?.addEventListener("submit", (event) => {
    event.preventDefault();
    applyFilters();
  });
  clearFilter?.addEventListener("click", () => {
    if (statusFilter) statusFilter.value = "";
    if (searchInput) searchInput.value = "";
    applyFilters();
  });
}

async function initFilterableComplaintList({
  ctx,
  listRootId,
  paginationRootId,
  filterBarId,
  pageSize = 10,
  emptyTitle,
  emptyText,
  rowExtras,
  onLoaded,
}) {
  const listRoot = document.getElementById(listRootId);
  const paginationRoot = document.getElementById(paginationRootId);
  const filterBar = document.getElementById(filterBarId);
  const searchInput = document.getElementById("filter-search");
  const statusFilter = document.getElementById("filter-status");
  const prioritySelect = document.getElementById("filter-priority");
  const categorySelect = document.getElementById("filter-category");
  const buildingSelect = document.getElementById("filter-building");
  const clearButton = document.getElementById("clear-filters");

  const state = { page: 1, pageSize, items: [] };

  if (statusFilter) {
    statusFilter.innerHTML = `<option value="">All statuses</option>${STATUS_ORDER.map(
      (value) => `<option value="${value}">${escapeHtml(STATUS_LABELS[value])}</option>`
    ).join("")}`;
  }
  if (prioritySelect) {
    prioritySelect.innerHTML = `<option value="">All priorities</option>${PRIORITY_ORDER.map(
      (value) => `<option value="${value}">${escapeHtml(PRIORITY_LABELS[value])}</option>`
    ).join("")}`;
  }

  let categories = [];
  let buildings = [];
  try {
    const [categoryData, buildingData] = await Promise.all([
      api.get("/config/reference"),
      api.get("/config/reference"),
    ]);
    categories = categoryData.categories || [];
    buildings = buildingData.buildings || [];
  } catch {
    categories = [];
    buildings = [];
  }

  const load = async () => {
    if (!listRoot) return;
    const query = new URLSearchParams({
      page: state.page,
      page_size: state.pageSize,
      sort_by: "created_at",
      sort_dir: "desc",
    });
    const values = {
      search: searchInput?.value.trim(),
      status: statusFilter?.value,
      priority: prioritySelect?.value,
      category_id: categorySelect?.value,
      building_id: buildingSelect?.value,
    };
    Object.entries(values).forEach(([key, value]) => {
      if (value) query.set(key, value);
    });
    try {
      const data = await api.get(`/complaints?${query.toString()}`);
      state.items = data.items;
      listRoot.innerHTML = data.items.length
        ? `<div class="table-wrap"><table class="data-table">
            <thead><tr>
              <th>Report</th><th>Location</th><th>Assigned to</th>
              <th>Status</th><th>Priority</th><th>Submitted</th><th></th>
            </tr></thead>
            <tbody>${data.items
              .map((item) => complaintRow(item, ctx.user, rowExtras))
              .join("")}</tbody>
          </table></div>`
        : emptyState({
            iconName: "clipboard-list",
            title: emptyTitle || "No complaints match these filters",
            text: emptyText || "Try clearing filters or broadening your search.",
          });
      renderPagination(paginationRoot, data, (page) => {
        state.page = page;
        load();
      });
      listRoot.querySelectorAll("[data-row-action]").forEach((button) => {
        const item = state.items.find(
          (entry) => String(entry.id) === String(button.dataset.complaintId)
        );
        if (!item) return;
        button.addEventListener("click", () => {
          button.dataset.rowAction.split(",").forEach((handler) => {
            if (handler === "work-assignment") {
              openWorkAssignmentDialog({
                complaint: item,
                reload: async () => {
                  await load();
                  onLoaded?.();
                },
              });
            } else if (handler === "resolve") {
              openResolveDialog({
                complaint: item,
                reload: async () => {
                  await load();
                  onLoaded?.();
                },
              });
            } else if (handler === "review") {
              openReviewDialog({
                complaint: item,
                reload: async () => {
                  await load();
                  onLoaded?.();
                },
              });
            } else if (handler === "reject") {
              openRejectDialog({
                complaint: item,
                reload: async () => {
                  await load();
                  onLoaded?.();
                },
              });
            }
          });
        });
      });
    } catch (error) {
      renderError(listRoot, friendlyError(error), load);
      if (paginationRoot) paginationRoot.innerHTML = "";
    }
  };

  const applyFilters = () => {
    state.page = 1;
    load();
  };

  if (categorySelect) {
    categorySelect.innerHTML = `<option value="">All categories</option>${categories
      .map((item) => `<option value="${item.id}">${escapeHtml(item.name)}</option>`)
      .join("")}`;
  }
  if (buildingSelect) {
    buildingSelect.innerHTML = `<option value="">All buildings</option>${buildings
      .map((item) => `<option value="${item.id}">${escapeHtml(item.name)}</option>`)
      .join("")}`;
  }

  searchInput?.addEventListener("input", debounce(applyFilters, 350));
  [statusFilter, prioritySelect, categorySelect, buildingSelect].forEach((select) =>
    select?.addEventListener("change", applyFilters)
  );
  filterBar?.addEventListener("submit", (event) => {
    event.preventDefault();
    applyFilters();
  });
  clearButton?.addEventListener("click", () => {
    if (searchInput) searchInput.value = "";
    [statusFilter, prioritySelect, categorySelect, buildingSelect].forEach((select) => {
      if (select) select.value = "";
    });
    if (searchInput) searchInput.value = "";
    applyFilters();
  });

  await load();
}

function complaintRow(item, user, rowExtras) {
  const canOperate =
    user.role === "facility_manager" || user.role === "super_admin";
  const actions = [];
  if (canOperate && ["submitted", "under_review", "in_progress"].includes(item.status)) {
    if (user.role === "facility_manager" && item.status !== "in_progress") {
      actions.push({ action: "work-assignment", label: complaintRowLabels.workAssignment(item) });
    }
    if (item.status === "submitted") {
      actions.push({ action: "review", label: "Review" });
    }
    if (item.status === "in_progress") {
      actions.push({ action: "resolve", label: "Resolve" });
    }
    if (["submitted", "under_review"].includes(item.status)) {
      actions.push({ action: "reject", label: "Reject" });
    }
  }
  const extraHtml = rowExtras ? rowExtras(item) : "";
  return `<tr>
    <td>
      <a class="cell-main" href="/pages/complaint-detail.html?id=${item.id}">${escapeHtml(
    item.title
  )}</a>
      <div class="cell-sub mono">${escapeHtml(item.reference)}</div>
    </td>
    <td>
      <div style="font-size:0.82rem">${escapeHtml(item.building?.name || "—")}</div>
      <div class="cell-sub">${escapeHtml(
        [item.campus_area?.name, item.floor?.name, item.room_area].filter(Boolean).join(" · ") ||
          "—"
      )}</div>
    </td>
    <td style="font-size:0.82rem">${escapeHtml(item.assigned_to || "Unassigned")}</td>
    <td>${statusBadge(item.status)}</td>
    <td>${priorityBadge(item.priority)}</td>
    <td>
      <div style="font-size:0.8rem" title="${escapeHtml(formatDateTime(item.created_at))}">${escapeHtml(
    formatDate(item.created_at)
  )}</div>
      <div class="cell-sub">${escapeHtml(timeAgo(item.created_at))}</div>
    </td>
    <td>
      <div class="table-actions">
        <a class="btn btn-ghost btn-sm" href="/pages/complaint-detail.html?id=${item.id}">View</a>
        ${actions
          .map(
            (action) =>
              `<button type="button" class="btn btn-soft btn-sm" data-row-action="${action.action}" data-complaint-id="${item.id}">${escapeHtml(
                action.label
              )}</button>`
          )
          .join("")}
        ${extraHtml}
      </div>
    </td>
  </tr>`;
}

const complaintRowLabels = {
  workAssignment: (item) => (item.assigned_to ? "Reassign" : "Assign work"),
};

/* --------------------------------------------------------------------------
   Facility Manager dashboard
-------------------------------------------------------------------------- */

async function initFMDashboard() {
  const ctx = await initProtectedPage({
    active: "facility-manager-dashboard",
    roles: ["facility_manager"],
    title: PAGE_TITLES["facility-manager-dashboard"][0],
    subtitle: PAGE_TITLES["facility-manager-dashboard"][1],
    actionsHtml: `<a class="btn btn-primary btn-sm" href="/pages/facility-manager-complaints.html">${icon(
      "clipboard-list",
      16
    )}<span class="btn-label">Manage complaints</span></a>`,
  });
  if (!ctx) return;
  const { user } = ctx;

  const welcome = document.getElementById("welcome-root");
  const statsRoot = document.getElementById("stats-root");
  const overviewRoot = document.getElementById("status-overview");
  const listRoot = document.getElementById("reports-root");
  const paginationRoot = document.getElementById("reports-pagination");

  const state = { page: 1, pageSize: 8 };

  if (welcome) {
    welcome.innerHTML = `<div>
      <h2>${greeting()}, ${escapeHtml(user.full_name.split(" ")[0])}</h2>
      <p>Work on the reports the admin assigned to you and record cleaning crew assignments.</p>
    </div>
    <span class="chip" style="border-color:rgba(255,255,255,.2);background:rgba(255,255,255,.1);color:#fff">${icon(
      "briefcase",
      15
    )} ${escapeHtml(user.department_name || "Your department")}</span>`;
  }

  const loadStats = async () => {
    let stats;
    try {
      stats = await api.get("/dashboard/facility-manager");
    } catch (error) {
      if (statsRoot) renderError(statsRoot, friendlyError(error), loadStats);
      return;
    }
    if (!statsRoot) return;
    const open = stats.submitted + stats.under_review + stats.in_progress;
    statsRoot.innerHTML = `
      <article class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">Assigned to you</span><span class="kpi-icon">${icon(
          "clipboard-list",
          17
        )}</span></div>
        <div class="kpi-value">${stats.total}</div>
        <div class="kpi-foot">All complaints the admin assigned to you</div>
      </article>
      <article class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">Open</span><span class="kpi-icon amber">${icon(
          "clock",
          17
        )}</span></div>
        <div class="kpi-value">${open}</div>
        <div class="kpi-foot">${stats.submitted} new · ${stats.under_review} under review</div>
      </article>
      <article class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">In progress</span><span class="kpi-icon blue">${icon(
          "activity",
          17
        )}</span></div>
        <div class="kpi-value">${stats.in_progress}</div>
        <div class="kpi-foot">${stats.high_priority_open} high priority open</div>
      </article>
      <article class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">Resolved</span><span class="kpi-icon green">${icon(
          "check-circle",
          17
        )}</span></div>
        <div class="kpi-value">${stats.resolved}</div>
        <div class="kpi-foot">${stats.rejected} rejected</div>
      </article>`;

    if (overviewRoot) {
      const items = STATUS_ORDER.map((status) => ({
        name: STATUS_LABELS[status],
        total: stats[status],
      }));
      const colors = STATUS_ORDER.map((status) => STATUS_COLORS[status]);
      overviewRoot.innerHTML = `${donutChart(items, { colors, centerLabel: "Complaints" })}
        <div class="summary-chips" style="margin:16px 0 0">
          <span class="summary-chip">${icon("inbox", 14)} ${stats.total} total</span>
          <span class="summary-chip">${icon("check-check", 14)} ${stats.resolved} resolved</span>
        </div>`;
    }
  };

  const loadReports = async () => {
    if (!listRoot) return;
    listRoot.innerHTML = `<div class="stack">${Array.from({ length: 4 })
      .map(
        () =>
          '<div class="skeleton-row"><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span></div>'
      )
      .join("")}</div>`;
    try {
      const data = await api.get(
        `/complaints?page=${state.page}&page_size=${state.pageSize}`
      );
      listRoot.innerHTML = data.items.length
        ? complaintTable(data.items, { actionLabel: "Open" })
        : emptyState({
            iconName: "clipboard-list",
            title: "No complaints yet",
            text: "Reports the admin assigns to you will appear here.",
          });
      if (paginationRoot) {
        renderPagination(paginationRoot, data, (page) => {
          state.page = page;
          loadReports();
        });
      }
    } catch (error) {
      renderError(listRoot, friendlyError(error), loadReports);
    }
  };

  await Promise.all([loadStats(), loadReports()]);
}

/* --------------------------------------------------------------------------
   Facility Manager complaints queue
-------------------------------------------------------------------------- */

async function initFMComplaints() {
  const ctx = await initProtectedPage({
    active: "fm-complaints",
    roles: ["facility_manager"],
    title: PAGE_TITLES["facility-manager-complaints"][0],
    subtitle: PAGE_TITLES["facility-manager-complaints"][1],
  });
  if (!ctx) return;
  const { user } = ctx;

  const summaryRoot = document.getElementById("summary-root");
  const loadSummary = async () => {
    if (!summaryRoot) return;
    try {
      const stats = await api.get("/dashboard/facility-manager");
      const open = stats.submitted + stats.under_review + stats.in_progress;
      summaryRoot.innerHTML = `<span class="summary-chip">${icon(
        "inbox",
        14
      )} ${stats.total} total</span>
        <span class="summary-chip">${icon("clock", 14)} ${open} open</span>
        <span class="summary-chip">${icon("activity", 14)} ${stats.in_progress} in progress</span>`;
    } catch {
      summaryRoot.innerHTML = "";
    }
  };

  await initFilterableComplaintList({
    ctx,
    listRootId: "complaints-root",
    paginationRootId: "complaints-pagination",
    filterBarId: "complaints-filters",
    emptyTitle: "No complaints match these filters",
    emptyText: "Try clearing filters or broadening your search.",
    rowExtras: null,
    onLoaded: loadSummary,
  });
  await loadSummary();
}



async function initSuperAdminDashboard() {
  const ctx = await initProtectedPage({
    active: "super-admin-dashboard",
    roles: ["super_admin"],
    title: PAGE_TITLES["super-admin-dashboard"][0],
    subtitle: PAGE_TITLES["super-admin-dashboard"][1],
    actionsHtml: `<a class="btn btn-primary btn-sm" href="/pages/admin-complaints.html">${icon(
      "clipboard-list",
      16
    )}<span class="btn-label">Manage complaints</span></a>`,
  });
  if (!ctx) return;
  const { user } = ctx;

  const welcome = document.getElementById("welcome-root");
  const statsRoot = document.getElementById("stats-root");
  const statusRoot = document.getElementById("status-chips");
  const recentRoot = document.getElementById("recent-root");
  const workloadRoot = document.getElementById("workload-root");
  const categoryRoot = document.getElementById("category-root");
  const hotspotRoot = document.getElementById("hotspot-root");

  if (welcome) {
    welcome.innerHTML = `<div>
      <h2>${greeting()}, ${escapeHtml(user.full_name.split(" ")[0])}</h2>
      <p>Here is how campus waste operations are moving today.</p>
    </div>
    <a class="btn btn-primary" href="/pages/admin-complaints.html?unassigned=true">${icon(
      "user-plus",
      17
    )}<span>Assign new reports</span></a>`;
  }

  const load = async () => {
    if (statsRoot) {
      statsRoot.innerHTML = Array.from({ length: 4 })
        .map(() => '<div class="skeleton skeleton-card"></div>')
        .join("");
    }
    let data;
    try {
      data = await api.get("/dashboard/super-admin");
    } catch (error) {
      if (statsRoot) renderError(statsRoot, friendlyError(error), load);
      return;
    }

    if (statsRoot) {
      statsRoot.innerHTML = `
        <article class="kpi-card">
          <div class="kpi-top"><span class="kpi-label">Total complaints</span><span class="kpi-icon">${icon(
            "clipboard-list",
            17
          )}</span></div>
          <div class="kpi-value">${data.total}</div>
          <div class="kpi-foot">${data.unassigned} unassigned · ${data.in_progress} in progress</div>
        </article>
        <article class="kpi-card">
          <div class="kpi-top"><span class="kpi-label">High &amp; urgent open</span><span class="kpi-icon red">${icon(
            "alert-triangle",
            17
          )}</span></div>
          <div class="kpi-value">${data.high_urgent_open}</div>
          <div class="kpi-foot">Needs prompt attention</div>
        </article>
        <article class="kpi-card">
          <div class="kpi-top"><span class="kpi-label">Resolution rate</span><span class="kpi-icon green">${icon(
            "trending-up",
            17
          )}</span></div>
          <div class="kpi-value">${data.resolution_rate}%</div>
          <div class="kpi-foot">${data.resolved} of ${data.total} reports closed</div>
        </article>
        <article class="kpi-card">
          <div class="kpi-top"><span class="kpi-label">Avg resolution</span><span class="kpi-icon blue">${icon(
            "clock",
            17
          )}</span></div>
          <div class="kpi-value">${escapeHtml(formatMinutes(data.avg_resolution_minutes))}</div>
          <div class="kpi-foot">From submission to resolved</div>
        </article>`;
    }

    if (statusRoot) statusRoot.innerHTML = statusChips(data);

    if (recentRoot) {
      recentRoot.innerHTML = complaintTable(data.recent, {
        emptyTitle: "No complaints yet",
        emptyText: "New reports will appear here as soon as users submit them.",
        actionLabel: "Open",
      });
    }

    if (workloadRoot) {
      const workload = data.department_workload || [];
      workloadRoot.innerHTML = barChart(workload, {
        labelKey: "department_name",
        valueKey: "open_complaints",
      });
    }

    if (categoryRoot) {
      const categories = (data.category_distribution || []).filter((item) => item.total > 0);
      categoryRoot.innerHTML = donutChart(
        categories.map((item) => ({
          name: item.category_name,
          total: item.total,
        })),
        {
          colors: CATEGORY_COLORS,
          centerLabel: "Reports",
        }
      );
    }

    if (hotspotRoot) {
      const hotspots = (data.hotspots || []).slice(0, 6);
      hotspotRoot.innerHTML = hotspots.length
        ? `<div class="hotspot-list">${hotspots
            .map(
              (item, index) => `<div class="hotspot-item">
                <span class="hotspot-rank">${index + 1}</span>
                <div class="hotspot-body">
                  <div class="hotspot-name">${escapeHtml(item.building_name)}${
                item.area_name ? ` · ${escapeHtml(item.area_name)}` : ""
              }</div>
                  <div class="hotspot-sub">${escapeHtml(item.room_area)} · ${item.open_complaints} open</div>
                </div>
                <div class="hotspot-count">${item.total}</div>
              </div>`
            )
            .join("")}</div>`
        : emptyState({
            iconName: "map-pin",
            title: "No hotspots yet",
            text: "Locations will be ranked here as reports come in.",
          });
    }
  };

  await load();
}

/* --------------------------------------------------------------------------
   Entry points
-------------------------------------------------------------------------- */
const page = document.body.dataset.page;
const initByPage = {
  "user-dashboard": initUserDashboard,
  "facility-manager-dashboard": initFMDashboard,
  "facility-manager-complaints": initFMComplaints,
  "super-admin-dashboard": initSuperAdminDashboard,
};
if (initByPage[page]) initByPage[page]();
