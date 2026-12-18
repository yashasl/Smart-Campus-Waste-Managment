import { logout, updateProfile } from "./auth.js";
import { ApiError } from "./api.js";
import { friendlyError, icon, roleBadge, toast } from "./components.js";
import { PAGE_TITLES, ROLES } from "./config.js";
import { initProtectedPage } from "./shell.js";
import {
  applyApiFieldErrors,
  clearFieldErrors,
  clearFormAlert,
  passwordChecks,
  setFieldError,
  setFormAlert,
} from "./validation.js";
import {
  escapeHtml,
  formatDate,
  initials,
  setButtonLoading,
} from "./util.js";

function updateChrome(user) {
  document.querySelectorAll(".sidebar-user-name").forEach((node) => {
    node.textContent = user.full_name;
  });
  document.querySelectorAll(".sidebar-user .avatar").forEach((node) => {
    node.textContent = initials(user.full_name);
  });
}

function bindPasswordToggles() {
  document.querySelectorAll("[data-password-toggle]").forEach((button) => {
    const input = document.getElementById(button.dataset.passwordToggle);
    if (!input) return;
    button.addEventListener("click", () => {
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      button.innerHTML = icon(show ? "eye-off" : "eye", 18);
      button.setAttribute("aria-label", show ? "Hide password" : "Show password");
    });
  });
}

