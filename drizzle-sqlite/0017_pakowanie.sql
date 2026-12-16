CREATE TABLE `packSessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shipmentId` integer NOT NULL,
	`itemId` integer NOT NULL,
	`productId` integer NOT NULL,
	`who` text NOT NULL,
	`startedAt` integer NOT NULL,
	`endedAt` integer,
	`packedAtStart` integer DEFAULT 0 NOT NULL,
	`cartons` integer,
	`seconds` integer
);
--> statement-breakpoint
ALTER TABLE `shipmentItems` ADD `labelsPrintedAt` integer;--> statement-breakpoint
ALTER TABLE `shipmentItems` ADD `labelsPrintedBy` text;