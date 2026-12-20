import { api, ApiError } from "./api.js";
import {
  avatar,
  confirmDialog,
  emptyState,
  friendlyError,
  icon,
  openModal,
  optionsHtml,
  priorityBadge,
  renderError,
  renderPagination,
  statusBadge,
  toast,
} from "./components.js";
import {
  PAGE_TITLES,
  PRIORITY_LABELS,
  PRIORITY_ORDER,
  STATUS_LABELS,
  STATUS_ORDER,
} from "./config.js";
import { initProtectedPage } from "./shell.js";
import {
  openAssignManagerDialog,
  openRejectDialog,
  openResolveDialog,
  openReviewDialog,
  openWorkAssignmentDialog,
} from "./complaints.js";
import {
  applyApiFieldErrors,
  clearFieldErrors,
  clearFormAlert,
  isEmail,
  passwordChecks,
  setFieldError,
  setFormAlert,
  validateRequired,
} from "./validation.js";
import {
  debounce,
  escapeHtml,
  formatDate,
  formatDateTime,
  setButtonLoading,
  timeAgo,
} from "./util.js";

function isActiveBadge(active) {
  return active
    ? '<span class="badge status-resolved">Active</span>'
    : '<span class="badge priority-low">Inactive</span>';
}

function textField(
  name,
  label,
  {
    value = "",
    type = "text",
    placeholder = "",
    required = false,
    hint = "",
    min = null,
    max = null,
    step = null,
    autocomplete = "",
  } = {}
) {
  return `<div class="field">
    <label for="field-${name}">${escapeHtml(label)}${
    required ? ' <span class="required">*</span>' : ""
  }</label>
    <input class="input" id="field-${name}" name="${name}" type="${type}" value="${escapeHtml(
    value ?? ""
  )}" placeholder="${escapeHtml(placeholder)}"${required ? " required" : ""}${
    min !== null ? ` min="${min}"` : ""
  }${max !== null ? ` max="${max}"` : ""}${step !== null ? ` step="${step}"` : ""}${
    autocomplete ? ` autocomplete="${autocomplete}"` : ""
  } />
    <div class="field-error" data-error-for="${name}"></div>
    ${hint ? `<div class="field-hint">${escapeHtml(hint)}</div>` : ""}
  </div>`;
}

function textareaField(
  name,
  label,
  { value = "", placeholder = "", required = false, hint = "", rows = 3 } = {}
) {
  return `<div class="field">
    <label for="field-${name}">${escapeHtml(label)}${
    required ? ' <span class="required">*</span>' : ""
  }</label>
    <textarea class="textarea" id="field-${name}" name="${name}" rows="${rows}" placeholder="${escapeHtml(
    placeholder
  )}"${required ? " required" : ""}>${escapeHtml(value ?? "")}</textarea>
    <div class="field-error" data-error-for="${name}"></div>
    ${hint ? `<div class="field-hint">${escapeHtml(hint)}</div>` : ""}
  </div>`;
}

function selectField(
  name,
  label,
  items,
  {
    valueKey = "id",
    labelKey = "name",
    selected = "",
    placeholder = "",
    required = false,
    hint = "",
  } = {}
) {
  return `<div class="field">
    <label for="field-${name}">${escapeHtml(label)}${
    required ? ' <span class="required">*</span>' : ""
  }</label>
    <select class="select" id="field-${name}" name="${name}"${required ? " required" : ""}>
      ${optionsHtml(items, { valueKey, labelKey, selected, placeholder })}
    </select>
    <div class="field-error" data-error-for="${name}"></div>
    ${hint ? `<div class="field-hint">${escapeHtml(hint)}</div>` : ""}
  </div>`;
}

function switchField(name, label, checked, hint = "") {
  return `<div class="field">
    <label class="switch">
      <input type="checkbox" name="${name}"${checked ? " checked" : ""} />
      <span class="switch-track"></span>
      <span>${escapeHtml(label)}</span>
    </label>
    ${hint ? `<div class="field-hint">${escapeHtml(hint)}</div>` : ""}
  </div>`;
}

function statusChips(counts, extraChips = "") {
  return `<div class="summary-chips">${STATUS_ORDER.map(
    (status) => `<span class="summary-chip">${escapeHtml(STATUS_LABELS[status])} <strong>${
      Number(counts[status]) || 0
    }</strong></span>`
  ).join("")}${extraChips}</div>`;
}

function formModal({
  title,
  subtitle = "",
  body,
  submitLabel = "Save",
  submitClass = "btn-primary",
  onSubmit,
  onSuccess,
  successMessage = "Changes saved.",
  size = "modal-lg",
}) {
  const form = document.createElement("form");
  form.className = "modal-form";
  form.noValidate = true;
  form.innerHTML = `<div class="alert hidden" data-form-alert></div>${body}`;

  const footer = document.createElement("div");
  footer.innerHTML = `<button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
    <button type="submit" form="${form.id || "admin-form"}" class="btn ${submitClass}">${escapeHtml(
    submitLabel
  )}</button>`;
  const submit = footer.querySelector('button[type="submit"]');

  const modal = openModal({ title, subtitle, content: form, footer, size });
  form.id = "admin-form";
  submit.setAttribute("form", form.id);
  footer.querySelector("[data-close-modal]")?.addEventListener("click", modal.close);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const alertBox = form.querySelector("[data-form-alert]");
    clearFormAlert(alertBox);
    clearFieldErrors(form);
    setButtonLoading(submit, true, "Saving…");
    try {
      const result = await onSubmit(form);
      modal.close();
      if (successMessage) toast(successMessage, "success");
      if (onSuccess) {
        try {
          await onSuccess(result);
        } catch (error) {
          toast(friendlyError(error), "error");
        }
      }
    } catch (error) {
      setButtonLoading(submit, false);
      if (error instanceof ApiError && error.fieldErrors.length) {
        applyApiFieldErrors(form, error.fieldErrors);
      }
      setFormAlert(alertBox, friendlyError(error), "error");
    }
  });

  return { modal, form, submit };
}

/* ==========================================================================
   Complaints
   ========================================================================== */

