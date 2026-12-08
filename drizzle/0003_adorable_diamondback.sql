CREATE TABLE `lifecycle_events` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`customer_id` text,
	`actor_id` text NOT NULL,
	`type` text NOT NULL,
	`event_json` text NOT NULL,
	`version` integer NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `lifecycle_states` (
	`org_id` text PRIMARY KEY NOT NULL,
	`state_json` text NOT NULL,
	`version` integer NOT NULL,
	`last_mutation` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `lifecycle_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`customer_id` text,
	`kind` text NOT NULL,
	`token_hash` text NOT NULL,
	`label` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`used_at` text,
	`revoked_at` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `lifecycle_tokens_token_hash_unique` ON `lifecycle_tokens` (`token_hash`);--> statement-breakpoint
CREATE TRIGGER lifecycle_events_no_update BEFORE UPDATE ON lifecycle_events BEGIN SELECT RAISE(ABORT, 'Lifecycle audit records are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER lifecycle_events_no_delete BEFORE DELETE ON lifecycle_events BEGIN SELECT RAISE(ABORT, 'Lifecycle audit records are immutable'); END;
--> statement-breakpoint
CREATE INDEX lifecycle_events_org ON lifecycle_events(org_id,version);
--> statement-breakpoint
CREATE INDEX lifecycle_tokens_org ON lifecycle_tokens(org_id);
