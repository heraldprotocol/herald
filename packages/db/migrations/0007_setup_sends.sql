CREATE TABLE `setup_sends` (
	`agent_id` text NOT NULL,
	`chain_id` integer NOT NULL,
	`action` text NOT NULL,
	`transactions` text NOT NULL,
	`sent_at` integer NOT NULL,
	`error` text,
	PRIMARY KEY(`agent_id`, `chain_id`),
	FOREIGN KEY (`agent_id`) REFERENCES `agents`(`id`) ON UPDATE no action ON DELETE no action
);
