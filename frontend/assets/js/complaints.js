import { api, ApiError, upload } from "./api.js";
import {
  avatar,
  confirmDialog,
  emptyState,
  friendlyError,
  icon,
  openModal,
  priorityBadge,
  renderError,
  statusBadge,
  toast,
} from "./components.js";
import {
  PAGE_TITLES,
  PRIORITY_LABELS,
  PRIORITY_ORDER,
  STATUS_LABELS,
} from "./config.js";
import { initProtectedPage } from "./shell.js";
import {
  fillSelect,
  loadReferenceData,
  setupCategoryPriority,
  setupLocationControls,
} from "./locations.js";
import {
  applyApiFieldErrors,
  clearFieldErrors,
  clearFormAlert,
  setFieldError,
  setFormAlert,
} from "./validation.js";
import {
  escapeHtml,
  formatDate,
  formatDateTime,
  setButtonLoading,
  timeAgo,
} from "./util.js";

const FALLBACK_POLICY = {
  max_attachments: 3,
  max_upload_mb: 5,
  allowed_types: ["image/jpeg", "image/png", "image/webp"],
  allowed_extensions: [".jpg", ".jpeg", ".png", ".webp"],
};

function locationSummary(complaint) {
  const parts = [complaint.building?.name];
  if (complaint.campus_area?.name) parts.push(complaint.campus_area.name);
  if (complaint.floor?.name) parts.push(complaint.floor.name);
  if (complaint.room_area) parts.push(complaint.room_area);
  if (complaint.custom_location) parts.push(complaint.custom_location);
  return parts.filter(Boolean).join(" · ");
}

function selectedBuildingFrom(ref, value) {
  return ref.buildings.find((item) => String(item.id) === String(value)) || null;
}

/* --------------------------------------------------------------------------
   Report waste
-------------------------------------------------------------------------- */

