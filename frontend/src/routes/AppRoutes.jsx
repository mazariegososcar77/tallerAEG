/**
 * Este archivo es el "mapa" de toda la aplicacion: define que direccion (url)
 * muestra que pantalla. Por ejemplo, "/clientes" muestra la pantalla de
 * clientes. Cada pantalla esta envuelta en un <ProtectedRoute>, que es el
 * "guardia" que exige tener sesion iniciada (y a veces un permiso especifico)
 * antes de dejar entrar — ver routes/ProtectedRoute.jsx.
 */
import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute.jsx';
import HomeRedirect from './HomeRedirect.jsx';
import AppLayout from '../components/layout/AppLayout.jsx';
import LoginPage from '../pages/LoginPage.jsx';
import DashboardPage from '../pages/DashboardPage.jsx';
import UsersPage from '../pages/users/UsersPage.jsx';
import RolesPage from '../pages/roles/RolesPage.jsx';
import PermissionsPage from '../pages/permissions/PermissionsPage.jsx';
import ArticlesPage from '../pages/inventory/ArticlesPage.jsx';
import ArticleFormPage from '../pages/inventory/ArticleFormPage.jsx';
import ArticleTypesPage from '../pages/config/ArticleTypesPage.jsx';
import WarehousesPage from '../pages/config/WarehousesPage.jsx';
import ClientTypesPage from '../pages/config/ClientTypesPage.jsx';
import LoyaltyTiersPage from '../pages/config/LoyaltyTiersPage.jsx';
import ClientsPage from '../pages/clients/ClientsPage.jsx';
import ClientHistoryPage from '../pages/clients/ClientHistoryPage.jsx';
import WorkOrdersPage from '../pages/workOrders/WorkOrdersPage.jsx';
import MachinesPage from '../pages/machines/MachinesPage.jsx';
import MaintenancePage from '../pages/maintenance/MaintenancePage.jsx';
import WorkOrderFormPage from '../pages/workOrders/WorkOrderFormPage.jsx';
import QuotesPage from '../pages/quotes/QuotesPage.jsx';
import QuoteFormPage from '../pages/quotes/QuoteFormPage.jsx';
import GeneralSettingsPage from '../pages/config/GeneralSettingsPage.jsx';
import NotificationsPage from '../pages/config/NotificationsPage.jsx';
import WorkReportsPage from '../pages/workReports/WorkReportsPage.jsx';
import WorkReportFormPage from '../pages/workReports/WorkReportFormPage.jsx';
import InvoicesPage from '../pages/billing/InvoicesPage.jsx';
import PartCategoriesPage from '../pages/config/PartCategoriesPage.jsx';
import WorkTypesPage from '../pages/config/WorkTypesPage.jsx';
import EquipmentTypesPage from '../pages/config/EquipmentTypesPage.jsx';
import DocumentSeriesPage from '../pages/config/DocumentSeriesPage.jsx';
import ServiceOrdersPage from '../pages/serviceOrders/ServiceOrdersPage.jsx';
import ServiceOrderFormPage from '../pages/serviceOrders/ServiceOrderFormPage.jsx';
import PublicSignaturePage from '../pages/public/PublicSignaturePage.jsx';
import PublicReportViewPage from '../pages/public/PublicReportViewPage.jsx';

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      {/* Enlace publico de firma remota (sin sesion) -- ver PublicSignaturePage.jsx */}
      <Route path="/firmar/:token" element={<PublicSignaturePage />} />
      {/* Enlace publico de SOLO LECTURA para compartir un reporte con el cliente
          (sin sesion, nunca se puede modificar nada) -- ver PublicReportViewPage.jsx */}
      <Route path="/ver-reporte/:token" element={<PublicReportViewPage />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<HomeRedirect />} />

        {/* --- Pantalla principal --- */}
        <Route path="dashboard" element={<DashboardPage />} />

        {/* --- Rutas de Inventario (articulos del taller) --- */}
        <Route path="inventario" element={<ProtectedRoute permission="articles.view"><ArticlesPage /></ProtectedRoute>} />
        <Route path="inventario/nuevo" element={<ProtectedRoute permission="articles.create"><ArticleFormPage /></ProtectedRoute>} />
        <Route path="inventario/:id/editar" element={<ProtectedRoute permission="articles.update"><ArticleFormPage /></ProtectedRoute>} />

        {/* --- Rutas de Clientes ---
             El historial acepta "clients.view" (modulo completo) O "clients.history.view"
             (rol Tecnico: ve el historial de un cliente puntual, sin la lista completa). */}
        <Route path="clientes" element={<ProtectedRoute permission="clients.view"><ClientsPage /></ProtectedRoute>} />
        <Route path="clientes/:id/historial" element={<ProtectedRoute permission={["clients.view", "clients.history.view"]}><ClientHistoryPage /></ProtectedRoute>} />

        {/* --- Rutas de Ordenes de Trabajo (flujo Pre: cotizacion antes de la orden) ---
             "work-orders.create" (rol Tecnico) solo deja crear al entrar desde el boton "Crear
             Orden" de una cotizacion ya aprobada -- el backend lo exige igual
             (workOrderService.create); esto es solo para no mostrar la pantalla a quien de
             todas formas se la rechazaria si entrara sin cotizacion. */}
        <Route path="ordenes" element={<ProtectedRoute permission="work-orders.view"><WorkOrdersPage /></ProtectedRoute>} />
        <Route path="ordenes/nueva" element={<ProtectedRoute permission={["dashboard.view", "work-orders.create"]}><WorkOrderFormPage /></ProtectedRoute>} />
        <Route path="ordenes/:id/editar" element={<ProtectedRoute permission="dashboard.view"><WorkOrderFormPage /></ProtectedRoute>} />

        {/* --- Rutas de OT PTAR (extraccion de lodo) --- Mismas pantallas de Ordenes de
             Trabajo con orderKind="ptar": listado, numeracion (prefijo "PTAR-") y talonario
             separados de la OT de Motores, mismos permisos (ver WorkOrderFormPage.jsx). --- */}
        <Route path="ordenes-ptar" element={<ProtectedRoute permission="work-orders.view"><WorkOrdersPage orderKind="ptar" /></ProtectedRoute>} />
        <Route path="ordenes-ptar/nueva" element={<ProtectedRoute permission={["dashboard.view", "work-orders.create"]}><WorkOrderFormPage orderKind="ptar" /></ProtectedRoute>} />
        <Route path="ordenes-ptar/:id/editar" element={<ProtectedRoute permission="dashboard.view"><WorkOrderFormPage orderKind="ptar" /></ProtectedRoute>} />

        {/* --- Rutas de Cotizaciones --- */}
        <Route path="cotizaciones" element={<ProtectedRoute permission="quotes.view"><QuotesPage /></ProtectedRoute>} />
        <Route path="cotizaciones/nueva" element={<ProtectedRoute permission="dashboard.view"><QuoteFormPage /></ProtectedRoute>} />
        <Route path="cotizaciones/:id/editar" element={<ProtectedRoute permission="dashboard.view"><QuoteFormPage /></ProtectedRoute>} />

        {/* --- Rutas de Reportes de Trabajo (fotos de cada reparacion) --- */}
        <Route path="reportes" element={<ProtectedRoute permission="work-reports.view"><WorkReportsPage /></ProtectedRoute>} />
        <Route path="reportes/:id/editar" element={<ProtectedRoute permission="work-reports.view"><WorkReportFormPage /></ProtectedRoute>} />

        {/* --- Rutas de Facturacion --- */}
        <Route path="facturacion" element={<ProtectedRoute permission="billing.view"><InvoicesPage /></ProtectedRoute>} />

        {/* --- Rutas del flujo Post (equipo se desarma sin cotizacion previa) ---
             Reusan las mismas pantallas de Ordenes de Trabajo con flowType="post":
             lista y formulario filtran/guardan por flujo, y el formulario muestra una
             pestaña "Precios" (torno x2/repuestos/mano de obra) que Pre no tiene.
             Cotizaciones y Reportes de Post tambien reusan sus pantallas (la cotizacion
             se crea desde una orden Post con el reporte ya finalizado);
             Facturacion redirige a /facturacion porque es un solo modulo. --- */}
        <Route path="post/ordenes" element={<ProtectedRoute permission="work-orders.view"><WorkOrdersPage flowType="post" /></ProtectedRoute>} />
        {/* "work-orders.create" (rol Tecnico) solo deja crear del flujo Post -- el backend
            tambien lo exige (workOrderService.create), esto es solo para no mostrar la
            pantalla a quien de todas formas se la rechazaria. */}
        <Route path="post/ordenes/nueva" element={<ProtectedRoute permission={["dashboard.view", "work-orders.create"]}><WorkOrderFormPage flowType="post" /></ProtectedRoute>} />
        <Route path="post/ordenes/:id/editar" element={<ProtectedRoute permission="dashboard.view"><WorkOrderFormPage flowType="post" /></ProtectedRoute>} />
        {/* OT PTAR, flujo Post (mismo criterio: el equipo se desarma sin cotizacion previa). */}
        <Route path="post/ordenes-ptar" element={<ProtectedRoute permission="work-orders.view"><WorkOrdersPage flowType="post" orderKind="ptar" /></ProtectedRoute>} />
        <Route path="post/ordenes-ptar/nueva" element={<ProtectedRoute permission={["dashboard.view", "work-orders.create"]}><WorkOrderFormPage flowType="post" orderKind="ptar" /></ProtectedRoute>} />
        <Route path="post/ordenes-ptar/:id/editar" element={<ProtectedRoute permission="dashboard.view"><WorkOrderFormPage flowType="post" orderKind="ptar" /></ProtectedRoute>} />
        <Route path="post/cotizaciones" element={<ProtectedRoute permission="quotes.view"><QuotesPage flowType="post" /></ProtectedRoute>} />
        <Route path="post/cotizaciones/nueva" element={<ProtectedRoute permission="dashboard.view"><QuoteFormPage flowType="post" /></ProtectedRoute>} />
        <Route path="post/cotizaciones/:id/editar" element={<ProtectedRoute permission="dashboard.view"><QuoteFormPage flowType="post" /></ProtectedRoute>} />
        {/* Reusa la misma pantalla de Reportes con flowType="post": lista solo los reportes
            de ordenes Post. Los de Orden de Servicio no tienen flujo y se listan del lado
            Pre, que es donde se venian viendo. */}
        <Route path="post/reportes" element={<ProtectedRoute permission="work-reports.view"><WorkReportsPage flowType="post" /></ProtectedRoute>} />
        {/* La facturacion es UNA sola para ambos flujos (la tabla `invoices` no
            distingue Pre/Post; solo cambia como nace la factura: automatica al
            finalizar el reporte en Pre, manual con "Generar Factura" en Post).
            Esta redireccion conserva los enlaces viejos a /post/facturacion. */}
        <Route path="post/facturacion" element={<Navigate to="/facturacion" replace />} />

        {/* --- Rutas de Ordenes de Servicio (subcontratos externos, ej. torneado) ---
             Permisos granulares propios desde el inicio (service-orders.*) -- a
             diferencia de Ordenes de Trabajo, esto es justo lo que permite que el
             rol "Subcontrato" vea SOLO esto (y Reportes de Trabajo), nada mas. --- */}
        <Route path="ordenes-servicio" element={<ProtectedRoute permission="service-orders.view"><ServiceOrdersPage /></ProtectedRoute>} />
        <Route path="ordenes-servicio/nueva" element={<ProtectedRoute permission="service-orders.create"><ServiceOrderFormPage /></ProtectedRoute>} />
        <Route path="ordenes-servicio/:id/editar" element={<ProtectedRoute permission="service-orders.update"><ServiceOrderFormPage /></ProtectedRoute>} />

        {/* --- Rutas de Maquinas y Mantenimiento --- */}
        <Route path="maquinas" element={<ProtectedRoute permission="dashboard.view"><MachinesPage /></ProtectedRoute>} />
        <Route path="mantenimientos" element={<ProtectedRoute permission="dashboard.view"><MaintenancePage /></ProtectedRoute>} />

        {/* --- Rutas de Configuracion (catalogos y ajustes del sistema) --- */}
        <Route path="configuracion/tipos-cliente" element={<ProtectedRoute permission="client-types.view"><ClientTypesPage /></ProtectedRoute>} />
        <Route path="configuracion/fidelizacion" element={<ProtectedRoute permission="loyalty.view"><LoyaltyTiersPage /></ProtectedRoute>} />
        <Route path="configuracion/tipos" element={<ProtectedRoute permission="article-types.view"><ArticleTypesPage /></ProtectedRoute>} />
        <Route path="configuracion/bodegas" element={<ProtectedRoute permission="warehouses.view"><WarehousesPage /></ProtectedRoute>} />
        <Route path="configuracion/categorias-pieza" element={<ProtectedRoute permission="part-categories.view"><PartCategoriesPage /></ProtectedRoute>} />
        <Route path="configuracion/tipos-trabajo" element={<ProtectedRoute permission="work-types.view"><WorkTypesPage /></ProtectedRoute>} />
        <Route path="configuracion/tipos-equipo" element={<ProtectedRoute permission="equipment-types.view"><EquipmentTypesPage /></ProtectedRoute>} />
        {/* Ajustes generales del sistema (colores, tema por defecto, datos del taller) */}
        <Route path="configuracion/general" element={<ProtectedRoute permission="settings.view"><GeneralSettingsPage /></ProtectedRoute>} />
        <Route path="configuracion/notificaciones" element={<ProtectedRoute permission="settings.view"><NotificationsPage /></ProtectedRoute>} />
        <Route path="configuracion/numeracion" element={<ProtectedRoute permission="document-series.view"><DocumentSeriesPage /></ProtectedRoute>} />
        {/* Las siguientes dos son pantallas "Proximamente" (aun sin funcionalidad real) */}

        {/* --- Rutas de Administracion (usuarios, roles y permisos) --- */}
        <Route path="usuarios" element={<ProtectedRoute permission="users.view"><UsersPage /></ProtectedRoute>} />
        <Route path="roles" element={<ProtectedRoute permission="roles.view"><RolesPage /></ProtectedRoute>} />
        <Route path="permisos" element={<ProtectedRoute permission="permissions.view"><PermissionsPage /></ProtectedRoute>} />
      </Route>
      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
