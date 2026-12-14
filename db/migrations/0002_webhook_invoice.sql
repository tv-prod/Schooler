ALTER TABLE "webhook_events" ADD COLUMN "raw_payload" jsonb;--> statement-breakpoint
ALTER TABLE "webhook_events" ADD COLUMN "invoice_status" text;--> statement-breakpoint
ALTER TABLE "webhook_events" ADD COLUMN "invoice_doc_id" text;--> statement-breakpoint
ALTER TABLE "webhook_events" ADD COLUMN "invoice_doc_number" text;--> statement-breakpoint
ALTER TABLE "webhook_events" ADD COLUMN "invoice_url" text;--> statement-breakpoint
ALTER TABLE "webhook_events" ADD COLUMN "invoice_error" text;--> statement-breakpoint
ALTER TABLE "webhook_events" ADD COLUMN "invoice_attempts" integer DEFAULT 0 NOT NULL;