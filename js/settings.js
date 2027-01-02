import { showDialog } from "./dialog.js";
import { downloadBlob } from "./download.js";
import {
  disconnectGoogle,
  isGoogleConfigured,
  isGoogleConnected,
  pickGoogleSpreadsheet
} from "./google.js";
import { getBrowserLanguage, isLanguage, setLanguage, t } from "./i18n.js";
import { normalizeLogoFile } from "./qr-image.js";
import {
  getSavedSettings,
  removeSavedSettings,
  updateSavedSettings
} from "./store.js";

const DEFAULT_COOLDOWN_SECONDS = 5;

const isText = (value) => typeof value === "string";
const isBoolean = (value) => typeof value === "boolean";
const IMPORT_CHECKS = {
  key: (value) => isText(value) && value !== "",
  eventName: isText,
  cooldownSeconds: (value) => Number.isFinite(value) && value >= 0,
  preventDuplicates: isBoolean,
  language: isLanguage,
  darkMode: isBoolean,
  logoDataUrl: (value) => value === "" || /^data:image\//.test(value),
  storageType: (value) => ["local", "google"].includes(value),
  googleSpreadsheetId: isText,
  googleSpreadsheetName: isText
};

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
    showNotice(t("Logo ready. Save settings to keep it."));
  } catch (error) {
    showNotice(error.message);
  } finally {
    input.value = "";
  }
}

export function removeLogo() {
  setSelectedLogo("");
  showNotice(t("Logo removed. Save settings to apply."));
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
    showGoogleStatus(t("Google integration is not configured."), true);
  } else if (!googleSpreadsheetId) {
    showGoogleStatus(t("No spreadsheet selected."));
  } else {
    showGoogleStatus(
      t("Selected: {name}", { name: googleSpreadsheetName }) +
        (isGoogleConnected() ? "" : `\n${t("Reconnect Google to write.")}`)
    );
  }
}

export async function selectGoogleSpreadsheet() {
  const button = element("selectGoogleSpreadsheetBtn");
  button.disabled = true;
  showGoogleStatus(t("Connecting to Google..."));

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

function createKey() {
  updateSavedSettings({ key: crypto.randomUUID() });
}

export async function renewKey() {
  const confirmed = await showDialog(
    t("Renew key?"),
    t("Invitations created so far will no longer be valid. Other devices need the new key: import the settings there again."),
    { action: t("Renew key"), cancellable: true, danger: true }
  );
  if (!confirmed) return;

  createKey();
  showNotice(t("Key renewed"), 2000);
}

export function exportSettings() {
  downloadBlob(
    new Blob([JSON.stringify(getSavedSettings(), null, 2)], {
      type: "application/json"
    }),
    "tickettoken-settings.json"
  );
}

function parseSettings(text) {
  const imported = JSON.parse(text);
  const settings = {};

  for (const [name, isValid] of Object.entries(IMPORT_CHECKS)) {
    const value = imported?.[name];
    if (value === undefined && name !== "key") continue;
    if (!isValid(value)) throw new Error(`Invalid setting: ${name}`);
    settings[name] = value;
  }

  return settings;
}

export async function handleSettingsFileChange(event) {
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;

  let settings;
  try {
    settings = parseSettings(await file.text());
  } catch {
    await showDialog(
      t("Settings could not be imported"),
      t("Choose a settings file that was exported from TicketToken.")
    );
    return;
  } finally {
    input.value = "";
  }

  const confirmed = await showDialog(
    t("Import settings?"),
    t("All settings and the key on this device will be replaced."),
    { action: t("Import settings"), cancellable: true, danger: true }
  );
  if (!confirmed) return;

  removeSavedSettings();
  updateSavedSettings(settings);
  loadSettings();
  showNotice(t("Settings imported"), 2000);
}

export function loadSettings() {
  if (!getSavedSettings().key) createKey();
  const settings = getSavedSettings();
  const darkMode = settings.darkMode ?? true;
  const language = settings.language ?? getBrowserLanguage();

  element("event_name").value = settings.eventName || "";
  element("cooldown_seconds").value =
    settings.cooldownSeconds ?? DEFAULT_COOLDOWN_SECONDS;
  element("preventDuplicates").checked = Boolean(settings.preventDuplicates);
  element("language").value = language;
  setLanguage(language);
  element("darkMode").checked = darkMode;
  window.applyTicketTokenTheme(darkMode);
  setSelectedLogo(settings.logoDataUrl || "");
  selectStorageType(settings.storageType === "google" ? "google" : "local");
}

export function saveSettings() {
  updateSavedSettings({
    eventName: element("event_name").value,
    cooldownSeconds: Math.max(
      0,
      Number(element("cooldown_seconds").value) || 0
    ),
    preventDuplicates: element("preventDuplicates").checked,
    language: element("language").value,
    darkMode: element("darkMode").checked,
    logoDataUrl: selectedLogoDataUrl,
    storageType: getSelectedStorageType()
  });

  showNotice(t("Saved"), 2000);
}

export async function clearSettings() {
  const confirmed = await showDialog(
    t("Clear settings?"),
    t("All settings will be deleted and a new key will be created. Invitations created so far will no longer be valid."),
    { action: t("Clear settings"), cancellable: true, danger: true }
  );
  if (!confirmed) return;

  removeSavedSettings();
  disconnectGoogle();
  loadSettings();
  showNotice("");
}
