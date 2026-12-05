CREATE TABLE `transfers` (
	`withdrawal_id` text NOT NULL,
	`index` integer NOT NULL,
	`chain_id` integer NOT NULL,
	`kind` integer NOT NULL,
	`token` text NOT NULL,
	`max_amount` text NOT NULL,
	`min_price` text NOT NULL,
	`status` text NOT NULL,
	`attempts` integer NOT NULL,
	`transaction_hash` text,
	`submitted_at` integer,
	`amount` text,
	`last_error` text,
	PRIMARY KEY(`withdrawal_id`, `index`),
	FOREIGN KEY (`withdrawal_id`) REFERENCES `withdrawals`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `withdrawals` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_id` text NOT NULL,
	`status` text NOT NULL,
	`operator` text NOT NULL,
	`account` text NOT NULL,
	`nonce` text NOT NULL,
	`deadline` integer NOT NULL,
	`destination_chain_id` integer NOT NULL,
	`destination_token` text NOT NULL,
	`recipient` text NOT NULL,
	`signature` text,
	`created_at` integer NOT NULL,
	`approved_at` integer,
	`ended_at` integer,
	FOREIGN KEY (`agent_id`) REFERENCES `agents`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `withdrawals_agent_id_created_at` ON `withdrawals` (`agent_id`,`created_at`);--> statement-breakpoint
INSERT INTO `limit_settings` (`name`, `value`) VALUES ('withdrawals_per_agent_per_day', 10), ('transfer_minimum_cents', 100);
