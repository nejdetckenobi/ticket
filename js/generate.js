import { showDialog } from "./dialog.js";
import { downloadBlob } from "./download.js";
import { fitElement } from "./fit-element.js";
import { t } from "./i18n.js";
import { waitForLibraries } from "./libraries.js";
import { createQrCanvas } from "./qr-image.js";
import { getSavedSettings } from "./store.js";
import { createTicketBlob, renderNewTicket } from "./ticket-image.js";
import { createInvitationToken } from "./token.js";

const FILENAME = "invitation.png";
const NAME_FONT_SIZES = { max: 44, min: 16 };

export function renderNewInvitation() {
  renderNewTicket(getSavedSettings().eventName);
  fitNameField();
}

// A name that is still too long at the smallest size scrolls in the field.
export function fitNameField() {
  fitElement(document.getElementById("fullname"), NAME_FONT_SIZES);
}

async function askForEventName() {
  const openSettings = await showDialog(
    t("Event name missing"),
    t("Enter an event name in Settings and save before creating invitations."),
    { action: t("Open Settings"), cancellable: true }
  );

  if (openSettings) {
    document.querySelector('nav [data-tab="settingsTab"]').click();
  }
}

export async function generateInvitation() {
  const { key, eventName, logoDataUrl } = getSavedSettings();
  const fullname = document.getElementById("fullname").value;

  if (!eventName) {
    await askForEventName();
    return;
  }

  if (!fullname) {
    await showDialog(
      t("Guest name missing"),
      t("Write the guest's full name on the ticket.")
    );
    document.getElementById("fullname").focus();
    return;
  }

  try {
    await waitForLibraries();

    const token = createInvitationToken(eventName, fullname, key);
    const qrCanvas = await createQrCanvas(token, logoDataUrl);
    const blob = await createTicketBlob(qrCanvas, eventName, fullname);
    const files = [new File([blob], FILENAME, { type: "image/png" })];

    if (navigator.share && navigator.canShare?.({ files })) {
      await navigator.share({ files, title: t("Invitation") });
    } else {
      downloadBlob(blob, FILENAME);
    }
  } catch (error) {
    if (error?.name === "AbortError") return;

    await showDialog(t("Invitation could not be created"), error.message);
  }
}