async function initProfile() {
  const ctx = await initProtectedPage({
    active: "profile",
    roles: null,
    title: PAGE_TITLES.profile[0],
    subtitle: PAGE_TITLES.profile[1],
  });
  if (!ctx) return;
  let user = ctx.user;
  const root = document.getElementById("profile-root");

  const render = () => {
    root.innerHTML = `<div class="profile-grid">
      <aside class="card profile-summary">
        <div class="profile-avatar" data-profile-avatar>${escapeHtml(initials(user.full_name))}</div>
        <h2 data-profile-name>${escapeHtml(user.full_name)}</h2>
        <p data-profile-email>${escapeHtml(user.email)}</p>
        <div class="mt-2">${roleBadge(user.role)}</div>
        <div class="profile-meta">
          <div class="profile-meta-line"><span>Role</span><strong>${escapeHtml(
            ROLES[user.role] || user.role
          )}</strong></div>
          ${
            user.department_name
              ? `<div class="profile-meta-line"><span>Department</span><strong>${escapeHtml(
                  user.department_name
                )}</strong></div>`
              : ""
          }
          <div class="profile-meta-line"><span>Member since</span><strong>${escapeHtml(
            formatDate(user.created_at)
          )}</strong></div>
          <div class="profile-meta-line"><span>Account</span><strong>${
            user.is_active ? "Active" : "Inactive"
          }</strong></div>
        </div>
        <button type="button" class="btn btn-secondary btn-block mt-4" id="profile-logout">${icon(
          "logout",
          16
        )}<span>Sign out</span></button>
      </aside>

      <div class="profile-forms">
        <section class="card">
          <div class="card-header">
            <div><h3>Personal details</h3><p>Your name appears on reports you submit.</p></div>
          </div>
          <div class="card-body">
            <form id="details-form" class="stack" novalidate>
              <div id="details-alert" class="alert hidden"></div>
              <div class="field-row">
                <div class="field">
                  <label for="full-name">Full name <span class="required">*</span></label>
                  <input class="input" id="full-name" name="full_name" type="text" maxlength="120" value="${escapeHtml(
                    user.full_name
                  )}" autocomplete="name" required />
                  <div class="field-error" data-error-for="full_name"></div>
                </div>
                <div class="field">
                  <label for="profile-email">Email address</label>
                  <input class="input" id="profile-email" type="email" value="${escapeHtml(
                    user.email
                  )}" readonly />
                  <div class="field-hint">Contact campus operations to change your email address.</div>
                </div>
              </div>
              <div class="form-actions">
                <button type="submit" class="btn btn-primary" id="save-details">Save changes</button>
              </div>
            </form>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <div><h3>Password</h3><p>Use at least 8 characters with a letter and a number.</p></div>
          </div>
          <div class="card-body">
            <form id="password-form" class="stack" novalidate>
              <div id="password-alert" class="alert hidden"></div>
              <div class="field">
                <label for="current-password">Current password <span class="required">*</span></label>
                <div class="password-field">
                  <input class="input" id="current-password" name="current_password" type="password" autocomplete="current-password" required />
                  <button type="button" class="password-toggle" data-password-toggle="current-password" aria-label="Show password">${icon(
                    "eye",
                    18
                  )}</button>
                </div>
                <div class="field-error" data-error-for="current_password"></div>
              </div>
              <div class="field-row">
                <div class="field">
                  <label for="new-password">New password <span class="required">*</span></label>
                  <div class="password-field">
                    <input class="input" id="new-password" name="new_password" type="password" autocomplete="new-password" required />
                    <button type="button" class="password-toggle" data-password-toggle="new-password" aria-label="Show password">${icon(
                      "eye",
                      18
                    )}</button>
                  </div>
                  <div class="field-error" data-error-for="new_password"></div>
                  <div class="password-checks" id="profile-password-checks"></div>
                </div>
                <div class="field">
                  <label for="confirm-new-password">Confirm new password <span class="required">*</span></label>
                  <div class="password-field">
                    <input class="input" id="confirm-new-password" name="confirm_password" type="password" autocomplete="new-password" required />
                    <button type="button" class="password-toggle" data-password-toggle="confirm-new-password" aria-label="Show password">${icon(
                      "eye",
                      18
                    )}</button>
                  </div>
                  <div class="field-error" data-error-for="confirm_password"></div>
                </div>
              </div>
              <div class="form-actions">
                <button type="submit" class="btn btn-primary" id="save-password">Update password</button>
              </div>
            </form>
          </div>
        </section>
      </div>
    </div>`;

    bindPasswordToggles();
    document.getElementById("profile-logout")?.addEventListener("click", () => logout());

    const detailsForm = document.getElementById("details-form");
    const detailsAlert = document.getElementById("details-alert");
    const saveDetails = document.getElementById("save-details");
    detailsForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearFieldErrors(detailsForm);
      clearFormAlert(detailsAlert);
      const fullName = detailsForm.elements.namedItem("full_name").value.trim();
      if (fullName.length < 2) {
        setFieldError(detailsForm, "full_name", "Enter your full name.");
        detailsForm.elements.namedItem("full_name").focus();
        return;
      }
      setButtonLoading(saveDetails, true, "Saving…");
      try {
        const updated = await updateProfile({ full_name: fullName });
        user = updated;
        document.querySelector("[data-profile-name]").textContent = updated.full_name;
        document.querySelector("[data-profile-avatar]").textContent = initials(updated.full_name);
        updateChrome(updated);
        toast("Your details have been updated.", "success");
      } catch (error) {
        if (error instanceof ApiError && error.fieldErrors.length) {
          applyApiFieldErrors(detailsForm, error.fieldErrors);
        }
        setFormAlert(detailsAlert, friendlyError(error), "error");
      } finally {
        setButtonLoading(saveDetails, false);
      }
    });

    const passwordForm = document.getElementById("password-form");
    const passwordAlert = document.getElementById("password-alert");
    const savePassword = document.getElementById("save-password");
    const newPassword = passwordForm.elements.namedItem("new_password");
    const checksBox = document.getElementById("profile-password-checks");

    const refreshChecks = () => {
      const checks = passwordChecks(newPassword.value);
      checksBox.innerHTML = checks
        .map(
          (check) => `<div class="password-check${check.ok ? " is-ok" : ""}">
            <span class="check-dot">${check.ok ? "✓" : "•"}</span>
            <span>${check.label}</span>
          </div>`
        )
        .join("");
      return checks.every((check) => check.ok);
    };
    newPassword.addEventListener("input", refreshChecks);
    refreshChecks();

    passwordForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearFieldErrors(passwordForm);
      clearFormAlert(passwordAlert);
      const current = passwordForm.elements.namedItem("current_password").value;
      const next = newPassword.value;
      const confirm = passwordForm.elements.namedItem("confirm_password").value;
      let valid = true;
      if (!current) {
        setFieldError(passwordForm, "current_password", "Enter your current password.");
        valid = false;
      }
      if (!refreshChecks()) {
        setFieldError(
          passwordForm,
          "new_password",
          "Use at least 8 characters with a letter and a number."
        );
        valid = false;
      }
      if (!confirm) {
        setFieldError(passwordForm, "confirm_password", "Confirm your new password.");
        valid = false;
      } else if (next !== confirm) {
        setFieldError(passwordForm, "confirm_password", "The passwords do not match.");
        valid = false;
      }
      if (!valid) {
        passwordForm.querySelector('[aria-invalid="true"]')?.focus();
        return;
      }

      setButtonLoading(savePassword, true, "Updating…");
      try {
        await updateProfile({
          current_password: current,
          new_password: next,
        });
        passwordForm.reset();
        refreshChecks();
        toast("Your password has been updated.", "success");
      } catch (error) {
        if (error instanceof ApiError && error.fieldErrors.length) {
          applyApiFieldErrors(passwordForm, error.fieldErrors);
        }
        setFormAlert(passwordAlert, friendlyError(error), "error");
      } finally {
        setButtonLoading(savePassword, false);
      }
    });
  };

  render();
}

initProfile();
