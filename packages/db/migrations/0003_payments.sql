CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_id` text NOT NULL,
	`chain_id` integer NOT NULL,
	`scheme` text NOT NULL,
	`buyer` text NOT NULL,
	`asset` text NOT NULL,
	`amount` text NOT NULL,
	`transaction_hash` text NOT NULL,
	`settled_at` integer NOT NULL,
	FOREIGN KEY (`agent_id`) REFERENCES `agents`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `payments_agent_id_settled_at` ON `payments` (`agent_id`,`settled_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `payments_chain_id_transaction_hash` ON `payments` (`chain_id`,`transaction_hash`);