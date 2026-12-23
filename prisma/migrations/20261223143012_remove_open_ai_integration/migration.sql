-- AlterEnum
BEGIN;
CREATE TYPE "EventIntegrationName_new" AS ENUM ('OPEN_PLANNER');
ALTER TABLE "event_integration_configurations" ALTER COLUMN "name" TYPE "EventIntegrationName_new" USING ("name"::text::"EventIntegrationName_new");
ALTER TYPE "EventIntegrationName" RENAME TO "EventIntegrationName_old";
ALTER TYPE "EventIntegrationName_new" RENAME TO "EventIntegrationName";
DROP TYPE "public"."EventIntegrationName_old";
COMMIT;