async function initAdminComplaints() {
  const ctx = await initProtectedPage({
    active: "admin-complaints",
    roles: ["super_admin"],
    title: PAGE_TITLES["admin-complaints"][0],
    subtitle: PAGE_TITLES["admin-complaints"][1],
    actionsHtml: `<a class="btn btn-primary btn-sm" href="/pages/admin-reports.html">${icon(
      "download",
      16
    )}<span class="btn-label">Export data</span></a>`,
  });
  if (!ctx) return;

  const summaryRoot = document.getElementById("summary-root");
  const listRoot = document.getElementById("complaints-root");
  const paginationRoot = document.getElementById("complaints-pagination");
  const filterForm = document.getElementById("complaints-filters");
  const searchInput = document.getElementById("filter-search");
  const statusSelect = document.getElementById("filter-status");
  const prioritySelect = document.getElementById("filter-priority");
  const departmentSelect = document.getElementById("filter-department");
  const managerSelect = document.getElementById("filter-manager");
  const categorySelect = document.getElementById("filter-category");
  const buildingSelect = document.getElementById("filter-building");
  const clearButton = document.getElementById("clear-filters");
  const filterSelects = [
    statusSelect,
    prioritySelect,
    departmentSelect,
    managerSelect,
    categorySelect,
    buildingSelect,
  ];

  const state = {
    page: 1,
    pageSize: 10,
    items: [],
    departments: [],
    categories: [],
    buildings: [],
  };

  if (statusSelect) {
    statusSelect.innerHTML = optionsHtml(
      STATUS_ORDER.map((value) => ({ value, label: STATUS_LABELS[value] })),
      { valueKey: "value", labelKey: "label", placeholder: "All statuses" }
    );
  }
  if (prioritySelect) {
    prioritySelect.innerHTML = optionsHtml(
      PRIORITY_ORDER.map((value) => ({ value, label: PRIORITY_LABELS[value] })),
      { valueKey: "value", labelKey: "label", placeholder: "All priorities" }
    );
  }

  const params = new URLSearchParams(window.location.search);
  if (params.get("status") && statusSelect) statusSelect.value = params.get("status");

  const loadConfig = async () => {
    const [departments, categories, buildings, managers] = await Promise.all([
      api.get("/admin/departments"),
      api.get("/admin/categories"),
      api.get("/admin/buildings"),
      api.get("/admin/facility-managers"),
    ]);
    state.departments = departments;
    state.categories = categories;
    state.buildings = buildings;
    if (departmentSelect) {
      departmentSelect.innerHTML = optionsHtml(departments, {
        placeholder: "All departments",
      });
    }
    if (managerSelect) {
      managerSelect.innerHTML = `${optionsHtml(
        [{ id: "unassigned", name: "Unassigned" }],
        { placeholder: "All managers" }
      )}${optionsHtml(managers)}`;
      if (params.get("unassigned") === "true") managerSelect.value = "unassigned";
    }
    if (categorySelect) {
      categorySelect.innerHTML = optionsHtml(categories, {
        placeholder: "All categories",
      });
    }
    if (buildingSelect) {
      buildingSelect.innerHTML = optionsHtml(buildings, {
        placeholder: "All buildings",
      });
    }
  };

  const loadSummary = async () => {
    if (!summaryRoot) return;
    try {
      const data = await api.get("/dashboard/super-admin");
      summaryRoot.innerHTML = statusChips(
        data,
        `<span class="summary-chip">Unassigned <strong>${Number(data.unassigned) || 0}</strong></span>`
      );
    } catch {
      summaryRoot.innerHTML = "";
    }
  };

  const buildQuery = () => {
    const query = new URLSearchParams({
      page: state.page,
      page_size: state.pageSize,
      sort_by: "created_at",
      sort_dir: "desc",
    });
    const values = {
      search: searchInput?.value.trim(),
      status: statusSelect?.value,
      priority: prioritySelect?.value,
      department_id: departmentSelect?.value,
      category_id: categorySelect?.value,
      building_id: buildingSelect?.value,
    };
    if (managerSelect?.value === "unassigned") values.unassigned = "true";
    else values.assigned_manager_id = managerSelect?.value;
    Object.entries(values).forEach(([key, value]) => {
      if (value) query.set(key, value);
    });
    return query.toString();
  };

  const loadList = async () => {
    if (!listRoot) return;
    listRoot.innerHTML = `<div class="stack">${Array.from({ length: 5 })
      .map(
        () =>
          '<div class="skeleton-row"><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span></div>'
      )
      .join("")}</div>`;
    try {
      const data = await api.get(`/complaints?${buildQuery()}`);
      state.items = data.items;
      listRoot.innerHTML = data.items.length
        ? `<div class="table-wrap"><table class="data-table">
            <thead><tr>
              <th>Report</th><th>Reporter</th><th>Facility manager</th><th>Cleaning crew</th>
              <th>Status</th><th>Priority</th><th>Submitted</th><th></th>
            </tr></thead>
            <tbody>${data.items
              .map((item) => adminComplaintRow(item))
              .join("")}</tbody>
          </table></div>`
        : emptyState({
            iconName: "clipboard-list",
            title: "No complaints match these filters",
            text: "Try clearing filters or broadening your search.",
          });
      renderPagination(paginationRoot, data, (page) => {
        state.page = page;
        loadList();
      });
      listRoot.querySelectorAll("[data-row-action]").forEach((button) => {
        const complaint = state.items.find(
          (item) => String(item.id) === String(button.dataset.complaintId)
        );
        if (!complaint) return;
        button.addEventListener("click", () => {
          const action = button.dataset.rowAction;
          const options = {
            complaint,
            reload: async () => {
              await Promise.all([loadList(), loadSummary()]);
            },
          };
          if (action === "assign-manager") openAssignManagerDialog(options);
          else if (action === "review") openReviewDialog(options);
          else if (action === "reject") openRejectDialog(options);
          else if (action === "resolve") openResolveDialog(options);
          else if (action === "work-assignment") openWorkAssignmentDialog(options);
        });
      });
    } catch (error) {
      renderError(listRoot, friendlyError(error), loadList);
      if (paginationRoot) paginationRoot.innerHTML = "";
    }
  };

  const applyFilters = () => {
    state.page = 1;
    loadList();
  };

  try {
    await Promise.all([loadConfig(), loadSummary()]);
  } catch (error) {
    renderError(listRoot, friendlyError(error), () => window.location.reload());
    return;
  }
  await loadList();

  searchInput?.addEventListener("input", debounce(applyFilters, 350));
  filterSelects.forEach((select) => select?.addEventListener("change", applyFilters));
  filterForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    applyFilters();
  });
  clearButton?.addEventListener("click", () => {
    if (searchInput) searchInput.value = "";
    filterSelects.forEach((select) => {
      if (select) select.value = "";
    });
    applyFilters();
  });
}

function adminComplaintRow(item) {
  const actions = [];
  if (["submitted", "under_review", "in_progress"].includes(item.status)) {
    actions.push('<button type="button" class="btn btn-primary btn-sm" data-row-action="assign-manager" data-complaint-id="' + item.id + '">' + (item.assigned_manager ? "Reassign" : "Assign") + '</button>');
  }
  if (item.status === "submitted") {
    actions.push('<button type="button" class="btn btn-soft btn-sm" data-row-action="review" data-complaint-id="' + item.id + '">Review</button>');
  }
  if (["submitted", "under_review"].includes(item.status)) {
    actions.push('<button type="button" class="btn btn-soft btn-sm" data-row-action="reject" data-complaint-id="' + item.id + '">Reject</button>');
  }
  if (item.status === "in_progress") {
    actions.push('<button type="button" class="btn btn-soft btn-sm" data-row-action="resolve" data-complaint-id="' + item.id + '">Resolve</button>');
  }
  return `<tr>
    <td>
      <a class="cell-main" href="/pages/complaint-detail.html?id=${item.id}">${escapeHtml(
    item.title
  )}</a>
      <div class="cell-sub mono">${escapeHtml(item.reference)}</div>
    </td>
    <td>
      <div style="font-size:0.82rem">${escapeHtml(
        item.reporter_name || "—"
      )}</div>
      <div class="cell-sub">${escapeHtml(item.reporter_email || "")}</div>
    </td>
    <td>${
      item.assigned_manager
        ? `<div style="font-size:0.82rem">${escapeHtml(item.assigned_manager.full_name)}</div>
      <div class="cell-sub">${escapeHtml(item.department?.name || "")}</div>`
        : '<span class="badge priority-high">Unassigned</span>'
    }</td>
    <td style="font-size:0.82rem">${escapeHtml(item.assigned_to || "—")}</td>
    <td>${statusBadge(item.status)}</td>
    <td>${priorityBadge(item.priority)}</td>
    <td>
      <div style="font-size:0.8rem" title="${escapeHtml(
        formatDateTime(item.created_at)
      )}">${escapeHtml(formatDate(item.created_at))}</div>
      <div class="cell-sub">${escapeHtml(timeAgo(item.created_at))}</div>
    </td>
    <td>
      <div class="table-actions">
        <a class="btn btn-ghost btn-sm" href="/pages/complaint-detail.html?id=${
          item.id
        }">View</a>
        ${actions.join("")}
      </div>
    </td>
  </tr>`;
}

