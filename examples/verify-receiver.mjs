/** Reference receiver protocol. Use a durable UNIQUE event_id store in a real receiver. */
import { verifyEnvelope } from "../lib/secure-transport.mjs";
export async function receiveMockWebhook({
  secret,
  body,
  signature,
  store,
  nowSeconds,
}) {
  const verified = await verifyEnvelope(secret, body, signature, nowSeconds);
  if (!verified.ok) return { status: 401, error: verified.reason };
  const existing = await store.get(verified.event.id);
  if (existing)
    return existing === verified.payloadHash
      ? { status: 200, duplicate: true }
      : { status: 409, error: "Event ID payload conflict" };
  // insertUnique must atomically insert or compare the existing hash to handle racing deliveries.
  const inserted = await store.insertUnique(
    verified.event.id,
    verified.payloadHash,
  );
  if (inserted.hash !== verified.payloadHash)
    return { status: 409, error: "Event ID payload conflict" };
  return { status: 200, duplicate: !inserted.created, event: verified.event };
}
