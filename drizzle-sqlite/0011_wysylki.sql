CREATE TABLE `shipmentEvents` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shipmentId` integer NOT NULL,
	`itemId` integer,
	`kind` text NOT NULL,
	`cartons` integer,
	`who` text,
	`role` text,
	`note` text,
	`at` integer
);
--> statement-breakpoint
CREATE TABLE `shipmentItems` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shipmentId` integer NOT NULL,
	`productId` integer NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`cartons` integer DEFAULT 0 NOT NULL,
	`qtyPerCarton` integer,
	`totalQty` integer DEFAULT 0 NOT NULL,
	`fbaFile` text,
	`fbaFileName` text,
	`fbaId` text,
	`destinationCode` text,
	`dhlFile` text,
	`dhlFileName` text,
	`mmDone` integer DEFAULT false NOT NULL,
	`mmBy` text,
	`mmAt` integer,
	`packedCartons` integer DEFAULT 0 NOT NULL,
	`packedBy` text,
	`packedAt` integer,
	`problemNote` text,
	`notes` text,
	`createdAt` integer
);
--> statement-breakpoint
CREATE TABLE `shipments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`departureDate` text NOT NULL,
	`notes` text,
	`createdBy` text,
	`shippedAt` integer,
	`shippedBy` text,
	`createdAt` integer,
	`updatedAt` integer
);
--> statement-breakpoint
ALTER TABLE `products` ADD `fbaSku` text;--> statement-breakpoint
ALTER TABLE `rawMaterials` ADD `subiektName` text;