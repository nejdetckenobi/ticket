import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";

const KEY = "secret";
const GOOGLE_CONFIG = {
  googleClientId: "id",
  googleApiKey: "key",
  googleAppId: "app"
};

const CryptoJS = {
  enc: {
    Utf8: { parse: (text) => Buffer.from(text) },
    Base64: {
      stringify: (bytes) => bytes.toString("base64"),
      parse: (text) => ({
        toString: () => Buffer.from(text, "base64").toString("utf8")
      })
    }
  },
  HmacSHA256: (message, key) =>
    createHmac("sha256", key).update(message).digest()
};

const elements = new Map();
const storage = new Map();
let dialogs;
let dialogAnswer;
let openedTab;
let selectedStorageType;

function createElement() {
  return {
    value: "",
    textContent: "",
    className: "",
    style: {},
    removeAttribute() {},
    getContext: () => ({}),
    play: async () => {},
    focus() {},
    showModal() {
      dialogs.push(element("dialogTitle").textContent);
    },
    addEventListener(_, listener) {
      this.returnValue = dialogAnswer;
      listener();
    }
  };
}

function element(id) {
  if (!elements.has(id)) elements.set(id, createElement());
  return elements.get(id);
}

Object.assign(globalThis, {
  window: globalThis,
  CryptoJS,
  QArt: class {},
  jsQR: () => null,
  applyTicketTokenTheme() {},
  requestAnimationFrame() {},
  localStorage: {
    getItem: (name) => storage.get(name) ?? null,
    setItem: (name, value) => storage.set(name, value),
    removeItem: (name) => storage.delete(name)
  },
  NodeFilter: {},
  document: {
    documentElement: {},
    createTreeWalker: () => ({ nextNode: () => null }),
    querySelectorAll: () => [],
    createElement,
    getElementById: element,
    addEventListener: (_, listener) => listener(),
    querySelector: (selector) => {
      const tab = /data-tab="(\w+)"/.exec(selector)?.[1];
      if (tab) return { click: () => { openedTab = tab; } };

      const type = /\[value="(\w+)"\]/.exec(selector)?.[1];
      return {
        value: selectedStorageType,
        set checked(_) { selectedStorageType = type; }
      };
    }
  }
});

const { generateInvitation } = await import("../js/generate.js");
const { disconnectGoogle, pickGoogleSpreadsheet } =
  await import("../js/google.js");
const { exportHistory } = await import("../js/history.js");
const { getBrowserLanguage, setLanguage, t } = await import("../js/i18n.js");
const { startCamera, stopCamera } = await import("../js/scanner.js");
const {
  clearSettings,
  exportSettings,
  handleSettingsFileChange,
  loadSettings,
  renewKey,
  saveSettings,
  selectGoogleSpreadsheet
} = await import("../js/settings.js");
const { addToHistory, getHistory, getSavedSettings, updateSavedSettings } =
  await import("../js/store.js");
const { fitText } = await import("../js/ticket-image.js");
const { createInvitationToken, verifyInvitation } =
  await import("../js/token.js");
const { handleQrResult, reconnectGoogle, renewGoogleAccess } =
  await import("../js/validation.js");

const saveToStorage = localStorage.setItem;
const token = createInvitationToken("Party", "Zoë Clark", KEY);
const tokenWithoutId = signToken({ e: "Party", f: "Zoë Clark" });

function signToken(payload) {
  const input = [{ alg: "HS256", typ: "INV" }, payload]
    .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
    .join(".");
  return `${input}.${createHmac("sha256", KEY).update(input).digest("base64url")}`;
}

// showValidationResult keeps a 20 s timer; do not let it hold the process open.
const setTimer = globalThis.setTimeout;
globalThis.setTimeout = (...args) => setTimer(...args).unref();

beforeEach(() => {
  elements.clear();
  storage.clear();
  dialogs = [];
  dialogAnswer = "action";
  openedTab = null;
  selectedStorageType = "local";
  localStorage.setItem = saveToStorage;
  globalThis.QRious = class {};
  delete globalThis.INVITATION_CONFIG;
  disconnectGoogle();
  updateSavedSettings({ key: KEY });
});

function resultType() {
  return element("scanTicket").className;
}

function failHistoryWrites() {
  localStorage.setItem = () => {
    throw new Error("quota exceeded");
  };
}

