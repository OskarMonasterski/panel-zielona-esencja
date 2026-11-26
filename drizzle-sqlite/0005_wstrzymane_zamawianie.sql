ALTER TABLE `products` ADD `orderBlocked` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `orderBlockReason` text;--> statement-breakpoint
UPDATE `rawMaterials` SET `stockKg` = NULL, `stockUpdatedAt` = NULL, `stockUpdatedBy` = NULL;