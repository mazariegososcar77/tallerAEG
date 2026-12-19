-- =====================================================================
-- 064_work_orders_ptar_mediciones.sql  -  Mediciones de oxigeno/lodo (OT PTAR)
-- Junto a "No. de camiones" (ver 063), se agregan dos campos mas de
-- Extraccion de lodo: medicion de oxigeno y medicion de lodo. Texto libre,
-- mismo criterio que sludge_trucks_count.
-- Ejecutar despues de 063_work_orders_lodo_camiones.sql
-- =====================================================================

ALTER TABLE work_orders
  ADD COLUMN oxygen_measurement VARCHAR(50) NULL AFTER sludge_trucks_count,
  ADD COLUMN sludge_measurement VARCHAR(50) NULL AFTER oxygen_measurement;
