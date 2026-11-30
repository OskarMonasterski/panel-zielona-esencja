CREATE TABLE `shipmentEvents` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shipmentId` integer NOT NULL,
	`kind` text NOT NULL,
	`cartons` integer,
	`who` text,
	`role` text,
	`note` text,
	`at` integer
);
--> statement-breakpoint
CREATE TABLE `shipments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`fbaId` text,
	`productId` integer,
	`sku` text,
	`labelName` text,
	`destination` text,
	`destinationCode` text,
	`cartons` integer DEFAULT 0 NOT NULL,
	`qtyPerCarton` integer,
	`totalQty` integer DEFAULT 0 NOT NULL,
	`cartonWeightKg` real,
	`bestBefore` text,
	`departureDate` text NOT NULL,
	`status` text DEFAULT 'zaplanowana' NOT NULL,
	`packedCartons` integer DEFAULT 0 NOT NULL,
	`packedBy` text,
	`packedAt` integer,
	`shippedAt` integer,
	`problemNote` text,
	`notes` text,
	`fbaFile` text,
	`fbaFileName` text,
	`dhlFile` text,
	`dhlFileName` text,
	`dhlCount` integer,
	`dhlRefOk` integer,
	`createdBy` text,
	`createdAt` integer,
	`updatedAt` integer
);
--> statement-breakpoint
ALTER TABLE `products` ADD `fbaSku` text;--> statement-breakpoint
ALTER TABLE `rawMaterials` ADD `subiektName` text;