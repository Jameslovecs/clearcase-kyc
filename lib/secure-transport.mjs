/** Server or browser Web Crypto primitives. No keys are hard-coded. */
const enc = new TextEncoder();
export async function digest(value) {
  return [
    ...new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        typeof value === "string" ? enc.encode(value) : value,
      ),
    ),
  ]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}
const bytesToHex = (b) =>
  [...new Uint8Array(b)].map((n) => n.toString(16).padStart(2, "0")).join("");
const hexToBytes = (h) =>
  Uint8Array.from(h.match(/.{2}/g) || [], (p) => parseInt(p, 16));
export function randomSecret() {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
}
export async function hmac(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return bytesToHex(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
}
export async function verifyHmac(secret, message, signature) {
  if (!/^[a-f0-9]{64}$/i.test(signature || "")) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify(
    "HMAC",
    key,
    hexToBytes(signature),
    enc.encode(message),
  );
}
export async function signEnvelope(
  secret,
  payload,
  timestamp = Math.floor(Date.now() / 1000),
) {
  const body = JSON.stringify(payload);
  return {
    body,
    signature: `t=${timestamp},v1=${await hmac(secret, `${timestamp}.${body}`)}`,
  };
}
export async function verifyEnvelope(
  secret,
  body,
  header,
  nowSeconds = Math.floor(Date.now() / 1000),
) {
  if (typeof body !== "string" || body.length > 10000)
    return { ok: false, reason: "Payload too large" };
  const match = /^t=(\d{10}),v1=([a-f0-9]{64})$/.exec(header || "");
  if (!match || Math.abs(nowSeconds - Number(match[1])) > 300)
    return { ok: false, reason: "Invalid or expired signature" };
  if (!(await verifyHmac(secret, `${match[1]}.${body}`, match[2])))
    return { ok: false, reason: "Signature mismatch" };
  let event;
  try {
    event = JSON.parse(body);
  } catch {
    return { ok: false, reason: "Invalid JSON" };
  }
  if (
    event.mode !== "test" ||
    typeof event.id !== "string" ||
    event.id.length > 100
  )
    return { ok: false, reason: "Invalid test event" };
  return { ok: true, event, payloadHash: await digest(body) };
}
async function aesKey(master) {
  return crypto.subtle.importKey(
    "raw",
    hexToBytes(await digest(master)),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}
export async function seal(master, value) {
  if (!master || master.length < 32)
    throw new Error("Application secret is not configured.");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await aesKey(master),
    enc.encode(JSON.stringify(value)),
  );
  return `${bytesToHex(iv)}.${bytesToHex(data)}`;
}
export async function unseal(master, value) {
  const [iv, data] = value.split(".");
  return JSON.parse(
    new TextDecoder().decode(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: hexToBytes(iv) },
        await aesKey(master),
        hexToBytes(data),
      ),
    ),
  );
}
