// PANTALLA: Lista de Órdenes de Trabajo. Muestra todas las órdenes con su
// número, cliente, equipo, estado y fechas de recibido/entrega (sin precios, a
// propósito). Desde aquí se puede buscar, crear una orden nueva, ver el
// detalle, descargar el PDF, editarla, eliminarla, o abrir/crear el Reporte de
// Trabajo fotográfico de esa orden con el icono de cámara.
//
// Esta misma pantalla se reusa para el flujo "Post" (prop flowType="post",
// ver rutas /post/ordenes en AppRoutes.jsx) y para el tipo "OT PTAR" (prop
// orderKind="ptar", rutas /ordenes-ptar): solo cambia qué órdenes se listan
// (filtro por flow_type/order_kind) y a qué rutas navegan los botones de
// crear/editar.
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { workOrdersApi } from '../../api/workOrdersApi.js';
import { workReportsApi } from '../../api/workReportsApi.js';
import { invoicesApi } from '../../api/invoicesApi.js';
import { downloadPdf } from '../../lib/pdf.js';
import { notify } from '../../lib/toast.js';
import { useAuth } from '../../hooks/useAuth.js';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import PdfViewerModal from '../../components/ui/PdfViewerModal.jsx';
import Combobox from '../../components/ui/Combobox.jsx';
import WorkOrderViewModal from './WorkOrderViewModal.jsx';
import WorkOrderDocumentsModal from '../../components/workOrders/WorkOrderDocumentsModal.jsx';
import DocumentFlowModal from '../../components/documentFlow/DocumentFlowModal.jsx';
import { ClipboardList, Plus, Search, Eye, Download, Pencil, Trash2, Camera, FileText, Receipt, FileSearch, Paperclip, Network, History } from 'lucide-react';

const STATUS_LABELS = {
  recibido:   { label: 'Recibido',   color: '#3b82f6' },
  en_proceso: { label: 'En Proceso', color: '#f59e0b' },
  listo:      { label: 'Listo',      color: '#10b981' },
  entregado:  { label: 'Entregado',  color: '#6366f1' },
  garantia:   { label: 'Garantía',   color: '#8b5cf6' },
  devolucion: { label: 'Devolución', color: '#ef4444' },
};
const STATUS_OPTIONS = Object.entries(STATUS_LABELS).map(([value, s]) => ({ value, label: s.label }));

