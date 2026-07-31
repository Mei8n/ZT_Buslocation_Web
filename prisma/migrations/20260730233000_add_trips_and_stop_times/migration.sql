-- CreateEnum
CREATE TYPE "StopTimeMode" AS ENUM ('TIMEPOINT', 'INTERPOLATED', 'PASS', 'SKIPPED');

-- CreateTable
CREATE TABLE "trips" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "route_id" TEXT NOT NULL,
    "service_calendar_id" TEXT NOT NULL,
    "service_day_type" "ServiceDayType" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "updated_by_id" TEXT NOT NULL,

    CONSTRAINT "trips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trip_stop_times" (
    "id" TEXT NOT NULL,
    "trip_id" TEXT NOT NULL,
    "route_point_id" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "stop_id" TEXT NOT NULL,
    "mode" "StopTimeMode" NOT NULL,
    "arrival_seconds" INTEGER,
    "departure_seconds" INTEGER,
    "cumulative_distance_meters" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trip_stop_times_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "trips_service_calendar_id_service_day_type_code_key" ON "trips"("service_calendar_id", "service_day_type", "code");

-- CreateIndex
CREATE INDEX "trips_route_id_idx" ON "trips"("route_id");

-- CreateIndex
CREATE INDEX "trips_service_calendar_id_service_day_type_idx" ON "trips"("service_calendar_id", "service_day_type");

-- CreateIndex
CREATE INDEX "trips_is_active_archived_at_idx" ON "trips"("is_active", "archived_at");

-- CreateIndex
CREATE UNIQUE INDEX "trip_stop_times_trip_id_sequence_key" ON "trip_stop_times"("trip_id", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "trip_stop_times_trip_id_route_point_id_key" ON "trip_stop_times"("trip_id", "route_point_id");

-- CreateIndex
CREATE INDEX "trip_stop_times_route_point_id_idx" ON "trip_stop_times"("route_point_id");

-- CreateIndex
CREATE INDEX "trip_stop_times_stop_id_idx" ON "trip_stop_times"("stop_id");

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "routes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_service_calendar_id_fkey" FOREIGN KEY ("service_calendar_id") REFERENCES "service_calendars"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_stop_times" ADD CONSTRAINT "trip_stop_times_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_stop_times" ADD CONSTRAINT "trip_stop_times_route_point_id_fkey" FOREIGN KEY ("route_point_id") REFERENCES "route_points"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_stop_times" ADD CONSTRAINT "trip_stop_times_stop_id_fkey" FOREIGN KEY ("stop_id") REFERENCES "stops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
