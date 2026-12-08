/** Dependency-free server-side test SDK. Keep API keys out of customer bundles. */
export function createClearcaseClient({
  apiKey,
  baseUrl = "https://clearcase-kyc-james.jamesbonds520.chatgpt.site",
  fetchImpl = fetch,
}) {
  const base = new URL(baseUrl);
  if (
    base.protocol !== "https:" &&
    !["localhost", "127.0.0.1"].includes(base.hostname)
  )
    throw new Error("HTTPS is required.");
  async function request(path, { method = "GET", body, idempotencyKey } = {}) {
    const response = await fetchImpl(new URL("/api/v1/" + path, base), {
      method,
      headers: {
        Authorization: "Bearer " + apiKey,
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json();
    if (!response.ok) {
      const error = new Error(data.error || "Clearcase request failed.");
      error.status = response.status;
      throw error;
    }
    return data;
  }
  return {
    createSession: (input, key) =>
      request("sessions", {
        method: "POST",
        body: { ...input, mode: "test" },
        idempotencyKey: key,
      }),
    getSession: (id) => request("sessions/" + encodeURIComponent(id)),
    getEvents: ({ after, limit = 50 } = {}) =>
      request(
        "events?" +
          new URLSearchParams({
            limit: String(limit),
            ...(after ? { after } : {}),
          }),
      ),
    sendSignal: ({ customerId, signal, sourceEventId }) =>
      request("events", {
        method: "POST",
        body: {
          mode: "test",
          customer_id: customerId,
          signal,
          source_event_id: sourceEventId,
        },
      }),
  };
}
