CREATE TYPE "public"."affiliation" AS ENUM('military', 'first_responder', 'civilian');--> statement-breakpoint
ALTER TABLE "assessment_results" DROP CONSTRAINT "assessment_results_link_id_unique";--> statement-breakpoint
ALTER TABLE "assessment_results" ADD COLUMN "variant" text DEFAULT 'other' NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "affiliation" "affiliation";--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "onboarded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "assessment_results" ADD CONSTRAINT "assessment_results_link_variant_uq" UNIQUE("link_id","variant");--> statement-breakpoint
-- Everyone who already has an account skips onboarding; only accounts created from now on go through it.
UPDATE "profiles" SET "onboarded_at" = now() WHERE "onboarded_at" IS NULL;
