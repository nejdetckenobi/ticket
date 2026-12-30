import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../script.js", import.meta.url), "utf8");
const KEY = "secret";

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

function createElement() {
  return {
    value: "",
    textContent: "",
    className: "",
    classList: { add() {}, remove() {} },
    addEventListener() {},
    removeAttribute() {},
    getContext: () => ({}),
    play: async () => {}
  };
}

function loadApp({ settings = {}, libraryPromise = Promise.resolve(), ...globals } = {}) {
  const elements = new Map();
  const storage = new Map([
    ["invitation_settings", JSON.stringify({ key: KEY, ...settings })]
  ]);
  const storageRadio = { ...createElement(), value: settings.storageType };
  const alerts = [];
  const context = vm.createContext({
    CryptoJS,
    DOMException,
    AbortController,
    libraryPromise,
    jsQR: () => null,
    alert: (message) => alerts.push(message),
    applyTicketTokenTheme() {},
    requestAnimationFrame() {},
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval,
    clearInterval,
    navigator: {},
    localStorage: {
      getItem: (name) => storage.get(name) ?? null,
      setItem: (name, value) => storage.set(name, value)
    },
    document: {
      createElement,
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, createElement());
        return elements.get(id);
      },
      querySelector: () => storageRadio,
      querySelectorAll: () => []
    },
    ...globals
  });
  context.window = context;
  vm.runInContext(source, context);

  return {
    context,
    alerts,
    element: (id) => context.document.getElementById(id),
    run: (code) => vm.runInContext(code, context)
  };
}

function createToken(app, key = KEY) {
  const header = app.context.base64UrlEncode('{"alg":"HS256","typ":"INV"}');
  const payload = app.context.base64UrlEncode('{"e":"Party","f":"Ada"}');
  const input = `${header}.${payload}`;
  return `${input}.${app.context.createHmacSignature(key, input)}`;
}

function failHistoryWrites(app) {
  app.context.localStorage.setItem = () => {
    throw new Error("quota exceeded");
  };
}

function createCamera() {
  const track = { stopped: false, stop() { this.stopped = true; } };
  const requests = [];
  return {
    track,
    requests,
    stream: { getTracks: () => [track] },
    navigator: {
      mediaDevices: {
        getUserMedia: () => new Promise((resolve, reject) => {
          requests.push({ resolve, reject });
        })
      }
    }
  };
}

const nextTick = () => new Promise((resolve) => setImmediate(resolve));

test("camera starts scanning when the tab stays open", async () => {
  const camera = createCamera();
  const app = loadApp({ navigator: camera.navigator });

  const started = app.context.startCamera();
  await nextTick();
  camera.requests[0].resolve(camera.stream);
  await started;

  assert.equal(camera.track.stopped, false);
  assert.equal(app.run("scanning"), true);
});

test("camera granted after leaving the tab is stopped", async () => {
  const camera = createCamera();
  const app = loadApp({ navigator: camera.navigator });

  const started = app.context.startCamera();
  await nextTick();
  app.context.stopCamera();
  camera.requests[0].resolve(camera.stream);
  await started;

  assert.equal(camera.track.stopped, true);
  assert.equal(app.run("scanning"), false);
});

test("leaving the tab while playback starts does not resume scanning", async () => {
  const camera = createCamera();
  const app = loadApp({ navigator: camera.navigator });
  let rejectPlay;
  app.element("qrVideo").play = () => new Promise((_, reject) => {
    rejectPlay = reject;
  });

  const started = app.context.startCamera();
  await nextTick();
  camera.requests[0].resolve(camera.stream);
  await nextTick();
  app.context.stopCamera();
  rejectPlay(new Error("play interrupted"));
  await started;

  assert.equal(camera.track.stopped, true);
  assert.equal(app.run("scanning"), false);
  assert.equal(app.element("result").textContent, "");
});

test("valid invitation is accepted and saved", async () => {
  const app = loadApp();
  await app.context.handleQrResult(createToken(app));

  assert.equal(app.element("result").className, "success");
  assert.equal(app.context.getHistory().length, 1);
});

test("invitation signed with another key is rejected", async () => {
  const app = loadApp();
  await app.context.handleQrResult(createToken(app, "other"));

  assert.equal(app.element("result").className, "invalid");
  assert.equal(app.context.getHistory().length, 0);
});

test("history write failure keeps the invitation valid", async () => {
  const app = loadApp();
  failHistoryWrites(app);
  await app.context.handleQrResult(createToken(app));

  assert.equal(app.element("result").className, "warning");
  assert.match(
    app.element("result").textContent,
    /Fullname: Ada\nValidated, but could not save history: quota exceeded/
  );
});

test("history write failure does not skip Google storage", async () => {
  const requests = [];
  const app = loadApp({
    settings: { storageType: "google", googleSpreadsheetId: "sheet" },
    fetch: async (url, options) => {
      requests.push(`${options.method || "GET"} ${url}`);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          sheets: [{ properties: { title: "Sheet1", index: 0 } }],
          values: [["event", "full_name", "scanned_at", "token"]]
        })
      };
    }
  });
  app.run('googleAccessToken = "token"; googleAccessTokenExpiresAt = Infinity');
  failHistoryWrites(app);
  await app.context.handleQrResult(createToken(app));

  assert.ok(requests.some((request) => /^POST .*:append/.test(request)));
  assert.equal(app.element("result").className, "warning");
});

test("generation reports a library load failure", async () => {
  const app = loadApp({
    libraryPromise: Promise.reject(new Error("Library could not be loaded"))
  });
  await app.context.generateInvitation();

  assert.deepEqual(app.alerts, [
    "QR generation failed: Library could not be loaded"
  ]);
});

const googleConfig = {
  googleClientId: "id",
  googleApiKey: "key",
  googleAppId: "app"
};

test("Google Picker can be loaded again after a failure", async () => {
  let attempts = 0;
  const app = loadApp({
    INVITATION_CONFIG: googleConfig,
    google: { accounts: { oauth2: {} } },
    gapi: {
      load(_, { callback, onerror }) {
        attempts += 1;
        if (attempts === 1) onerror();
        else callback();
      }
    }
  });

  await assert.rejects(app.context.loadGooglePicker(), /could not be loaded/);
  await app.context.loadGooglePicker();
  await app.context.loadGooglePicker();
  assert.equal(attempts, 2);
});

test("cancelling the picker restores the spreadsheet status", async () => {
  const app = loadApp({
    settings: { storageType: "google" },
    INVITATION_CONFIG: googleConfig
  });
  app.context.requestGoogleAccessToken = async () => "token";
  app.context.openGoogleSpreadsheetPicker = async () => {
    throw new DOMException("Selection cancelled.", "AbortError");
  };
  await app.context.selectGoogleSpreadsheet();

  const status = app.element("googleSpreadsheetStatus");
  assert.equal(status.textContent, "No spreadsheet selected.");
  assert.equal(app.element("selectGoogleSpreadsheetBtn").disabled, false);
});
