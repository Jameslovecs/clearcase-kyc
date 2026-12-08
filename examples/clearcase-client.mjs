/** Dependency-free SERVER SDK. Never put API keys in customer bundles. */
export class ClearcaseError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "ClearcaseError";
    Object.assign(this, details);
  }
}
const pause = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason || new Error("Aborted"));
    const cancel = () => {
      clearTimeout(timer);
      reject(signal.reason || new Error("Aborted"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", cancel);
      resolve();
    }, ms);
    signal?.addEventListener("abort", cancel, { once: true });
  });
export function createClearcaseClient({
  apiKey,
  baseUrl = "https://clearcase-kyc-james.jamesbonds520.chatgpt.site",
  fetchImpl = fetch,
  maxRetries = 2,
  timeoutMs = 10000,
  sleep = pause,
}) {
  const base = new URL(baseUrl);
  if (
    (base.protocol !== "https:" &&
      !(
        base.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)
      )) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash
  )
    throw new Error(
      "Use an HTTPS base origin (HTTP only for loopback development).",
    );
  if (
    typeof apiKey !== "string" ||
    !apiKey.startsWith("cc_test_") ||
    /[\r\n]/.test(apiKey)
  )
    throw new Error("A server-side test API key is required.");
  if (
    !Number.isInteger(maxRetries) ||
    maxRetries < 0 ||
    maxRetries > 5 ||
    !Number.isFinite(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 60000
  )
    throw new Error("Use 0–5 retries and a timeout of 1–60000 ms.");
  async function request(
    path,
    {
      method = "GET",
      body,
      idempotencyKey,
      signal,
      safe = method === "GET",
    } = {},
  ) {
    if (signal?.aborted) throw signal.reason || new Error("Aborted");
    for (let attempt = 0; ; attempt++) {
      const controller = new AbortController(),
        cancel = () => controller.abort(signal.reason);
      signal?.addEventListener("abort", cancel, { once: true });
      const timer = setTimeout(
        () => controller.abort(new Error("Request timed out")),
        timeoutMs,
      );
      let retryAfter = 0,
        failure;
      try {
        const response = await fetchImpl(new URL("/api/v1/" + path, base), {
          method,
          redirect: "error",
          credentials: "omit",
          cache: "no-store",
          signal: controller.signal,
          headers: {
            Authorization: "Bearer " + apiKey,
            Accept: "application/json",
            ...(body ? { "Content-Type": "application/json" } : {}),
            ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        const retryHeader = response.headers.get("retry-after");
        if (retryHeader)
          retryAfter = /^\d+$/.test(retryHeader)
            ? Number(retryHeader) * 1000
            : Math.max(0, Date.parse(retryHeader) - Date.now()) || 0;
        let data;
        try {
          data = await response.json();
        } catch {
          if (controller.signal.aborted) throw new Error("Request timed out");
          data = { error: "Clearcase returned an invalid JSON response." };
        }
        if (response.ok && !data.error) return data;
        const message =
          typeof data.error === "string"
            ? data.error
            : "Clearcase request failed.";
        failure = new ClearcaseError(message, {
          status: response.status,
          retryable:
            [408, 429, 502, 503, 504].includes(response.status) ||
            (response.status === 409 &&
              message.startsWith("This workspace changed.")),
          attempts: attempt + 1,
          idempotencyKey,
        });
      } catch (e) {
        failure = new ClearcaseError(
          controller.signal.aborted
            ? "Clearcase request timed out."
            : "Clearcase could not be reached.",
          { status: 0, retryable: true, attempts: attempt + 1, idempotencyKey },
        );
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
      }
      if (signal?.aborted) throw signal.reason || new Error("Aborted");
      if (!safe || !failure.retryable || attempt >= maxRetries) throw failure;
      await sleep(
        Math.min(60000, Math.max(retryAfter, 250 * 2 ** attempt)),
        signal,
      );
    }
  }
  const getEvents = ({ after, limit = 50, signal } = {}) =>
    request(
      "events?" +
        new URLSearchParams({
          limit: String(limit),
          ...(after ? { after } : {}),
        }),
      { signal },
    );
  const client = {
    createSession: (input, key = crypto.randomUUID(), { signal } = {}) => {
      if (!/^[a-zA-Z0-9_.:-]{8,100}$/.test(key))
        throw new Error(
          "Use an idempotency key of 8–100 letters, digits, _, ., :, or -.",
        );
      return request("sessions", {
        method: "POST",
        body: { ...input, mode: "test" },
        idempotencyKey: key,
        safe: true,
        signal,
      });
    },
    getSession: (id, { signal } = {}) =>
      request("sessions/" + encodeURIComponent(id), { signal }),
    getEvents,
    sendSignal: (
      { customerId, signal: eventSignal, sourceEventId },
      { signal } = {},
    ) => {
      if (
        typeof sourceEventId !== "string" ||
        sourceEventId.length < 8 ||
        sourceEventId.length > 100
      )
        throw new Error(
          "A stable source event ID of 8–100 characters is required.",
        );
      return request("events", {
        method: "POST",
        body: {
          mode: "test",
          customer_id: customerId,
          signal: eventSignal,
          source_event_id: sourceEventId,
        },
        safe: true,
        signal,
      });
    },
    async *events({ after, limit = 50, signal, maxPages = 100 } = {}) {
      if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 1000)
        throw new Error("Use 1–1000 pages.");
      const seen = new Set();
      for (let n = 0; n < maxPages; n++) {
        const page = await getEvents({ after, limit, signal });
        for (const event of page.events || []) yield event;
        if (!page.next_cursor) return;
        if (seen.has(page.next_cursor) || page.next_cursor === after)
          throw new ClearcaseError(
            "Repeated event cursor; pagination stopped.",
            { status: 0, retryable: false },
          );
        seen.add(page.next_cursor);
        after = page.next_cursor;
      }
      throw new ClearcaseError(
        "Event pagination reached maxPages. Resume with getEvents and its cursor.",
        { status: 0, retryable: false },
      );
    },
    async waitForDecision(
      id,
      { signal, attempts = 12, intervalMs = 5000 } = {},
    ) {
      if (
        !Number.isInteger(attempts) ||
        attempts < 1 ||
        attempts > 120 ||
        !Number.isFinite(intervalMs) ||
        intervalMs < 100 ||
        intervalMs > 60000
      )
        throw new Error("Use 1–120 polls and a 100–60000 ms interval.");
      for (let n = 0; n < attempts; n++) {
        const session = await client.getSession(id, { signal });
        if (["Active", "Closed"].includes(session.status)) return session;
        if (n < attempts - 1) await sleep(intervalMs, signal);
      }
      throw new ClearcaseError(
        "The case is still pending. Resume polling later.",
        { status: 0, retryable: true },
      );
    },
  };
  return client;
}
