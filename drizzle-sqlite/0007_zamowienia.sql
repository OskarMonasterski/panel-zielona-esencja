CREATE TABLE `orderEvents` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`orderId` integer NOT NULL,
	`lineId` integer,
	`kind` text NOT NULL,
	`qty` integer,
	`who` text,
	`role` text,
	`note` text,
	`at` integer
);
--> statement-breakpoint
CREATE TABLE `orderLines` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`orderId` integer NOT NULL,
	`productId` integer NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`qtyFba` integer DEFAULT 0 NOT NULL,
	`qtyFbm` integer DEFAULT 0 NOT NULL,
	`priority` integer DEFAULT false NOT NULL,
	`stage` text DEFAULT 'do_produkcji' NOT NULL,
	`plannedDate` text,
	`producedQty` integer DEFAULT 0 NOT NULL,
	`producedBy` text,
	`receivedBy` text,
	`packedBy` text,
	`shippedBy` text,
	`mmDone` integer DEFAULT false NOT NULL,
	`mmBy` text,
	`mmAt` integer,
	`notes` text,
	`createdAt` integer,
	`updatedAt` integer
);
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`status` text DEFAULT 'szkic' NOT NULL,
	`notes` text,
	`waybills` text DEFAULT '[]' NOT NULL,
	`createdBy` text,
	`sentAt` integer,
	`sentBy` text,
	`createdAt` integer,
	`updatedAt` integer
);