// Fakes sign-in, the picker and an in-memory sheet.
function fakeGoogle({ rows = [], pick = { action: "picked", docs: [{ id: "sheet", name: "Guests" }] } } = {}) {
  const requests = [];

  class DocsView {
    setIncludeFolders() { return this; }
    setSelectFolderEnabled() { return this; }
    setMimeTypes() { return this; }
  }
  class PickerBuilder {
    setAppId() { return this; }
    setDeveloperKey() { return this; }
    setOAuthToken() { return this; }
    addView() { return this; }
    setCallback(callback) { this.callback = callback; return this; }
    build() { return { setVisible: () => this.callback(pick) }; }
  }

  Object.assign(globalThis, {
    INVITATION_CONFIG: GOOGLE_CONFIG,
    gapi: { load: (_, { callback }) => callback() },
    google: {
      accounts: {
        oauth2: {
          initTokenClient: ({ callback }) => ({
            requestAccessToken: () =>
              callback({ access_token: "token", expires_in: 3600 })
          })
        }
      },
      picker: {
        Action: { PICKED: "picked", CANCEL: "cancel" },
        ViewId: {},
        DocsView,
        PickerBuilder
      }
    },
    fetch: async (url, { method = "GET", body }) => {
      const range = decodeURIComponent(url.split("/values/")[1] ?? "");
      requests.push({ method, range, row: body && JSON.parse(body).values[0] });
      const values = range.includes("!A2:D") ? rows.slice(1) : rows.slice(0, 1);
      return {
        ok: true,
        status: 200,
        json: async () => range
          ? { values }
          : { sheets: [{ properties: { title: "Bob's", index: 0 } }] }
      };
    }
  });
  return requests;
}

function fakeCamera() {
  const track = { stopped: false, stop() { this.stopped = true; } };
  const requests = [];
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      languages: ["en"],
      mediaDevices: {
        getUserMedia: () => new Promise((resolve) => requests.push(resolve))
      }
    }
  });
  return {
    track,
    grant: () => requests[0]({ getTracks: () => [track] })
  };
}

const nextTick = () => new Promise((resolve) => setImmediate(resolve));

// scanner.js looks its video element up once, on import.
const video = element("qrVideo");

test("camera keeps running while the tab stays open", async () => {
  const camera = fakeCamera();
  const started = startCamera();
  await nextTick();
  camera.grant();
  await started;

  assert.equal(camera.track.stopped, false);
  stopCamera();
  assert.equal(camera.track.stopped, true);
});

test("camera granted after leaving the tab is stopped", async () => {
  const camera = fakeCamera();
  const started = startCamera();
  await nextTick();
  stopCamera();
  camera.grant();
  await started;

  assert.equal(camera.track.stopped, true);
  assert.equal(video.srcObject, null);
});

test("leaving the tab while playback starts shows no error", async (t) => {
  const camera = fakeCamera();
  let rejectPlay;
  t.mock.method(video, "play", () => new Promise((_, reject) => {
    rejectPlay = reject;
  }));

  const started = startCamera();
  await nextTick();
  camera.grant();
  await nextTick();
  stopCamera();
  rejectPlay(new Error("play interrupted"));
  await started;

  assert.equal(camera.track.stopped, true);
  assert.equal(element("resultDetails").textContent, "");
});

test("token is a signed header and payload", () => {
  const [header, payload, signature] = token.split(".");
  const decode = (part) => Buffer.from(part, "base64url").toString();

  assert.equal(decode(header), '{"alg":"HS256","typ":"INV"}');
  assert.match(
    decode(payload),
    /^\{"e":"Party","f":"Zoë Clark","i":"[0-9a-f]{8}"\}$/
  );
  assert.equal(
    signature,
    createHmac("sha256", KEY).update(`${header}.${payload}`).digest("base64url")
  );
});

test("only intact tokens signed with the key are valid", () => {
  const { e, f, i } = verifyInvitation(token, KEY);
  assert.deepEqual([e, f, i.length], ["Party", "Zoë Clark", 8]);
  assert.equal(verifyInvitation(token, "other"), null);
  assert.equal(verifyInvitation(`${token}x`, KEY), null);
  assert.equal(verifyInvitation("not a token", KEY), null);
  assert.equal(
    verifyInvitation(createInvitationToken(1, "Zoë", KEY), KEY),
    null
  );
});

test("valid invitation is accepted and saved", async () => {
  await handleQrResult(token);

  assert.equal(resultType(), "success");
  assert.equal(element("resultTitle").textContent, "Valid");
  assert.equal(element("resultName").textContent, "Zoë Clark");
  assert.equal(element("resultDetails").textContent, "Party");
  assert.equal(getHistory()[0].token, token);
  assert.ok(getHistory()[0].scannedAt);
});