async function initCreateComplaint() {
  const ctx = await initProtectedPage({
    active: "complaint-create",
    roles: ["user"],
    title: PAGE_TITLES["complaint-create"][0],
    subtitle: PAGE_TITLES["complaint-create"][1],
    actionsHtml: `<a class="btn btn-secondary btn-sm" href="/pages/user-dashboard.html">${icon(
      "arrow-left",
      16
    )}<span class="btn-label">My dashboard</span></a>`,
  });
  if (!ctx) return;

  const form = document.getElementById("complaint-form");
  const formAlert = document.getElementById("form-alert");
  const submitButton = document.getElementById("submit-complaint");
  const categorySelect = form?.querySelector('[name="category_id"]');
  const prioritySelect = form?.querySelector('[name="priority"]');
  const buildingSelect = form?.querySelector('[name="building_id"]');
  const areaSelect = document.getElementById("area-select");
  const floorSelect = document.getElementById("floor-select");
  const customGroup = document.getElementById("custom-location-group");
  const customInput = form?.querySelector('[name="custom_location"]');
  const photoInput = document.getElementById("photo-input");
  const dropzone = document.getElementById("photo-dropzone");
  const previewGrid = document.getElementById("photo-previews");
  const photoCounter = document.getElementById("photo-counter");
  const progressWrap = document.getElementById("upload-progress");
  const progressFill = document.getElementById("upload-progress-fill");
  const progressText = document.getElementById("upload-progress-text");
  const formLayout = document.getElementById("form-layout");
  const successPanel = document.getElementById("success-panel");
  const referenceOutput = document.getElementById("success-reference");
  const successMessage = document.getElementById("success-message");

  if (!form) return;

  submitButton.disabled = true;
  let referenceData;
  let policy = { ...FALLBACK_POLICY };
  try {
    [referenceData, policy] = await Promise.all([
      loadReferenceData(),
      api.get("/config/upload-policy").catch(() => FALLBACK_POLICY),
    ]);
  } catch (error) {
    setFormAlert(formAlert, friendlyError(error), "error");
    const reload = document.createElement("button");
    reload.type = "button";
    reload.className = "btn btn-secondary btn-sm mt-4";
    reload.textContent = "Reload page";
    reload.addEventListener("click", () => window.location.reload());
    formAlert.after(reload);
    return;
  }

  policy = { ...FALLBACK_POLICY, ...policy };
  if (photoInput) {
    photoInput.accept = (policy.allowed_extensions || []).join(",");
  }
  const policyNote = document.getElementById("upload-policy-note");
  if (policyNote) {
    policyNote.textContent = `Up to ${policy.max_attachments} photos, ${policy.max_upload_mb} MB each (JPG, PNG, or WebP).`;
  }

  fillSelect(categorySelect, referenceData.categories, {
    placeholder: "Select a waste category",
  });
  fillSelect(
    prioritySelect,
    (referenceData.priorities?.length ? referenceData.priorities : PRIORITY_ORDER).map(
      (value) => ({ value, label: PRIORITY_LABELS[value] || value })
    ),
    { placeholder: "Select urgency", valueKey: "value", labelKey: "label" }
  );
  fillSelect(buildingSelect, referenceData.buildings, {
    placeholder: "Select a building",
  });
  setupCategoryPriority(categorySelect, prioritySelect, referenceData.categories);

  let currentBuilding = null;
  setupLocationControls({
    buildingSelect,
    areaSelect,
    floorSelect,
    customGroup,
    customInput,
    onChange: ({ building }) => {
      currentBuilding = building;
    },
  });

  submitButton.disabled = false;

  let selectedFiles = [];
  let previewUrls = [];

  const clearPreviews = () => {
    previewUrls.forEach((url) => URL.revokeObjectURL(url));
    previewUrls = [];
  };

  const renderPreviews = () => {
    clearPreviews();
    if (previewGrid) {
      previewGrid.innerHTML = selectedFiles
        .map((file, index) => {
          const url = URL.createObjectURL(file);
          previewUrls.push(url);
          return `<div class="preview-item">
            <img src="${url}" alt="${escapeHtml(file.name)}" />
            <button type="button" class="preview-remove" data-remove-index="${index}" aria-label="Remove ${escapeHtml(
            file.name
          )}" title="Remove photo">${icon("x", 13)}</button>
          </div>`;
        })
        .join("");
      previewGrid.querySelectorAll("[data-remove-index]").forEach((button) => {
        button.addEventListener("click", () => {
          selectedFiles.splice(Number(button.dataset.removeIndex), 1);
          renderPreviews();
        });
      });
    }
    if (photoCounter) {
      photoCounter.textContent = `${selectedFiles.length} of ${policy.max_attachments} selected`;
    }
    if (dropzone) {
      dropzone.disabled = selectedFiles.length >= policy.max_attachments;
    }
  };

  const addFiles = (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const problems = [];
    files.forEach((file) => {
      const extension = `.${(file.name.split(".").pop() || "").toLowerCase()}`;
      const typeOk =
        policy.allowed_types.includes(file.type) ||
        (!file.type && policy.allowed_extensions.includes(extension));
      const extensionOk = policy.allowed_extensions.includes(extension);
      if (!typeOk || !extensionOk) {
        problems.push(`${file.name} is not a supported image type.`);
        return;
      }
      if (file.size > policy.max_upload_mb * 1024 * 1024) {
        problems.push(`${file.name} is larger than ${policy.max_upload_mb} MB.`);
        return;
      }
      if (selectedFiles.length >= policy.max_attachments) {
        problems.push(`You can upload at most ${policy.max_attachments} photos.`);
        return;
      }
      const duplicate = selectedFiles.some(
        (item) =>
          item.name === file.name &&
          item.size === file.size &&
          item.lastModified === file.lastModified
      );
      if (duplicate) return;
      selectedFiles.push(file);
    });
    renderPreviews();
    if (problems.length) {
      setFormAlert(formAlert, problems.join(" "), "warning");
    } else {
      clearFormAlert(formAlert);
    }
  };

  dropzone?.addEventListener("click", () => photoInput?.click());
  photoInput?.addEventListener("change", () => {
    addFiles(photoInput.files);
    photoInput.value = "";
  });
  dropzone?.addEventListener("dragover", (event) => {
    event.preventDefault();
    dropzone.classList.add("dragover");
  });
  dropzone?.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
  dropzone?.addEventListener("drop", (event) => {
    event.preventDefault();
    dropzone.classList.remove("dragover");
    addFiles(event.dataTransfer?.files);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFieldErrors(form);
    clearFormAlert(formAlert);

    const title = form.elements.namedItem("title").value.trim();
    const description = form.elements.namedItem("description").value.trim();
    const roomArea = form.elements.namedItem("room_area").value.trim();
    const buildingValue = buildingSelect.value;
    const building = selectedBuildingFrom(referenceData, buildingValue);
    let valid = true;

    if (title.length < 5) {
      setFieldError(form, "title", "Give your report a short title (at least 5 characters).");
      valid = false;
    }
    if (description.length < 10) {
      setFieldError(form, "description", "Add a little more detail (at least 10 characters).");
      valid = false;
    }
    if (!categorySelect.value) {
      setFieldError(form, "category_id", "Choose a waste category.");
      valid = false;
    }
    if (!prioritySelect.value) {
      setFieldError(form, "priority", "Choose how urgent this is.");
      valid = false;
    }
    if (!buildingValue) {
      setFieldError(form, "building_id", "Choose a campus building.");
      valid = false;
    }
    if (!roomArea) {
      setFieldError(form, "room_area", "Describe the exact spot, such as a room or corridor.");
      valid = false;
    }
    if (building?.is_custom && !customInput.value.trim()) {
      setFieldError(form, "custom_location", "Describe the custom location.");
      valid = false;
    }
    if (!valid) {
      form.querySelector('[aria-invalid="true"]')?.focus();
      setFormAlert(formAlert, "Please review the highlighted fields.", "error");
      return;
    }

    const payload = {
      title,
      description,
      category_id: Number(categorySelect.value),
      priority: prioritySelect.value,
      building_id: Number(buildingValue),
      campus_area_id: areaSelect?.value ? Number(areaSelect.value) : null,
      floor_id: floorSelect?.value ? Number(floorSelect.value) : null,
      room_area: roomArea,
      custom_location: building?.is_custom ? customInput.value.trim() : null,
      nearby_landmark: form.elements.namedItem("nearby_landmark").value.trim() || null,
    };

    const data = new FormData();
    data.append("payload", JSON.stringify(payload));
    selectedFiles.forEach((file) => data.append("files", file, file.name));

    setButtonLoading(submitButton, true, "Submitting report…");
    if (progressWrap) progressWrap.classList.remove("hidden");
    if (progressFill) progressFill.style.width = "0%";
    if (progressText) progressText.textContent = "Uploading…";

    try {
      const complaint = await upload("/complaints", data, {
        onProgress: (percent) => {
          if (progressFill) progressFill.style.width = `${percent}%`;
          if (progressText) progressText.textContent = `Uploading… ${percent}%`;
        },
      });
      if (progressText) progressText.textContent = "Report submitted.";
      if (formLayout) formLayout.classList.add("hidden");
      if (successPanel) successPanel.classList.remove("hidden");
      if (referenceOutput) referenceOutput.textContent = complaint.reference;
      if (successMessage) {
        successMessage.textContent = `Your report was sent to ${
          complaint.department?.name || "the campus operations team"
        } for review.`;
      }
      const detailLink = document.getElementById("success-detail-link");
      if (detailLink) detailLink.href = `/pages/complaint-detail.html?id=${complaint.id}`;
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      if (progressWrap) progressWrap.classList.add("hidden");
      const hasFields =
        error instanceof ApiError && applyApiFieldErrors(form, error.fieldErrors);
      if (!hasFields) {
        setFormAlert(formAlert, friendlyError(error), "error");
      } else {
        setFormAlert(formAlert, "Please review the highlighted fields.", "error");
      }
      if (error instanceof ApiError && error.status === 409) {
        setFormAlert(formAlert, friendlyError(error), "error");
      }
    } finally {
      setButtonLoading(submitButton, false);
    }
  });

  document.getElementById("copy-reference")?.addEventListener("click", async () => {
    const text = referenceOutput?.textContent || "";
    try {
      await navigator.clipboard.writeText(text);
      const button = document.getElementById("copy-reference");
      button.textContent = "Copied";
      setTimeout(() => {
        button.textContent = "Copy reference";
      }, 1800);
    } catch {
      /* clipboard access is optional */
    }
  });
}

