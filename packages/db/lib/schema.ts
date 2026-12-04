import { index, integer, primaryKey, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";

export const providers = sqliteTable("providers", {
  id: text("id").primaryKey(),
  signer: text("signer").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const apiKeys = sqliteTable("api_keys", {
  id: text("id").primaryKey(),
  providerId: text("provider_id")
    .notNull()
    .unique()
    .references(() => providers.id),
  hash: text("hash").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const signInNonces = sqliteTable(
  "sign_in_nonces",
  {
    nonce: text("nonce").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("sign_in_nonces_expires_at").on(table.expiresAt)],
);

export const sessions = sqliteTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    providerId: text("provider_id")
      .notNull()
      .references(() => providers.id),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("sessions_provider_id").on(table.providerId)],
);

export const agents = sqliteTable(
  "agents",
  {
    id: text("id").primaryKey(),
    providerId: text("provider_id")
      .notNull()
      .references(() => providers.id),
    number: integer("number").notNull(),
    name: text("name").notNull().unique(),
    receivingAddress: text("receiving_address").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [unique("agents_provider_id_number").on(table.providerId, table.number)],
);

export const limitSettings = sqliteTable("limit_settings", {
  name: text("name").primaryKey(),
  value: integer("value").notNull(),
});

export const dailyCounters = sqliteTable(
  "daily_counters",
  {
    counter: text("counter").notNull(),
    key: text("key").notNull(),
    day: text("day").notNull(),
    count: integer("count").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.counter, table.key, table.day] }),
    index("daily_counters_day").on(table.day),
  ],
);
