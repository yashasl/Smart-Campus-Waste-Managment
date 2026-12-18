import { fetchMe, homeForRole } from "./auth.js";

const toggle = document.querySelector("[data-public-nav-toggle]");
const nav = document.querySelector(".public-nav");

async function updateAuthCta() {
  const cta = document.querySelector("[data-auth-cta]");
  if (!cta) return;
  try {
    const user = await fetchMe();
    if (user) {
      cta.textContent = "Open dashboard";
      cta.href = homeForRole(user.role);
    }
  } catch {
    /* keep signed-out calls to action */
  }
}

toggle?.addEventListener("click", () => {
  const open = nav?.classList.toggle("open");
  toggle.setAttribute("aria-expanded", open ? "true" : "false");
});

nav?.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    nav.classList.remove("open");
    toggle?.setAttribute("aria-expanded", "false");
  });
});

document.addEventListener("click", (event) => {
  if (!nav?.classList.contains("open")) return;
  if (nav.contains(event.target) || toggle?.contains(event.target)) return;
  nav.classList.remove("open");
  toggle?.setAttribute("aria-expanded", "false");
});

document.querySelectorAll("[data-year]").forEach((node) => {
  node.textContent = String(new Date().getFullYear());
});

updateAuthCta();
