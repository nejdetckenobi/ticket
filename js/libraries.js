import { t } from "./i18n.js";

// The library scripts in index.html are deferred, so they have either run or
// failed by the time DOMContentLoaded fires.
const documentReady = new Promise((resolve) => {
  document.addEventListener("DOMContentLoaded", resolve, { once: true });
});

export async function waitForLibraries() {
  await documentReady;

  const missing = ["QRious", "QArt", "CryptoJS", "jsQR"]
    .filter((name) => typeof window[name] === "undefined");
  if (missing.length > 0) {
    throw new Error(
      t("Library could not be loaded: {names}", { names: missing.join(", ") })
    );
  }
}
