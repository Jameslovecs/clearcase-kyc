/** Browser helper: accepts only a private hosted URL from YOUR server, never an API key. */
export function hostedHandoffUrl(
  hostedUrl,
  { origin = "https://clearcase-kyc-james.jamesbonds520.chatgpt.site" } = {},
) {
  const trusted = new URL(origin),
    url = new URL(hostedUrl);
  if (
    trusted.username ||
    trusted.password ||
    (trusted.protocol !== "https:" &&
      !(
        trusted.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(trusted.hostname)
      ))
  )
    throw new Error("Configure a trusted HTTPS Clearcase origin.");
  if (
    url.origin !== trusted.origin ||
    url.pathname !== "/onboarding" ||
    url.search ||
    url.username ||
    url.password ||
    !/^#session=cc_portal_[a-f0-9]{64}$/.test(url.hash)
  )
    throw new Error("Unexpected hosted session URL.");
  return url.href;
}
export function mountHostedHandoff(container, hostedUrl, options) {
  const link = container.ownerDocument.createElement("a");
  link.href = hostedHandoffUrl(hostedUrl, options);
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.referrerPolicy = "no-referrer";
  link.textContent = "Continue secure fictional verification";
  container.appendChild(link);
  return () => {
    link.removeAttribute("href");
    link.remove();
  };
}