/* --------------------------------------------------------------------------
   Complaint detail
-------------------------------------------------------------------------- */

const HISTORY_ICON = {
  submitted: "plus-circle",
  routed: "route",
  routing_unmatched: "alert-triangle",
  routing_ambiguous: "alert-triangle",
  manager_assigned: "user-plus",
  work_assigned: "user-plus",
  status_changed: "activity",
  resolved: "check-circle",
  rejected: "alert-circle",
};

function historyTitle(entry) {
  switch (entry.event_type) {
    case "submitted":
      return "Report submitted";
    case "routed":
      return "Automatically routed";
    case "routing_unmatched":
      return "Needs manual routing";
    case "routing_ambiguous":
      return "Routing needs review";
    case "manager_assigned": {
      const meta = entry.event_metadata || {};
      const who = meta.facility_manager_name || "a Facility Manager";
      return meta.department_name ? `Assigned to ${who} (${meta.department_name})` : `Assigned to ${who}`;
    }
    case "work_assigned":
      return `Work assigned to ${entry.event_metadata?.assigned_to || "cleaning staff"}`;
    case "status_changed":
      return `Moved to ${STATUS_LABELS[entry.new_status] || entry.new_status || "next stage"}`;
    case "resolved":
      return "Report resolved";
    case "rejected":
      return "Report rejected";
    default:
      return "Activity";
  }
}

function renderTimeline(history) {
  if (!history?.length) {
    return emptyState({
      iconName: "clock",
      title: "No activity yet",
      text: "Updates will appear as this report moves through the workflow.",
    });
  }
  const lastIndex = history.length - 1;
  return `<div class="timeline">${history
    .map((entry, index) => {
      const title = historyTitle(entry);
      const actor = entry.actor_name || "System";
      return `<div class="timeline-item${index === lastIndex ? " is-latest" : ""}">
        <span class="timeline-dot"></span>
        <div class="timeline-head">
          <span class="timeline-title">${escapeHtml(title)}</span>
          <span class="timeline-time" title="${escapeHtml(formatDateTime(entry.created_at))}">${escapeHtml(
        timeAgo(entry.created_at)
      )}</span>
        </div>
        <div class="timeline-meta">${escapeHtml(actor)} · ${escapeHtml(
        formatDateTime(entry.created_at)
      )}</div>
        ${entry.note ? `<div class="timeline-note">${escapeHtml(entry.note)}</div>` : ""}
      </div>`;
    })
    .join("")}</div>`;
}

