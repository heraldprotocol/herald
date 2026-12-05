DROP INDEX `api_keys_provider_id_unique`;--> statement-breakpoint
ALTER TABLE `api_keys` ADD `name` text DEFAULT 'Default' NOT NULL;--> statement-breakpoint
ALTER TABLE `api_keys` ADD `prefix` text;--> statement-breakpoint
ALTER TABLE `api_keys` ADD `last_used_at` integer;--> statement-breakpoint
ALTER TABLE `api_keys` ADD `revoked_at` integer;--> statement-breakpoint
CREATE INDEX `api_keys_provider_id_created_at` ON `api_keys` (`provider_id`,`created_at`);--> statement-breakpoint
INSERT INTO `limit_settings` (`name`, `value`) VALUES ('active_api_keys_per_provider', 10);
