CREATE TABLE `expiryCheckItems` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`checkId` integer NOT NULL,
	`batchId` integer,
	`ean` text NOT NULL,
	`name` text,
	`expDate` text NOT NULL,
	`qtyBefore` integer,
	`result` text,
	`qtyAfter` integer,
	`newDate` text,
	`note` text,
	`who` text,
	`at` integer,
	`position` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `expiryChecks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`month` text NOT NULL,
	`title` text NOT NULL,
	`status` text DEFAULT 'w_toku' NOT NULL,
	`createdBy` text,
	`createdAt` integer,
	`finishedBy` text,
	`finishedAt` integer,
	`summary` text
);
