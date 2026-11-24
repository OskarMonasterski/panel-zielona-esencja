ALTER TABLE `fbaBundles` ADD `cartonQuantity` int;--> statement-breakpoint
ALTER TABLE `fbaOrders` ADD `warehouseNotes` text;--> statement-breakpoint
ALTER TABLE `fbaOrders` ADD `packagingWeight` varchar(128);--> statement-breakpoint
ALTER TABLE `fbaOrders` ADD `amazonTitleDe` varchar(512);--> statement-breakpoint
ALTER TABLE `fbaProducts` ADD `cartonQuantity` int;