test("cooldown is shown until the next scan is possible", async () => {
  const animations = [];
  element("cooldown").hidden = true;
  element("cooldownPie").animate = (_, { duration }) => {
    const animation = { duration };
    animations.push(animation);
    return animation;
  };

  await handleQrResult(token);
  assert.equal(element("cooldown").hidden, true, "no cooldown");

  updateSavedSettings({ cooldownSeconds: 5 });
  await handleQrResult("not a token");
  assert.equal(element("cooldown").hidden, true, "invalid invitation");

  await handleQrResult(token);
  assert.equal(element("cooldown").hidden, false);
  assert.deepEqual(animations.map(({ duration }) => duration), [5000]);

  animations[0].onfinish();
  assert.equal(element("cooldown").hidden, true);
});

test("invalid invitation is rejected", async () => {
  await handleQrResult(createInvitationToken("Party", "Zoë", "other"));

  assert.equal(resultType(), "invalid");
  assert.equal(getHistory().length, 0);
});

test("local duplicates are rejected only when prevention is on", async () => {
  await handleQrResult(token);
  await handleQrResult(token);
  assert.equal(getHistory().length, 2);

  updateSavedSettings({ preventDuplicates: true });
  await handleQrResult(token);
  assert.equal(resultType(), "duplicate");
  assert.equal(getHistory().length, 2);
});

test("guests with the same name are not duplicates", async () => {
  updateSavedSettings({ preventDuplicates: true });
  await handleQrResult(token);
  await handleQrResult(createInvitationToken("Party", "Zoë Clark", KEY));

  assert.equal(resultType(), "success");
  assert.equal(getHistory().length, 2);
});

test("invitations created before IDs existed stay valid", async () => {
  await handleQrResult(tokenWithoutId);
  assert.equal(resultType(), "success");
});

test("invitation for another event is rejected", async () => {
  updateSavedSettings({ eventName: "Concert" });
  await handleQrResult(token);

  assert.equal(resultType(), "invalid");
  assert.equal(
    element("resultDetails").textContent,
    "Invitation is for another event: Party"
  );
  assert.equal(getHistory().length, 0);

  updateSavedSettings({ eventName: "Party " });
  await handleQrResult(token);
  assert.equal(resultType(), "success");
});

test("history write failure keeps the invitation valid", async () => {
  failHistoryWrites();
  await handleQrResult(token);

  assert.equal(resultType(), "warning");
  assert.match(
    element("resultDetails").textContent,
    /^Party\nCould not save history: quota exceeded$/
  );
});

async function useGoogleStorage(options) {
  const requests = fakeGoogle(options);
  await pickGoogleSpreadsheet();
  updateSavedSettings({
    storageType: "google",
    googleSpreadsheetId: "sheet",
    preventDuplicates: true
  });
  return requests;
}

const HEADER = ["event", "full_name", "scanned_at", "token"];

test("first Google validation writes the header and the row", async () => {
  const requests = await useGoogleStorage();
  await handleQrResult(token);

  const writes = requests.filter(({ method }) => method !== "GET");
  assert.deepEqual(writes[0], {
    method: "PUT",
    range: "'Bob''s'!A1:D1?valueInputOption=RAW",
    row: HEADER
  });
  assert.equal(writes[1].method, "POST");
  assert.match(writes[1].range, /^'Bob''s'!A:D:append\?/);
  assert.deepEqual(
    writes[1].row,
    ["Party", "Zoë Clark", getHistory()[0].scannedAt, token]
  );
  assert.equal(resultType(), "success");
});

test("old sheets get the token header", async () => {
  const requests = await useGoogleStorage({ rows: [HEADER.slice(0, 3)] });
  await handleQrResult(token);

  const write = requests.find(({ method }) => method === "PUT");
  assert.equal(write.range, "'Bob''s'!D1?valueInputOption=RAW");
  assert.deepEqual(write.row, ["token"]);
});

test("Google duplicates match by token, or by payload in old rows", async () => {
  const rowWithoutToken = ["Party", "Zoë Clark"];
  const cases = [
    [["", "", "", token], token, "duplicate"],
    [rowWithoutToken, tokenWithoutId, "duplicate"],
    [rowWithoutToken, token, "success"],
    [["Party", "Zoë Clark", "", "other"], tokenWithoutId, "success"]
  ];

  for (const [row, scanned, expected] of cases) {
    await useGoogleStorage({ rows: [HEADER, row] });
    await handleQrResult(scanned);
    assert.equal(resultType(), expected);
  }
});

