CREATE TABLE `errorLog` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source` text NOT NULL,
	`message` text NOT NULL,
	`detail` text,
	`page` text,
	`who` text,
	`role` text,
	`dedupeKey` text NOT NULL,
	`count` integer DEFAULT 1 NOT NULL,
	`firstAt` integer,
	`lastAt` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `errorLog_dedupe` ON `errorLog` (`dedupeKey`);