/* ==========================================================================
   Users
   ========================================================================== */

async function initAdminUsers() {
  const ctx = await initProtectedPage({
    active: "admin-users",
    roles: ["super_admin"],
    title: PAGE_TITLES["admin-users"][0],
    subtitle: PAGE_TITLES["admin-users"][1],
  });
  if (!ctx) return;

  const summaryRoot = document.getElementById("users-summary");
  const listRoot = document.getElementById("users-root");
  const filterForm = document.getElementById("users-filters");
  const searchInput = document.getElementById("filter-search");
  const activeSelect = document.getElementById("filter-active");
  const clearButton = document.getElementById("clear-filters");

  let members = [];

  const loadList = async () => {
    if (!listRoot) return;
    listRoot.innerHTML = `<div class="stack">${Array.from({ length: 4 })
      .map(
        () =>
          '<div class="skeleton-row"><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span></div>'
      )
      .join("")}</div>`;
    const query = new URLSearchParams();
    if (searchInput?.value.trim()) query.set("search", searchInput.value.trim());
    if (activeSelect?.value) query.set("active", activeSelect.value);
    try {
      members = await api.get(`/admin/users?${query.toString()}`);
      if (summaryRoot) {
        const active = members.filter((item) => item.is_active).length;
        summaryRoot.innerHTML = `<span class="summary-chip">${icon(
          "user",
          14
        )} ${members.length} users</span>
          <span class="summary-chip">${icon("check-circle", 14)} ${active} active</span>`;
      }
      listRoot.innerHTML = members.length
        ? `<div class="table-wrap"><table class="data-table">
            <thead><tr><th>User</th><th>Joined</th><th>Status</th><th></th></tr></thead>
            <tbody>${members
              .map(
                (member) => `<tr>
                  <td>
                    <div class="entity-cell">
                      ${avatar(member.full_name, "avatar-sm")}
                      <div>
                        <div class="entity-name">${escapeHtml(member.full_name)}</div>
                        <div class="entity-sub">${escapeHtml(member.email)}</div>
                      </div>
                    </div>
                  </td>
                  <td style="font-size:0.82rem">${escapeHtml(formatDate(member.created_at))}</td>
                  <td>${isActiveBadge(member.is_active)}</td>
                  <td><div class="table-actions">
                    <button type="button" class="btn btn-ghost btn-sm" data-edit-user="${
                      member.id
                    }">${icon("edit-3", 14)} Edit</button>
                    <button type="button" class="btn ${
                      member.is_active ? "btn-danger-soft" : "btn-secondary"
                    } btn-sm" data-toggle-user="${member.id}">${
                  member.is_active ? "Deactivate" : "Reactivate"
                }</button>
                  </div></td>
                </tr>`
              )
              .join("")}</tbody>
          </table></div>`
        : emptyState({
            iconName: "user",
            title: "No users match these filters",
            text: "Campus reporter accounts appear here as they register.",
          });

      listRoot.querySelectorAll("[data-edit-user]").forEach((button) => {
        button.addEventListener("click", () => {
          const member = members.find(
            (item) => String(item.id) === String(button.dataset.editUser)
          );
          if (member) openUserModal(member);
        });
      });
      listRoot.querySelectorAll("[data-toggle-user]").forEach((button) => {
        button.addEventListener("click", () => {
          const member = members.find(
            (item) => String(item.id) === String(button.dataset.toggleUser)
          );
          if (member) toggleUser(member, button);
        });
      });
    } catch (error) {
      renderError(listRoot, friendlyError(error), loadList);
    }
  };

  const openUserModal = (member) => {
    formModal({
      title: "Edit user",
      subtitle: member.full_name,
      body: textField("full_name", "Full name", {
        value: member.full_name,
        required: true,
        placeholder: "e.g. Sara Reporter",
      }),
      submitLabel: "Save changes",
      successMessage: "User updated.",
      onSubmit: async (form) => {
        const fullName = form.elements.namedItem("full_name").value.trim();
        clearFieldErrors(form);
        if (fullName.length < 2) {
          setFieldError(form, "full_name", "Enter the user's full name.");
          throw new ApiError(422, "Please review the highlighted fields.");
        }
        return api.patch(`/admin/users/${member.id}`, { full_name: fullName });
      },
      onSuccess: loadList,
    });
  };

  const toggleUser = async (member, button) => {
    const nextActive = !member.is_active;
    const confirmed = await confirmDialog({
      title: nextActive ? "Reactivate account?" : "Deactivate account?",
      message: nextActive
        ? `${member.full_name} will be able to sign in and report issues again.`
        : `${member.full_name} will no longer be able to sign in.`,
      confirmLabel: nextActive ? "Reactivate" : "Deactivate",
      danger: !nextActive,
    });
    if (!confirmed) return;
    setButtonLoading(button, true, "Updating…");
    try {
      await api.patch(`/admin/users/${member.id}`, { is_active: nextActive });
      toast(nextActive ? "User reactivated." : "User deactivated.", "success");
      await loadList();
    } catch (error) {
      toast(friendlyError(error), "error");
      setButtonLoading(button, false);
    }
  };

  try {
    await loadList();
  } catch (error) {
    renderError(listRoot, friendlyError(error), () => window.location.reload());
    return;
  }

  searchInput?.addEventListener("input", debounce(loadList, 320));
  activeSelect?.addEventListener("change", loadList);
  filterForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    loadList();
  });
  clearButton?.addEventListener("click", () => {
    if (searchInput) searchInput.value = "";
    if (activeSelect) activeSelect.value = "";
    loadList();
  });
}

/* ==========================================================================
   Facility Managers
   ========================================================================== */

