CREATE TABLE `fbaWorkspaceSettings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`workspaceKey` varchar(64) NOT NULL,
	`ownerUserId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `fbaWorkspaceSettings_id` PRIMARY KEY(`id`),
	CONSTRAINT `fbaWorkspaceSettings_workspaceKey_unique` UNIQUE(`workspaceKey`)
);
