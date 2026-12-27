CREATE TABLE "consultation_session_draft_revisions" (
  "id" UUID NOT NULL,
  "session_id" UUID NOT NULL,
  "revision" INTEGER NOT NULL,
  "soap_draft" JSONB NOT NULL,
  "draft_report" JSONB NOT NULL,
  "edited_by_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "consultation_session_draft_revisions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "consultation_session_draft_revisions_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "consultation_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "consultation_session_draft_revisions_session_id_revision_key"
ON "consultation_session_draft_revisions"("session_id", "revision");
CREATE INDEX "consultation_session_draft_revisions_session_id_created_at_idx"
ON "consultation_session_draft_revisions"("session_id", "created_at" DESC);
