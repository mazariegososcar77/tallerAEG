-- =====================================================================
-- 060_consulta_sin_dashboard.sql  -  El rol Consulta ("Solo lectura") NO
-- debe poder crear, editar ni borrar. Pero desde 002_seed.sql tiene
-- "dashboard.view" (1), y ese permiso es el que hoy abre crear/editar/
-- borrar/duplicar/enviar cotizaciones, editar/borrar ordenes de trabajo y
-- maquinas, y todo Mantenimientos (ver quoteRoutes, workOrderRoutes,
-- machineRoutes, maintenanceRoutes). El QA lo encontro: un usuario de
-- solo lectura podia modificar por la API.
--
-- Se le quita. Consulta conserva sus permisos de "ver" propios
-- (quotes.view 79, work-orders.view 77, machines.view 82, clientes,
-- facturas, reportes, etc.), asi que sigue viendo las listas. Lo que deja
-- de ver: el Panel principal (HomeRedirect lo manda a la primera pantalla
-- que si tenga, igual que al rol Subcontrato), y Maquinas/Mantenimientos
-- en el menu, que todavia cuelgan de dashboard.view.
--
-- Pendiente (otro cambio): separar dashboard.view en permisos propios
-- (quotes.create/update/delete/send, work-orders.update/delete, etc.).
--
-- Ojo: los roles se editan desde la pantalla Roles. Si en esta base el rol
-- de solo lectura no es el id 3, o hay otro rol de solo lectura con este
-- permiso, revisarlo antes con:
--   SELECT r.id, r.name FROM roles r
--   JOIN role_permissions rp ON rp.role_id = r.id WHERE rp.permission_id = 1;
-- Ejecutar despues de 059_work_reports_share_link.sql
-- =====================================================================

DELETE FROM role_permissions
WHERE role_id = 3 AND permission_id = 1; -- dashboard.view
