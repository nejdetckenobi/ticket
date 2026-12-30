import { downloadBlob } from "./download.js";
import { waitForLibraries } from "./libraries.js";
import { createQrBlob } from "./qr-image.js";
import { getSavedSettings } from "./store.js";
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
    const blob = await createQrBlob(token, logoDataUrl);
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
