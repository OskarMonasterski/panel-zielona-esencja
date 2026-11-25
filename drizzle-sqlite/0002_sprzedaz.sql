CREATE TABLE `appSettings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updatedAt` integer
);
--> statement-breakpoint
CREATE TABLE `salesHistory` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`day` text NOT NULL,
	`ean` text NOT NULL,
	`namePl` text NOT NULL,
	`catFba` text,
	`catFbm` text,
	`salesFba30` integer DEFAULT 0 NOT NULL,
	`salesFbm30` integer DEFAULT 0 NOT NULL,
	`salesTotal30` integer DEFAULT 0 NOT NULL,
	`availFba` integer DEFAULT 0 NOT NULL,
	`inboundFba` integer DEFAULT 0 NOT NULL,
	`reservedFba` integer DEFAULT 0 NOT NULL,
	`stockFbm` integer DEFAULT 0 NOT NULL,
	`stockTotal` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `salesHistory_day_ean` ON `salesHistory` (`day`,`ean`);