test("history write failure does not skip Google storage", async () => {
  const requests = await useGoogleStorage({ rows: [HEADER] });
  failHistoryWrites();
  await handleQrResult(token);

  assert.ok(requests.some(({ method }) => method === "POST"));
  assert.equal(resultType(), "warning");
});

test("failed Google duplicate check does not accept the invitation", async () => {
  await useGoogleStorage();
  disconnectGoogle();
  await handleQrResult(token);

  assert.match(
    element("resultDetails").textContent,
    /^Duplicate check failed: Google connection expired/
  );
  assert.equal(getHistory().length, 0);
});

function passTime(t, minutes) {
  const now = Date.now();
  t.mock.method(Date, "now", () => now + minutes * 60 * 1000);
}

// Records the prompts of token requests and lets them succeed or fail.
function fakeTokenRequests(succeeds) {
  const prompts = [];
  globalThis.google.accounts.oauth2.initTokenClient =
    ({ callback, error_callback: fail }) => ({
      requestAccessToken({ prompt }) {
        prompts.push(prompt);
        if (succeeds()) callback({ access_token: "new", expires_in: 3600 });
        else fail({ type: "popup_failed_to_open" });
      }
    });
  return prompts;
}

test("Google access is renewed by itself before it expires", async (t) => {
  const button = element("reconnectGoogleBtn");
  await useGoogleStorage();
  const prompts = fakeTokenRequests(() => true);

  await renewGoogleAccess();
  assert.deepEqual(prompts, []);
  assert.equal(button.hidden, true);

  passTime(t, 56);
  await renewGoogleAccess();
  await renewGoogleAccess();
  assert.deepEqual(prompts, ["none"]);
  assert.equal(button.hidden, true);
});

test("blocked renewal is tried once and falls back to the button", async (t) => {
  const button = element("reconnectGoogleBtn");
  let succeeds = false;
  await useGoogleStorage();
  await renewGoogleAccess();
  const prompts = fakeTokenRequests(() => succeeds);

  passTime(t, 56);
  await renewGoogleAccess();
  await renewGoogleAccess();
  assert.deepEqual(prompts, ["none"]);
  assert.equal(button.hidden, false);
  assert.equal(element("resultDetails").textContent, "");

  succeeds = true;
  await reconnectGoogle();
  assert.deepEqual(prompts, ["none", ""]);
  assert.equal(button.hidden, true);
  assert.equal(button.disabled, false);
  assert.equal(getSavedSettings().googleSpreadsheetId, "sheet");
});

test("no popup is opened when Google was never connected", async () => {
  fakeGoogle();
  const prompts = fakeTokenRequests(() => true);
  await renewGoogleAccess();
  assert.equal(element("reconnectGoogleBtn").hidden, true);

  updateSavedSettings({ storageType: "google", googleSpreadsheetId: "sheet" });
  await renewGoogleAccess();
  assert.deepEqual(prompts, []);
  assert.equal(element("reconnectGoogleBtn").hidden, false);
});

test("failed reconnect keeps the button and shows the error", async () => {
  await useGoogleStorage();
  disconnectGoogle();
  globalThis.google.accounts.oauth2.initTokenClient =
    ({ error_callback: fail }) => ({ requestAccessToken: fail });
  await reconnectGoogle();

  assert.equal(element("reconnectGoogleBtn").hidden, false);
  assert.equal(
    element("resultDetails").textContent,
    "Google authorization was cancelled."
  );
});

test("generation reports a missing library", async () => {
  delete globalThis.QRious;
  updateSavedSettings({ eventName: "Party" });
  element("fullname").value = "Zoë";
  await generateInvitation();

  assert.deepEqual(dialogs, ["Invitation could not be created"]);
  assert.equal(
    element("dialogMessage").textContent,
    "Library could not be loaded: QRious"
  );
});

test("generation without an event leads to the settings", async () => {
  await generateInvitation();
  assert.equal(
    element("dialogMessage").textContent,
    "Enter an event name in Settings and save before creating invitations."
  );
  assert.equal(openedTab, "settingsTab");

  openedTab = null;
  dialogAnswer = "cancel";
  await generateInvitation();
  assert.equal(openedTab, null);
});

