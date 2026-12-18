import { api, downloadFile } from "./api.js";
import {
  barChart,
  donutChart,
  emptyState,
  friendlyError,
  icon,
  renderError,
  toast,
} from "./components.js";
import {
  CATEGORY_COLORS,
  PAGE_TITLES,
  STATUS_COLORS,
  STATUS_LABELS,
  STATUS_ORDER,
} from "./config.js";
import { initProtectedPage } from "./shell.js";
import {
  escapeHtml,
  formatDate,
  formatMinutes,
  setButtonLoading,
} from "./util.js";

async function initReports() {
  const ctx = await initProtectedPage({
    active: "admin-reports",
    roles: ["super_admin"],
    title: PAGE_TITLES["admin-reports"][0],
    subtitle: PAGE_TITLES["admin-reports"][1],
    actionsHtml: `<button type="button" class="btn btn-primary btn-sm" id="export-report">${icon(
      "download",
      16
    )}<span class="btn-label">Export CSV</span></button>`,
  });
  if (!ctx) return;

  const statsRoot = document.getElementById("report-stats");
  const statusRoot = document.getElementById("report-status-chips");
  const departmentRoot = document.getElementById("department-chart");
  const categoryRoot = document.getElementById("category-chart");
  const hotspotRoot = document.getElementById("hotspot-list");
  const performanceRoot = document.getElementById("performance-root");
  const filterForm = document.getElementById("report-filters");
  const dateFrom = document.getElementById("filter-date-from");
  const dateTo = document.getElementById("filter-date-to");
  const clearButton = document.getElementById("clear-filters");
  const exportButton = document.getElementById("export-report");
  const updatedNote = document.getElementById("report-updated");

  const params = new URLSearchParams(window.location.search);
  if (dateFrom && params.get("date_from")) dateFrom.value = params.get("date_from");
  if (dateTo && params.get("date_to")) dateTo.value = params.get("date_to");

  const syncUrl = () => {
    const next = new URLSearchParams(window.location.search);
    if (dateFrom?.value) next.set("date_from", dateFrom.value);
    else next.delete("date_from");
    if (dateTo?.value) next.set("date_to", dateTo.value);
    else next.delete("date_to");
    const query = next.toString();
    window.history.replaceState({}, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  };

  const queryString = () => {
    const query = new URLSearchParams();
    if (dateFrom?.value) query.set("date_from", dateFrom.value);
    if (dateTo?.value) query.set("date_to", dateTo.value);
    return query.toString();
  };

  const load = async () => {
    if (dateFrom?.value && dateTo?.value && dateTo.value < dateFrom.value) {
      toast("The end date must be on or after the start date.", "error");
      return;
    }
    syncUrl();
    if (statsRoot) {
      statsRoot.innerHTML = Array.from({ length: 4 })
        .map(() => '<div class="skeleton skeleton-card"></div>')
        .join("");
    }
    if (departmentRoot) departmentRoot.innerHTML = '<div class="skeleton" style="height:180px"></div>';
    if (categoryRoot) categoryRoot.innerHTML = '<div class="skeleton" style="height:180px"></div>';
    if (hotspotRoot) hotspotRoot.innerHTML = '<div class="skeleton" style="height:180px"></div>';

    const query = queryString();
    const suffix = query ? `?${query}` : "";
    let overview;
    let departments;
    let categories;
    let hotspots;
    try {
      [overview, departments, categories, hotspots] = await Promise.all([
        api.get(`/analytics/overview${suffix}`),
        api.get(`/analytics/by-department${suffix}`),
        api.get(`/analytics/by-category${suffix}`),
        api.get(`/analytics/hotspots${query ? `?${query}&limit=8` : "?limit=8"}`),
      ]);
    } catch (error) {
      if (statsRoot) renderError(statsRoot, friendlyError(error), load);
      return;
    }

    if (statsRoot) {
      statsRoot.innerHTML = `
        <article class="kpi-card">
          <div class="kpi-top"><span class="kpi-label">Total reports</span><span class="kpi-icon">${icon(
            "clipboard-list",
            17
          )}</span></div>
          <div class="kpi-value">${overview.total}</div>
          <div class="kpi-foot">${escapeHtml(
            overview.date_from || overview.date_to ? "Within the selected dates" : "All time"
          )}</div>
        </article>
        <article class="kpi-card">
          <div class="kpi-top"><span class="kpi-label">Open reports</span><span class="kpi-icon amber">${icon(
            "clock",
            17
          )}</span></div>
          <div class="kpi-value">${overview.open}</div>
          <div class="kpi-foot">${overview.submitted} new · ${overview.under_review} under review · ${overview.in_progress} in progress</div>
        </article>
        <article class="kpi-card">
          <div class="kpi-top"><span class="kpi-label">Resolution rate</span><span class="kpi-icon green">${icon(
            "trending-up",
            17
          )}</span></div>
          <div class="kpi-value">${overview.resolution_rate}%</div>
          <div class="kpi-foot">${overview.resolved} reports resolved</div>
        </article>
        <article class="kpi-card">
          <div class="kpi-top"><span class="kpi-label">Average resolution</span><span class="kpi-icon blue">${icon(
            "clock",
            17
          )}</span></div>
          <div class="kpi-value">${escapeHtml(
            formatMinutes(overview.avg_resolution_minutes)
          )}</div>
          <div class="kpi-foot">Submission to closure</div>
        </article>`;
    }

    if (statusRoot) {
      statusRoot.innerHTML = `<div class="summary-chips">
        ${STATUS_ORDER.map(
          (status) => `<span class="summary-chip">
            <span class="legend-dot" style="background:${STATUS_COLORS[status]}"></span>
            ${STATUS_LABELS[status]} <strong>${overview[status]}</strong>
          </span>`
        ).join("")}
        <span class="summary-chip">High / urgent open <strong>${
          overview.high_urgent_open
        }</strong></span>
      </div>`;
    }

    if (departmentRoot) {
      departmentRoot.innerHTML = barChart(departments.items, {
        labelKey: "department_name",
        valueKey: "open_complaints",
      });
    }

    if (categoryRoot) {
      const items = categories.items
        .filter((item) => item.total > 0)
        .map((item) => ({ name: item.category_name, total: item.total }));
      categoryRoot.innerHTML = donutChart(items, {
        colors: CATEGORY_COLORS,
        centerLabel: "Reports",
      });
    }

    if (hotspotRoot) {
      hotspotRoot.innerHTML = hotspots.items.length
        ? `<div class="hotspot-list">${hotspots.items
            .map(
              (item, index) => `<div class="hotspot-item">
                <span class="hotspot-rank">${index + 1}</span>
                <div class="hotspot-body">
                  <div class="hotspot-name">${escapeHtml(item.building_name)}${
                item.area_name ? ` · ${escapeHtml(item.area_name)}` : ""
              }</div>
                  <div class="hotspot-sub">${escapeHtml(item.room_area)} · ${
                item.open_complaints
              } open</div>
                </div>
                <span class="hotspot-count">${item.total}</span>
              </div>`
            )
            .join("")}</div>`
        : emptyState({
            iconName: "map-pin",
            title: "No hotspots in this period",
            text: "No complaint locations were recorded for the selected dates.",
          });
    }

    if (performanceRoot) {
      performanceRoot.innerHTML = `
        <div class="stat-line">
          <span class="stat-name">Resolution rate</span>
          <strong>${overview.resolution_rate}%</strong>
        </div>
        <div class="progress" style="margin:8px 0 14px">
          <div class="progress-fill" style="width:${Math.min(
            overview.resolution_rate,
            100
          )}%"></div>
        </div>
        <div class="stat-line"><span class="stat-name">Resolved reports</span><strong>${
          overview.resolved
        }</strong></div>
        <div class="stat-line"><span class="stat-name">Open reports</span><strong>${
          overview.open
        }</strong></div>
        <div class="stat-line"><span class="stat-name">High / urgent open</span><strong>${overview.high_urgent_open}</strong></div>
        <div class="stat-line"><span class="stat-name">Average resolution</span><strong>${escapeHtml(
          formatMinutes(overview.avg_resolution_minutes)
        )}</strong></div>`;
    }

    if (updatedNote) {
      const range =
        dateFrom?.value || dateTo?.value
          ? `${dateFrom?.value ? formatDate(dateFrom.value) : "Beginning"} – ${
              dateTo?.value ? formatDate(dateTo.value) : "Today"
            }`
          : "All time";
      updatedNote.textContent = `${range} · updated just now`;
    }
  };

  const exportCsv = async () => {
    if (dateFrom?.value && dateTo?.value && dateTo.value < dateFrom.value) {
      toast("The end date must be on or after the start date.", "error");
      return;
    }
    setButtonLoading(exportButton, true, "Preparing…");
    try {
      const query = queryString();
      await downloadFile(
        `/reports/complaints.csv${query ? `?${query}` : ""}`,
        "smart-campus-complaints.csv"
      );
      toast("Your CSV export has been downloaded.", "success");
      setButtonLoading(exportButton, false);
    } catch (error) {
      toast(friendlyError(error), "error");
      setButtonLoading(exportButton, false);
    }
  };

  filterForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    load();
  });
  clearButton?.addEventListener("click", () => {
    if (dateFrom) dateFrom.value = "";
    if (dateTo) dateTo.value = "";
    load();
  });
  exportButton?.addEventListener("click", exportCsv);

  await load();
}

if (document.body.dataset.page === "admin-reports") {
  initReports();
}
