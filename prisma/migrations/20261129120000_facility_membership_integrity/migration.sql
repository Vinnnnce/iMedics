-- Facility membership integrity.
--
-- Root cause of "You are not an active staff member of any facility": registration created a facility
-- profile (lab_staff_profiles) but never the owner's facility_staff row, so every membership check
-- depended on a lazy backfill that only some code paths ran. Registration now writes the OWNER row in the
-- same transaction (src/app/api/users/register/route.ts); this migration repairs accounts created earlier.
--
-- Safe and additive:
--   * inserts only; no existing facility_staff row is changed, so a deliberately suspended, revoked or
--     terminated owner stays blocked;
--   * a facility whose owner already has any row for it (any status), or whose owner's e-mail is already on
--     that facility's roster under another account, is skipped and reported, never merged;
--   * idempotent: re-running inserts nothing.
-- Rollback: normally unnecessary. The inserted rows are the same rows the application would create lazily
-- for an owner without one. To undo anyway, delete OWNER rows whose created_at equals this migration's run time.

INSERT INTO "facility_staff" (
  "id", "facility_id", "user_id", "email", "full_name", "facilityRole", "status",
  "access_level", "invitation_state", "accepted_at", "created_at", "updated_at"
)
SELECT
  gen_random_uuid(), lsp."id", lsp."user_id",
  left(lower(btrim(u."email")), 120),
  left(coalesce(nullif(btrim(u."name"), ''), u."email", 'Facility owner'), 120),
  'OWNER', 'ACTIVE', 'FULL', 'ACCEPTED', now(), now(), now()
FROM "lab_staff_profiles" lsp
JOIN "users" u ON u."id" = lsp."user_id"
WHERE NOT EXISTS (
        SELECT 1 FROM "facility_staff" fs WHERE fs."facility_id" = lsp."id" AND fs."user_id" = lsp."user_id"
      )
  AND NOT EXISTS (
        SELECT 1 FROM "facility_staff" fs
        WHERE fs."facility_id" = lsp."id" AND fs."email" = left(lower(btrim(u."email")), 120)
      );

-- Report what could not be mapped without human review (visible in the migration log).
DO $$
DECLARE unmapped integer;
BEGIN
  SELECT count(*) INTO unmapped
  FROM "lab_staff_profiles" lsp
  JOIN "users" u ON u."id" = lsp."user_id"
  WHERE NOT EXISTS (
    SELECT 1 FROM "facility_staff" fs WHERE fs."facility_id" = lsp."id" AND fs."user_id" = lsp."user_id"
  );
  IF unmapped > 0 THEN
    RAISE NOTICE 'facility_membership_integrity: % facility owner(s) still have no membership row because their e-mail is already on the roster under another account. Review: SELECT lsp.id, u.email FROM lab_staff_profiles lsp JOIN users u ON u.id = lsp.user_id WHERE NOT EXISTS (SELECT 1 FROM facility_staff fs WHERE fs.facility_id = lsp.id AND fs.user_id = lsp.user_id);', unmapped;
  END IF;
END $$;
