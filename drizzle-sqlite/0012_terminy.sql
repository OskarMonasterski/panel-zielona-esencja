CREATE TABLE `batchEvents` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`batchId` integer NOT NULL,
	`ean` text NOT NULL,
	`expDate` text NOT NULL,
	`kind` text NOT NULL,
	`qtyBefore` integer,
	`qtyAfter` integer,
	`who` text,
	`role` text,
	`at` integer
);
--> statement-breakpoint
CREATE TABLE `batches` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ean` text NOT NULL,
	`name` text,
	`expDate` text NOT NULL,
	`qty` integer,
	`note` text,
	`source` text DEFAULT 'panel' NOT NULL,
	`checkedAt` integer,
	`checkedBy` text,
	`createdBy` text,
	`createdAt` integer,
	`updatedAt` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `batches_ean_exp` ON `batches` (`ean`,`expDate`);