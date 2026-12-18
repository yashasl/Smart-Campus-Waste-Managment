import { api } from "./api.js";
import { optionsHtml } from "./components.js";

let referenceCache = null;

export async function loadReferenceData({ force = false } = {}) {
  if (referenceCache && !force) return referenceCache;
  const [buildings, categories, departments, priorities] = await Promise.all([
    api.get("/buildings"),
    api.get("/categories"),
    api.get("/departments"),
    api.get("/priorities"),
  ]);
  referenceCache = { buildings, categories, departments, priorities };
  return referenceCache;
}

export function resetReferenceCache() {
  referenceCache = null;
}

export function fillSelect(
  select,
  items = [],
  { placeholder = "", valueKey = "id", labelKey = "name", selected = "" } = {}
) {
  if (!select) return;
  select.innerHTML = optionsHtml(items, {
    valueKey,
    labelKey,
    selected,
    placeholder,
  });
}

function findByValue(items, value, valueKey = "id") {
  return items.find((item) => String(item[valueKey]) === String(value)) || null;
}

export function setupLocationControls({
  buildingSelect,
  areaSelect,
  floorSelect,
  customGroup,
  customInput,
  onChange,
} = {}) {
  if (!buildingSelect) return { refresh: async () => {} };

  const buildings = referenceCache?.buildings || [];

  const clearDependent = (select, placeholder) => {
    if (!select) return;
    select.innerHTML = `<option value="">${placeholder}</option>`;
    select.disabled = true;
  };

  const applyBuilding = async (value) => {
    const building = findByValue(buildings, value);
    const isCustom = Boolean(building?.is_custom);
    const active = Boolean(building) && !isCustom;

    if (customGroup) customGroup.classList.toggle("hidden", !isCustom);
    if (customInput) {
      if (isCustom) {
        customInput.setAttribute("required", "required");
      } else {
        customInput.removeAttribute("required");
        customInput.value = "";
      }
    }

    if (!active) {
      clearDependent(areaSelect, "Select a building first");
      clearDependent(floorSelect, "Select a building first");
      onChange?.({ building, isCustom });
      return;
    }

    if (areaSelect) {
      areaSelect.disabled = true;
      areaSelect.innerHTML = '<option value="">Loading areas…</option>';
    }
    if (floorSelect) {
      floorSelect.disabled = true;
      floorSelect.innerHTML = '<option value="">Loading floors…</option>';
    }

    try {
      const [areas, floors] = await Promise.all([
        api.get(`/buildings/${building.id}/areas`),
        api.get(`/buildings/${building.id}/floors`),
      ]);
      fillSelect(areaSelect, areas, {
        placeholder: areas.length ? "Select an area (optional)" : "No areas available",
        selected: "",
      });
      fillSelect(floorSelect, floors, {
        placeholder: floors.length ? "Select a floor (optional)" : "No floors available",
        selected: "",
      });
      if (areaSelect) areaSelect.disabled = areas.length === 0;
      if (floorSelect) floorSelect.disabled = floors.length === 0;
    } catch (error) {
      clearDependent(areaSelect, "Could not load areas");
      clearDependent(floorSelect, "Could not load floors");
    }
    onChange?.({ building, isCustom });
  };

  buildingSelect.addEventListener("change", () => applyBuilding(buildingSelect.value));
  clearDependent(areaSelect, "Select a building first");
  clearDependent(floorSelect, "Select a building first");
  if (customGroup) customGroup.classList.add("hidden");
  if (buildingSelect.value) applyBuilding(buildingSelect.value);

  return {
    refresh: () => applyBuilding(buildingSelect.value),
  };
}

export function setupCategoryPriority(categorySelect, prioritySelect, categories) {
  if (!categorySelect || !prioritySelect) return;
  categorySelect.addEventListener("change", () => {
    const category = findByValue(categories || [], categorySelect.value);
    if (category?.default_priority) {
      prioritySelect.value = category.default_priority;
    }
  });
}
