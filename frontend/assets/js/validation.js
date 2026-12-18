export function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value || "").trim());
}

export function passwordChecks(value) {
  const text = String(value || "");
  return [
    { key: "length", label: "At least 8 characters", ok: text.length >= 8 },
    { key: "letter", label: "Contains a letter", ok: /[A-Za-z]/.test(text) },
    { key: "number", label: "Contains a number", ok: /\d/.test(text) },
  ];
}

export function passwordScore(value) {
  return passwordChecks(value).filter((item) => item.ok).length;
}

function findField(form, field) {
  const name = String(field || "").split(".").pop();
  if (!name) return null;
  return form.querySelector(`[name="${name}"]`);
}

function errorSlot(form, field) {
  const name = String(field || "").split(".").pop();
  if (!name) return null;
  return form.querySelector(`[data-error-for="${name}"]`);
}

export function setFieldError(form, field, message) {
  const input = findField(form, field);
  const slot = errorSlot(form, field);
  if (input) input.setAttribute("aria-invalid", "true");
  if (slot) slot.textContent = message;
}

export function clearFieldError(form, field) {
  const input = findField(form, field);
  const slot = errorSlot(form, field);
  if (input) input.removeAttribute("aria-invalid");
  if (slot) slot.textContent = "";
}

export function clearFieldErrors(form) {
  form.querySelectorAll('[aria-invalid="true"]').forEach((input) => {
    input.removeAttribute("aria-invalid");
  });
  form.querySelectorAll("[data-error-for]").forEach((slot) => {
    slot.textContent = "";
  });
}

export function applyApiFieldErrors(form, details = [], mapping = {}) {
  clearFieldErrors(form);
  const parsed = Array.isArray(details)
    ? details.filter((item) => item && item.field)
    : [];
  parsed.forEach((item) => {
    const raw = String(item.field).split(".").pop();
    const field = mapping[raw] || raw;
    setFieldError(form, field, item.message || "Please check this value.");
  });
  const firstInvalid = form.querySelector('[aria-invalid="true"]');
  if (firstInvalid) firstInvalid.focus();
  return parsed.length > 0;
}

export function setFormAlert(element, message, type = "error") {
  if (!element) return;
  if (!message) {
    element.className = "alert hidden";
    element.textContent = "";
    return;
  }
  element.className = `alert alert-${type}`;
  element.textContent = message;
}

export function clearFormAlert(element) {
  setFormAlert(element, "");
}

export function validateRequired(form, fields) {
  clearFieldErrors(form);
  let valid = true;
  fields.forEach(([name, label]) => {
    const input = findField(form, name);
    if (!input) return;
    const value = String(input.value || "").trim();
    if (!value) {
      setFieldError(form, name, `${label} is required.`);
      valid = false;
    }
  });
  if (!valid) {
    form.querySelector('[aria-invalid="true"]')?.focus();
  }
  return valid;
}
