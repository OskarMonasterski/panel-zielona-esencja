CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`userId` integer NOT NULL,
	`createdAt` integer NOT NULL,
	`expiresAt` integer NOT NULL,
	`lastSeenAt` integer NOT NULL,
	`userAgent` text,
	`ip` text
);
--> statement-breakpoint
ALTER TABLE `users` ADD `login` text;--> statement-breakpoint
ALTER TABLE `users` ADD `passwordHash` text;--> statement-breakpoint
ALTER TABLE `users` ADD `panelRole` text;--> statement-breakpoint
ALTER TABLE `users` ADD `active` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `mustChangePassword` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `failedLogins` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `lockedUntil` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `users_login` ON `users` (`login`);