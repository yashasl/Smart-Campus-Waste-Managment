import { api, ApiError } from "./api.js";
import { HOME_BY_ROLE } from "./config.js";
import { currentPath } from "./util.js";

const USER_KEY = "scw_user";

export function getCachedUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setCachedUser(user) {
  try {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    /* storage may be unavailable */
  }
}

export function clearCachedUser() {
  try {
    localStorage.removeItem(USER_KEY);
  } catch {
    /* storage may be unavailable */
  }
}

export function homeForRole(role) {
  return HOME_BY_ROLE[role] || "/";
}

export function loginPath(reason) {
  const params = new URLSearchParams();
  const next = currentPath();
  if (next && next !== "/" && !next.startsWith("/login.html")) {
    params.set("next", next);
  }
  if (reason) params.set("reason", reason);
  const query = params.toString();
  return `/login.html${query ? `?${query}` : ""}`;
}

export async function fetchMe() {
  try {
    const user = await api.get("/auth/me", { redirectOn401: false });
    setCachedUser(user);
    return user;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      clearCachedUser();
      return null;
    }
    throw error;
  }
}

export async function login(email, password) {
  const data = await api.post(
    "/auth/login",
    { email, password },
    { redirectOn401: false }
  );
  setCachedUser(data.user);
  return data.user;
}

export async function register(payload) {
  const data = await api.post("/auth/register", payload, { redirectOn401: false });
  setCachedUser(data.user);
  return data.user;
}

export async function updateProfile(payload) {
  const user = await api.patch("/auth/me", payload);
  setCachedUser(user);
  return user;
}

export async function logout() {
  try {
    await api.post("/auth/logout", {}, { redirectOn401: false });
  } catch {
    /* the local session should still be cleared */
  }
  clearCachedUser();
  window.location.assign("/login.html");
}

export async function requireUser(allowedRoles = null) {
  const user = await fetchMe();
  if (!user) {
    window.location.replace(loginPath("session"));
    throw new Error("Not authenticated");
  }
  if (Array.isArray(allowedRoles) && !allowedRoles.includes(user.role)) {
    window.location.replace(homeForRole(user.role));
    throw new Error("Not authorized for this page");
  }
  return user;
}

export async function redirectIfAuthenticated() {
  const user = await fetchMe();
  if (user) {
    window.location.replace(homeForRole(user.role));
    return true;
  }
  return false;
}