test("generation without a guest name asks for it", async () => {
  updateSavedSettings({ eventName: "Party" });
  await generateInvitation();
  assert.deepEqual(dialogs, ["Guest name missing"]);
});

test("ticket text wraps and shrinks until it fits, without losing words", () => {
  const context = {
    measureText: (text) => ({
      width: text.length * parseInt(context.font.split(" ")[1])
    })
  };
  const box = { font: "serif", size: 20, width: 100, maxLines: 2 };

  assert.deepEqual(fitText(context, " Zoë ", box), { lines: ["Zoë"], size: 20 });
  assert.deepEqual(
    fitText(context, "Zoë Clark", box),
    { lines: ["Zoë", "Clark"], size: 20 }
  );
  assert.deepEqual(
    fitText(context, "Zoë Ann Clark Hollingsworth", box),
    { lines: ["Zoë Ann Clark", "Hollingsworth"], size: 7 }
  );
});

test("selecting a spreadsheet saves it", async () => {
  fakeGoogle();
  await selectGoogleSpreadsheet();

  assert.equal(getSavedSettings().googleSpreadsheetId, "sheet");
  assert.equal(getSavedSettings().storageType, "google");
  assert.equal(
    element("googleSpreadsheetStatus").textContent,
    "Selected: Guests"
  );
});

test("cancelling the picker restores the spreadsheet status", async () => {
  fakeGoogle({ pick: { action: "cancel" } });
  selectedStorageType = "google";
  await selectGoogleSpreadsheet();

  assert.equal(
    element("googleSpreadsheetStatus").textContent,
    "No spreadsheet selected."
  );
  assert.equal(element("selectGoogleSpreadsheetBtn").disabled, false);
});

test("Google Picker can be loaded again after a failure", async () => {
  // A fresh module instance, because a loaded picker is cached.
  const google = await import("../js/google.js?picker-retry");
  let attempts = 0;
  fakeGoogle();
  globalThis.gapi.load = (_, { callback, onerror }) => {
    attempts += 1;
    if (attempts === 1) onerror();
    else callback();
  };

  await assert.rejects(google.pickGoogleSpreadsheet(), /could not be loaded/);
  await google.pickGoogleSpreadsheet();
  await google.pickGoogleSpreadsheet();
  assert.equal(attempts, 2);
});

test("saving settings keeps the selected spreadsheet", () => {
  updateSavedSettings({ googleSpreadsheetId: "sheet" });
  loadSettings();
  assert.equal(element("cooldown_seconds").value, 5);

  element("event_name").value = "Party";
  element("cooldown_seconds").value = "0";
  saveSettings();

  const settings = getSavedSettings();
  assert.equal(settings.key, KEY);
  assert.equal(settings.eventName, "Party");
  assert.equal(settings.cooldownSeconds, 0);
  assert.equal(settings.googleSpreadsheetId, "sheet");
});

test("clearing settings resets the form", async () => {
  updateSavedSettings({ darkMode: false, storageType: "google" });
  loadSettings();
  assert.equal(element("darkMode").checked, false);

  dialogAnswer = "";
  await clearSettings();
  assert.equal(getSavedSettings().key, KEY);

  dialogAnswer = "action";
  await clearSettings();

  assert.deepEqual(Object.keys(getSavedSettings()), ["key"]);
  assert.notEqual(getSavedSettings().key, KEY);
  assert.equal(element("darkMode").checked, true);
  assert.equal(selectedStorageType, "local");
});

test("a key is created once and renewed only after confirmation", async () => {
  storage.clear();
  loadSettings();
  const { key } = getSavedSettings();
  assert.ok(key);

  loadSettings();
  dialogAnswer = "cancel";
  await renewKey();
  assert.equal(getSavedSettings().key, key);

  dialogAnswer = "action";
  await renewKey();
  assert.notEqual(getSavedSettings().key, key);
});

const importSettings = (text) =>
  handleSettingsFileChange({
    currentTarget: { files: [{ text: async () => text }] }
  });

