-- =====================================================================
-- 061_work_orders_segundo_torno.sql  -  Segundo precio de Torno (flujo Post)
-- La mayoria de las veces el equipo hay que llevarlo a DOS tornos distintos
-- (cada uno cobra por separado), asi que el precio estimado de torno del
-- flujo Post (ver 025_work_orders_flow_pricing.sql) se vuelve dos campos.
-- Ejecutar despues de 060_consulta_sin_dashboard.sql
-- =====================================================================

ALTER TABLE work_orders
  ADD COLUMN torno_price_2 DECIMAL(10,2) NULL AFTER torno_price;
