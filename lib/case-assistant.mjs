/** Retrieval simulation. Only bounded, explicit rule/evidence references are used. */
export const KNOWLEDGE = [
  {
    id: "DEMO-ID-01",
    topic: "identity",
    title: "Identity evidence",
    text: "A completed identity check and its evidence receipt are required. Unavailable providers keep the case pending. This is a demonstration policy.",
    source:
      "https://www.mas.gov.sg/regulation/notices/psn01-aml-cft-notice---specified-payment-services",
  },
  {
    id: "DEMO-SCR-01",
    topic: "screening",
    title: "Screening exceptions",
    text: "An unresolved screening match blocks approval. Compare source evidence and record a reason. A confirmed fictional sanctions match leads to Prohibited. Real sanctions treatment requires legal review.",
    source:
      "https://www.cssf.lu/en/Document/faq-on-aml-ctf-and-it-requirements-for-specific-customer-onboarding-kyc-methods-for-the-identification-verification-through-video-chat/",
  },
  {
    id: "DEMO-EDD-01",
    topic: "edd",
    title: "Enhanced due diligence",
    text: "The example policy routes High risk to an analyst and a separate approver. Record synthetic funds evidence and the EDD rationale. An AI response cannot approve a case.",
    source:
      "https://www.mas.gov.sg/regulation/notices/psn01-aml-cft-notice---specified-payment-services",
  },
  {
    id: "DEMO-REF-01",
    topic: "refresh",
    title: "Periodic refresh",
    text: "The example workflow contacts the customer before the review date, restricts overdue test accounts and preserves earlier decisions. The demonstration cadence is not a legal deadline.",
    source: null,
  },
  {
    id: "DEMO-KYB-01",
    topic: "ownership",
    title: "Ownership and control",
    text: "Multiply stakes along each ownership path and sum paths to each person. Verify required owners, directors and control persons. Unexplained ownership and incomplete person checks block approval.",
    source: null,
  },
];
export function answerQuestion(question, customer = null) {
  const q = String(question || "")
    .trim()
    .toLowerCase();
  if (!q || q.length > 500)
    return {
      supported: false,
      answer: "Choose a question of up to 500 characters.",
      citations: [],
      mode: "deterministic simulation",
    };
  const topics = [
    [/identity|document|liveness|myinfo|singpass/, "identity"],
    [/sanction|screen|match|pep/, "screening"],
    [/edd|high.risk|enhanced/, "edd"],
    [/refresh|monitor|overdue|reminder/, "refresh"],
    [/owner|director|kyb|beneficial/, "ownership"],
  ];
  const found = KNOWLEDGE.filter((k) =>
    topics.some(([re, t]) => re.test(q) && k.topic === t),
  );
  if (!found.length)
    return {
      supported: false,
      answer:
        "I do not have a reviewed rule in this demonstration corpus for that question. Refer it to your compliance lead; I will not invent a recommendation.",
      citations: [],
      mode: "deterministic simulation",
    };
  return {
    supported: true,
    answer: found.map((k) => `${k.text} [${k.id}]`).join("\n\n"),
    citations: found.map((k) => ({
      id: k.id,
      title: k.title,
      source: k.source,
      provenance:
        "Illustrative product rule; primary link is background for legal review, not proof of this example.",
    })),
    caseContext: customer
      ? {
          policy: customer.policy.id,
          tier: customer.risk?.tier || "Not assessed",
          gaps: customer.gaps,
          openMatch: customer.hit === "open",
        }
      : null,
    mode: "deterministic simulation",
  };
}
export function caseMemo(c, at) {
  const ids = new Set((c.checks || []).map((x) => x.rule));
  return {
    createdAt: at,
    mode: "deterministic simulation",
    title: "Evidence-based case brief",
    text: `${c.name} is ${c.status}. Risk: ${c.risk?.tier || "unassessed"} (${c.risk?.score ?? "n/a"}/3), assessed under ${c.policy.id}. ${c.providerDown ? "Identity provider is unavailable. " : ""}${c.hit === "open" ? "An unresolved screening match blocks approval. " : ""}${c.gaps.length ? `Outstanding evidence: ${c.gaps.join(", ")}. ` : "No evidence gap is recorded. "}${c.risk?.tier === "High" ? "Enhanced due diligence and separate sign-off are required. " : ""}This is decision support for a fictional case; it does not approve or reject the customer.`,
    citations: [...ids]
      .map((id) => ({ type: "rule", id, version: c.policy.version }))
      .concat(
        c.evidence.map((e) => ({ type: "evidence", id: e.id, title: e.title })),
      ),
    policy: c.policy.id,
  };
}