async function initAdminFacilityManagers() {
  const ctx = await initProtectedPage({
    active: "admin-facility-managers",
    roles: ["super_admin"],
    title: PAGE_TITLES["admin-facility-managers"][0],
    subtitle: PAGE_TITLES["admin-facility-managers"][1],
    actionsHtml: `<button type="button" class="btn btn-primary btn-sm" id="add-facility-manager">${icon(
      "user-plus",
      16
    )}<span class="btn-label">Add facility manager</span></button>`,
  });
  if (!ctx) return;

  const summaryRoot = document.getElementById("staff-summary");
  const listRoot = document.getElementById("staff-root");
  const filterForm = document.getElementById("staff-filters");
  const searchInput = document.getElementById("filter-search");
  const departmentSelect = document.getElementById("filter-department");
  const activeSelect = document.getElementById("filter-active");
  const clearButton = document.getElementById("clear-filters");

  let departments = [];
  let members = [];

  const loadDepartments = async () => {
    departments = await api.get("/admin/departments");
    if (departmentSelect) {
      departmentSelect.innerHTML = optionsHtml(departments, {
        placeholder: "All departments",
      });
    }
  };

  const loadList = async () => {
    if (!listRoot) return;
    listRoot.innerHTML = `<div class="stack">${Array.from({ length: 4 })
      .map(
        () =>
          '<div class="skeleton-row"><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span></div>'
      )
      .join("")}</div>`;
    const query = new URLSearchParams();
    if (searchInput?.value.trim()) query.set("search", searchInput.value.trim());
    if (departmentSelect?.value) query.set("department_id", departmentSelect.value);
    if (activeSelect?.value) query.set("active", activeSelect.value);
    try {
      members = await api.get(`/admin/facility-managers?${query.toString()}`);
      if (summaryRoot) {
        const active = members.filter((item) => item.is_active).length;
        const managed = new Set(
          members.filter((item) => item.is_active).map((item) => item.department_id)
        ).size;
        summaryRoot.innerHTML = `<span class="summary-chip">${icon(
          "users",
          14
        )} ${members.length} facility managers</span>
          <span class="summary-chip">${icon("check-circle", 14)} ${active} active</span>
          <span class="summary-chip">${icon("building-2", 14)} ${managed} departments covered</span>`;
      }
      listRoot.innerHTML = members.length
        ? `<div class="table-wrap"><table class="data-table">
            <thead><tr><th>Facility manager</th><th>Department</th><th>Status</th><th></th></tr></thead>
            <tbody>${members
              .map(
                (member) => `<tr>
                  <td>
                    <div class="entity-cell">
                      ${avatar(member.full_name, "avatar-sm")}
                      <div>
                        <div class="entity-name">${escapeHtml(member.full_name)}</div>
                        <div class="entity-sub">${escapeHtml(member.email)}</div>
                      </div>
                    </div>
                  </td>
                  <td style="font-size:0.82rem">${escapeHtml(
                    member.department_name || "—"
                  )}</td>
                  <td>${isActiveBadge(member.is_active)}</td>
                  <td><div class="table-actions">
                    <button type="button" class="btn btn-ghost btn-sm" data-edit-manager="${
                      member.id
                    }">${icon("edit-3", 14)} Edit</button>
                    <button type="button" class="btn ${
                      member.is_active ? "btn-danger-soft" : "btn-secondary"
                    } btn-sm" data-toggle-manager="${member.id}">${
                  member.is_active ? "Deactivate" : "Reactivate"
                }</button>
                  </div></td>
                </tr>`
              )
              .join("")}</tbody>
          </table></div>`
        : emptyState({
            iconName: "users",
            title: "No facility managers match these filters",
            text: "Add a facility manager account or clear the filters.",
          });

      listRoot.querySelectorAll("[data-edit-manager]").forEach((button) => {
        button.addEventListener("click", () => {
          const member = members.find(
            (item) => String(item.id) === String(button.dataset.editManager)
          );
          if (member) openManagerModal(member);
        });
      });
      listRoot.querySelectorAll("[data-toggle-manager]").forEach((button) => {
        button.addEventListener("click", () => {
          const member = members.find(
            (item) => String(item.id) === String(button.dataset.toggleManager)
          );
          if (member) toggleManager(member, button);
        });
      });
    } catch (error) {
      renderError(listRoot, friendlyError(error), loadList);
    }
  };

  const openManagerModal = (member = null) => {
    const editing = Boolean(member);
    const body = `<div class="field-row">
        ${textField("full_name", "Full name", {
          value: member?.full_name || "",
          required: true,
          placeholder: "e.g. Aisha Khan",
        })}
        ${textField("email", "Email address", {
          value: member?.email || "",
          type: "email",
          required: !editing,
          placeholder: "name@campus.edu",
          autocomplete: "email",
          hint: editing ? "Email cannot be changed after creation." : "",
        })}
      </div>
      ${selectField("department_id", "Department", departments, {
        value: member?.department_id || "",
        placeholder: "Select a department",
        required: true,
        hint: "Facility managers can only handle complaints from their own department.",
      })}
      ${textField("password", editing ? "New password (optional)" : "Temporary password", {
        type: "password",
        required: !editing,
        placeholder: editing ? "Leave blank to keep current password" : "At least 8 characters",
        autocomplete: "new-password",
        hint: "At least 8 characters with at least one letter and one number.",
      })}
      ${switchField(
        "is_active",
        "Active account",
        editing ? member.is_active : true,
        "Inactive facility managers cannot sign in or manage complaints."
      )}`;

    formModal({
      title: editing ? "Edit facility manager" : "Add facility manager",
      subtitle: editing
        ? member.full_name
        : "Create an account for a campus facility manager.",
      body,
      submitLabel: editing ? "Save changes" : "Create account",
      successMessage: editing ? "Facility manager updated." : "Facility manager created.",
      onSubmit: async (form) => {
        const fullName = form.elements.namedItem("full_name").value.trim();
        const email = form.elements.namedItem("email").value.trim();
        const password = form.elements.namedItem("password").value;
        const departmentId = form.elements.namedItem("department_id").value;
        const isActive = form.elements.namedItem("is_active").checked;
        let valid = true;
        clearFieldErrors(form);
        if (fullName.length < 2) {
          setFieldError(form, "full_name", "Enter the facility manager's full name.");
          valid = false;
        }
        if (!editing && !isEmail(email)) {
          setFieldError(form, "email", "Enter a valid email address.");
          valid = false;
        }
        if (!departmentId) {
          setFieldError(form, "department_id", "Choose a department.");
          valid = false;
        }
        if (!editing || password) {
          const checks = passwordChecks(password);
          if (!checks.every((item) => item.ok)) {
            setFieldError(
              form,
              "password",
              "Use at least 8 characters with at least one letter and one number."
            );
            valid = false;
          }
        }
        if (!valid) throw new ApiError(422, "Please review the highlighted fields.");
        const payload = {
          full_name: fullName,
          department_id: Number(departmentId),
          is_active: isActive,
        };
        if (!editing) payload.email = email;
        if (password) payload.password = password;
        return editing
          ? api.patch(`/admin/facility-managers/${member.id}`, payload)
          : api.post("/admin/facility-managers", payload);
      },
      onSuccess: loadList,
    });
  };

  const toggleManager = async (member, button) => {
    const nextActive = !member.is_active;
    const confirmed = await confirmDialog({
      title: nextActive ? "Reactivate account?" : "Deactivate account?",
      message: nextActive
        ? `${member.full_name} will be able to sign in and manage complaints again.`
        : `${member.full_name} will no longer be able to sign in.`,
      confirmLabel: nextActive ? "Reactivate" : "Deactivate",
      danger: !nextActive,
    });
    if (!confirmed) return;
    setButtonLoading(button, true, "Updating…");
    try {
      await api.patch(`/admin/facility-managers/${member.id}`, { is_active: nextActive });
      toast(
        nextActive ? "Facility manager reactivated." : "Facility manager deactivated.",
        "success"
      );
      await loadList();
    } catch (error) {
      toast(friendlyError(error), "error");
      setButtonLoading(button, false);
    }
  };

  document
    .getElementById("add-facility-manager")
    ?.addEventListener("click", () => openManagerModal());

  try {
    await loadDepartments();
  } catch (error) {
    renderError(listRoot, friendlyError(error), () => window.location.reload());
    return;
  }
  await loadList();

  searchInput?.addEventListener("input", debounce(loadList, 320));
  departmentSelect?.addEventListener("change", loadList);
  activeSelect?.addEventListener("change", loadList);
  filterForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    loadList();
  });
  clearButton?.addEventListener("click", () => {
    if (searchInput) searchInput.value = "";
    if (departmentSelect) departmentSelect.value = "";
    if (activeSelect) activeSelect.value = "";
    loadList();
  });
}

