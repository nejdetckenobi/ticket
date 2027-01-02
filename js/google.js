import { t } from "./i18n.js";

const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const SHEETS_MIME_TYPE = "application/vnd.google-apps.spreadsheet";
const SHEETS_API_URL = "https://sheets.googleapis.com/v4/spreadsheets/";
const API_TIMEOUT_MS = 15000;
const SHEET_HEADER = ["event", "full_name", "scanned_at", "token"];

let accessToken = null;
let accessTokenExpiresAt = 0;
let pickerPromise = null;

export function isGoogleConfigured() {
  const config = window.INVITATION_CONFIG;
  return Boolean(
    config?.googleClientId && config.googleApiKey && config.googleAppId
  );
}

export function isGoogleConnected(forMs = 0) {
  return Boolean(accessToken) && Date.now() + forMs < accessTokenExpiresAt;
}

export function hasGoogleToken() {
  return Boolean(accessToken);
}

export function disconnectGoogle() {
  accessToken = null;
  accessTokenExpiresAt = 0;
}

function waitForGlobal(predicate, errorMessage) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer);
        resolve();
        return;
      }

      if (Date.now() - startedAt >= API_TIMEOUT_MS) {
        clearInterval(timer);
        reject(new Error(errorMessage));
      }
    }, 50);
  });
}

async function loadPicker() {
  await waitForGlobal(
    () => window.gapi?.load,
    t("Google Picker could not be loaded.")
  );

  pickerPromise ??= new Promise((resolve, reject) => {
    const fail = () => reject(new Error(t("Google Picker could not be loaded.")));
    const timeout = setTimeout(fail, API_TIMEOUT_MS);

    window.gapi.load("picker", {
      callback: () => {
        clearTimeout(timeout);
        resolve();
      },
      onerror: () => {
        clearTimeout(timeout);
        fail();
      }
    });
  }).catch((error) => {
    // Let the next attempt load the picker again.
    pickerPromise = null;
    throw error;
  });

  return pickerPromise;
}

function requestAccessToken(prompt) {
  return new Promise((resolve, reject) => {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: window.INVITATION_CONFIG.googleClientId,
      scope: DRIVE_FILE_SCOPE,
      error_callback: () => {
        reject(new Error(t("Google authorization was cancelled.")));
      },
      callback: (response) => {
        if (!response?.access_token) {
          reject(new Error(
            response?.error_description || t("Google authorization failed.")
          ));
          return;
        }

        accessToken = response.access_token;
        accessTokenExpiresAt =
          Date.now() + Math.max(0, Number(response.expires_in) - 60) * 1000;
        resolve();
      }
    });

    tokenClient.requestAccessToken({ prompt });
  });
}

function openSpreadsheetPicker() {
  const { googleApiKey, googleAppId } = window.INVITATION_CONFIG;
  const { Action, DocsView, PickerBuilder, ViewId } = window.google.picker;

  return new Promise((resolve, reject) => {
    const view = new DocsView(ViewId.SPREADSHEETS)
      .setIncludeFolders(false)
      .setSelectFolderEnabled(false)
      .setMimeTypes(SHEETS_MIME_TYPE);

    new PickerBuilder()
      .setAppId(googleAppId)
      .setDeveloperKey(googleApiKey)
      .setOAuthToken(accessToken)
      .addView(view)
      .setCallback((data) => {
        if (data.action === Action.PICKED) {
          const file = data.docs?.[0];
          if (!file?.id) {
            reject(new Error(t("No spreadsheet was selected.")));
            return;
          }

          resolve({ id: file.id, name: file.name || file.id });
        } else if (data.action === Action.CANCEL) {
          reject(new DOMException("Selection cancelled.", "AbortError"));
        }
      })
      .build()
      .setVisible(true);
  });
}

// Opens a popup, which browsers may block unless this runs from a click.
export async function connectGoogle(prompt = "") {
  if (!isGoogleConfigured()) {
    throw new Error(t("Google integration is not configured."));
  }

  await waitForGlobal(
    () => window.google?.accounts?.oauth2,
    t("Google sign-in could not be loaded.")
  );
  await requestAccessToken(prompt);
}

export async function pickGoogleSpreadsheet() {
  await connectGoogle();
  await loadPicker();
  return openSpreadsheetPicker();
}

async function apiFetch(url, options = {}) {
  if (!isGoogleConnected()) {
    throw new Error(t("Google connection expired. Reconnect Google."));
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      }
    });

    if (!response.ok) {
      let message = t("Google API request failed ({status}).", {
        status: response.status
      });
      try {
        const body = await response.json();
        message = body.error?.message || message;
      } catch {
        // Keep the status-based error when Google returns a non-JSON body.
      }
      throw new Error(message);
    }

    return await response.json();
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error(t("Google API request timed out."));
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function getFirstSheet(savedSpreadsheetId) {
  if (!savedSpreadsheetId) {
    throw new Error(t("Select a Google spreadsheet in Settings."));
  }

  const spreadsheetUrl =
    SHEETS_API_URL + encodeURIComponent(savedSpreadsheetId);
  const metadata = await apiFetch(
    `${spreadsheetUrl}?fields=sheets.properties(title%2Cindex)`
  );
  const [sheet] = (metadata.sheets || [])
    .sort((a, b) => a.properties.index - b.properties.index);

  if (!sheet?.properties?.title) {
    throw new Error(t("The spreadsheet has no worksheet."));
  }

  const quotedTitle = `'${sheet.properties.title.replace(/'/g, "''")}'`;
  return {
    rangeUrl: (range) =>
      `${spreadsheetUrl}/values/${encodeURIComponent(`${quotedTitle}!${range}`)}`
  };
}

async function readRows(sheet, range) {
  const data = await apiFetch(sheet.rangeUrl(range));
  return data.values || [];
}

function writeRow(url, method, row) {
  return apiFetch(url, {
    method,
    body: JSON.stringify({ majorDimension: "ROWS", values: [row] })
  });
}

export async function isInSheet(sheet, record) {
  const rows = await readRows(sheet, "A2:D");

  return rows.some(([event, fullname, , token]) => {
    if (token || record.i) return String(token) === record.token;

    // Rows created before the token column existed can only hold invitations
    // without an ID, which are matched by their payload.
    return event === record.e && fullname === record.f;
  });
}

export async function appendToSheet(sheet, record) {
  const [header = []] = await readRows(sheet, "A1:D1");
  const isBlank = (value) => String(value ?? "").trim() === "";

  if (header.every(isBlank)) {
    await writeRow(
      `${sheet.rangeUrl("A1:D1")}?valueInputOption=RAW`,
      "PUT",
      SHEET_HEADER
    );
  } else if (isBlank(header[3])) {
    await writeRow(
      `${sheet.rangeUrl("D1")}?valueInputOption=RAW`,
      "PUT",
      ["token"]
    );
  }

  await writeRow(
    `${sheet.rangeUrl("A:D")}:append` +
      "?valueInputOption=RAW&insertDataOption=INSERT_ROWS",
    "POST",
    [record.e, record.f, record.scannedAt, record.token]
  );
}
