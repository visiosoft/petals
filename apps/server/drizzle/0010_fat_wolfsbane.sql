CREATE TABLE "google_mail_connections" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"email" text NOT NULL,
	"refresh_token_enc" text NOT NULL,
	"connected_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