async function initComplaintDetail() {
  const params = new URLSearchParams(window.location.search);
  const rawId = params.get("id");
  const complaintId = Number(rawId);
  const root = document.getElementById("detail-root");

  const ctx = await initProtectedPage({
    active:
      window.location.pathname.includes("admin") ? "admin-complaints" : "",
    roles: null,
    title: PAGE_TITLES["complaint-detail"][0],
    subtitle: PAGE_TITLES["complaint-detail"][1],
    actionsHtml: `<a class="btn btn-secondary btn-sm" data-detail-back href="/pages/user-dashboard.html">${icon(
      "arrow-left",
      16
    )}<span class="btn-label">Back</span></a>`,
  });
  if (!ctx) return;
  const { user, shell } = ctx;

  if (!Number.isInteger(complaintId) || complaintId < 1) {
    renderError(root, "The complaint link is missing a valid identifier.", null);
    return;
  }

  const backLink = document.querySelector("[data-detail-back]");

  const showLoading = () => {
    if (!root) return;
    root.innerHTML = `<div class="dashboard-grid">
      <div class="stack">
        <div class="skeleton" style="height:240px;border-radius:16px"></div>
        <div class="skeleton" style="height:260px;border-radius:16px"></div>
      </div>
      <div class="stack">
        <div class="skeleton" style="height:210px;border-radius:16px"></div>
      </div>
    </div>`;
  };

  const load = async () => {
    showLoading();
    let complaint;
    let history;
    try {
      [complaint, history] = await Promise.all([
        api.get(`/complaints/${complaintId}`),
        api.get(`/complaints/${complaintId}/history`),
      ]);
    } catch (error) {
      const message =
        error instanceof ApiError && error.status === 404
          ? "This complaint was not found, or you do not have access to view it."
          : friendlyError(error);
      renderError(root, message, null);
      if (backLink) backLink.href = "/";
      return;
    }

    if (backLink) {
      if (user.role === "super_admin") backLink.href = "/pages/admin-complaints.html";
      else if (user.role === "facility_manager") backLink.href = "/pages/facility-manager-complaints.html";
      else backLink.href = "/pages/user-dashboard.html";
    }

    shell.setTitle(complaint.reference, complaint.title);
    renderDetail({
      user,
      complaint,
      history,
      root,
      reload: load,
    });
  };

  await load();
}

