CREATE TABLE `fbaBundles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`bundleSku` varchar(128) NOT NULL,
	`name` varchar(255),
	`components` text,
	`assemblyCost` decimal(12,2),
	`fbaBundleCurrency` enum('EUR','PLN') DEFAULT 'EUR',
	`relationshipMap` text,
	`availabilityStatus` varchar(64) NOT NULL DEFAULT 'Do weryfikacji',
	`sheetRow` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `fbaBundles_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `fbaCacheMeta` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`lastSheetsSyncAt` timestamp,
	`lastWebhookAt` timestamp,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `fbaCacheMeta_id` PRIMARY KEY(`id`),
	CONSTRAINT `fbaCacheMeta_userId_unique` UNIQUE(`userId`)
);
--> statement-breakpoint
CREATE TABLE `fbaOrders` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`orderReference` varchar(128),
	`productSku` varchar(128) NOT NULL,
	`productName` varchar(255),
	`quantity` int NOT NULL,
	`status` varchar(64) NOT NULL DEFAULT 'Zgłoszone',
	`requestedAt` timestamp NOT NULL DEFAULT (now()),
	`sheetRow` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `fbaOrders_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `fbaProducts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`sku` varchar(128) NOT NULL,
	`name` varchar(255),
	`ean` varchar(64),
	`weightKg` decimal(10,3),
	`lengthCm` decimal(10,2),
	`widthCm` decimal(10,2),
	`heightCm` decimal(10,2),
	`supplier` varchar(255),
	`purchasePrice` decimal(12,2),
	`fbaProductCurrency` enum('EUR','PLN') DEFAULT 'EUR',
	`availabilityStatus` varchar(64) NOT NULL DEFAULT 'Dostępny',
	`sheetRow` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `fbaProducts_id` PRIMARY KEY(`id`)
);
