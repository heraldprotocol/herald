CREATE TABLE `daily_counters` (
	`counter` text NOT NULL,
	`key` text NOT NULL,
	`day` text NOT NULL,
	`count` integer NOT NULL,
	PRIMARY KEY(`counter`, `key`, `day`)
);
--> statement-breakpoint
CREATE INDEX `daily_counters_day` ON `daily_counters` (`day`);--> statement-breakpoint
CREATE TABLE `limit_settings` (
	`name` text PRIMARY KEY NOT NULL,
	`value` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `limit_settings` (`name`, `value`) VALUES ('agents_per_provider', 3), ('agent_creations_per_ip_per_day', 10);
