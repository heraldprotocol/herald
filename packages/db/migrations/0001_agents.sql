CREATE TABLE `agents` (
	`id` text PRIMARY KEY NOT NULL,
	`provider_id` text NOT NULL,
	`number` integer NOT NULL,
	`name` text NOT NULL,
	`receiving_address` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`provider_id`) REFERENCES `providers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agents_name_unique` ON `agents` (`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `agents_provider_id_number` ON `agents` (`provider_id`,`number`);