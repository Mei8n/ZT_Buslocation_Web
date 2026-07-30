-- CreateEnum
CREATE TYPE "ServiceDayType" AS ENUM ('WEEKDAY', 'SATURDAY', 'HOLIDAY', 'NO_SERVICE');

-- CreateTable
CREATE TABLE "service_calendars" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE NOT NULL,
    "monday_type" "ServiceDayType" NOT NULL DEFAULT 'WEEKDAY',
    "tuesday_type" "ServiceDayType" NOT NULL DEFAULT 'WEEKDAY',
    "wednesday_type" "ServiceDayType" NOT NULL DEFAULT 'WEEKDAY',
    "thursday_type" "ServiceDayType" NOT NULL DEFAULT 'WEEKDAY',
    "friday_type" "ServiceDayType" NOT NULL DEFAULT 'WEEKDAY',
    "saturday_type" "ServiceDayType" NOT NULL DEFAULT 'SATURDAY',
    "sunday_type" "ServiceDayType" NOT NULL DEFAULT 'HOLIDAY',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "updated_by_id" TEXT NOT NULL,

    CONSTRAINT "service_calendars_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_calendar_exceptions" (
    "id" TEXT NOT NULL,
    "service_calendar_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "service_day_type" "ServiceDayType" NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "service_calendar_exceptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "service_calendars_name_idx" ON "service_calendars"("name");
CREATE INDEX "service_calendars_valid_from_valid_to_idx" ON "service_calendars"("valid_from", "valid_to");
CREATE INDEX "service_calendars_is_active_archived_at_idx" ON "service_calendars"("is_active", "archived_at");
CREATE UNIQUE INDEX "service_calendar_exceptions_service_calendar_id_date_key" ON "service_calendar_exceptions"("service_calendar_id", "date");
CREATE INDEX "service_calendar_exceptions_date_idx" ON "service_calendar_exceptions"("date");

-- AddForeignKey
ALTER TABLE "service_calendars" ADD CONSTRAINT "service_calendars_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "service_calendars" ADD CONSTRAINT "service_calendars_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "service_calendar_exceptions" ADD CONSTRAINT "service_calendar_exceptions_service_calendar_id_fkey" FOREIGN KEY ("service_calendar_id") REFERENCES "service_calendars"("id") ON DELETE CASCADE ON UPDATE CASCADE;
