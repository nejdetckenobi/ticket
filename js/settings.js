import { showDialog } from "./dialog.js";
import {
  disconnectGoogle,
  isGoogleConfigured,
  isGoogleConnected,
  pickGoogleSpreadsheet
} from "./google.js";
import { normalizeLogoFile } from "./qr-image.js";
import {
  getSavedSettings,
  removeSavedSettings,
  updateSavedSettings
} from "./store.js";

const DEFAULT_COOLDOWN_SECONDS = 5;

const element = (id) => document.getElementById(id);

let selectedLogoDataUrl = "";
let noticeTimer = null;

function setSelectedLogo(logoDataUrl) {
  selectedLogoDataUrl = logoDataUrl;
  element("logoPreviewContainer").hidden = !logoDataUrl;

  if (logoDataUrl) {
    element("logoPreview").src = logoDataUrl;
  } else {
    element("logoPreview").removeAttribute("src");
  }
}

function showNotice(message, clearAfter = 0) {
  const notice = element("settingsNotice");
  notice.textContent = message;

  clearTimeout(noticeTimer);
  if (clearAfter > 0) {
    noticeTimer = setTimeout(() => {
      notice.textContent = "";
    }, clearAfter);
  }
}

export async function handleLogoFileChange(event) {
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;

  try {
    setSelectedLogo(await normalizeLogoFile(file));
    showNotice("Logo ready. Save settings to keep it.");
  } catch (error) {
    showNotice(error.message);
  } finally {
    input.value = "";
  }
}

export function removeLogo() {
  setSelectedLogo("");
  showNotice("Logo removed. Save settings to apply.");
}

function getSelectedStorageType() {
  return document.querySelector('input[name="storageType"]:checked').value;
}

function selectStorageType(storageType) {
  document.querySelector(
    `input[name="storageType"][value="${storageType}"]`
  ).checked = true;
  updateGoogleStorageUi();
}

function showGoogleStatus(message, isError = false) {
  const status = element("googleSpreadsheetStatus");
  status.className = isError ? "error" : "";
  status.textContent = message;
}

export function updateGoogleStorageUi() {
  const isGoogle = getSelectedStorageType() === "google";
  element("googleStorageSettings").hidden = !isGoogle;
  if (!isGoogle) return;

  const { googleSpreadsheetId, googleSpreadsheetName } = getSavedSettings();

  if (!isGoogleConfigured()) {
    showGoogleStatus("Google integration is not configured.", true);
  } else if (!googleSpreadsheetId) {
    showGoogleStatus("No spreadsheet selected.");
  } else {
    showGoogleStatus(
      `Selected: ${googleSpreadsheetName}` +
        (isGoogleConnected() ? "" : "\nReconnect Google to write.")
    );
  }
}

export async function selectGoogleSpreadsheet() {
  const button = element("selectGoogleSpreadsheetBtn");
  button.disabled = true;
  showGoogleStatus("Connecting to Google...");

  try {
    const spreadsheet = await pickGoogleSpreadsheet();
    updateSavedSettings({
      storageType: "google",
      googleSpreadsheetId: spreadsheet.id,
      googleSpreadsheetName: spreadsheet.name
    });
    selectStorageType("google");
  } catch (error) {
    if (error?.name === "AbortError") {
      updateGoogleStorageUi();
    } else {
      showGoogleStatus(error.message, true);
    }
  } finally {
    button.disabled = false;
  }
}

export function loadSettings() {
  const settings = getSavedSettings();
  const darkMode = settings.darkMode ?? true;

  element("shared_key").value = settings.key || "";
  element("event_name").value = settings.eventName || "";
  element("cooldown_seconds").value =
    settings.cooldownSeconds ?? DEFAULT_COOLDOWN_SECONDS;
  element("preventDuplicates").checked = Boolean(settings.preventDuplicates);
  element("darkMode").checked = darkMode;
  window.applyTicketTokenTheme(darkMode);
  setSelectedLogo(settings.logoDataUrl || "");
  selectStorageType(settings.storageType === "google" ? "google" : "local");
}

export function saveSettings() {
  updateSavedSettings({
    key: element("shared_key").value,
    eventName: element("event_name").value,
    cooldownSeconds: Math.max(
      0,
      Number(element("cooldown_seconds").value) || 0
    ),
    preventDuplicates: element("preventDuplicates").checked,
    darkMode: element("darkMode").checked,
    logoDataUrl: selectedLogoDataUrl,
    storageType: getSelectedStorageType()
  });

  showNotice("Saved", 2000);
}

export async function clearSettings() {
  const confirmed = await showDialog(
    "Clear settings?",
    "The event name, the key and all other settings will be deleted.",
    { action: "Clear settings", cancellable: true, danger: true }
  );
  if (!confirmed) return;

  removeSavedSettings();
  disconnectGoogle();
  loadSettings();
  showNotice("");
}
