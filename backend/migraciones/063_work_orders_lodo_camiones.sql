-- =====================================================================
-- 063_work_orders_lodo_camiones.sql  -  No. de camiones en Extraccion de lodo (OT PTAR)
-- Debajo de las casillas de mts3 de Extraccion de lodo se agrega cuantos
-- camiones se usaron para esa extraccion. Es texto libre (igual criterio que
-- bearings_count/retainers_count, ver 029_work_orders_paper_form.sql) para
-- no pelear con el formato si alguien anota algo como "2 (uno de 8 y uno de 12)".
-- Ejecutar despues de 062_work_orders_ptar.sql
-- =====================================================================

ALTER TABLE work_orders
  ADD COLUMN sludge_trucks_count VARCHAR(30) NULL AFTER order_kind;
