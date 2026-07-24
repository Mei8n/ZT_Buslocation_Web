-- CreateEnum
CREATE TYPE "RoutePointKind" AS ENUM ('STOP', 'WAYPOINT', 'SHAPE');

-- CreateTable
CREATE TABLE "stops" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "latitude" DECIMAL(9,7) NOT NULL,
    "longitude" DECIMAL(10,7) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "updated_by_id" TEXT NOT NULL,

    CONSTRAINT "stops_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "routes" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "updated_by_id" TEXT NOT NULL,

    CONSTRAINT "routes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "route_points" (
    "id" TEXT NOT NULL,
    "route_id" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "latitude" DECIMAL(9,7) NOT NULL,
    "longitude" DECIMAL(10,7) NOT NULL,
    "stop_id" TEXT,
    "point_kind" "RoutePointKind" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "route_points_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stops_name_idx" ON "stops"("name");

-- CreateIndex
CREATE INDEX "stops_is_active_archived_at_idx" ON "stops"("is_active", "archived_at");

-- CreateIndex
CREATE INDEX "routes_is_active_archived_at_idx" ON "routes"("is_active", "archived_at");

-- CreateIndex
CREATE UNIQUE INDEX "routes_name_version_key" ON "routes"("name", "version");

-- CreateIndex
CREATE INDEX "route_points_stop_id_idx" ON "route_points"("stop_id");

-- CreateIndex
CREATE INDEX "route_points_route_id_point_kind_idx" ON "route_points"("route_id", "point_kind");

-- CreateIndex
CREATE UNIQUE INDEX "route_points_route_id_sequence_key" ON "route_points"("route_id", "sequence");

-- AddForeignKey
ALTER TABLE "stops" ADD CONSTRAINT "stops_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stops" ADD CONSTRAINT "stops_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "routes" ADD CONSTRAINT "routes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "routes" ADD CONSTRAINT "routes_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_points" ADD CONSTRAINT "route_points_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "routes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_points" ADD CONSTRAINT "route_points_stop_id_fkey" FOREIGN KEY ("stop_id") REFERENCES "stops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "stops"
ADD CONSTRAINT "stops_name_not_blank"
CHECK (length(btrim("name")) > 0);

ALTER TABLE "stops"
ADD CONSTRAINT "stops_latitude_range"
CHECK ("latitude" >= -90 AND "latitude" <= 90);

ALTER TABLE "stops"
ADD CONSTRAINT "stops_longitude_range"
CHECK ("longitude" >= -180 AND "longitude" <= 180);

ALTER TABLE "routes"
ADD CONSTRAINT "routes_name_not_blank"
CHECK (length(btrim("name")) > 0);

ALTER TABLE "routes"
ADD CONSTRAINT "routes_version_positive"
CHECK ("version" >= 1);

ALTER TABLE "route_points"
ADD CONSTRAINT "route_points_sequence_nonnegative"
CHECK ("sequence" >= 0);

ALTER TABLE "route_points"
ADD CONSTRAINT "route_points_latitude_range"
CHECK ("latitude" >= -90 AND "latitude" <= 90);

ALTER TABLE "route_points"
ADD CONSTRAINT "route_points_longitude_range"
CHECK ("longitude" >= -180 AND "longitude" <= 180);

ALTER TABLE "route_points"
ADD CONSTRAINT "route_points_stop_consistency"
CHECK (
  (
    "point_kind" = 'STOP'
    AND "stop_id" IS NOT NULL
  )
  OR
  (
    "point_kind" <> 'STOP'
    AND "stop_id" IS NULL
  )
);