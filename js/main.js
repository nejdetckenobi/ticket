import {
  fitNameField,
  generateInvitation,
  renderNewInvitation
} from "./generate.js";
import { clearHistory, exportHistory, renderHistory } from "./history.js";
import { setLanguage } from "./i18n.js";
import { startCamera, stopCamera } from "./scanner.js";
import {
  clearSettings,
  exportSettings,
  handleLogoFileChange,
  handleSettingsFileChange,
  loadSettings,
  removeLogo,
  renewKey,
  saveSettings,
  selectGoogleSpreadsheet,
  updateGoogleStorageUi
} from "./settings.js";
import { reconnectGoogle, renewGoogleAccess } from "./validation.js";

const GOOGLE_RENEWAL_CHECK_MS = 30000;

const navButtons = document.querySelectorAll("nav [data-tab]");
const tabContents = document.querySelectorAll(".tab-content");

function openTab(targetTab) {
  tabContents.forEach((content) => {
    content.classList.toggle("active", content.id === targetTab);
  });
  navButtons.forEach((button) => {
    if (button.dataset.tab === targetTab) {
      button.setAttribute("aria-current", "page");
    } else {
      button.removeAttribute("aria-current");
    }
  });
  window.scrollTo(0, 0);

  if (targetTab === "validateTab") {
    renewGoogleAccess();
    startCamera();
  } else {
    stopCamera();
  }

  if (targetTab === "generateTab") {
    renderNewInvitation();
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

document.querySelectorAll("[data-tab]").forEach((button) => {
  button.addEventListener("click", () => openTab(button.dataset.tab));
});

on("fullname", "input", fitNameField);
on("generateBtn", "click", generateInvitation);
on("saveSettingsBtn", "click", saveSettings);
on("clearSettingsBtn", "click", clearSettings);
on("renewKeyBtn", "click", renewKey);
on("exportSettingsBtn", "click", exportSettings);
on("importSettingsBtn", "click", () => {
  document.getElementById("settingsFile").click();
});
on("settingsFile", "change", handleSettingsFileChange);
on("storageSetting", "change", updateGoogleStorageUi);
on("language", "change", (event) => {
  setLanguage(event.target.value);
  updateGoogleStorageUi();
});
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

// Only the build creates sw.js; without it the app works online.
navigator.serviceWorker?.register("sw.js").catch(() => {});
