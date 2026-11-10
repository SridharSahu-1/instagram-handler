import {
  pgTable,
  text,
  jsonb,
  timestamp,
  integer,
  bigint,
} from "drizzle-orm/pg-core";
export const accountsTable = pgTable("accounts", {
  id: text("id").primaryKey(),
  username: text("username").notNull(),
  mode: text("mode").notNull(),
  provider: text("provider").notNull().default("instagram"),
  scopes: jsonb("scopes").notNull().default([]),
  capabilities: jsonb("capabilities").notNull().default({}),
  tokenEncrypted: text("token_encrypted"),
  tokenIssuedAt: timestamp("token_issued_at", { withTimezone: true }),
  tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
  state: text("state").notNull().default("connected"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
export const settingsTable = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
export const auditLogsTable = pgTable("audit_logs", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  action: text("action").notNull(),
  detail: jsonb("detail").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
export const loginAttemptsTable = pgTable("login_attempts", {
  key: text("key").primaryKey(),
  attempts: integer("attempts").notNull().default(0),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
});
export const oauthStatesTable = pgTable("oauth_states", {
  stateHash: text("state_hash").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
