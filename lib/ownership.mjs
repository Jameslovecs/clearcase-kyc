/** Fictional KYB graph. Edges point from an entity to its direct owners. */
export function exampleOwnership() {
  return {
    root: "merchant",
    parties: [
      { id: "merchant", name: "Harbor Goods Demo Ltd", kind: "company" },
      { id: "holding", name: "Demo Holdings Ltd", kind: "company" },
      {
        id: "taylor",
        name: "Taylor Demo",
        kind: "person",
        director: true,
        control: false,
        status: "pending",
      },
      {
        id: "riley",
        name: "Riley Demo",
        kind: "person",
        director: false,
        control: false,
        status: "pending",
      },
      {
        id: "casey",
        name: "Casey Demo",
        kind: "person",
        director: false,
        control: true,
        status: "pending",
      },
    ],
    edges: [
      { id: "edge-holding", entity: "merchant", owner: "holding", percent: 60 },
      { id: "edge-riley", entity: "merchant", owner: "riley", percent: 40 },
      { id: "edge-taylor", entity: "holding", owner: "taylor", percent: 60 },
      { id: "edge-casey", entity: "holding", owner: "casey", percent: 40 },
    ],
  };
}
export function analyzeOwnership(graph, threshold = 25) {
  if (!graph) return { owners: [], gaps: [], valid: true };
  const parties = new Map(graph.parties.map((p) => [p.id, p]));
  if (
    parties.size !== graph.parties.length ||
    !parties.has(graph.root) ||
    graph.parties.length > 30 ||
    graph.edges.length > 60
  )
    throw new Error("Invalid ownership graph.");
  const totals = new Map(),
    paths = new Map(),
    gaps = [];
  for (const edge of graph.edges) {
    if (
      !parties.has(edge.owner) ||
      parties.get(edge.entity)?.kind !== "company" ||
      !Number.isFinite(edge.percent) ||
      edge.percent <= 0 ||
      edge.percent > 100
    )
      throw new Error(
        "Ownership edges require valid parties and percentages from 0 to 100.",
      );
  }
  for (const party of graph.parties.filter((p) => p.kind === "company")) {
    const sum = graph.edges
      .filter((e) => e.entity === party.id)
      .reduce((n, e) => n + e.percent, 0);
    if (sum > 100.00001)
      throw new Error(`Ownership exceeds 100% for ${party.name}.`);
    if (sum < 99.99999)
      gaps.push(
        `Unexplained ownership: ${party.name} (${(100 - sum).toFixed(2)}%).`,
      );
  }
  function visit(id, stake, path, chain) {
    if (path.includes(id))
      throw new Error(
        "Circular ownership requires specialist review; cycles are not accepted in this model.",
      );
    const party = parties.get(id);
    if (party.kind === "person") {
      totals.set(id, (totals.get(id) || 0) + stake);
      paths.set(id, [
        ...(paths.get(id) || []),
        {
          calculation: chain.join(" × ") + ` = ${stake.toFixed(2)}%`,
          share: stake,
        },
      ]);
      return;
    }
    for (const edge of graph.edges.filter((e) => e.entity === id))
      visit(
        edge.owner,
        (stake * edge.percent) / 100,
        [...path, id],
        [...chain, `${edge.percent}%`],
      );
  }
  visit(graph.root, 100, [], []);
  // Validate cycles in disconnected components as well.
  for (const p of graph.parties.filter(
    (p) => p.kind === "company" && p.id !== graph.root,
  )) {
    const seen = new Set();
    const walk = (id, path = []) => {
      if (path.includes(id))
        throw new Error("Circular ownership is not supported.");
      if (seen.has(id)) return;
      seen.add(id);
      for (const e of graph.edges.filter((e) => e.entity === id))
        walk(e.owner, [...path, id]);
    };
    walk(p.id);
  }
  const owners = graph.parties
    .filter((p) => p.kind === "person")
    .map((p) => ({
      ...p,
      share: Math.round((totals.get(p.id) || 0) * 100) / 100,
      paths: paths.get(p.id) || [],
      required:
        (totals.get(p.id) || 0) >= threshold || !!p.director || !!p.control,
      reasons: [
        ...(totals.get(p.id) >= threshold ? [`Ownership ≥ ${threshold}%`] : []),
        ...(p.director ? ["Director"] : []),
        ...(p.control ? ["Control by other means"] : []),
      ],
    }));
  return {
    owners,
    gaps,
    valid: !gaps.length,
    pending: owners.filter((p) => p.required && p.status !== "verified"),
  };
}
export function ownerPortal(customer, ownerId, brand) {
  const person = analyzeOwnership(customer.ownershipGraph).owners.find(
    (p) => p.id === ownerId && p.required,
  );
  if (!person) throw new Error("Required owner not found.");
  return {
    id: customer.id,
    ownerId: person.id,
    requestVersion: `${customer.cycle}:${person.revision || 0}`,
    name: person.name,
    kind: "person",
    region: customer.region,
    identityMethod:
      customer.identityMethod === "video"
        ? "document_liveness"
        : customer.identityMethod,
    brand,
    mode: "test",
    consent: person.status === "verified",
    profile: {
      residence: customer.profile.residence,
      purpose: "Beneficial owner identity verification",
      volume: "Not applicable",
      birthDate: "1991-04-12",
      occupation: "Fictional business owner",
    },
    evidence: customer.evidence.filter(
      (e) =>
        e.ownerId === person.id &&
        e.ownerVisible !== false &&
        e.kind === "owner",
    ),
    customerStatus:
      person.status === "verified"
        ? "Approved"
        : person.status === "pending"
          ? "Ready to begin"
          : "Under review",
    step:
      person.status === "pending"
        ? "onboarding"
        : person.status === "needs_information"
          ? "information"
          : "result",
    request:
      person.status === "needs_information"
        ? "Please confirm the supplemental fictional specimen."
        : null,
    completed: !["pending", "needs_information"].includes(person.status),
  };
}
