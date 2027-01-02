import { showDialog } from "./dialog.js";
import { downloadBlob } from "./download.js";
import { t } from "./i18n.js";
import { getHistory, removeHistory } from "./store.js";

function formatLocalTimestamp(isoString) {
  const date = new Date(isoString);
  const pad = (value) => String(value).padStart(2, "0");

  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate())
  ].join("-") + "\n" + [
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds())
  ].join(":");
}

function createText(tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

export function renderHistory() {
  const historyList = document.getElementById("historyList");
  const history = getHistory();

  if (history.length === 0) {
    historyList.textContent = t("No validated invitations yet.");
    return;
  }

  historyList.replaceChildren(...history.map((item) => {
    const element = document.createElement("div");
    element.className = "history-item";
    element.append(
      createText("strong", item.f),
      createText("time", formatLocalTimestamp(item.scannedAt)),
      createText("span", item.e)
    );
    return element;
  }));
}

export async function clearHistory() {
  const confirmed = await showDialog(
    t("Clear history?"),
    t("All scans saved on this device will be deleted."),
    { action: t("Clear history"), cancellable: true, danger: true }
  );
  if (!confirmed) return;

  removeHistory();
  renderHistory();
}

function escapeCsv(value) {
  // Spreadsheets run cells starting with these characters as formulas.
  const text = String(value ?? "").replace(/^[=+\-@\t\r]/, "'$&");
  return `"${text.replace(/"/g, '""')}"`;
}

export function exportHistory() {
  const history = getHistory();
  if (history.length === 0) return;

  const csv = [
    ["event", "full_name", "scanned_at"],
    ...history.map((item) => [item.e, item.f, item.scannedAt])
  ]
    .map((row) => row.map(escapeCsv).join(","))
    .join("\r\n");

  downloadBlob(
    // Excel needs the byte order mark to read the file as UTF-8.
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
    "invitation-history.csv"
  );
}
