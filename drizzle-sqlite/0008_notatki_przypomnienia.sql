CREATE TABLE `bugReports` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`text` text NOT NULL,
	`page` text,
	`who` text,
	`role` text,
	`status` text DEFAULT 'nowe' NOT NULL,
	`createdAt` integer
);
--> statement-breakpoint
CREATE TABLE `orderNotes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`orderId` integer NOT NULL,
	`lineId` integer,
	`kind` text DEFAULT 'notatka' NOT NULL,
	`text` text NOT NULL,
	`who` text,
	`role` text,
	`editedAt` integer,
	`at` integer
);
--> statement-breakpoint
CREATE TABLE `productReminders` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`productId` integer NOT NULL,
	`dueDate` text NOT NULL,
	`note` text,
	`createdBy` text,
	`notifiedAt` integer,
	`doneAt` integer,
	`createdAt` integer
);
--> statement-breakpoint
CREATE TABLE `todos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`owner` text NOT NULL,
	`text` text NOT NULL,
	`dueDate` text,
	`doneAt` integer,
	`createdAt` integer
);
--> statement-breakpoint
ALTER TABLE `orderLines` ADD `problemReason` text;--> statement-breakpoint
ALTER TABLE `orderLines` ADD `problemQty` integer;--> statement-breakpoint
ALTER TABLE `orderLines` ADD `problemNote` text;--> statement-breakpoint
ALTER TABLE `orderLines` ADD `problemBy` text;--> statement-breakpoint
ALTER TABLE `orderLines` ADD `problemAt` integer;--> statement-breakpoint
ALTER TABLE `orders` ADD `archivedAt` integer;