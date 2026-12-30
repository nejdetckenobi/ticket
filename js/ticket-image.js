// The home ticket stood upright, in its own units, so that the QR code is as
// wide as possible on a phone screen. At this scale the 800 px QR canvas is
// copied pixel by pixel.
const SCALE = 4;
const MARGIN = 8;
const WIDTH = 280;
const HEIGHT = 600;
const QR = { x: 40, y: 352, size: 200, quietZone: 12 };
const TEXT = { x: 140, width: 216 };
const STUB_HEIGHT = 96;
const SQUEEZE = .75;

// Wraps text and picks the largest font size that fits the box.
export function fitText(context, text, { font, size, width, maxLines }) {
  const words = text.trim().split(/\s+/);

  for (; ; size -= 1) {
    context.font = `700 ${size}px ${font}`;
    const fits = (line) => context.measureText(line).width <= width;
    const lines = [words[0]];

    for (const word of words.slice(1)) {
      const line = `${lines.at(-1)} ${word}`;
      if (fits(line)) lines[lines.length - 1] = line;
      else lines.push(word);
    }

    if (size === 1 || (lines.length <= maxLines && lines.every(fits))) {
      return { lines, size };
    }
  }
}

function drawText(context, text, { x, y, width, ...options }) {
  context.save();
  context.translate(x, y);
  context.scale(SQUEEZE, 1);
  context.textAlign = "center";
  context.textBaseline = "middle";

  const { lines, size } = fitText(context, text, {
    ...options,
    width: width / SQUEEZE
  });
  lines.forEach((line, index) => {
    context.fillText(line, 0, (index - (lines.length - 1) / 2) * size * 1.1);
  });
  context.restore();
}

function getStubPath() {
  const waves = "q7 9 14 0t14 0".repeat(WIDTH / 28);
  return new Path2D(`M0 0V${STUB_HEIGHT}${waves}V0z`);
}

function drawRules(context, rules) {
  for (const [y, width] of rules) {
    context.fillRect(TEXT.x - width / 2, y, width, 1.5);
  }
}

function getTicketStyle() {
  const style = getComputedStyle(document.getElementById("homeTicket"));
  return [
    "--ticket-dark", "--ticket-paper", "--ticket-line", "--ticket-ink",
    "--slab", "--narrow"
  ].map((name) => style.getPropertyValue(name).trim());
}

// Everything except the guest's name and the QR code.
function drawTicket(context, eventName) {
  const [dark, paper, line, ink, slab, narrow] = getTicketStyle();
  const outline = document.querySelector("#ticketOutline path");

  context.save();
  context.translate(WIDTH, 0);
  context.rotate(Math.PI / 2);
  context.clip(new Path2D(outline.getAttribute("d")));
  context.rotate(-Math.PI / 2);
  context.translate(-WIDTH, 0);
  context.fillStyle = paper;
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = dark;
  context.fill(getStubPath());
  context.restore();

  context.strokeStyle = line;
  context.lineWidth = 1.5;
  context.stroke(new Path2D(
    "M36 14H244a22 22 0 0 0 22 22V564a22 22 0 0 0-22 22H36a22 22 0 0 0-22-22V36a22 22 0 0 0 22-22z"
  ));

  context.fillStyle = paper;
  drawText(context, "ADMIT ONE", {
    ...TEXT, y: 58, font: narrow, size: 52, maxLines: 1
  });

  context.fillStyle = ink;
  drawRules(context, [
    [118, 100], [128, 156], [138, TEXT.width],
    [244, TEXT.width],
    [306, TEXT.width], [316, 156], [326, 100]
  ]);
  drawText(context, eventName, {
    ...TEXT, y: 193, font: slab, size: 44, maxLines: 2
  });

  const { x, y, size, quietZone } = QR;
  context.fillStyle = "#ffffff";
  context.fillRect(
    x - quietZone, y - quietZone, size + 2 * quietZone, size + 2 * quietZone
  );
}

// The empty ticket on the Create tab; the name field lies on top of it.
export function renderNewTicket(eventName) {
  const canvas = document.getElementById("newTicketCanvas");
  canvas.width = WIDTH * SCALE;
  canvas.height = HEIGHT * SCALE;

  const context = canvas.getContext("2d");
  context.scale(SCALE, SCALE);
  drawTicket(context, eventName || "Event name");
}

export function createTicketBlob(qrCanvas, eventName, fullname) {
  const canvas = document.createElement("canvas");
  canvas.width = (WIDTH + 2 * MARGIN) * SCALE;
  canvas.height = (HEIGHT + 2 * MARGIN) * SCALE;

  const context = canvas.getContext("2d");
  // Transparent corners turn black in apps that convert images to JPEG.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.scale(SCALE, SCALE);
  context.translate(MARGIN, MARGIN);
  drawTicket(context, eventName);

  const [, , , ink, , narrow] = getTicketStyle();
  context.fillStyle = ink;
  drawText(context, fullname, {
    ...TEXT, y: 276, font: narrow, size: 25, maxLines: 2
  });
  context.drawImage(qrCanvas, QR.x, QR.y, QR.size, QR.size);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Invitation image could not be created."));
    }, "image/png");
  });
}