/* ==========================================================================
   Departments
   ========================================================================== */

async function initAdminDepartments() {
  const ctx = await initProtectedPage({
    active: "admin-departments",
    roles: ["super_admin"],
    title: PAGE_TITLES["admin-departments"][0],
    subtitle: PAGE_TITLES["admin-departments"][1],
    actionsHtml: `<button type="button" class="btn btn-primary btn-sm" id="add-department">${icon(
      "plus",
      16
    )}<span class="btn-label">Add department</span></button>`,
  });
  if (!ctx) return;

  const summaryRoot = document.getElementById("department-summary");
  const listRoot = document.getElementById("departments-root");
  let departments = [];

  const load = async () => {
    try {
      departments = await api.get("/admin/departments");
    } catch (error) {
      renderError(listRoot, friendlyError(error), load);
      return;
    }
    if (summaryRoot) {
      const active = departments.filter((item) => item.is_active).length;
      const open = departments.reduce((sum, item) => sum + item.open_complaints, 0);
      summaryRoot.innerHTML = `<span class="summary-chip">${icon(
        "building-2",
        14
      )} ${departments.length} departments</span>
        <span class="summary-chip">${icon("check-circle", 14)} ${active} active</span>
        <span class="summary-chip">${icon("inbox", 14)} ${open} open complaints</span>`;
    }
    listRoot.innerHTML = departments.length
      ? `<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Department</th><th>Open</th><th>Total</th><th>Status</th><th></th></tr></thead>
          <tbody>${departments
            .map(
              (item) => `<tr>
                <td>
                  <div class="entity-cell">
                    <span class="entity-icon green">${icon("building-2", 16)}</span>
                    <div>
                      <div class="entity-name">${escapeHtml(item.name)}</div>
                      <div class="entity-sub"><span class="mono">${escapeHtml(
                        item.code
                      )}</span>${item.description ? ` · ${escapeHtml(item.description)}` : ""}</div>
                    </div>
                  </div>
                </td>
                <td><strong>${item.open_complaints}</strong></td>
                <td>${item.total_complaints}</td>
                <td>${isActiveBadge(item.is_active)}</td>
                <td><div class="table-actions">
                  <button class="btn btn-ghost btn-sm" data-edit-department="${item.id}">${icon(
                  "edit-3",
                  14
                )} Edit</button>
                  <button class="btn btn-danger-soft btn-sm" data-delete-department="${
                    item.id
                  }">Delete</button>
                </div></td>
              </tr>`
            )
            .join("")}</tbody>
        </table></div>`
      : emptyState({
          iconName: "building-2",
          title: "No departments yet",
          text: "Create the teams that will receive routed complaints.",
        });

    listRoot.querySelectorAll("[data-edit-department]").forEach((button) => {
      button.addEventListener("click", () => {
        const item = departments.find(
          (entry) => String(entry.id) === String(button.dataset.editDepartment)
        );
        if (item) openDepartmentModal(item);
      });
    });
    listRoot.querySelectorAll("[data-delete-department]").forEach((button) => {
      button.addEventListener("click", () => {
        const item = departments.find(
          (entry) => String(entry.id) === String(button.dataset.deleteDepartment)
        );
        if (item) deleteDepartment(item);
      });
    });
  };

  const openDepartmentModal = (item = null) => {
    const editing = Boolean(item);
    formModal({
      title: editing ? "Edit department" : "Add department",
      subtitle: editing ? item.name : "Create a responsible team for routing complaints.",
      body: `<div class="field-row">
          ${textField("name", "Department name", {
            value: item?.name || "",
            required: true,
            placeholder: "e.g. Facilities & Grounds",
          })}
          ${textField("code", "Short code", {
            value: item?.code || "",
            required: true,
            placeholder: "e.g. FAC",
            hint: "A unique, memorable code used across the system.",
          })}
        </div>
        ${textareaField("description", "Description", {
          value: item?.description || "",
          placeholder: "What is this team responsible for?",
          rows: 3,
        })}
        ${switchField("is_active", "Active department", editing ? item.is_active : true)}`,
      submitLabel: editing ? "Save changes" : "Create department",
      successMessage: editing ? "Department updated." : "Department created.",
      onSubmit: async (form) => {
        const name = form.elements.namedItem("name").value.trim();
        const code = form.elements.namedItem("code").value.trim();
        const description = form.elements.namedItem("description").value.trim();
        const isActive = form.elements.namedItem("is_active").checked;
        clearFieldErrors(form);
        if (name.length < 2) {
          setFieldError(form, "name", "Enter a department name.");
        }
        if (code.length < 2) {
          setFieldError(form, "code", "Enter a code of at least 2 characters.");
        }
        if (name.length < 2 || code.length < 2) {
          throw new ApiError(422, "Please review the highlighted fields.");
        }
        const payload = {
          name,
          code,
          description: description || null,
          is_active: isActive,
        };
        return editing
          ? api.patch(`/admin/departments/${item.id}`, payload)
          : api.post("/admin/departments", payload);
      },
      onSuccess: load,
    });
  };

  const deleteDepartment = async (item) => {
    const confirmed = await confirmDialog({
      title: "Delete department?",
      message: `Delete ${item.name}? This only succeeds if no staff, complaints, categories, rules, or areas still reference it.`,
      confirmLabel: "Delete department",
      danger: true,
    });
    if (!confirmed) return;
    try {
      await api.delete(`/admin/departments/${item.id}`);
      toast("Department deleted.", "success");
      await load();
    } catch (error) {
      toast(friendlyError(error), "error");
    }
  };

  document
    .getElementById("add-department")
    ?.addEventListener("click", () => openDepartmentModal());

  await load();
}

/* ==========================================================================
   Categories & routing
   ========================================================================== */

