CREATE TABLE `msgMessages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`threadId` integer NOT NULL,
	`direction` text NOT NULL,
	`body` text NOT NULL,
	`author` text,
	`externalId` text,
	`sendStatus` text,
	`sendError` text,
	`sentBy` text,
	`sentAt` integer,
	`at` integer
);
--> statement-breakpoint
CREATE TABLE `msgTemplates` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`lang` text DEFAULT 'de' NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`createdAt` integer
);
--> statement-breakpoint
CREATE TABLE `msgThreads` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`channel` text NOT NULL,
	`marketplace` text,
	`externalId` text,
	`buyerName` text,
	`buyerId` text,
	`orderNumber` text,
	`subject` text,
	`product` text,
	`status` text DEFAULT 'nowa' NOT NULL,
	`assignedTo` text,
	`unread` integer DEFAULT true NOT NULL,
	`lastMessageAt` integer,
	`createdBy` text,
	`createdAt` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `msgThreads_ext` ON `msgThreads` (`channel`,`externalId`);