function renderDetail({ user, complaint, history, root, reload }) {
  if (!root) return;
  const isSuperAdmin = user.role === "super_admin";
  const isFacilityManager = user.role === "facility_manager";
  const canOperate = isSuperAdmin || isFacilityManager;
  const canRecordWorkAssignment = isFacilityManager && complaint.status !== "resolved" && complaint.status !== "rejected";
  const resolved = complaint.status === "resolved";
  const isOpen = ["submitted", "under_review", "in_progress"].includes(complaint.status);

  const meta = [
    ["Category", escapeHtml(complaint.category?.name || "—")],
    ["Priority", priorityBadge(complaint.priority)],
    [
      "Department",
      complaint.department
        ? escapeHtml(complaint.department.name)
        : '<span class="badge priority-high">Not assigned yet</span>',
    ],
    ["Building", escapeHtml(complaint.building?.name || "—")],
    [
      "Area / floor",
      escapeHtml(
        [complaint.campus_area?.name, complaint.floor?.name].filter(Boolean).join(" · ") || "—"
      ),
    ],
    ["Room / exact spot", escapeHtml(complaint.room_area || "—")],
  ];
  if (canOperate) {
    meta.splice(3, 0, [
      "Facility manager",
      complaint.assigned_manager
        ? escapeHtml(complaint.assigned_manager.full_name)
        : '<span class="badge priority-high">Unassigned</span>',
    ]);
  }
  if (complaint.custom_location) {
    meta.push(["Custom location", escapeHtml(complaint.custom_location)]);
  }
  if (complaint.nearby_landmark) {
    meta.push(["Nearby landmark", escapeHtml(complaint.nearby_landmark)]);
  }
  if (complaint.reporter_name) {
    meta.push(["Reported by", escapeHtml(complaint.reporter_name)]);
  }
  meta.push(["Submitted", escapeHtml(formatDateTime(complaint.created_at))]);
  meta.push(["Last updated", escapeHtml(formatDateTime(complaint.updated_at))]);
  if (complaint.resolved_at) {
    meta.push(["Resolved", escapeHtml(formatDateTime(complaint.resolved_at))]);
  }

  const photoCard = complaint.attachments?.length
    ? `<div class="card">
        <div class="card-header">
          <div><h3>Photos</h3><p>${complaint.attachments.length} attached image${
        complaint.attachments.length === 1 ? "" : "s"
      }</p></div>
        </div>
        <div class="card-body">
          <div class="photo-grid">
            ${complaint.attachments
              .map(
                (attachment) => `<button type="button" class="photo-thumb" data-photo-url="${escapeHtml(
                  attachment.url
                )}" data-photo-name="${escapeHtml(attachment.original_filename)}" aria-label="View ${escapeHtml(
                  attachment.original_filename
                )}">
                  <img src="${escapeHtml(attachment.url)}" alt="${escapeHtml(
                  attachment.original_filename
                )}" loading="lazy" />
                </button>`
              )
              .join("")}
          </div>
        </div>
      </div>`
    : "";

  let actionButtons = "";
  if (isSuperAdmin && isOpen) {
    actionButtons += `<button type="button" class="btn btn-primary btn-block" data-action="assign-manager">${icon(
      "user-plus",
      17
    )}<span>${complaint.assigned_manager ? "Reassign Facility Manager" : "Assign Facility Manager"}</span></button>`;
  }
  if (canRecordWorkAssignment) {
    actionButtons += `<button type="button" class="btn btn-primary btn-block" data-action="work-assignment">${icon(
      "user-plus",
      17
    )}<span>${complaint.assigned_to ? "Update work assignment" : "Record work assignment"}</span></button>`;
  }
  if (canOperate && complaint.status === "in_progress") {
    actionButtons += `<button type="button" class="btn btn-success btn-block" data-action="resolve">${icon(
      "check-circle",
      17
    )}<span>Mark resolved</span></button>`;
  }
  if (isSuperAdmin && ["submitted", "under_review"].includes(complaint.status)) {
    actionButtons += `<button type="button" class="btn btn-secondary btn-block" data-action="reject">${icon(
      "alert-circle",
      17
    )}<span>Reject report</span></button>`;
  }

  let reporterHint = "";
  if (user.role === "user") {
    if (complaint.status === "submitted") {
      reporterHint = `<div class="alert alert-info">${icon(
        "info",
        18
      )}<div><strong>Submitted</strong>The admin will review your report and assign it to a Facility Manager.</div></div>`;
    } else if (complaint.status === "under_review") {
      reporterHint = `<div class="alert alert-info">${icon(
        "info",
        18
      )}<div><strong>Assigned</strong>Your report has been assigned to a Facility Manager, who will arrange the cleanup.</div></div>`;
    } else if (complaint.status === "in_progress") {
      reporterHint = `<div class="alert alert-info">${icon(
        "info",
        18
      )}<div><strong>Work in progress</strong>The Facility Manager has assigned cleaning staff and work is underway.</div></div>`;
    } else if (complaint.status === "rejected") {
      reporterHint = `<div class="alert alert-warning">${icon(
        "alert-circle",
        18
      )}<div><strong>Report rejected</strong>Your report was not accepted for further action.</div></div>`;
    }
  }

  const workAssignmentCard = complaint.assigned_to
    ? `<div class="detail-staff">
        <span class="avatar">${icon("user", 17)}</span>
        <div class="detail-staff-meta">
          <div class="detail-staff-name">${escapeHtml(complaint.assigned_to)}</div>
          <div class="detail-staff-sub">${escapeHtml(
            complaint.work_assignment_notes || "Cleaning staff / team"
          )}</div>
        </div>
        ${statusBadge("in_progress")}
      </div>`
    : `<div class="detail-staff">
        <span class="avatar" style="background:var(--color-warning-soft);color:var(--color-warning)">${icon(
          "clock",
          17
        )}</span>
        <div class="detail-staff-meta">
          <div class="detail-staff-name">No cleaning crew yet</div>
          <div class="detail-staff-sub">${
            complaint.assigned_manager
              ? `Facility Manager: ${escapeHtml(complaint.assigned_manager.full_name)}`
              : complaint.department
              ? escapeHtml(complaint.department.name)
              : "Waiting for the admin to assign a Facility Manager"
          }</div>
        </div>
      </div>`;

  const resolutionCard =
    resolved && complaint.resolution_note
      ? `<div class="alert alert-success">${icon(
          "check-circle",
          18
        )}<div><strong>Resolution</strong>${escapeHtml(complaint.resolution_note)}</div></div>`
      : "";

  root.innerHTML = `<div class="detail-layout">
    <div class="detail-main">
      <section class="card detail-header-card">
        <div class="card-body">
          <div class="row-between">
            <span class="detail-ref">${escapeHtml(complaint.reference)}</span>
            <span class="chip">${icon("clock", 14)} ${escapeHtml(
    timeAgo(complaint.created_at)
  )}</span>
          </div>
          <h2 class="detail-title">${escapeHtml(complaint.title)}</h2>
          <div class="detail-badges">
            ${statusBadge(complaint.status)}
            ${priorityBadge(complaint.priority)}
            <span class="chip">${icon("tags", 14)} ${escapeHtml(
    complaint.category?.name || "Uncategorised"
  )}</span>
          </div>
          <p class="detail-description">${escapeHtml(complaint.description)}</p>
          <dl class="meta-grid">
            ${meta
              .map(
                ([label, value]) =>
                  `<div class="meta-item"><dt>${escapeHtml(label)}</dt><dd>${value}</dd></div>`
              )
              .join("")}
          </dl>
        </div>
      </section>

      ${photoCard}

      <section class="card">
        <div class="card-header">
          <div><h3>Activity timeline</h3><p>Every assignment and update is recorded.</p></div>
        </div>
        <div class="card-body">${renderTimeline(history)}</div>
      </section>
    </div>

    <aside class="dashboard-stack">
      <section class="card side-card">
        <div class="card-body">
          <div class="row-between">
            <h3>Current status</h3>
            ${statusBadge(complaint.status)}
          </div>
          ${workAssignmentCard}
          ${reporterHint}
          ${resolutionCard}
          ${
            actionButtons
              ? `<div class="action-stack">${actionButtons}</div>`
              : resolved
              ? `<div class="alert alert-success">${icon(
                  "check-check",
                  18
                )}<div>This complaint is closed. No further changes are possible.</div></div>`
              : ""
          }
          <div class="divider" style="margin:2px 0"></div>
          <div class="stat-line"><span class="stat-name">Reference</span><strong class="mono">${escapeHtml(
            complaint.reference
          )}</strong></div>
          <div class="stat-line"><span class="stat-name">Reported</span><strong>${escapeHtml(
            formatDate(complaint.created_at)
          )}</strong></div>
          ${
            complaint.department
              ? `<div class="stat-line"><span class="stat-name">Responsible team</span><strong>${escapeHtml(
                  complaint.department.name
                )}</strong></div>`
              : ""
          }
          ${
            user.role === "user"
              ? `<a class="btn btn-secondary btn-block" href="/pages/complaint-create.html">${icon(
                  "plus",
                  16
                )}<span>Report another issue</span></a>`
              : ""
          }
        </div>
      </section>
      <div class="card">
        <div class="card-body">
          <div class="row" style="align-items:flex-start">
            <span class="icon" style="color:var(--color-primary)">${icon("shield-check", 20)}</span>
            <div>
              <h3 style="font-size:0.9rem;margin-bottom:4px">Keeping campus clean</h3>
              <p class="small muted">The admin reviews every report and assigns it to a Facility Manager, who tracks it until the work is complete.</p>
            </div>
          </div>
        </div>
      </div>
    </aside>
  </div>`;

  bindDetailActions({ user, complaint, root, reload });
}

