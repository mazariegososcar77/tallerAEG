-- =====================================================================
-- 065_work_orders_lodo_items.sql  -  Extraccion de lodo con CANTIDAD (no casilla)
-- Los renglones de "Extraccion de lodo" (8/12 mts3, limpieza manual, camion
-- Vactor, tonel de cloro, pastillas de cloro y canecas de bacterias) pasan
-- de casillas de si/no (guardadas en work_orders.work_types) a llevar una
-- cantidad cada uno. Se guardan en una columna JSON propia en vez de seguir
-- mezclados con work_types -- mismo criterio que screws (ver
-- 029_work_orders_paper_form.sql): [{ key, quantity }], un renglon por fila
-- de LODO_ROWS (frontend/src/lib/workOrderTalonario.js).
-- Ejecutar despues de 064_work_orders_ptar_mediciones.sql
-- =====================================================================

ALTER TABLE work_orders
  ADD COLUMN lodo_items JSON NULL AFTER sludge_measurement;
