CREATE TABLE `productChanges` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`entity` text NOT NULL,
	`entityId` integer NOT NULL,
	`field` text NOT NULL,
	`oldValue` text,
	`newValue` text,
	`who` text,
	`at` integer
);
--> statement-breakpoint
CREATE TABLE `products` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ean` text NOT NULL,
	`namePl` text NOT NULL,
	`nameDe` text,
	`qtyPerSet` integer DEFAULT 1 NOT NULL,
	`unitWeightG` real,
	`vatRate` integer DEFAULT 7 NOT NULL,
	`channelFba` integer DEFAULT false NOT NULL,
	`channelFbm` integer DEFAULT true NOT NULL,
	`cartonQty` integer,
	`cartonsPerPallet` integer,
	`rawMaterialId` integer,
	`status` text DEFAULT 'active' NOT NULL,
	`notes` text,
	`source` text,
	`createdAt` integer,
	`updatedAt` integer
);
--> statement-breakpoint
CREATE TABLE `rawMaterials` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`stockKg` real,
	`stockUpdatedAt` integer,
	`stockUpdatedBy` text,
	`notes` text,
	`createdAt` integer,
	`updatedAt` integer
);
--> statement-breakpoint
CREATE TABLE `salesMonthly` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ean` text NOT NULL,
	`month` text NOT NULL,
	`fba` integer DEFAULT 0 NOT NULL,
	`fbm` integer DEFAULT 0 NOT NULL,
	`source` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `salesMonthly_ean_month` ON `salesMonthly` (`ean`,`month`);