import { index, integer, primaryKey, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";

export const providers = sqliteTable("providers", {
  id: text("id").primaryKey(),
  signer: text("signer").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const apiKeys = sqliteTable(
  "api_keys",
  {
    id: text("id").primaryKey(),
    providerId: text("provider_id")
      .notNull()
      .references(() => providers.id),
    name: text("name").notNull().default("Default"),
    prefix: text("prefix"),
    hash: text("hash").notNull().unique(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
  },
  (table) => [index("api_keys_provider_id_created_at").on(table.providerId, table.createdAt)],
);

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

export const payments = sqliteTable(
  "payments",
  {
    id: text("id").primaryKey(),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id),
    chainId: integer("chain_id").notNull(),
    scheme: text("scheme").notNull(),
    buyer: text("buyer").notNull(),
    asset: text("asset").notNull(),
    amount: text("amount").notNull(),
    transactionHash: text("transaction_hash").notNull(),
    settledAt: integer("settled_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    unique("payments_chain_id_transaction_hash").on(table.chainId, table.transactionHash),
    index("payments_agent_id_settled_at").on(table.agentId, table.settledAt),
  ],
);

export const withdrawals = sqliteTable(
  "withdrawals",
  {
    id: text("id").primaryKey(),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id),
    status: text("status", {
      enum: ["awaiting_approval", "processing", "completed", "failed", "expired"],
    }).notNull(),
    operator: text("operator").notNull(),
    account: text("account").notNull(),
    nonce: text("nonce").notNull(),
    deadline: integer("deadline").notNull(),
    destinationChainId: integer("destination_chain_id").notNull(),
    destinationToken: text("destination_token").notNull(),
    destinationSymbol: text("destination_symbol"),
    destinationDecimals: integer("destination_decimals"),
    recipient: text("recipient").notNull(),
    signature: text("signature"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    approvedAt: integer("approved_at", { mode: "timestamp_ms" }),
    endedAt: integer("ended_at", { mode: "timestamp_ms" }),
    transfersDelivered: integer("transfers_delivered"),
  },
  (table) => [index("withdrawals_agent_id_created_at").on(table.agentId, table.createdAt)],
);

export const transfers = sqliteTable(
  "transfers",
  {
    withdrawalId: text("withdrawal_id")
      .notNull()
      .references(() => withdrawals.id),
    index: integer("index").notNull(),
    chainId: integer("chain_id").notNull(),
    kind: integer("kind").notNull(),
    token: text("token").notNull(),
    maxAmount: text("max_amount").notNull(),
    minPrice: text("min_price").notNull(),
    quotedOutput: text("quoted_output"),
    status: text("status", {
      enum: ["pending", "submitted", "bridging", "delivered", "refunded", "failed"],
    }).notNull(),
    attempts: integer("attempts").notNull(),
    transactionHash: text("transaction_hash"),
    submittedAt: integer("submitted_at", { mode: "timestamp_ms" }),
    amount: text("amount"),
    lastError: text("last_error"),
  },
  (table) => [primaryKey({ columns: [table.withdrawalId, table.index] })],
);

export type SetupSendTransaction = { hash: `0x${string}`; step?: 1 | 2 | 3 };

export const setupSends = sqliteTable(
  "setup_sends",
  {
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id),
    chainId: integer("chain_id").notNull(),
    action: text("action", { enum: ["deploy", "setup"] }).notNull(),
    transactions: text("transactions", { mode: "json" })
      .$type<Array<SetupSendTransaction>>()
      .notNull(),
    sentAt: integer("sent_at", { mode: "timestamp_ms" }).notNull(),
    error: text("error"),
  },
  (table) => [primaryKey({ columns: [table.agentId, table.chainId] })],
);
