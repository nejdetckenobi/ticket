import { showDialog } from "./dialog.js";
import { downloadBlob } from "./download.js";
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

// Shrinks a long name; one that is still too long scrolls in the field.
export function fitNameField() {
  const input = document.getElementById("fullname");
  let size = NAME_FONT_SIZES.max;

  input.style.fontSize = `calc(${size} * var(--unit))`;
  while (input.scrollWidth > input.clientWidth && size > NAME_FONT_SIZES.min) {
    size -= 1;
    input.style.fontSize = `calc(${size} * var(--unit))`;
  }
}

async function askForSettings(eventName, key) {
  const missing = [!eventName && "an event name", !key && "a key"]
    .filter(Boolean)
    .join(" and ");
  const openSettings = await showDialog(
    "Set up the event first",
    `Enter ${missing} in Settings and save before creating invitations.`,
    { action: "Open Settings", cancellable: true }
  );

  if (openSettings) {
    document.querySelector('nav [data-tab="settingsTab"]').click();
  }
}

export async function generateInvitation() {
  const { key, eventName, logoDataUrl } = getSavedSettings();
  const fullname = document.getElementById("fullname").value;

  if (!key || !eventName) {
    await askForSettings(eventName, key);
    return;
  }

  if (!fullname) {
    await showDialog(
      "Guest name missing",
      "Write the guest's full name on the ticket."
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
      await navigator.share({ files, title: "Invitation" });
    } else {
      downloadBlob(blob, FILENAME);
    }
  } catch (error) {
    if (error?.name === "AbortError") return;

    await showDialog("Invitation could not be created", error.message);
  }
}
