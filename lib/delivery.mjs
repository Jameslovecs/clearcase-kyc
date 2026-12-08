import { prepareOperations } from "./lifecycle-operations.mjs";
import { signEnvelope, verifyEnvelope } from "./secure-transport.mjs";
export const NEUTRAL_MESSAGES = {
  en: "Please return to your secure portal to review your demonstration details.",
  zh: "请返回安全门户，检查您的演示资料。",
  ms: "Sila kembali ke portal selamat anda untuk menyemak butiran demonstrasi anda.",
  ta: "உங்கள் விளக்கத் தகவல்களைச் சரிபார்க்க பாதுகாப்பான தளத்திற்குத் திரும்பவும்.",
  fr: "Veuillez revenir sur votre portail sécurisé pour vérifier vos informations de démonstration.",
  de: "Bitte prüfen Sie Ihre Demonstrationsdaten in Ihrem sicheren Portal.",
};
/** Real HMAC verification; receiver is an internal mock, never an arbitrary URL. */
export async function processDeliveries(
  previous,
  {
    key,
    at = previous.clock,
    actor = { id: "processor", role: "system", label: "Queue processor" },
    receive,
  } = {},
) {
  if (!key || key.length < 32)
    throw new Error(
      "Configure the application secret before processing deliveries.",
    );
  const s = prepareOperations(structuredClone(previous));
  let processed = 0;
  const audit = (type, item, detail) =>
    s.events.push({
      id: crypto.randomUUID(),
      type,
      customerId: item.customerId,
      actor: { ...actor },
      at,
      detail,
      mode: "test",
    });
  for (const [kind, items] of [
    ["webhook", s.webhooks],
    ["notification", s.notifications],
  ])
    for (const item of items) {
      if (processed >= 80) break;
      if (
        !["pending", "queued", "previewed", "retry_pending"].includes(
          item.status,
        ) ||
        item.delivered ||
        (item.retryAt && item.retryAt > at) ||
        (item.dueAt && item.dueAt > at)
      )
        continue;
      const c = s.customers.find((c) => c.id === item.customerId);
      if (kind === "notification" && c?.suppressed) {
        item.status = "suppressed";
        audit("notification_suppressed", item, { id: item.id });
        continue;
      }
      if (
        kind === "notification" &&
        (!c ||
          !["needs_information", "refresh_requested"].includes(c.workflow) ||
          !item.key.startsWith(`${c.id}:${c.cycle}:`))
      ) {
        item.status = "cancelled";
        audit("notification_cancelled", item, {
          id: item.id,
          reason: "Customer request completed or superseded",
        });
        continue;
      }
      processed++;
      item.attempts = (item.attempts || 0) + 1;
      item.lastAttemptAt = at;
      const fail =
        s.operations.deliveryFault === "always" ||
        (s.operations.deliveryFault === "once" && item.attempts === 1) ||
        (kind === "notification" && s.operations.deliveryFault === "bounce");
      if (fail) {
        item.status =
          kind === "notification" && s.operations.deliveryFault === "bounce"
            ? "bounced"
            : item.attempts >= 5
              ? "dead_letter"
              : "retry_pending";
        item.retryAt = new Date(
          Date.parse(at) + Math.min(60, Math.pow(2, item.attempts - 1)) * 60000,
        ).toISOString();
        item.lastError =
          item.status === "bounced"
            ? "Simulated invalid destination"
            : "Simulated receiver unavailable";
        audit("delivery_attempt_failed", item, {
          id: item.id,
          kind,
          status: item.status,
          attempt: item.attempts,
          retryAt: item.retryAt,
        });
        continue;
      }
      const payload = {
        id: item.id,
        mode: "test",
        type: kind === "webhook" ? item.type : "notification.preview",
        created_at: item.at,
        data:
          kind === "webhook"
            ? item.payload
            : {
                customer_id: item.customerId,
                channel: item.channel || "email",
                locale: item.locale || "en",
                message: NEUTRAL_MESSAGES[item.locale] || NEUTRAL_MESSAGES.en,
              },
      };
      // Signature timestamp is wall-clock even when the business clock is advanced.
      const envelope = await signEnvelope(key, payload),
        checked = await verifyEnvelope(key, envelope.body, envelope.signature);
      if (!checked.ok)
        throw new Error("Internal mock receiver rejected the signature.");
      const existing = s.mockInbox.find(
        (r) => r.eventId === item.id && r.kind === kind,
      );
      const receipt = {
        id: crypto.randomUUID(),
        eventId: item.id,
        kind,
        payloadHash: checked.payloadHash,
        signatureVerified: true,
        timestampVerified: true,
        replayProtected: true,
        receivedAt: at,
        mode: "internal mock receiver",
        payload,
      };
      const accepted = receive ? await receive(receipt) : existing || receipt;
      if (accepted.payloadHash !== receipt.payloadHash)
        throw new Error("Idempotency conflict at mock receiver.");
      if (!existing) s.mockInbox.push(accepted);
      item.status = "test_received";
      item.delivered = true;
      item.receiptId = accepted.id;
      item.retryAt = null;
      item.lastError = null;
      audit("delivery_received", item, {
        id: item.id,
        kind,
        receiptId: accepted.id,
        signatureVerified: true,
        duplicate: accepted.id !== receipt.id,
        externalDelivery: false,
      });
    }
  return { state: s, processed };
}