async function initAdminCategories() {
  const ctx = await initProtectedPage({
    active: "admin-categories",
    roles: ["super_admin"],
    title: PAGE_TITLES["admin-categories"][0],
    subtitle: PAGE_TITLES["admin-categories"][1],
    actionsHtml: `<button type="button" class="btn btn-primary btn-sm" id="add-category">${icon(
      "plus",
      16
    )}<span class="btn-label">Add category</span></button>`,
  });
  if (!ctx) return;

  const categoryRoot = document.getElementById("categories-root");
  const ruleRoot = document.getElementById("rules-root");
  const addRuleButton = document.getElementById("add-rule");
  let departments = [];
  let categories = [];
  let rules = [];

  const categoryById = (id) => categories.find((item) => item.id === Number(id));
  const departmentName = (id) =>
    departments.find((item) => item.id === Number(id))?.name || "—";

  const loadReference = async () => {
    departments = await api.get("/admin/departments");
  };

  const loadCategories = async () => {
    categories = await api.get("/admin/categories");
    categoryRoot.innerHTML = categories.length
      ? `<div class="table-wrap"><table class="data-table">
          <thead><tr><th>Category</th><th>Default department</th><th>Default priority</th><th>Reports</th><th>Status</th><th></th></tr></thead>
          <tbody>${categories
            .map(
              (item) => `<tr>
                <td>
                  <div class="entity-name">${escapeHtml(item.name)}</div>
                  <div class="entity-sub">${escapeHtml(item.description || "No description")}</div>
                </td>
                <td style="font-size:0.82rem">${escapeHtml(
                  item.default_department_name || "None"
                )}</td>
                <td>${
                  item.default_priority
                    ? priorityBadge(item.default_priority)
                    : '<span class="muted small">None</span>'
                }</td>
                <td><strong>${item.complaint_count}</strong></td>
                <td>${isActiveBadge(item.is_active)}</td>
                <td><div class="table-actions">
                  <button class="btn btn-ghost btn-sm" data-edit-category="${item.id}">${icon(
                  "edit-3",
                  14
                )} Edit</button>
                  <button class="btn btn-danger-soft btn-sm" data-delete-category="${
                    item.id
                  }">Delete</button>
                </div></td>
              </tr>`
            )
            .join("")}</tbody>
        </table></div>`
      : emptyState({
          iconName: "tags",
          title: "No categories yet",
          text: "Add waste categories so reporters can describe the issue.",
        });

    categoryRoot.querySelectorAll("[data-edit-category]").forEach((button) => {
      button.addEventListener("click", () => {
        const item = categories.find(
          (entry) => String(entry.id) === String(button.dataset.editCategory)
        );
        if (item) openCategoryModal(item);
      });
    });
    categoryRoot.querySelectorAll("[data-delete-category]").forEach((button) => {
      button.addEventListener("click", () => {
        const item = categories.find(
          (entry) => String(entry.id) === String(button.dataset.deleteCategory)
        );
        if (item) deleteCategory(item);
      });
    });
  };

  const loadRules = async () => {
    rules = await api.get("/admin/routing-rules");
    ruleRoot.innerHTML = rules.length
      ? `<div>${rules
          .map(
            (rule) => `<div class="rule-row">
              <span><strong>${escapeHtml(rule.category_name || "—")}</strong></span>
              <span class="rule-arrow">${icon("arrow-right", 16)}</span>
              <span>${escapeHtml(rule.department_name || "—")}</span>
              <span class="rule-priority">Priority ${rule.priority}</span>
              <div class="table-actions">
                <button class="icon-btn" data-edit-rule="${rule.id}" title="Edit rule" aria-label="Edit rule">${icon(
              "edit-3",
              15
            )}</button>
                <button class="icon-btn danger" data-delete-rule="${
                  rule.id
                }" title="Delete rule" aria-label="Delete rule">${icon("trash-2", 15)}</button>
              </div>
            </div>`
          )
          .join("")}</div>`
      : emptyState({
          iconName: "route",
          title: "No routing rules",
          text: "Categories without a rule fall back to their default department.",
        });

    ruleRoot.querySelectorAll("[data-edit-rule]").forEach((button) => {
      button.addEventListener("click", () => {
        const rule = rules.find((entry) => String(entry.id) === String(button.dataset.editRule));
        if (rule) openRuleModal(rule);
      });
    });
    ruleRoot.querySelectorAll("[data-delete-rule]").forEach((button) => {
      button.addEventListener("click", async () => {
        const rule = rules.find((entry) => String(entry.id) === String(button.dataset.deleteRule));
        if (!rule) return;
        const confirmed = await confirmDialog({
          title: "Delete routing rule?",
          message: `${rule.category_name} → ${rule.department_name} will no longer be used for automatic routing.`,
          confirmLabel: "Delete rule",
          danger: true,
        });
        if (!confirmed) return;
        try {
          await api.delete(`/admin/routing-rules/${rule.id}`);
          toast("Routing rule deleted.", "success");
          await loadRules();
        } catch (error) {
          toast(friendlyError(error), "error");
        }
      });
    });
  };

  const openCategoryModal = (item = null) => {
    const editing = Boolean(item);
    formModal({
      title: editing ? "Edit category" : "Add category",
      subtitle: editing ? item.name : "Define a waste type and its default handling.",
      body: `${textField("name", "Category name", {
        value: item?.name || "",
        required: true,
        placeholder: "e.g. Overflowing bin",
      })}
      ${textareaField("description", "Description", {
        value: item?.description || "",
        placeholder: "Help reporters choose the right category…",
        rows: 2,
      })}
      <div class="field-row">
        ${selectField("default_department_id", "Default department", departments, {
          value: item?.default_department_id || "",
          placeholder: "No default",
          hint: "Used when no routing rule matches.",
        })}
        ${selectField(
          "default_priority",
          "Default priority",
          PRIORITY_ORDER.map((value) => ({ value, label: PRIORITY_LABELS[value] })),
          {
            valueKey: "value",
            labelKey: "label",
            selected: item?.default_priority || "",
            placeholder: "No default",
          }
        )}
      </div>
      ${switchField("is_active", "Active category", editing ? item.is_active : true)}`,
      submitLabel: editing ? "Save changes" : "Create category",
      successMessage: editing ? "Category updated." : "Category created.",
      onSubmit: async (form) => {
        const name = form.elements.namedItem("name").value.trim();
        const description = form.elements.namedItem("description").value.trim();
        const deptId = form.elements.namedItem("default_department_id").value;
        const priority = form.elements.namedItem("default_priority").value;
        const isActive = form.elements.namedItem("is_active").checked;
        clearFieldErrors(form);
        if (name.length < 2) {
          setFieldError(form, "name", "Enter a category name.");
          throw new ApiError(422, "Please review the highlighted fields.");
        }
        const payload = {
          name,
          description: description || null,
          default_department_id: deptId ? Number(deptId) : null,
          default_priority: priority || null,
          is_active: isActive,
        };
        return editing
          ? api.patch(`/admin/categories/${item.id}`, payload)
          : api.post("/admin/categories", payload);
      },
      onSuccess: async () => {
        await Promise.all([loadCategories(), loadRules()]);
      },
    });
  };

  const deleteCategory = async (item) => {
    const confirmed = await confirmDialog({
      title: "Delete category?",
      message: `Delete ${item.name}? Categories used by complaints must be deactivated instead.`,
      confirmLabel: "Delete category",
      danger: true,
    });
    if (!confirmed) return;
    try {
      await api.delete(`/admin/categories/${item.id}`);
      toast("Category deleted.", "success");
      await loadCategories();
    } catch (error) {
      toast(friendlyError(error), "error");
    }
  };

  const openRuleModal = (rule = null) => {
    const editing = Boolean(rule);
    formModal({
      title: editing ? "Edit routing rule" : "Add routing rule",
      subtitle:
        "Rules send a category to a department. The lowest priority number wins when several rules match.",
      body: `${
        editing
          ? `<div class="alert alert-info">${icon(
              "info",
              18
            )}<div>${escapeHtml(rule.category_name)} → ${escapeHtml(rule.department_name)}</div></div>`
          : `<div class="field-row">
              ${selectField("category_id", "Category", categories, {
                placeholder: "Select a category",
                required: true,
              })}
              ${selectField("department_id", "Department", departments, {
                placeholder: "Select a department",
                required: true,
              })}
            </div>`
      }
      ${textField("priority", "Rule priority", {
        value: rule?.priority ?? 100,
        type: "number",
        required: true,
        min: 1,
        max: 1000,
        hint: "Lower numbers win. Use 1 for the highest-priority rule.",
      })}
      ${switchField("is_active", "Active rule", editing ? rule.is_active : true)}`,
      submitLabel: editing ? "Save rule" : "Create rule",
      successMessage: editing ? "Routing rule updated." : "Routing rule created.",
      onSubmit: async (form) => {
        const priority = Number(form.elements.namedItem("priority").value);
        const isActive = form.elements.namedItem("is_active").checked;
        clearFieldErrors(form);
        if (!priority || priority < 1 || priority > 1000) {
          setFieldError(form, "priority", "Enter a priority from 1 to 1000.");
          throw new ApiError(422, "Please review the highlighted fields.");
        }
        if (editing) {
          return api.patch(`/admin/routing-rules/${rule.id}`, {
            priority,
            is_active: isActive,
          });
        }
        const categoryId = form.elements.namedItem("category_id").value;
        const departmentId = form.elements.namedItem("department_id").value;
        if (!categoryId || !departmentId) {
          throw new ApiError(422, "Choose both a category and a department.");
        }
        return api.post("/admin/routing-rules", {
          category_id: Number(categoryId),
          department_id: Number(departmentId),
          priority,
          is_active: isActive,
        });
      },
      onSuccess: loadRules,
    });
  };

  document
    .getElementById("add-category")
    ?.addEventListener("click", () => openCategoryModal());
  addRuleButton?.addEventListener("click", () => openRuleModal());

  try {
    await loadReference();
    await Promise.all([loadCategories(), loadRules()]);
  } catch (error) {
    renderError(categoryRoot, friendlyError(error), () => window.location.reload());
  }
}

