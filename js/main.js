import { generateInvitation } from "./generate.js";
import { clearHistory, exportHistory, renderHistory } from "./history.js";
import { startCamera, stopCamera } from "./scanner.js";
import {
  clearSettings,
  handleLogoFileChange,
  loadSettings,
  removeLogo,
  saveSettings,
  selectGoogleSpreadsheet,
  updateGoogleStorageUi
} from "./settings.js";
import { reconnectGoogle, renewGoogleAccess } from "./validation.js";

const GOOGLE_RENEWAL_CHECK_MS = 30000;

const tabButtons = document.querySelectorAll("[data-tab]");
const tabContents = document.querySelectorAll(".tab-content");

function openTab(button) {
  const targetTab = button.dataset.tab;

  tabContents.forEach((content) => {
    content.classList.toggle("active", content.id === targetTab);
  });
  tabButtons.forEach((tabButton) => tabButton.removeAttribute("aria-current"));
  button.setAttribute("aria-current", "page");

  if (targetTab === "validateTab") {
    renewGoogleAccess();
    startCamera();
  } else {
    stopCamera();
  }

  if (targetTab === "settingsTab") {
    updateGoogleStorageUi();
  }

  if (targetTab === "historyTab") {
    renderHistory();
  }
}

function on(id, type, listener) {
  document.getElementById(id).addEventListener(type, listener);
}

tabButtons.forEach((button) => {
  button.addEventListener("click", () => openTab(button));
});

on("generateBtn", "click", generateInvitation);
on("saveSettingsBtn", "click", saveSettings);
on("clearSettingsBtn", "click", clearSettings);
on("storageSetting", "change", updateGoogleStorageUi);
on("darkMode", "change", (event) => {
  window.applyTicketTokenTheme(event.target.checked);
});
on("logoFile", "change", handleLogoFileChange);
on("removeLogoBtn", "click", removeLogo);
on("selectGoogleSpreadsheetBtn", "click", selectGoogleSpreadsheet);
on("reconnectGoogleBtn", "click", reconnectGoogle);
on("exportHistoryBtn", "click", exportHistory);
on("clearHistoryBtn", "click", clearHistory);

loadSettings();
setInterval(renewGoogleAccess, GOOGLE_RENEWAL_CHECK_MS);
