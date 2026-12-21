CREATE TABLE `updates` (
	`name` text PRIMARY KEY NOT NULL,
	`content` text NOT NULL,
	`checked` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `watchers` (
	`device` text PRIMARY KEY NOT NULL,
	`config` text NOT NULL,
	`revision` integer NOT NULL,
	`updated` integer NOT NULL
);