function bindDetailActions({ user, complaint, root, reload }) {
  root.querySelectorAll("[data-photo-url]").forEach((button) => {
    button.addEventListener("click", () => {
      const dialog = document.getElementById("photo-dialog");
      const image = document.getElementById("photo-dialog-image");
      const caption = document.getElementById("photo-dialog-caption");
      if (!dialog || !image) return;
      image.src = button.dataset.photoUrl;
      image.alt = button.dataset.photoName || "Complaint photo";
      if (caption) caption.textContent = button.dataset.photoName || "";
      dialog.showModal();
    });
  });

  const assignManagerButton = root.querySelector('[data-action="assign-manager"]');
  assignManagerButton?.addEventListener("click", () =>
    openAssignManagerDialog({ complaint, reload })
  );

  const rejectButton = root.querySelector('[data-action="reject"]');
  rejectButton?.addEventListener("click", () => openRejectDialog({ complaint, reload }));

  const workAssignmentButton = root.querySelector('[data-action="work-assignment"]');
  workAssignmentButton?.addEventListener("click", () =>
    openWorkAssignmentDialog({ complaint, reload })
  );

  const resolveButton = root.querySelector('[data-action="resolve"]');
  resolveButton?.addEventListener("click", () =>
    openResolveDialog({ complaint, reload, button: resolveButton })
  );
}