test("exported settings can be imported on another device", async (t) => {
  let blob;
  t.mock.method(URL, "createObjectURL", (value) => {
    blob = value;
    return "blob:settings";
  });
  document.body = { appendChild() {} };
  t.mock.method(document, "createElement", () => ({ click() {}, remove() {} }));

  updateSavedSettings({ eventName: "Party", cooldownSeconds: 3, darkMode: false });
  const exported = getSavedSettings();
  exportSettings();

  storage.clear();
  updateSavedSettings({ key: "other", logoDataUrl: "data:image/png;base64," });
  dialogAnswer = "cancel";
  await importSettings(await blob.text());
  assert.equal(getSavedSettings().key, "other");

  dialogAnswer = "action";
  await importSettings(await blob.text());
  assert.deepEqual(getSavedSettings(), exported);
  assert.equal(element("event_name").value, "Party");
});

test("invalid settings files change nothing", async () => {
  const files = [
    "not json",
    "null",
    "[]",
    '{"eventName":"Party"}',
    '{"key":""}',
    '{"key":"k","cooldownSeconds":-1}',
    '{"key":"k","language":"xx"}',
    '{"key":"k","logoDataUrl":"https://example.com/logo.png"}'
  ];

  for (const file of files) {
    await importSettings(file);
    assert.equal(dialogs.at(-1), "Settings could not be imported", file);
    assert.deepEqual(getSavedSettings(), { key: KEY });
  }
});

test("exported CSV is safe to open in a spreadsheet", async (t) => {
  let blob;
  t.mock.method(URL, "createObjectURL", (value) => {
    blob = value;
    return "blob:test";
  });
  document.body = { appendChild() {} };
  t.mock.method(document, "createElement", () => ({ click() {}, remove() {} }));
  addToHistory({ token, e: 'The "Party"', f: "=1+1", scannedAt: "now" });
  exportHistory();

  assert.equal(
    Buffer.from(await blob.arrayBuffer()).toString(),
    '\uFEFF"event","full_name","scanned_at"\r\n"The ""Party""","\'=1+1","now"'
  );
});

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const modules = readdirSync(new URL("../js", import.meta.url), {
  recursive: true
})
  .filter((name) => name.endsWith(".js"))
  .map((name) => `js/${name}`);

test("every text is translated into every language", async () => {
  const html = read("index.html").replace(/<!--.*?-->|<option.*?<\/option>/gs, "");
  const body = html.slice(html.indexOf("<body"));
  const normalize = (text) => text.replace(/\s+/g, " ").trim();
  const notTranslated = ["", "·", "TICKET", "TOKEN", "TicketToken", "Google Sheets"];
  const texts = new Set([
    ...[...body.matchAll(/>([^<]+)</g)].map(([, text]) => normalize(text)),
    ...[...body.matchAll(/ (?:aria-label|placeholder|alt)="([^"]+)"/g)]
      .map(([, text]) => text),
    ...modules.flatMap((path) =>
      [...read(path).matchAll(/\bt\(\s*"([^"]+)"/g)].map(([, text]) => text))
  ].filter((text) => !notTranslated.includes(text)));
  const locales = modules.filter((path) => path.startsWith("js/locales/"));
  const placeholders = (text) => text.match(/\{\w+\}/g);

  assert.equal(locales.length, 9);
  for (const path of locales) {
    const { default: locale } = await import(`../${path}`);
    assert.deepEqual(Object.keys(locale).sort(), [...texts].sort(), path);
    for (const [text, translation] of Object.entries(locale)) {
      assert.deepEqual(placeholders(translation), placeholders(text), path);
    }
  }
});

test("language comes from the settings, or else from the browser", (t2) => {
  t2.after(() => setLanguage("en"));
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { languages: ["nl-NL", "ar-EG", "de"] }
  });
  loadSettings();
  assert.equal(element("language").value, "ar");
  assert.equal(document.documentElement.dir, "rtl");

  updateSavedSettings({ language: "tr" });
  loadSettings();
  assert.equal(document.documentElement.lang, "tr");
  assert.equal(document.documentElement.dir, "ltr");
  assert.equal(t("Selected: {name}", { name: "$& {x}" }), "Seçilen: $& {x}");

  navigator.languages.length = 1;
  assert.equal(getBrowserLanguage(), "en");
});

test("service worker caches every file the app loads", () => {
  const worker = read("scripts/service-worker.js");
  const loaded = read("index.html")
    .matchAll(/<(?:script|link)[^>]* (?:src|href)="([^"]+)"/g)
    .map(([, url]) => url)
    // Google sign-in needs a connection anyway.
    .filter((url) => !/^https:\/\/(accounts|apis)\.google\.com\//.test(url));

  for (const file of [...loaded, ...modules]) {
    assert.ok(worker.includes(`"${file}"`), `${file} is not cached`);
  }
});
