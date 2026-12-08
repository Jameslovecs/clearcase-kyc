import {
  sqliteTable,
  text,
  integer,
  uniqueIndex,
  index,
} from "drizzle-orm/sqlite-core";
export const organizations = sqliteTable("organizations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
});
export const memberships = sqliteTable(
  "memberships",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id),
    userId: text("user_id").notNull(),
    email: text("email").notNull(),
    role: text("role").notNull(),
    active: integer("active").notNull().default(1),
    createdAt: text("created_at").notNull(),
  },
  (t) => [uniqueIndex("member_org_user").on(t.orgId, t.userId)],
);
export const cases = sqliteTable(
  "cases",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id),
    applicantId: text("applicant_id"),
    applicantEmail: text("applicant_email").notNull(),
    title: text("title").notNull(),
    status: text("status").notNull().default("draft"),
    profileJson: text("profile_json").notNull().default("{}"),
    checksJson: text("checks_json").notNull().default("{}"),
    risk: text("risk").notNull().default("unassessed"),
    reviewerId: text("reviewer_id"),
    approverId: text("approver_id"),
    requestNote: text("request_note"),
    reviewNote: text("review_note"),
    submittedAt: text("submitted_at"),
    reviewedBy: text("reviewed_by"),
    reviewedAt: text("reviewed_at"),
    dueAt: text("due_at"),
    version: integer("version").notNull().default(1),
    lastMutation: text("last_mutation").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    index("case_org").on(t.orgId),
    index("case_applicant").on(t.applicantId),
  ],
);
export const invitations = sqliteTable("invitations", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id),
  caseId: text("case_id").references(() => cases.id),
  email: text("email").notNull(),
  role: text("role").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: text("expires_at").notNull(),
  acceptanceNonce: text("acceptance_nonce"),
  acceptedBy: text("accepted_by"),
  acceptedAt: text("accepted_at"),
  revokedAt: text("revoked_at"),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
});
export const evidence = sqliteTable(
  "evidence",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id),
    objectKey: text("object_key").notNull().unique(),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    sha256: text("sha256").notNull(),
    uploadedBy: text("uploaded_by").notNull(),
    createdAt: text("created_at").notNull(),
    caseVersion: integer("case_version").notNull(),
  },
  (t) => [index("evidence_case").on(t.caseId)],
);
export const audit = sqliteTable(
  "audit",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id),
    caseId: text("case_id").references(() => cases.id),
    actorId: text("actor_id").notNull(),
    actorEmail: text("actor_email").notNull(),
    action: text("action").notNull(),
    detailJson: text("detail_json").notNull(),
    visibility: text("visibility").notNull().default("internal"),
    createdAt: text("created_at").notNull(),
    caseVersion: integer("case_version"),
  },
  (t) => [index("audit_case").on(t.caseId)],
);
export const decisions = sqliteTable("decisions", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id),
  caseId: text("case_id")
    .notNull()
    .references(() => cases.id),
  result: text("result").notNull(),
  reason: text("reason").notNull(),
  actorId: text("actor_id").notNull(),
  actorEmail: text("actor_email").notNull(),
  reviewerId: text("reviewer_id").notNull(),
  snapshotJson: text("snapshot_json").notNull(),
  createdAt: text("created_at").notNull(),
  caseVersion: integer("case_version").notNull(),
});
export const rateLimits = sqliteTable("rate_limits", {
  id: text("id").primaryKey(),
  hits: integer("hits").notNull(),
  windowStart: integer("window_start").notNull(),
});

// Fictional lifecycle rehearsal data is isolated from the manual case tables.
export const lifecycleStates = sqliteTable("lifecycle_states", {
  orgId: text("org_id")
    .primaryKey()
    .references(() => organizations.id),
  stateJson: text("state_json").notNull(),
  version: integer("version").notNull(),
  lastMutation: text("last_mutation").notNull(),
  updatedAt: text("updated_at").notNull(),
});
export const lifecycleEvents = sqliteTable("lifecycle_events", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id),
  customerId: text("customer_id"),
  actorId: text("actor_id").notNull(),
  type: text("type").notNull(),
  eventJson: text("event_json").notNull(),
  version: integer("version").notNull(),
  createdAt: text("created_at").notNull(),
});
export const lifecycleTokens = sqliteTable("lifecycle_tokens", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id),
  customerId: text("customer_id"),
  kind: text("kind").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  label: text("label").notNull(),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at").notNull(),
  usedAt: text("used_at"),
  revokedAt: text("revoked_at"),
  scopeJson: text("scope_json"),
});

export const lifecycleRequests = sqliteTable("lifecycle_requests", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id),
  requestHash: text("request_hash").notNull(),
  responseSealed: text("response_sealed").notNull(),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at").notNull(),
});
export const lifecycleReceipts = sqliteTable(
  "lifecycle_receipts",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id),
    eventId: text("event_id").notNull(),
    kind: text("kind").notNull(),
    payloadHash: text("payload_hash").notNull(),
    receiptJson: text("receipt_json").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [uniqueIndex("receipt_org_event_kind").on(t.orgId, t.eventId, t.kind)],
);
export const lifecycleBackups = sqliteTable("lifecycle_backups", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id),
  objectKey: text("object_key").notNull(),
  sha256: text("sha256").notNull(),
  summaryJson: text("summary_json").notNull(),
  createdAt: text("created_at").notNull(),
  verifiedAt: text("verified_at"),
});
export const lifecycleHealth = sqliteTable("lifecycle_health", {
  id: text("id").primaryKey(),
  updatedAt: text("updated_at").notNull(),
  detailJson: text("detail_json").notNull(),
});