export default function WorkOrdersPage({ flowType = 'pre', orderKind = 'motor' }) {
  const isPost = flowType === 'post';
  const isPtar = orderKind === 'ptar';
  const basePath = (isPost ? '/post' : '') + (isPtar ? '/ordenes-ptar' : '/ordenes');
  const { hasPermission } = useAuth();
  const [orders, setOrders] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [viewId, setViewId] = useState(null);
  const [pdfOrder, setPdfOrder] = useState(null); // orden que se esta viendo en el visor de PDF
  const [toDelete, setToDelete] = useState(null);
  const [creatingReportId, setCreatingReportId] = useState(null);
  const [generatingInvoiceId, setGeneratingInvoiceId] = useState(null);
  const [docsOrder, setDocsOrder] = useState(null);      // orden cuya seccion de documentos se esta viendo
  const [docsStepOrder, setDocsStepOrder] = useState(null); // orden detenida en el paso previo a facturar
  const [flowSource, setFlowSource] = useState(null); // { type: 'work_order', id } para el Mapa de Relaciones
  const navigate = useNavigate();

  // Abre el Reporte de Trabajo (fotos + notas) de esta orden. Si la orden todavia
  // no tiene reporte, lo crea automaticamente (una orden solo puede tener un
  // reporte, asi que si ya existe simplemente lo abre).
  const handleOpenReport = async (order) => {
    setCreatingReportId(order.id);
    try {
      const report = await workReportsApi.createForOrder(order.id);
      navigate('/reportes/' + report.id + '/editar');
    } catch (e) {
      notify.error(e.message || 'No se pudo abrir el reporte');
    } finally {
      setCreatingReportId(null);
    }
  };

  // Paso obligatorio previo a facturar: hay que revisar los documentos de terceros
  // de la orden (aunque sea para confirmar que no hay ninguno). Abrir la ventana
  // aqui no es un adorno: el backend lo exige igual, y sin la confirmacion
  // createFromWorkOrder responde 409.
  const handleGenerateInvoice = (order) => {
    if (!order.documents_reviewed_at) return setDocsStepOrder(order);
    return generateInvoice(order);
  };

  // Flujo Post, boton "Generar Factura": la cotizacion ya esta aprobada (se armo
  // despues del reporte, con el diagnostico real), asi que ya se puede facturar
  // a mano (en Pre esto es automatico al finalizar el reporte, ver
  // workReportService.finalize / WorkReportFormPage).
  const generateInvoice = async (order) => {
    setGeneratingInvoiceId(order.id);
    try {
      const invoice = await invoicesApi.createFromWorkOrder(order.id);
      navigate('/facturacion?invoice=' + invoice.id);
    } catch (e) {
      notify.error(e.response?.data?.error || e.message || 'No se pudo generar la factura');
    } finally {
      setGeneratingInvoiceId(null);
    }
  };

  // Cuando el usuario confirma la revision en la ventana de documentos, se cierra
  // el paso y se sigue con lo que venia haciendo: generar la factura.
  const handleDocsConfirmed = () => {
    const order = docsStepOrder;
    setDocsStepOrder(null);
    setOrders(prev => prev.map(o => o.id === order.id ? { ...o, documents_reviewed_at: new Date().toISOString() } : o));
    generateInvoice(order);
  };

  useEffect(() => {
    workOrdersApi.list().then(setOrders).finally(() => setLoading(false));
  }, []);

  // Ordenes de este flujo (Pre/Post) y tipo (Motor/PTAR). Las creadas antes de
  // que existieran estos campos quedaron en 'pre'/'motor' por default, asi que
  // Pre y Motor siguen mostrando exactamente lo mismo que mostraban antes.
  const flowOrders = orders.filter(o => (o.flow_type || 'pre') === flowType && (o.order_kind || 'motor') === orderKind);

  // Ademas, filtra segun lo que el usuario busco (por numero, cliente o equipo).
  const filtered = flowOrders.filter(o =>
    o.number?.toLowerCase().includes(search.toLowerCase()) ||
    o.client_name?.toLowerCase().includes(search.toLowerCase()) ||
    o.project?.toLowerCase().includes(search.toLowerCase()) ||
    o.equipment_name?.toLowerCase().includes(search.toLowerCase())
  );

  // Descarga el PDF de la orden.
  const handleDownloadPDF = async (order) => {
    try {
      await downloadPdf('/api/work-orders/' + order.id + '/pdf', 'orden-' + order.number + '.pdf');
    } catch(e) { notify.error('Error al generar PDF'); }
  };

  // Cambio rapido de estado, sin abrir el formulario completo -- lo usa un rol
  // acotado como Tecnico (permiso "work-orders.update-status" pero sin
  // "dashboard.view", asi que no puede entrar a la edicion completa de la orden).
  const handleQuickStatusChange = async (order, status) => {
    try {
      const updated = await workOrdersApi.updateStatus(order.id, status);
      setOrders(prev => prev.map(o => o.id === order.id ? { ...o, ...updated } : o));
    } catch (e) {
      notify.error(e.response?.data?.error || e.message || 'No se pudo cambiar el estado');
    }
  };

  // Elimina la orden seleccionada, despues de confirmar en el dialogo.
  const handleDelete = async () => {
    if (!toDelete) return;
    try {
      await workOrdersApi.remove(toDelete.id);
      setOrders(prev => prev.filter(o => o.id !== toDelete.id));
      notify.success('Orden No. ' + toDelete.number + ' eliminada');
    } catch(e) {
      notify.error(e.response?.data?.error || e.message || 'No se pudo eliminar la orden');
    } finally {
      setToDelete(null);
    }
  };

  return (
    <div style={{ padding: '20px 16px', maxWidth: 1100, margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <ClipboardList size={26} color="#f97316" />
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>{isPtar ? 'Ordenes de Trabajo PTAR' : 'Ordenes de Trabajo'}{isPost ? ' (Post)' : ''}</h1>
            <p style={{ fontSize: 13, color: 'var(--c-muted)', margin: 0 }}>{flowOrders.length} ordenes registradas</p>
          </div>
        </div>
        {/* "work-orders.create" (rol Tecnico) solo aplica al flujo Post -- el backend lo exige
            igual, ver workOrderService.create. */}
        {(hasPermission('dashboard.view') || (isPost && hasPermission('work-orders.create'))) && (
          <button
            onClick={() => navigate(basePath + '/nueva')}
            title="Crear una nueva orden de trabajo"
            style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#f97316', color: '#fff', border: 'none', borderRadius: 8, padding: '10px 18px', fontWeight: 600, cursor: 'pointer', fontSize: 14 }}
          >
            <Plus size={18} /> Nueva Orden
          </button>
        )}
      </div>

      {/* Buscador */}
      <div style={{ position: 'relative', marginBottom: 16 }}>
        <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--c-muted)' }} />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Buscar por No., cliente o equipo..."
          style={{ width: '100%', padding: '10px 12px 10px 36px', borderRadius: 8, border: '1px solid var(--c-line)', background: 'var(--c-surface-2)', color: 'var(--c-text)', fontSize: 14, boxSizing: 'border-box' }}
        />
      </div>

      {/* Lista */}
      {loading ? (
        <p style={{ color: 'var(--c-muted)', textAlign: 'center', marginTop: 40 }}>Cargando...</p>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: 'center', marginTop: 60, color: 'var(--c-muted)' }}>
          <ClipboardList size={48} style={{ opacity: 0.3, margin: '0 auto 12px' }} />
          <p>No hay ordenes registradas</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map(order => {
            const st = STATUS_LABELS[order.status] || STATUS_LABELS.recibido;
            // Un rol acotado como Tecnico (permiso de cambiar estado, pero sin
            // acceso al formulario completo) cambia el estado aqui mismo, en vez
            // de un badge fijo -- Administrador/Operador lo siguen haciendo desde
            // el formulario completo, sin cambios para ellos.
            const canQuickChangeStatus = hasPermission('work-orders.update-status') && !hasPermission('dashboard.view');
            return (
              <div key={order.id} style={{ background: 'var(--c-surface)', border: '1px solid var(--c-line)', borderRadius: 12, padding: '14px 16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                      <span style={{ fontWeight: 700, fontSize: 16, color: '#f97316' }}>No. {order.number}</span>
                      {canQuickChangeStatus ? (
                        <div style={{ minWidth: 140 }}>
                          <Combobox value={order.status} onChange={(v) => handleQuickStatusChange(order, v)} options={STATUS_OPTIONS} />
                        </div>
                      ) : (
                        <span style={{ background: st.color + '22', color: st.color, border: '1px solid ' + st.color + '44', borderRadius: 20, padding: '2px 10px', fontSize: 12, fontWeight: 600 }}>{st.label}</span>
                      )}
                    </div>
                    <p style={{ margin: '2px 0', fontSize: 14, fontWeight: 600, color: 'var(--c-text)' }}>{order.client_name || '—'}{order.project && ' · ' + order.project}</p>
                    <p style={{ margin: '2px 0', fontSize: 13, color: 'var(--c-muted)' }}>{order.equipment_name || 'Sin equipo'} {order.brand ? '· ' + order.brand : ''}</p>
                    <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--c-muted)' }}>Recibido: {order.received_at?.slice(0,10)} {order.delivery_at ? '· Entrega: ' + order.delivery_at.slice(0,10) : ''}</p>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                    <button onClick={() => setViewId(order.id)} title="Ver detalle de la orden" style={{ background: 'var(--c-surface-2)', border: 'none', borderRadius: 7, padding: '7px 10px', cursor: 'pointer', color: '#3b82f6' }}><Eye size={16} /></button>
                    {order.client_id && hasPermission(['clients.view', 'clients.history.view']) && (
                      <button onClick={() => navigate('/clientes/' + order.client_id + '/historial')} title="Ver historial del cliente" style={{ background: 'var(--c-surface-2)', border: 'none', borderRadius: 7, padding: '7px 10px', cursor: 'pointer', color: '#CA8A04' }}><History size={16} /></button>
                    )}
                    {hasPermission('work-reports.create') && (
                      <button onClick={() => handleOpenReport(order)} disabled={creatingReportId === order.id} title="Reporte de trabajo" style={{ background: 'var(--c-surface-2)', border: 'none', borderRadius: 7, padding: '7px 10px', cursor: 'pointer', color: '#a855f7', opacity: creatingReportId === order.id ? 0.6 : 1 }}><Camera size={16} /></button>
                    )}
                    {hasPermission('work-order-documents.view') && (
                      <button onClick={() => setDocsOrder(order)} title="Documentos adjuntos (papeleria de terceros)" style={{ background: 'var(--c-surface-2)', border: 'none', borderRadius: 7, padding: '7px 10px', cursor: 'pointer', color: order.documents_reviewed_at ? '#10b981' : '#CA8A04' }}><Paperclip size={16} /></button>
                    )}
                    {/* Flujo Post: una vez finalizado el reporte y sin cotizacion todavia,
                        deja crear la cotizacion con el diagnostico ya conocido. */}
                    {isPost && order.report_status === 'finalizado' && !order.quote_id && (
                      <button onClick={() => navigate('/post/cotizaciones/nueva?fromWorkOrder=' + order.id)} title="Crear cotizacion con el diagnostico" style={{ background: 'var(--c-surface-2)', border: 'none', borderRadius: 7, padding: '7px 10px', cursor: 'pointer', color: '#CA8A04' }}><FileText size={16} /></button>
                    )}
                    {/* Flujo Post: una vez la cotizacion esta aprobada y aun no hay factura, deja generarla. */}
                    {isPost && order.quote_id && order.quote_status === 'aprobada' && !order.invoice_id && hasPermission('billing.create') && (
                      <button onClick={() => handleGenerateInvoice(order)} disabled={generatingInvoiceId === order.id} title="Generar factura" style={{ background: 'var(--c-surface-2)', border: 'none', borderRadius: 7, padding: '7px 10px', cursor: 'pointer', color: '#f97316', opacity: generatingInvoiceId === order.id ? 0.6 : 1 }}><Receipt size={16} /></button>
                    )}
                    <button onClick={() => setFlowSource({ type: 'work_order', id: order.id })} title="Mapa de Relaciones" style={{ background: 'var(--c-surface-2)', border: 'none', borderRadius: 7, padding: '7px 10px', cursor: 'pointer', color: '#8b5cf6' }}><Network size={16} /></button>
                    <button onClick={() => setPdfOrder(order)} title="Visualizar PDF" style={{ background: 'var(--c-surface-2)', border: 'none', borderRadius: 7, padding: '7px 10px', cursor: 'pointer', color: '#0ea5e9' }}><FileSearch size={16} /></button>
                    <button onClick={() => handleDownloadPDF(order)} title="Descargar PDF" style={{ background: 'var(--c-surface-2)', border: 'none', borderRadius: 7, padding: '7px 10px', cursor: 'pointer', color: '#10b981' }}><Download size={16} /></button>
                    {hasPermission('dashboard.view') && (
                      <button onClick={() => navigate(basePath + '/' + order.id + '/editar')} title="Editar orden" style={{ background: 'var(--c-surface-2)', border: 'none', borderRadius: 7, padding: '7px 10px', cursor: 'pointer', color: 'var(--c-muted)' }}><Pencil size={16} /></button>
                    )}
                    {hasPermission('dashboard.view') && (
                      <button onClick={() => setToDelete(order)} title="Eliminar orden" style={{ background: 'var(--c-surface-2)', border: 'none', borderRadius: 7, padding: '7px 10px', cursor: 'pointer', color: '#ef4444' }}><Trash2 size={16} /></button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <DocumentFlowModal open={flowSource != null} onClose={() => setFlowSource(null)} source={flowSource} />

      <WorkOrderViewModal
        open={viewId != null}
        orderId={viewId}
        onClose={() => setViewId(null)}
        onDownload={handleDownloadPDF}
        onViewPdf={(order) => { setViewId(null); setPdfOrder(order); }}
      />

      {/* Visor del PDF dentro de la app (no abre otra pestaña) */}
      <PdfViewerModal
        open={pdfOrder != null}
        onClose={() => setPdfOrder(null)}
        url={pdfOrder ? `/api/work-orders/${pdfOrder.id}/pdf` : null}
        fileName={pdfOrder ? `orden-${pdfOrder.number}.pdf` : ''}
        title={pdfOrder ? `Orden de Trabajo No. ${pdfOrder.number}` : ''}
      />

      <ConfirmDialog
        open={toDelete != null}
        onClose={() => setToDelete(null)}
        onConfirm={handleDelete}
        title="Eliminar orden de trabajo"
        message={toDelete ? `¿Seguro que deseas eliminar la orden No. ${toDelete.number}? Esta accion no se puede deshacer.` : ''}
        confirmText="Eliminar"
      />

      {/* Documentos adjuntos, abiertos a mano desde el clip de la orden. */}
      <WorkOrderDocumentsModal
        open={docsOrder != null}
        order={docsOrder}
        onClose={() => setDocsOrder(null)}
      />

      {/* La MISMA ventana, pero como paso obligatorio: aparece cuando se quiso
          generar la factura de una orden que todavia no paso por la revision de
          documentos. Al confirmar, sigue sola con la factura. */}
      <WorkOrderDocumentsModal
        open={docsStepOrder != null}
        order={docsStepOrder}
        stepMode
        onClose={() => setDocsStepOrder(null)}
        onConfirmed={handleDocsConfirmed}
      />
    </div>
  );
}
