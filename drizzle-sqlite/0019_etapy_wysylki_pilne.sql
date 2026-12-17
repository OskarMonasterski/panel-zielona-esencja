ALTER TABLE `shipmentItems` ADD `urgent` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `shipments` ADD `receivedAt` integer;--> statement-breakpoint
ALTER TABLE `shipments` ADD `receivedBy` text;--> statement-breakpoint
ALTER TABLE `shipments` ADD `packedAt` integer;--> statement-breakpoint
ALTER TABLE `shipments` ADD `packedBy` text;