CREATE TABLE `job_decisions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`job_id` integer NOT NULL,
	`status` text,
	`note` text,
	`seen_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `job_decisions_job_id_idx` ON `job_decisions` (`job_id`);--> statement-breakpoint
CREATE INDEX `job_decisions_status_idx` ON `job_decisions` (`status`);