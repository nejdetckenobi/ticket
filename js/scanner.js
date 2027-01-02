import { t } from "./i18n.js";
import { waitForLibraries } from "./libraries.js";
import {
  handleQrResult,
  isCoolingDown,
  showValidationResult
} from "./validation.js";

const video = document.getElementById("qrVideo");
const canvas = document.createElement("canvas");
const context = canvas.getContext("2d", { willReadFrequently: true });

let cameraStream = null;
let cameraRequestId = 0;
let scanning = false;
let lastVisibleQr = null;
let validationInProgress = false;

function stopTracks(stream) {
  stream.getTracks().forEach((track) => track.stop());
}

export function stopCamera() {
  cameraRequestId += 1;
  scanning = false;
  lastVisibleQr = null;

  if (cameraStream) {
    stopTracks(cameraStream);
    cameraStream = null;
  }

  video.srcObject = null;
}

function decodeVideoFrame() {
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);

  const { data, width, height } = context.getImageData(
    0,
    0,
    canvas.width,
    canvas.height
  );
  return jsQR(data, width, height, { inversionAttempts: "attemptBoth" })?.data;
}

function scanVideo() {
  if (!scanning) return;

  requestAnimationFrame(scanVideo);

  if (
    validationInProgress ||
    isCoolingDown() ||
    video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
  ) {
    return;
  }

  const text = decodeVideoFrame() || null;
  const isNewQr = text !== lastVisibleQr;
  lastVisibleQr = text;

  if (text && isNewQr) {
    validationInProgress = true;
    handleQrResult(text).finally(() => {
      validationInProgress = false;
    });
  }
}

function getCameraErrorMessage(error) {
  if (!navigator.mediaDevices?.getUserMedia) {
    return t("Camera access is not supported by this browser.");
  }

  const messages = {
    NotAllowedError:
      t("Camera permission was denied. Allow camera access in browser settings."),
    NotFoundError: t("No camera was found on this device."),
    NotReadableError: t("The camera is already in use by another application."),
    OverconstrainedError: t("The requested camera mode is not available."),
    SecurityError: t("Camera access requires a secure context such as HTTPS.")
  };

  return messages[error.name] ||
    error.message ||
    t("Camera could not be started.");
}

export async function startCamera() {
  stopCamera();
  const requestId = cameraRequestId;
  const isStale = () => requestId !== cameraRequestId;

  try {
    await waitForLibraries();
    if (isStale()) return;

    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: "environment" }
      },
      audio: false
    });

    if (isStale()) {
      stopTracks(stream);
      return;
    }

    cameraStream = stream;
    video.srcObject = stream;
    await video.play();
    if (isStale()) return;

    scanning = true;
    requestAnimationFrame(scanVideo);
  } catch (error) {
    if (isStale()) return;

    showValidationResult("invalid", t("Camera unavailable"), {
      details: getCameraErrorMessage(error)
    });
  }
}
