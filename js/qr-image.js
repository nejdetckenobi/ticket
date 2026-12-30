const QR_ARTWORK_SIZE = 177;
const QR_OUTPUT_SIZE = 800;
const QART_RENDER_TIMEOUT_MS = 10000;
const QR_MAX_VERSION = 40;
const SUPPORTED_LOGO_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp"
]);

function createWhiteCanvas(size) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, size, size);
  return { canvas, context };
}

function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Logo image could not be loaded."));
    image.src = source;
  });
}

function getContainedImageSize(image) {
  if (!image.naturalWidth || !image.naturalHeight) {
    throw new Error("Logo image has invalid dimensions.");
  }

  const scale = Math.min(
    1,
    QR_ARTWORK_SIZE / image.naturalWidth,
    QR_ARTWORK_SIZE / image.naturalHeight
  );

  return {
    width: Math.max(1, Math.round(image.naturalWidth * scale)),
    height: Math.max(1, Math.round(image.naturalHeight * scale))
  };
}

export async function normalizeLogoFile(file) {
  if (!SUPPORTED_LOGO_TYPES.has(file.type)) {
    throw new Error("Choose a PNG, JPEG or WebP image.");
  }

  const objectUrl = URL.createObjectURL(file);

  try {
    const image = await loadImage(objectUrl);
    const { width, height } = getContainedImageSize(image);
    const { canvas, context } = createWhiteCanvas(QR_ARTWORK_SIZE);

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(
      image,
      Math.round((QR_ARTWORK_SIZE - width) / 2),
      Math.round((QR_ARTWORK_SIZE - height) / 2),
      width,
      height
    );
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function waitForQartCanvas(container) {
  return new Promise((resolve, reject) => {
    const existingCanvas = container.querySelector("canvas");
    if (existingCanvas) {
      resolve(existingCanvas);
      return;
    }

    const observer = new MutationObserver(() => {
      const canvas = container.querySelector("canvas");
      if (!canvas) return;

      clearTimeout(timeoutId);
      observer.disconnect();
      resolve(canvas);
    });
    const timeoutId = setTimeout(() => {
      observer.disconnect();
      reject(new Error("Artistic QR rendering timed out."));
    }, QART_RENDER_TIMEOUT_MS);

    observer.observe(container, { childList: true });
  });
}

function upscaleQrCanvas(sourceCanvas) {
  const { canvas, context } = createWhiteCanvas(QR_OUTPUT_SIZE);
  const scale = Math.max(
    1,
    Math.floor(QR_OUTPUT_SIZE / sourceCanvas.width)
  );
  const renderedSize = sourceCanvas.width * scale;
  const offset = Math.floor((QR_OUTPUT_SIZE - renderedSize) / 2);

  context.imageSmoothingEnabled = false;
  context.drawImage(sourceCanvas, offset, offset, renderedSize, renderedSize);
  return canvas;
}

async function createArtisticQrCanvas(value, imagePath) {
  for (let version = 1; version <= QR_MAX_VERSION; version += 1) {
    const container = document.createElement("div");

    try {
      new QArt({
        value,
        imagePath,
        filter: "color",
        version
      }).make(container);

      return upscaleQrCanvas(await waitForQartCanvas(container));
    } catch (error) {
      // qart.js requires an explicit version. Advance when the signed token
      // does not fit, while preserving its built-in H error correction.
      if (!/code length overflow/i.test(String(error))) throw error;
    }
  }

  throw new Error("Invitation data is too long for a QR code.");
}

function createStandardQrCanvas(value) {
  const canvas = document.createElement("canvas");
  new QRious({
    element: canvas,
    value,
    size: QR_OUTPUT_SIZE,
    level: "H"
  });
  return canvas;
}

export async function createQrBlob(value, logoDataUrl) {
  const canvas = logoDataUrl
    ? await createArtisticQrCanvas(value, logoDataUrl)
    : createStandardQrCanvas(value);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("QR image could not be created."));
    }, "image/png");
  });
}
