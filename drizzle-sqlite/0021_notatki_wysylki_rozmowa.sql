CREATE TABLE `shipmentNotes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shipmentId` integer NOT NULL,
	`itemId` integer,
	`text` text NOT NULL,
	`who` text,
	`role` text,
	`editedAt` integer,
	`at` integer
);
--> statement-breakpoint
INSERT INTO `shipmentNotes` (`shipmentId`, `itemId`, `text`, `who`, `at`) SELECT `shipmentId`, `id`, `notes`, `notesBy`, COALESCE(`notesAt`, `createdAt`) FROM `shipmentItems` WHERE `notes` IS NOT NULL AND TRIM(`notes`) <> '';
