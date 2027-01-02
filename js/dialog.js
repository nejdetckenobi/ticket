import { t } from "./i18n.js";

// Resolves to true when the user selects the action button.
export function showDialog(
  title,
  message,
  { action = t("OK"), cancellable = false, danger = false } = {}
) {
  const dialog = document.getElementById("dialog");
  const actionButton = document.getElementById("dialogAction");

  document.getElementById("dialogTitle").textContent = title;
  document.getElementById("dialogMessage").textContent = message;
  document.getElementById("dialogCancel").hidden = !cancellable;
  actionButton.textContent = action;
  actionButton.className = danger ? "danger" : "primary";

  // Escape closes the dialog without changing the value.
  dialog.returnValue = "";
  dialog.showModal();

  return new Promise((resolve) => {
    dialog.addEventListener(
      "close",
      () => resolve(dialog.returnValue === "action"),
      { once: true }
    );
  });
}
