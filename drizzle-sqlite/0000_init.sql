CREATE TABLE `fbaBundles` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`userId` integer NOT NULL,
	`bundleSku` text NOT NULL,
	`name` text,
	`components` text,
	`assemblyCost` text,
	`fbaBundleCurrency` text DEFAULT 'EUR',
	`cartonQuantity` integer,
	`relationshipMap` text,
	`availabilityStatus` text DEFAULT 'Do weryfikacji' NOT NULL,
	`sheetRow` integer,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `fbaCacheMeta` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`userId` integer NOT NULL,
	`lastSheetsSyncAt` integer,
	`lastWebhookAt` integer,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fbaCacheMeta_userId_unique` ON `fbaCacheMeta` (`userId`);--> statement-breakpoint
CREATE TABLE `fbaCatalogProducts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`userId` integer NOT NULL,
	`fbaCatalogCategory` text NOT NULL,
	`namePl` text NOT NULL,
	`nameDe` text,
	`eanSku` text NOT NULL,
	`cartonQuantity` integer,
	`fbaCatalogStatus` text DEFAULT 'active' NOT NULL,
	`sheetRow` integer,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `fbaOrders` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`userId` integer NOT NULL,
	`orderReference` text,
	`productSku` text NOT NULL,
	`productName` text,
	`productNameDe` text,
	`cartonQuantity` integer,
	`quantity` integer NOT NULL,
	`status` text DEFAULT 'Zgłoszone' NOT NULL,
	`warehouseNotes` text,
	`packagingWeight` text,
	`amazonTitleDe` text,
	`requestedAt` integer NOT NULL,
	`sheetRow` integer,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `fbaProducts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`userId` integer NOT NULL,
	`sku` text NOT NULL,
	`name` text,
	`ean` text,
	`weightKg` text,
	`lengthCm` text,
	`widthCm` text,
	`heightCm` text,
	`supplier` text,
	`purchasePrice` text,
	`fbaProductCurrency` text DEFAULT 'EUR',
	`cartonQuantity` integer,
	`availabilityStatus` text DEFAULT 'Dostępny' NOT NULL,
	`sheetRow` integer,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `fbaSheetsConfigs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`userId` integer NOT NULL,
	`spreadsheetId` text NOT NULL,
	`singlesTabName` text DEFAULT 'FBA_Katalog_Pojedyncze' NOT NULL,
	`bundlesTabName` text DEFAULT 'FBA_Katalog_Zestawy' NOT NULL,
	`autocompleteTabName` text DEFAULT 'Katalog_Pojedyńcze' NOT NULL,
	`credentialType` text NOT NULL,
	`credentialJson` text NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fbaSheetsConfigs_userId_unique` ON `fbaSheetsConfigs` (`userId`);--> statement-breakpoint
CREATE TABLE `fbaWorkspaceSettings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workspaceKey` text NOT NULL,
	`ownerUserId` integer NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fbaWorkspaceSettings_workspaceKey_unique` ON `fbaWorkspaceSettings` (`workspaceKey`);--> statement-breakpoint
CREATE TABLE `sheetsConfigs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`userId` integer NOT NULL,
	`spreadsheetId` text NOT NULL,
	`sheetName` text DEFAULT 'Automatycznie' NOT NULL,
	`credentialType` text NOT NULL,
	`credentialJson` text NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sheetsConfigs_userId_unique` ON `sheetsConfigs` (`userId`);--> statement-breakpoint
CREATE TABLE `teamMembers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`userId` integer NOT NULL,
	`name` text NOT NULL,
	`createdAt` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tickets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`userId` integer NOT NULL,
	`recordType` text DEFAULT 'reklamacja' NOT NULL,
	`ticketDate` text,
	`orderNumber` text,
	`claimNumber` text,
	`amount` text,
	`currency` text,
	`caseType` text,
	`reason` text,
	`channel` text,
	`rw` text,
	`status` text,
	`product` text,
	`notes` text,
	`author` text,
	`month` text,
	`syncStatus` text DEFAULT 'niezsynchronizowane' NOT NULL,
	`syncError` text,
	`sheetRow` integer,
	`sheetTab` text,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`openId` text NOT NULL,
	`name` text,
	`email` text,
	`loginMethod` text,
	`role` text DEFAULT 'user' NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	`lastSignedIn` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_openId_unique` ON `users` (`openId`);