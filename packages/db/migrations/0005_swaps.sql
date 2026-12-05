ALTER TABLE `transfers` ADD `quoted_output` text;--> statement-breakpoint
ALTER TABLE `withdrawals` ADD `destination_symbol` text;--> statement-breakpoint
ALTER TABLE `withdrawals` ADD `destination_decimals` integer;