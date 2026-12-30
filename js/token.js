function toBase64Url(bytes) {
  return CryptoJS.enc.Base64.stringify(bytes)
    .replace(/=+$/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function encodeJson(value) {
  return toBase64Url(CryptoJS.enc.Utf8.parse(JSON.stringify(value)));
}

function decodeJson(value) {
  const normalized = value
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);

  return JSON.parse(
    CryptoJS.enc.Base64.parse(padded).toString(CryptoJS.enc.Utf8)
  );
}

function sign(message, key) {
  return toBase64Url(CryptoJS.HmacSHA256(message, key));
}

export function createInvitationToken(eventName, fullname, key) {
  const header = encodeJson({ alg: "HS256", typ: "INV" });
  // The ID tells apart guests who share a name.
  const id = crypto.randomUUID().slice(0, 8);
  const payload = encodeJson({ e: eventName, f: fullname, i: id });
  const signingInput = `${header}.${payload}`;

  return `${signingInput}.${sign(signingInput, key)}`;
}

// Returns the invitation payload, or null when the token is not valid.
// Invitations created before IDs existed have no "i".
export function verifyInvitation(token, key) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [headerPart, payloadPart, signature] = parts;
  if (signature !== sign(`${headerPart}.${payloadPart}`, key)) return null;

  try {
    const header = decodeJson(headerPart);
    const { e, f, i } = decodeJson(payloadPart);
    const isValid = header.alg === "HS256" &&
      typeof e === "string" &&
      typeof f === "string";

    return isValid ? { e, f, i } : null;
  } catch {
    return null;
  }
}
