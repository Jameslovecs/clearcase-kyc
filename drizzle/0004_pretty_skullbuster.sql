CREATE TABLE `lifecycle_backups` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`object_key` text NOT NULL,
	`sha256` text NOT NULL,
	`summary_json` text NOT NULL,
	`created_at` text NOT NULL,
	`verified_at` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `lifecycle_health` (
	`id` text PRIMARY KEY NOT NULL,
	`updated_at` text NOT NULL,
	`detail_json` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `lifecycle_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`event_id` text NOT NULL,
	`kind` text NOT NULL,
	`payload_hash` text NOT NULL,
	`receipt_json` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `receipt_org_event_kind` ON `lifecycle_receipts` (`org_id`,`event_id`,`kind`);--> statement-breakpoint
CREATE TABLE `lifecycle_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`request_hash` text NOT NULL,
	`response_sealed` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `lifecycle_tokens` ADD `scope_json` text;