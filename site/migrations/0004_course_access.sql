CREATE TABLE `courseAccess` (
	`githubId` text PRIMARY KEY NOT NULL,
	`githubLogin` text NOT NULL,
	`createdAt` integer NOT NULL,
	`courses` text NOT NULL,
	CONSTRAINT "course_access_nonempty" CHECK(json_valid("courseAccess"."courses") AND json_type("courseAccess"."courses") = 'array' AND json_array_length("courseAccess"."courses") > 0)
);
