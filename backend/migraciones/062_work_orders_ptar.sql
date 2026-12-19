-- =====================================================================
-- 062_work_orders_ptar.sql  -  Nuevo tipo de Orden de Trabajo: PTAR
-- Hasta ahora la Orden de Trabajo mezclaba dos negocios distintos en un
-- solo formulario: reparacion de motores (Fisico, Componentes, Tornillos,
-- Mediciones) y servicio de PTAR (Extraccion de lodo, aireadores/turbina,
-- bombas). Se separan en dos "tipos" de la MISMA orden (mismo flujo
-- Pre/Post, misma tabla, mismos permisos work-orders.*), con su propia
-- numeracion:
--   - 'motor' (default): el talonario de siempre, MENOS la seccion de
--     Extraccion de lodo (se va para PTAR).
--   - 'ptar': pantalla/lista separada (/ordenes-ptar), sin las secciones
--     de Fisico/Componentes/Tornillos/Mediciones (ver TalonarioSections.jsx
--     y pdfGenerator.js), con Extraccion de lodo.
-- Ejecutar despues de 061_work_orders_segundo_torno.sql
-- =====================================================================

ALTER TABLE work_orders
  ADD COLUMN order_kind ENUM('motor','ptar') NOT NULL DEFAULT 'motor' AFTER flow_type,
  ADD KEY idx_wo_order_kind (order_kind);

-- Numeracion propia para OT PTAR (ver 042_document_series.sql /
-- src/services/numberingService.js): el prefijo se puede editar despues
-- desde Configuracion > Numeracion de documentos.
INSERT INTO document_series (document_type, label, prefix, digits, next_number)
VALUES ('work_order_ptar', 'Ordenes de Trabajo PTAR', 'PTAR-', 4, 1);
