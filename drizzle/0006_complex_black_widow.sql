CREATE TABLE `fbaCatalogProducts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`fbaCatalogCategory` enum('single','bundle') NOT NULL,
	`namePl` varchar(255) NOT NULL,
	`nameDe` varchar(255),
	`eanSku` varchar(128) NOT NULL,
	`cartonQuantity` int,
	`fbaCatalogStatus` enum('active','archived') NOT NULL DEFAULT 'active',
	`sheetRow` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `fbaCatalogProducts_id` PRIMARY KEY(`id`)
);
