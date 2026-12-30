import {
  appendToSheet,
  connectGoogle,
  getFirstSheet,
  hasGoogleToken,
  isGoogleConfigured,
  isGoogleConnected,
  isInSheet
} from "./google.js";
import { addToHistory, getHistory, getSavedSettings } from "./store.js";
import { verifyInvitation } from "./token.js";

const RESULT_VISIBLE_MS = 20000;
const RECONNECT_BEFORE_EXPIRY_MS = 5 * 60 * 1000;

let resultClearTimer = null;
let cooldownUntil = 0;
let renewalTried = false;

export function isCoolingDown() {
  return Date.now() < cooldownUntil;
}

function renderResult(type, title, name, details, number) {
  document.getElementById("result").className = type && `ticket ${type}`;
  document.getElementById("resultTitle").textContent = title;
  document.getElementById("resultName").textContent = name;
  document.getElementById("resultDetails").textContent = details;
  document.getElementById("resultNumber").textContent = number;
}

function startCooldown(seconds) {
  if (!seconds) return;

  const duration = seconds * 1000;
  const cooldown = document.getElementById("cooldown");
  cooldownUntil = Date.now() + duration;
  cooldown.hidden = false;
  document.getElementById("cooldownPie").animate(
    { strokeDashoffset: [0, -100] },
    { duration }
  ).onfinish = () => {
    cooldown.hidden = true;
  };
}

export function showValidationResult(
  type,
  title,
  { name = "", details = "", number = "" } = {}
) {
  renderResult(type, title, name, details, number);

  clearTimeout(resultClearTimer);
  resultClearTimer = setTimeout(
    () => renderResult("", "", "", "", ""),
    RESULT_VISIBLE_MS
  );
}

function needsReconnect() {
  const { storageType, googleSpreadsheetId } = getSavedSettings();
  const usesGoogle = storageType === "google" &&
    googleSpreadsheetId &&
    isGoogleConfigured();

  return Boolean(usesGoogle) && !isGoogleConnected(RECONNECT_BEFORE_EXPIRY_MS);
}

function updateReconnectButton() {
  document.getElementById("reconnectGoogleBtn").hidden = !needsReconnect();
}

// Tries once per token without asking the user. The button is the fallback.
export async function renewGoogleAccess() {
  if (!needsReconnect()) {
    renewalTried = false;
  } else if (hasGoogleToken() && !renewalTried) {
    renewalTried = true;
    try {
      await connectGoogle("none");
    } catch {
      // Expected when the browser blocks the popup.
    }
  }

  updateReconnectButton();
}

export async function reconnectGoogle() {
  const button = document.getElementById("reconnectGoogleBtn");
  button.disabled = true;

  try {
    await connectGoogle();
  } catch (error) {
    showValidationResult("warning", "Google not connected", {
      details: error.message
    });
  } finally {
    button.disabled = false;
    updateReconnectButton();
  }
}

function isForAnotherEvent(invitation, eventName) {
  return Boolean(eventName) && invitation.e.trim() !== eventName.trim();
}

async function isAlreadyScanned(record, sheet) {
  return sheet
    ? isInSheet(sheet, record)
    : getHistory().some((item) => item.token === record.token);
}

// Returns a message for every storage that could not be written.
async function saveValidation(record, settings, sheet) {
  const errors = [];

  try {
    addToHistory(record);
  } catch (error) {
    errors.push(`Could not save history: ${error.message}`);
  }

  if (settings.storageType === "google") {
    try {
      await appendToSheet(
        sheet || await getFirstSheet(settings.googleSpreadsheetId),
        record
      );
    } catch (error) {
      errors.push(`Could not save to Google: ${error.message}`);
    }
  }

  return errors;
}

export async function handleQrResult(token) {
  const settings = getSavedSettings();

  if (!settings.key) {
    showValidationResult("invalid", "Key missing", {
      details: "Enter the key in Settings."
    });
    return;
  }

  const invitation = verifyInvitation(token, settings.key);
  if (!invitation) {
    showValidationResult("invalid", "Invalid invitation", {
      details: "It was not signed with this key."
    });
    return;
  }

  if (isForAnotherEvent(invitation, settings.eventName)) {
    showValidationResult("invalid", "Wrong event", {
      name: invitation.f,
      details: `Invitation is for another event: ${invitation.e}`
    });
    return;
  }

  const record = { ...invitation, token };
  const guest = { name: record.f, details: record.e, number: record.i };
  let sheet = null;

  if (settings.preventDuplicates) {
    try {
      if (settings.storageType === "google") {
        sheet = await getFirstSheet(settings.googleSpreadsheetId);
      }

      if (await isAlreadyScanned(record, sheet)) {
        showValidationResult("duplicate", "Already validated", guest);
        return;
      }
    } catch (error) {
      showValidationResult("warning", "Not validated", {
        name: record.f,
        details: `Duplicate check failed: ${error.message}`
      });
      return;
    }
  }

  record.scannedAt = new Date().toISOString();
  showValidationResult("success", "Valid", guest);
  startCooldown(settings.cooldownSeconds);

  const errors = await saveValidation(record, settings, sheet);
  if (errors.length > 0) {
    showValidationResult("warning", "Valid, but not saved", {
      name: record.f,
      details: [record.e, ...errors].join("\n")
    });
  }
}
