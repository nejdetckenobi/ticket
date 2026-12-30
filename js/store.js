// theme-loader.js reads this key too, before any module runs.
const SETTINGS_KEY = "invitation_settings";
const HISTORY_KEY = "invitation_history";

function readJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

export function getSavedSettings() {
  return readJson(SETTINGS_KEY, {});
}

export function updateSavedSettings(changes) {
  localStorage.setItem(
    SETTINGS_KEY,
    JSON.stringify({ ...getSavedSettings(), ...changes })
  );
}

export function removeSavedSettings() {
  localStorage.removeItem(SETTINGS_KEY);
}

export function getHistory() {
  return readJson(HISTORY_KEY, []);
}

export function addToHistory({ token, e, f, scannedAt }) {
  localStorage.setItem(
    HISTORY_KEY,
    JSON.stringify([{ token, e, f, scannedAt }, ...getHistory()])
  );
}

export function removeHistory() {
  localStorage.removeItem(HISTORY_KEY);
}
