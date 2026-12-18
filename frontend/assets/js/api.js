import { API_BASE } from "./config.js";
import { getCookie } from "./util.js";

const CSRF_COOKIE = "scw_csrf_token";
const CSRF_HEADER = "X-CSRF-Token";
const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export class ApiError extends Error {
  constructor(status, message, code = "error", details = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  get fieldErrors() {
    if (!Array.isArray(this.details)) return [];
    return this.details.filter(
      (item) => item && typeof item === "object" && typeof item.field === "string"
    );
  }
}

function redirectToLogin() {
  const path = window.location.pathname;
  if (path === "/login.html" || path === "/register.html") return;
  try {
    localStorage.removeItem("scw_user");
  } catch {
    /* storage may be unavailable */
  }
  const next = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  window.location.assign(`/login.html?next=${encodeURIComponent(next)}`);
}

function extractError(status, payload) {
  const base = {
    message: `Request failed (${status}).`,
    code: "error",
    details: null,
  };
  if (payload && typeof payload === "object" && payload.error) {
    base.message = payload.error.message || base.message;
    base.code = payload.error.code || base.code;
    base.details = payload.error.details ?? null;
  } else if (typeof payload === "string" && payload.trim()) {
    base.message = payload.trim().slice(0, 300);
  }
  return base;
}

async function readBody(response) {
  if (response.status === 204) return null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }
  const text = await response.text();
  return text || null;
}

export async function request(
  path,
  { method = "GET", body, headers = {}, redirectOn401 = true } = {}
) {
  const finalHeaders = { Accept: "application/json", ...headers };
  if (UNSAFE_METHODS.has(method) && body !== undefined) {
    finalHeaders["Content-Type"] = "application/json";
  }
  if (UNSAFE_METHODS.has(method)) {
    const csrf = getCookie(CSRF_COOKIE);
    if (csrf) finalHeaders[CSRF_HEADER] = csrf;
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: "same-origin",
      headers: finalHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      0,
      "Cannot reach the server. Check your connection and try again.",
      "network_error"
    );
  }

  const data = await readBody(response);
  if (!response.ok) {
    if (response.status === 401 && redirectOn401) {
      redirectToLogin();
    }
    const error = extractError(response.status, data);
    throw new ApiError(response.status, error.message, error.code, error.details);
  }
  return data;
}

export const api = {
  get: (path, options = {}) => request(path, { ...options, method: "GET" }),
  post: (path, body, options = {}) => request(path, { ...options, method: "POST", body }),
  patch: (path, body, options = {}) => request(path, { ...options, method: "PATCH", body }),
  delete: (path, options = {}) => request(path, { ...options, method: "DELETE" }),
};

export function upload(path, formData, { onProgress, redirectOn401 = true } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE}${path}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader("Accept", "application/json");
    const csrf = getCookie(CSRF_COOKIE);
    if (csrf) xhr.setRequestHeader(CSRF_HEADER, csrf);

    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable && typeof onProgress === "function") {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });

    xhr.addEventListener("load", () => {
      let payload = null;
      const contentType = xhr.getResponseHeader("content-type") || "";
      if (contentType.includes("application/json")) {
        try {
          payload = JSON.parse(xhr.responseText);
        } catch {
          payload = null;
        }
      } else if (xhr.responseText) {
        payload = xhr.responseText;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(payload);
        return;
      }
      if (xhr.status === 401 && redirectOn401) {
        redirectToLogin();
      }
      const error = extractError(xhr.status, payload);
      reject(new ApiError(xhr.status, error.message, error.code, error.details));
    });

    xhr.addEventListener("error", () => {
      reject(new ApiError(0, "The upload failed. Check your connection and try again.", "network_error"));
    });

    xhr.addEventListener("abort", () => {
      reject(new ApiError(0, "The upload was cancelled.", "aborted"));
    });

    xhr.send(formData);
  });
}

export async function downloadFile(path, fallbackName = "download.csv") {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      credentials: "same-origin",
      headers: { Accept: "text/csv, application/octet-stream" },
    });
  } catch {
    throw new ApiError(0, "Cannot reach the server. Check your connection and try again.", "network_error");
  }

  if (!response.ok) {
    if (response.status === 401) redirectToLogin();
    const payload = await readBody(response);
    const error = extractError(response.status, payload);
    throw new ApiError(response.status, error.message, error.code, error.details);
  }

  const blob = await response.blob();
  let filename = fallbackName;
  const disposition = response.headers.get("content-disposition") || "";
  const match = disposition.match(/filename="?([^";]+)"?/i);
  if (match) filename = match[1];

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
