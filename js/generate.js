import { downloadBlob } from "./download.js";
import { waitForLibraries } from "./libraries.js";
import { createQrCanvas } from "./qr-image.js";
import { getSavedSettings } from "./store.js";
import { createTicketBlob } from "./ticket-image.js";
import { createInvitationToken } from "./token.js";

const FILENAME = "invitation.png";

export async function generateInvitation() {
  const { key, eventName, logoDataUrl } = getSavedSettings();
  const fullname = document.getElementById("fullname").value;

  if (!key || !eventName || !fullname) {
    alert("Fill in all fields.");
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

    alert(`QR generation failed: ${error.message}`);
  }
}