export async function openWorkAssignmentDialog({ complaint, reload }) {
  const form = document.createElement("form");
  form.id = "work-assignment-form";
  form.className = "modal-form";
  form.noValidate = true;

  form.innerHTML = `<div id="work-assignment-alert" class="alert hidden"></div>
    <div class="field">
      <label for="assigned-to">Assigned cleaning staff / team <span class="required">*</span></label>
      <input class="input" id="assigned-to" name="assigned_to" type="text" placeholder="e.g. John's Cleaning Team" maxlength="200" required />
      <div class="field-error" data-error-for="assigned_to"></div>
    </div>
    <div class="field">
      <label for="work-assignment-notes">Work assignment notes (optional)</label>
      <textarea class="textarea" id="work-assignment-notes" name="work_assignment_notes" maxlength="1000" rows="3" placeholder="Add access details, timing, or special instructions…"></textarea>
    </div>
    ${
      complaint.assigned_to
        ? `<div class="alert alert-info">${icon(
            "info",
            18
          )}<div>Updating work assignment replaces "${escapeHtml(
            complaint.assigned_to
          )}" and moves the complaint to In Progress.</div></div>`
        : ""
    }`;

  const footer = document.createElement("div");
  footer.innerHTML = `<button type="button" class="btn btn-secondary" data-close-modal>Close</button>
    <button type="submit" form="work-assignment-form" class="btn btn-primary" id="confirm-work-assignment">Record assignment</button>`;

  const modal = openModal({
    title: complaint.assigned_to ? "Update work assignment" : "Record work assignment",
    subtitle: `${complaint.reference} · ${complaint.title}`,
    content: form,
    footer,
    size: "modal-lg",
  });

  footer.querySelector("[data-close-modal]")?.addEventListener("click", modal.close);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const alertBox = form.querySelector("#work-assignment-alert");
    const errorSlot = form.querySelector('[data-error-for="assigned_to"]');
    errorSlot.textContent = "";
    clearFormAlert(alertBox);
    const assignedTo = form.elements.namedItem("assigned_to").value.trim();
    if (!assignedTo) {
      errorSlot.textContent = "Enter the cleaning staff or team name.";
      form.elements.namedItem("assigned_to").setAttribute("aria-invalid", "true");
      form.elements.namedItem("assigned_to").focus();
      return;
    }
    const submit = form.querySelector("#confirm-work-assignment");
    setButtonLoading(submit, true, "Recording assignment…");
    try {
      await api.patch(`/complaints/${complaint.id}/work-assignment`, {
        assigned_to: assignedTo,
        work_assignment_notes: form.elements.namedItem("work_assignment_notes").value.trim() || null,
        expected_version: complaint.version,
      });
      modal.close();
      toast("Work assignment recorded.", "success", "Assignment saved");
      await reload();
    } catch (error) {
      setButtonLoading(submit, false);
      if (error instanceof ApiError && error.fieldErrors.length) {
        applyApiFieldErrors(form, error.fieldErrors);
      }
      setFormAlert(alertBox, friendlyError(error), "error");
      if (error instanceof ApiError && error.code === "version_conflict") {
        setTimeout(async () => {
          modal.close();
          await reload();
        }, 1200);
      }
    }
  });
}

export function openResolveDialog({ complaint, reload, button }) {
  const form = document.createElement("form");
  form.id = "resolve-form";
  form.className = "modal-form";
  form.noValidate = true;
  form.innerHTML = `<div id="resolve-alert" class="alert hidden"></div>
    <div class="alert alert-info">${icon(
      "info",
      18
    )}<div><strong>Only resolved when the work is complete.</strong>Resolved complaints are closed and cannot be reopened.</div></div>
    <div class="field">
      <label for="resolution-note">Resolution note <span class="required">*</span></label>
      <textarea class="textarea" id="resolution-note" name="resolution_note" required maxlength="2000" rows="4" placeholder="Describe what was cleaned, removed, or repaired…"></textarea>
      <div class="field-error" data-error-for="resolution_note"></div>
    </div>
    <div class="field">
      <label for="resolve-note">Timeline note (optional)</label>
      <textarea class="textarea" id="resolve-note" name="note" maxlength="2000" rows="2" placeholder="Any additional context…"></textarea>
    </div>`;

  const footer = document.createElement("div");
  footer.innerHTML = `<button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
    <button type="submit" form="resolve-form" class="btn btn-success" id="confirm-resolve">${icon(
      "check-circle",
      16
    )}<span>Mark resolved</span></button>`;

  const modal = openModal({
    title: "Mark complaint resolved",
    subtitle: `${complaint.reference} · ${complaint.title}`,
    content: form,
    footer,
    size: "modal-lg",
  });
  footer.querySelector("[data-close-modal]")?.addEventListener("click", modal.close);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const alertBox = form.querySelector("#resolve-alert");
    const note = form.elements.namedItem("resolution_note").value.trim();
    const errorSlot = form.querySelector('[data-error-for="resolution_note"]');
    errorSlot.textContent = "";
    clearFormAlert(alertBox);
    if (!note) {
      errorSlot.textContent = "A resolution note is required.";
      form.elements.namedItem("resolution_note").setAttribute("aria-invalid", "true");
      form.elements.namedItem("resolution_note").focus();
      return;
    }
    const submit = form.querySelector("#confirm-resolve");
    setButtonLoading(submit, true, "Resolving…");
    try {
      await api.patch(`/complaints/${complaint.id}/status`, {
        status: "resolved",
        resolution_note: note,
        note: form.elements.namedItem("note").value.trim() || null,
        expected_version: complaint.version,
      });
      modal.close();
      toast("The complaint has been marked resolved.", "success", "Work complete");
      await reload();
    } catch (error) {
      setButtonLoading(submit, false);
      setFormAlert(alertBox, friendlyError(error), "error");
      if (error instanceof ApiError && error.code === "version_conflict") {
        setTimeout(async () => {
          modal.close();
          await reload();
        }, 1200);
      }
    }
  });
}

export async function openReviewDialog({ complaint, reload }) {
  const confirmed = await confirmDialog({
    title: "Move to Under Review?",
    message: `${complaint.reference} will be marked as Under Review ahead of assigning work.`,
    confirmLabel: "Under review",
  });
  if (!confirmed) return;
  try {
    await api.patch(`/complaints/${complaint.id}/status`, {
      status: "under_review",
      expected_version: complaint.version,
    });
    toast("Complaint moved to under review.", "success");
    await reload();
  } catch (error) {
    toast(friendlyError(error), "error");
  }
}

export function openRejectDialog({ complaint, reload }) {
  const form = document.createElement("form");
  form.id = "reject-form";
  form.className = "modal-form";
  form.noValidate = true;
  form.innerHTML = `<div id="reject-alert" class="alert hidden"></div>
    <div class="alert alert-warning">${icon(
      "alert-circle",
      18
    )}<div><strong>Rejected complaints are closed.</strong>The reporter will see that the report was not accepted.</div></div>
    <div class="field">
      <label for="reject-note">Rejection reason <span class="required">*</span></label>
      <textarea class="textarea" id="reject-note" name="note" required maxlength="2000" rows="3" placeholder="Explain why this report is being rejected…"></textarea>
      <div class="field-error" data-error-for="note"></div>
    </div>`;

  const footer = document.createElement("div");
  footer.innerHTML = `<button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
    <button type="submit" form="reject-form" class="btn btn-danger" id="confirm-reject">Reject complaint</button>`;

  const modal = openModal({
    title: "Reject complaint",
    subtitle: `${complaint.reference} · ${complaint.title}`,
    content: form,
    footer,
    size: "modal-lg",
  });
  footer.querySelector("[data-close-modal]")?.addEventListener("click", modal.close);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const alertBox = form.querySelector("#reject-alert");
    const note = form.elements.namedItem("note").value.trim();
    const errorSlot = form.querySelector('[data-error-for="note"]');
    errorSlot.textContent = "";
    clearFormAlert(alertBox);
    if (!note) {
      errorSlot.textContent = "A rejection reason is required.";
      form.elements.namedItem("note").setAttribute("aria-invalid", "true");
      form.elements.namedItem("note").focus();
      return;
    }
    const submit = form.querySelector("#confirm-reject");
    setButtonLoading(submit, true, "Rejecting…");
    try {
      await api.patch(`/complaints/${complaint.id}/status`, {
        status: "rejected",
        note,
        expected_version: complaint.version,
      });
      modal.close();
      toast("The complaint has been rejected.", "success");
      await reload();
    } catch (error) {
      setButtonLoading(submit, false);
      setFormAlert(alertBox, friendlyError(error), "error");
      if (error instanceof ApiError && error.code === "version_conflict") {
        setTimeout(async () => {
          modal.close();
          await reload();
        }, 1200);
      }
    }
  });
}

export async function openAssignManagerDialog({ complaint, reload }) {
  let managers;
  try {
    managers = await api.get("/admin/facility-managers?active=true");
  } catch (error) {
    toast(friendlyError(error), "error");
    return;
  }
  const available = managers.filter(
    (manager) => manager.department_id && manager.id !== complaint.assigned_manager?.id
  );
  if (!available.length) {
    toast(
      "Create an active Facility Manager with a department before assigning complaints.",
      "error",
      "No Facility Manager available"
    );
    return;
  }

  const reassigning = Boolean(complaint.assigned_manager);
  const form = document.createElement("form");
  form.id = "assign-manager-form";
  form.className = "modal-form";
  form.noValidate = true;
  form.innerHTML = `<div id="assign-manager-alert" class="alert hidden"></div>
    ${
      reassigning
        ? `<div class="alert alert-info">${icon(
            "info",
            18
          )}<div>Currently assigned to <strong>${escapeHtml(
            complaint.assigned_manager.full_name
          )}</strong>. Reassigning moves the complaint to the new manager's queue.</div></div>`
        : ""
    }
    <div class="field">
      <label for="assign-manager">Facility Manager <span class="required">*</span></label>
      <select class="select" id="assign-manager" name="facility_manager_id" required>
        <option value="">Choose a Facility Manager</option>
        ${available
          .map(
            (manager) =>
              `<option value="${manager.id}">${escapeHtml(manager.full_name)} · ${escapeHtml(
                manager.department_name || "No department"
              )}</option>`
          )
          .join("")}
      </select>
      <div class="field-error" data-error-for="facility_manager_id"></div>
      <div class="field-hint">The complaint moves to this manager's department and appears only in their queue.</div>
    </div>
    <div class="field">
      <label for="assign-manager-note">Note for the manager (optional)</label>
      <textarea class="textarea" id="assign-manager-note" name="note" maxlength="1000" rows="3" placeholder="Add priority, access details, or other instructions…"></textarea>
    </div>`;

  const footer = document.createElement("div");
  footer.innerHTML = `<button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>
    <button type="submit" form="assign-manager-form" class="btn btn-primary" id="confirm-assign-manager">${icon(
      "user-plus",
      16
    )}<span>${reassigning ? "Reassign" : "Assign"}</span></button>`;

  const modal = openModal({
    title: reassigning ? "Reassign Facility Manager" : "Assign Facility Manager",
    subtitle: `${complaint.reference} · ${complaint.title}`,
    content: form,
    footer,
    size: "modal-lg",
  });
  footer.querySelector("[data-close-modal]")?.addEventListener("click", modal.close);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const alertBox = form.querySelector("#assign-manager-alert");
    const select = form.elements.namedItem("facility_manager_id");
    const errorSlot = form.querySelector('[data-error-for="facility_manager_id"]');
    errorSlot.textContent = "";
    clearFormAlert(alertBox);
    if (!select.value) {
      errorSlot.textContent = "Choose a Facility Manager.";
      select.setAttribute("aria-invalid", "true");
      select.focus();
      return;
    }
    const submit = form.querySelector("#confirm-assign-manager");
    setButtonLoading(submit, true, "Assigning…");
    try {
      const updated = await api.patch(`/complaints/${complaint.id}/assign-manager`, {
        facility_manager_id: Number(select.value),
        note: form.elements.namedItem("note").value.trim() || null,
        expected_version: complaint.version,
      });
      modal.close();
      toast(
        `Assigned to ${updated.assigned_manager?.full_name || "the Facility Manager"}.`,
        "success",
        reassigning ? "Complaint reassigned" : "Complaint assigned"
      );
      await reload();
    } catch (error) {
      setButtonLoading(submit, false);
      setFormAlert(alertBox, friendlyError(error), "error");
      if (error instanceof ApiError && error.code === "version_conflict") {
        setTimeout(async () => {
          modal.close();
          await reload();
        }, 1200);
      }
    }
  });
}

/* --------------------------------------------------------------------------
   Entry points
-------------------------------------------------------------------------- */
const page = document.body.dataset.page;
if (page === "complaint-create") {
  initCreateComplaint();
} else if (page === "complaint-detail") {
  initComplaintDetail();
}

const photoDialog = document.getElementById("photo-dialog");
if (photoDialog) {
  photoDialog.addEventListener("click", (event) => {
    if (event.target === photoDialog) photoDialog.close();
  });
  photoDialog.querySelectorAll("[data-close-photo-dialog]").forEach((button) => {
    button.addEventListener("click", () => photoDialog.close());
  });
}