/* ==========================================================================
   Campus locations
   ========================================================================== */

async function initAdminLocations() {
  const ctx = await initProtectedPage({
    active: "admin-locations",
    roles: ["super_admin"],
    title: PAGE_TITLES["admin-locations"][0],
    subtitle: PAGE_TITLES["admin-locations"][1],
    actionsHtml: `<button type="button" class="btn btn-primary btn-sm" id="add-building">${icon(
      "plus",
      16
    )}<span class="btn-label">Add building</span></button>`,
  });
  if (!ctx) return;

  const treeRoot = document.getElementById("locations-root");
  let tree = { buildings: [], areas: [], floors: [] };
  let departments = [];

  const departmentName = (id) =>
    departments.find((item) => item.id === Number(id))?.name || "No department";

  const load = async () => {
    treeRoot.innerHTML = `<div class="stack">${Array.from({ length: 3 })
      .map(
        () =>
          '<div class="skeleton-row"><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span></div>'
      )
      .join("")}</div>`;
    try {
      [tree, departments] = await Promise.all([
        api.get("/admin/locations"),
        api.get("/admin/departments"),
      ]);
    } catch (error) {
      renderError(treeRoot, friendlyError(error), load);
      return;
    }
    renderTree();
  };

  const renderTree = () => {
    if (!tree.buildings.length) {
      treeRoot.innerHTML = emptyState({
        iconName: "map-pin",
        title: "No campus buildings yet",
        text: "Add buildings, then define their areas and floors for reporters.",
      });
      return;
    }
    treeRoot.innerHTML = tree.buildings
      .map((building, index) => {
        const areas = tree.areas.filter((area) => area.building_id === building.id);
        const floors = tree.floors.filter((floor) => floor.building_id === building.id);
        return `<details class="tree-group"${index === 0 ? " open" : ""}>
          <summary>
            <span class="entity-icon ${building.is_custom ? "" : "green"}">${icon(
          building.is_custom ? "map-pin" : "building-2",
          16
        )}</span>
            <span>${escapeHtml(building.name)}</span>
            <span class="chip mono">${escapeHtml(building.code)}</span>
            ${building.is_custom ? '<span class="chip">Custom descriptions</span>' : ""}
            ${isActiveBadge(building.is_active)}
          </summary>
          <div class="tree-body">
            <div class="row-between" style="padding:8px 4px">
              <span class="small muted">${areas.length} areas · ${floors.length} floors</span>
              <div class="table-actions">
                <button type="button" class="btn btn-ghost btn-sm" data-loc-action="edit-building" data-id="${
                  building.id
                }">${icon("edit-3", 14)} Edit</button>
                <button type="button" class="btn btn-danger-soft btn-sm" data-loc-action="delete-building" data-id="${
                  building.id
                }">Delete</button>
              </div>
            </div>
            ${
              building.is_custom
                ? `<div class="alert alert-info" style="margin:8px 4px">${icon(
                    "info",
                    18
                  )}<div>Reporters describe this location manually instead of choosing an area or floor.</div></div>`
                : ""
            }
            <div class="tree-floor">
              <div class="tree-floor-head">
                <span>Areas</span>
                <button type="button" class="btn btn-ghost btn-sm" data-loc-action="add-area" data-id="${
                  building.id
                }">${icon("plus", 14)} Add area</button>
              </div>
              ${
                areas.length
                  ? areas
                      .map(
                        (area) => `<div class="tree-area">
                          <span>${escapeHtml(area.name)} <span class="mono subtle">${escapeHtml(
                          area.code
                        )}</span> · <span class="subtle">${escapeHtml(
                          departmentName(area.department_id)
                        )}</span> ${isActiveBadge(area.is_active)}</span>
                          <span class="tree-area-actions">
                            <button type="button" class="icon-btn" data-loc-action="edit-area" data-id="${
                              area.id
                            }" title="Edit area" aria-label="Edit area">${icon("edit-3", 15)}</button>
                            <button type="button" class="icon-btn danger" data-loc-action="delete-area" data-id="${
                              area.id
                            }" title="Delete area" aria-label="Delete area">${icon(
                          "trash-2",
                          15
                        )}</button>
                          </span>
                        </div>`
                      )
                      .join("")
                  : '<div class="tree-area subtle">No areas defined yet.</div>'
              }
            </div>
            <div class="tree-floor">
              <div class="tree-floor-head">
                <span>Floors</span>
                <button type="button" class="btn btn-ghost btn-sm" data-loc-action="add-floor" data-id="${
                  building.id
                }">${icon("plus", 14)} Add floor</button>
              </div>
              ${
                floors.length
                  ? floors
                      .map(
                        (floor) => `<div class="tree-area">
                          <span>${escapeHtml(floor.name)} · <span class="subtle">order ${
                          floor.sort_order
                        }</span> ${isActiveBadge(floor.is_active)}</span>
                          <span class="tree-area-actions">
                            <button type="button" class="icon-btn" data-loc-action="edit-floor" data-id="${
                              floor.id
                            }" title="Edit floor" aria-label="Edit floor">${icon("edit-3", 15)}</button>
                            <button type="button" class="icon-btn danger" data-loc-action="delete-floor" data-id="${
                              floor.id
                            }" title="Delete floor" aria-label="Delete floor">${icon(
                          "trash-2",
                          15
                        )}</button>
                          </span>
                        </div>`
                      )
                      .join("")
                  : '<div class="tree-area subtle">No floors defined yet.</div>'
              }
            </div>
          </div>
        </details>`;
      })
      .join("");
  };

  const findBuilding = (id) =>
    tree.buildings.find((item) => String(item.id) === String(id));
  const findArea = (id) => tree.areas.find((item) => String(item.id) === String(id));
  const findFloor = (id) => tree.floors.find((item) => String(item.id) === String(id));

  const openBuildingModal = (building = null) => {
    const editing = Boolean(building);
    formModal({
      title: editing ? "Edit building" : "Add building",
      subtitle: editing ? building.name : "Add a campus building reporters can choose.",
      body: `<div class="field-row">
          ${textField("name", "Building name", {
            value: building?.name || "",
            required: true,
            placeholder: "e.g. Science Block",
          })}
          ${textField("code", "Short code", {
            value: building?.code || "",
            required: true,
            placeholder: "e.g. SCI",
          })}
        </div>
        ${switchField(
          "is_custom",
          "Custom location building",
          Boolean(building?.is_custom),
          "Use this for places without defined areas or floors. Reporters must describe the exact location."
        )}
        ${switchField("is_active", "Active building", editing ? building.is_active : true)}`,
      submitLabel: editing ? "Save changes" : "Create building",
      successMessage: editing ? "Building updated." : "Building created.",
      onSubmit: async (form) => {
        const name = form.elements.namedItem("name").value.trim();
        const code = form.elements.namedItem("code").value.trim();
        if (name.length < 2 || !code) {
          if (name.length < 2) setFieldError(form, "name", "Enter a building name.");
          if (!code) setFieldError(form, "code", "Enter a short code.");
          throw new ApiError(422, "Please review the highlighted fields.");
        }
        const payload = {
          name,
          code,
          is_custom: form.elements.namedItem("is_custom").checked,
          is_active: form.elements.namedItem("is_active").checked,
        };
        return editing
          ? api.patch(`/admin/buildings/${building.id}`, payload)
          : api.post("/admin/buildings", payload);
      },
      onSuccess: load,
    });
  };

  const openAreaModal = (building, area = null) => {
    const editing = Boolean(area);
    formModal({
      title: editing ? "Edit area" : "Add area",
      subtitle: `${building.name} · Areas help route complaints to the right department.`,
      body: `<div class="field-row">
          ${textField("name", "Area name", {
            value: area?.name || "",
            required: true,
            placeholder: "e.g. Main lobby",
          })}
          ${textField("code", "Short code", {
            value: area?.code || "",
            required: true,
            placeholder: "e.g. LOBBY",
          })}
        </div>
        ${selectField("department_id", "Owning department", departments, {
          value: area?.department_id || "",
          placeholder: "No department",
          hint: "Fallback routing uses this department when no category rule applies.",
        })}
        ${switchField("is_active", "Active area", editing ? area.is_active : true)}`,
      submitLabel: editing ? "Save changes" : "Create area",
      successMessage: editing ? "Area updated." : "Area created.",
      onSubmit: async (form) => {
        const name = form.elements.namedItem("name").value.trim();
        const code = form.elements.namedItem("code").value.trim();
        if (!name || !code) {
          if (!name) setFieldError(form, "name", "Enter an area name.");
          if (!code) setFieldError(form, "code", "Enter a short code.");
          throw new ApiError(422, "Please review the highlighted fields.");
        }
        const deptId = form.elements.namedItem("department_id").value;
        const payload = {
          name,
          code,
          department_id: deptId ? Number(deptId) : null,
          is_active: form.elements.namedItem("is_active").checked,
        };
        if (editing) return api.patch(`/admin/areas/${area.id}`, payload);
        return api.post("/admin/areas", { ...payload, building_id: building.id });
      },
      onSuccess: load,
    });
  };

  const openFloorModal = (building, floor = null) => {
    const editing = Boolean(floor);
    formModal({
      title: editing ? "Edit floor" : "Add floor",
      subtitle: building.name,
      body: `<div class="field-row">
          ${textField("name", "Floor name", {
            value: floor?.name || "",
            required: true,
            placeholder: "e.g. Ground floor",
          })}
          ${textField("sort_order", "Sort order", {
            value: floor?.sort_order ?? 0,
            type: "number",
            min: 0,
            max: 999,
            hint: "Lower numbers appear first.",
          })}
        </div>
        ${switchField("is_active", "Active floor", editing ? floor.is_active : true)}`,
      submitLabel: editing ? "Save changes" : "Create floor",
      successMessage: editing ? "Floor updated." : "Floor created.",
      onSubmit: async (form) => {
        const name = form.elements.namedItem("name").value.trim();
        const sortOrder = Number(form.elements.namedItem("sort_order").value || 0);
        if (!name) {
          setFieldError(form, "name", "Enter a floor name.");
          throw new ApiError(422, "Please review the highlighted fields.");
        }
        const payload = {
          name,
          sort_order: Number.isFinite(sortOrder) ? sortOrder : 0,
          is_active: form.elements.namedItem("is_active").checked,
        };
        if (editing) return api.patch(`/admin/floors/${floor.id}`, payload);
        return api.post("/admin/floors", { ...payload, building_id: building.id });
      },
      onSuccess: load,
    });
  };

  const confirmedDelete = async (label, message, endpoint) => {
    const confirmed = await confirmDialog({
      title: `Delete ${label}?`,
      message,
      confirmLabel: `Delete ${label}`,
      danger: true,
    });
    if (!confirmed) return;
    try {
      await api.delete(endpoint);
      toast(`${label} deleted.`, "success");
      await load();
    } catch (error) {
      toast(friendlyError(error), "error");
    }
  };

  treeRoot.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-loc-action]");
    if (!button) return;
    event.preventDefault();
    const action = button.dataset.locAction;
    const id = button.dataset.id;
    const building = findBuilding(id);
    if (action === "edit-building" && building) openBuildingModal(building);
    if (action === "add-area" && building) openAreaModal(building);
    if (action === "add-floor" && building) openFloorModal(building);
    if (action === "delete-building" && building) {
      await confirmedDelete(
        "building",
        `${building.name} can only be deleted if it has no complaints. Deactivate it instead when reports exist.`,
        `/admin/buildings/${building.id}`
      );
    }
    if (action === "edit-area" || action === "delete-area") {
      const area = findArea(id);
      if (!area) return;
      const parent = findBuilding(area.building_id);
      if (action === "edit-area" && parent) openAreaModal(parent, area);
      if (action === "delete-area") {
        await confirmedDelete(
          "area",
          `${area.name} can only be deleted if no complaints reference it.`,
          `/admin/areas/${area.id}`
        );
      }
    }
    if (action === "edit-floor" || action === "delete-floor") {
      const floor = findFloor(id);
      if (!floor) return;
      const parent = findBuilding(floor.building_id);
      if (action === "edit-floor" && parent) openFloorModal(parent, floor);
      if (action === "delete-floor") {
        await confirmedDelete(
          "floor",
          `${floor.name} can only be deleted if no complaints reference it.`,
          `/admin/floors/${floor.id}`
        );
      }
    }
  });

  document
    .getElementById("add-building")
    ?.addEventListener("click", () => openBuildingModal());

  await load();
}

/* ==========================================================================
   Entry points
   ========================================================================== */
const page = document.body.dataset.page;
if (page === "admin-complaints") initAdminComplaints();
else if (page === "admin-users") initAdminUsers();
else if (page === "admin-facility-managers") initAdminFacilityManagers();
else if (page === "admin-departments") initAdminDepartments();
else if (page === "admin-categories") initAdminCategories();
else if (page === "admin-locations") initAdminLocations();
