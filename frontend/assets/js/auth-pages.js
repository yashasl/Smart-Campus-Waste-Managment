import { login, register, redirectIfAuthenticated, homeForRole } from "./auth.js";
import { ApiError } from "./api.js";
import { icon } from "./components.js";
import {
  applyApiFieldErrors,
  clearFieldErrors,
  clearFormAlert,
  isEmail,
  passwordChecks,
  setFieldError,
  setFormAlert,
} from "./validation.js";
import { safeNextPath, setButtonLoading } from "./util.js";

function bindPasswordToggle(button) {
  const targetId = button.dataset.passwordToggle;
  const input = document.getElementById(targetId);
  if (!input) return;
  button.addEventListener("click", () => {
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    button.innerHTML = icon(show ? "eye-off" : "eye", 18);
    button.setAttribute("aria-label", show ? "Hide password" : "Show password");
  });
}

function preserveNextLinks() {
  const next = new URLSearchParams(window.location.search).get("next");
  if (!next) return;
  document.querySelectorAll("[data-next-link]").forEach((link) => {
    const url = new URL(link.getAttribute("href"), window.location.origin);
    url.searchParams.set("next", next);
    link.href = `${url.pathname}${url.search}`;
  });
}

async function redirectIfSignedIn() {
  try {
    return await redirectIfAuthenticated();
  } catch {
    return false;
  }
}

async function initLogin() {
  if (await redirectIfSignedIn()) return;
  const form = document.getElementById("login-form");
  if (!form) return;
  const alertBox = document.getElementById("form-alert");
  const submit = document.getElementById("login-submit");

  document.querySelectorAll("[data-password-toggle]").forEach(bindPasswordToggle);
  preserveNextLinks();

  const reason = new URLSearchParams(window.location.search).get("reason");
  if (reason === "session") {
    setFormAlert(alertBox, "Your session ended. Sign in again to continue.", "info");
  } else if (reason === "inactive") {
    setFormAlert(alertBox, "This account has been deactivated. Contact campus operations.", "warning");
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFieldErrors(form);
    clearFormAlert(alertBox);
    const email = form.elements.namedItem("email").value.trim();
    const password = form.elements.namedItem("password").value;
    let valid = true;
    if (!email) {
      setFieldError(form, "email", "Enter your email address.");
      valid = false;
    } else if (!isEmail(email)) {
      setFieldError(form, "email", "Enter a valid email address.");
      valid = false;
    }
    if (!password) {
      setFieldError(form, "password", "Enter your password.");
      valid = false;
    }
    if (!valid) {
      form.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }

    setButtonLoading(submit, true, "Signing in…");
    try {
      const user = await login(email, password);
      window.location.assign(safeNextPath(homeForRole(user.role)));
    } catch (error) {
      setButtonLoading(submit, false);
      if (error instanceof ApiError && error.fieldErrors.length) {
        applyApiFieldErrors(form, error.fieldErrors);
      }
      if (error instanceof ApiError && error.status === 401) {
        setFormAlert(alertBox, "Incorrect email or password. Please try again.", "error");
      } else if (error instanceof ApiError && error.status === 429) {
        setFormAlert(
          alertBox,
          "Too many sign-in attempts. Wait a few minutes and try again.",
          "error"
        );
      } else {
        setFormAlert(alertBox, error.message || "Sign in failed. Please try again.", "error");
      }
    }
  });
}

function renderPasswordChecks(container, value) {
  if (!container) return true;
  const checks = passwordChecks(value);
  container.innerHTML = checks
    .map(
      (check) => `<div class="password-check${check.ok ? " is-ok" : ""}" data-check="${check.key}">
        <span class="check-dot">${check.ok ? "✓" : "•"}</span>
        <span>${check.label}</span>
      </div>`
    )
    .join("");
  return checks.every((check) => check.ok);
}

async function initRegister() {
  if (await redirectIfSignedIn()) return;
  const form = document.getElementById("register-form");
  if (!form) return;
  const alertBox = document.getElementById("form-alert");
  const submit = document.getElementById("register-submit");
  const passwordInput = form.elements.namedItem("password");
  const checksBox = document.getElementById("password-checks");

  document.querySelectorAll("[data-password-toggle]").forEach(bindPasswordToggle);
  preserveNextLinks();

  passwordInput?.addEventListener("input", () => {
    renderPasswordChecks(checksBox, passwordInput.value);
  });
  renderPasswordChecks(checksBox, "");

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFieldErrors(form);
    clearFormAlert(alertBox);
    const fullName = form.elements.namedItem("full_name").value.trim();
    const email = form.elements.namedItem("email").value.trim();
    const password = form.elements.namedItem("password").value;
    const confirm = form.elements.namedItem("confirm_password").value;
    let valid = true;

    if (fullName.length < 2) {
      setFieldError(form, "full_name", "Enter your full name.");
      valid = false;
    }
    if (!email) {
      setFieldError(form, "email", "Enter your email address.");
      valid = false;
    } else if (!isEmail(email)) {
      setFieldError(form, "email", "Enter a valid email address.");
      valid = false;
    }
    if (!passwordChecks(password).every((check) => check.ok)) {
      setFieldError(
        form,
        "password",
        "Use at least 8 characters with at least one letter and one number."
      );
      valid = false;
    }
    if (!confirm) {
      setFieldError(form, "confirm_password", "Confirm your password.");
      valid = false;
    } else if (password !== confirm) {
      setFieldError(form, "confirm_password", "The passwords do not match.");
      valid = false;
    }
    if (!valid) {
      form.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }

    setButtonLoading(submit, true, "Creating account…");
    try {
      const user = await register({
        full_name: fullName,
        email,
        password,
        confirm_password: confirm,
      });
      window.location.assign(safeNextPath(homeForRole(user.role)));
    } catch (error) {
      setButtonLoading(submit, false);
      if (error instanceof ApiError && error.fieldErrors.length) {
        applyApiFieldErrors(form, error.fieldErrors);
        setFormAlert(alertBox, "Please review the highlighted fields.", "error");
      } else if (error instanceof ApiError && error.status === 409) {
        setFormAlert(
          alertBox,
          "An account with that email already exists. Try signing in instead.",
          "error"
        );
      } else {
        setFormAlert(alertBox, error.message || "Registration failed. Please try again.", "error");
      }
    }
  });
}

const page = document.body.dataset.page;
if (page === "login") initLogin();
else if (page === "register") initRegister();
