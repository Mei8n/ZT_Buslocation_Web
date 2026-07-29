-- CreateTable
CREATE TABLE "route_segments" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "archived_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "updated_by_id" TEXT NOT NULL,

    CONSTRAINT "route_segments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "route_segment_points" (
    "id" TEXT NOT NULL,
    "route_segment_id" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "latitude" DECIMAL(9,7) NOT NULL,
    "longitude" DECIMAL(10,7) NOT NULL,
    "stop_id" TEXT,
    "point_kind" "RoutePointKind" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "route_segment_points_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "route_segment_uses" (
    "id" TEXT NOT NULL,
    "route_id" TEXT NOT NULL,
    "route_segment_id" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "is_reversed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "route_segment_uses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "route_segments_name_idx" ON "route_segments"("name");

-- CreateIndex
CREATE INDEX "route_segments_is_active_archived_at_idx" ON "route_segments"("is_active", "archived_at");

-- CreateIndex
CREATE UNIQUE INDEX "route_segments_name_version_key" ON "route_segments"("name", "version");

-- CreateIndex
CREATE INDEX "route_segment_points_stop_id_idx" ON "route_segment_points"("stop_id");

-- CreateIndex
CREATE INDEX "route_segment_points_route_segment_id_point_kind_idx" ON "route_segment_points"("route_segment_id", "point_kind");

-- CreateIndex
CREATE UNIQUE INDEX "route_segment_points_route_segment_id_sequence_key" ON "route_segment_points"("route_segment_id", "sequence");

-- CreateIndex
CREATE INDEX "route_segment_uses_route_segment_id_idx" ON "route_segment_uses"("route_segment_id");

-- CreateIndex
CREATE UNIQUE INDEX "route_segment_uses_route_id_sequence_key" ON "route_segment_uses"("route_id", "sequence");

-- AddForeignKey
ALTER TABLE "route_segments" ADD CONSTRAINT "route_segments_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_segments" ADD CONSTRAINT "route_segments_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_segment_points" ADD CONSTRAINT "route_segment_points_route_segment_id_fkey" FOREIGN KEY ("route_segment_id") REFERENCES "route_segments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_segment_points" ADD CONSTRAINT "route_segment_points_stop_id_fkey" FOREIGN KEY ("stop_id") REFERENCES "stops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_segment_uses" ADD CONSTRAINT "route_segment_uses_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "routes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_segment_uses" ADD CONSTRAINT "route_segment_uses_route_segment_id_fkey" FOREIGN KEY ("route_segment_id") REFERENCES "route_segments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
