CREATE TABLE `batchEvents` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`batchId` integer NOT NULL,
	`productId` integer NOT NULL,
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
	`productId` integer NOT NULL,
	`expDate` text NOT NULL,
	`qty` integer DEFAULT 0 NOT NULL,
	`checkedAt` integer,
	`checkedBy` text,
	`createdBy` text,
	`createdAt` integer,
	`updatedAt` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `batches_product_exp` ON `batches` (`productId`,`expDate`);