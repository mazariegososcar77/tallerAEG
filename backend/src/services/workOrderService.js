// Este archivo maneja las ORDENES DE TRABAJO: la ficha del equipo que el cliente
// dejo en el taller (marca, modelo, serie, datos electricos), las piezas/items que
// lleva, los tecnicos asignados y su estado (recibido -> en_proceso -> listo ->
// entregado, garantia o devolucion). Es el segundo paso del flujo del taller, despues de la
// Cotizacion y antes del Reporte de Trabajo.
import * as workOrderRepository from '../repositories/workOrderRepository.js';
import * as invoiceRepository from '../repositories/invoiceRepository.js';
import * as quoteRepository from '../repositories/quoteRepository.js';
import * as clientProjectRepository from '../repositories/clientProjectRepository.js';
import * as notificationService from './notificationService.js';
import * as numberingService from './numberingService.js';
import { ApiError } from '../utils/ApiError.js';

// Devuelve la lista completa de ordenes de trabajo.
export async function list() {
  return workOrderRepository.getAll();
}

// Busca una orden de trabajo por id. Si no existe, avisa con un error.
export async function getById(id) {
  const order = await workOrderRepository.findById(id);
  if (!order) throw new ApiError(404, 'Orden de trabajo no encontrada');
  return order;
}

// Convierte a "sin dato" los campos nuevos del flujo Post (los dos precios de
// torno -- el equipo casi siempre hay que llevarlo a dos tornos distintos --,
// precio estimado de repuestos, articulo de mano de obra elegido y su precio)
// cuando llegan vacios -- igual que ya se hace con kw/rpm/hp, para que MySQL no
// reciba texto vacio en columnas numericas.
function normalizePostPricing(data) {
  if (data.torno_price === '') data.torno_price = null;
  if (data.torno_price_2 === '') data.torno_price_2 = null;
  if (data.parts_price === '') data.parts_price = null;
  if (data.labor_article_id === '' || data.labor_article_id === undefined) data.labor_article_id = null;
  if (data.labor_price === '') data.labor_price = null;
}

// Convierte a "sin dato" los campos nuevos del talonario (029_work_orders_paper_form.sql)
// cuando llegan vacios: next_service_at es DATE (igual que received_at/delivery_at, MySQL
// rechaza '' con ER_TRUNCATED_WRONG_VALUE) y pump_seal_type es ENUM (MySQL tambien rechaza
// '' porque no es un valor valido de la lista, a diferencia de un VARCHAR/TEXT/JSON comun).
function normalizePaperForm(data) {
  if (data.next_service_at === '') data.next_service_at = null;
  if (data.pump_seal_type === '') data.pump_seal_type = null;
}

// El talonario fisico (y su PDF, generarOrdenTrabajoPDF) imprime "Proyecto" como texto
// libre de la columna `project` -- eso es anterior a los sub-proyectos de un cliente
// (client_projects, 056_client_projects.sql). Cuando la orden ya elige uno con el
// selector (project_id), este texto se reemplaza por el nombre de ese sub-proyecto para
// que el PDF lo siga imprimiendo igual, sin tener que tocar el generador. Si no se eligio
// ninguno (project_id vacio), el texto libre que haya escrito el usuario se deja intacto
// -- asi una orden vieja, de antes de que existiera el selector, no pierde su dato.
async function syncProjectText(data) {
  if (data.project_id) {
    const project = await clientProjectRepository.findById(data.project_id);
    data.project = project ? project.name : data.project;
  }
}

// Crea una orden de trabajo nueva: le asigna el siguiente numero correlativo y
// convierte los campos opcionales que llegan vacios (total, datos electricos del
// equipo, cotizacion de origen, fechas de recibido/entrega) en "sin dato", porque
// la base de datos rechaza fechas vacias con un error confuso si se le manda texto
// vacio en vez de "sin dato". Si no llega flow_type, MySQL lo deja en 'pre' solo
// (es el default de la columna, ver 025_work_orders_flow_pricing.sql).
export async function create({ items, number: requestedNumber, ...data }, { limited = false } = {}) {
  // Un rol acotado como Tecnico (permiso "work-orders.create", sin "dashboard.view") puede
  // crear: (a) cualquier orden del flujo Post (el equipo se desarma sin cotizacion previa, la
  // abre quien recibe el equipo), o (b) una orden del flujo Pre, pero SOLO si viene de una
  // cotizacion que ya esta "aprobada" -- en cuanto el administrador la aprueba, "libera" la
  // orden para que cualquier tecnico la inicie, sin tener que esperar a que alguien
  // administrativo la cree por el. Crear una orden Pre sin cotizacion (o con una que no esta
  // aprobada) sigue siendo "dashboard.view", una decision mas administrativa.
  if (limited && data.flow_type !== 'post') {
    const quote = data.quote_id ? await quoteRepository.findById(data.quote_id) : null;
    if (!quote || quote.status !== 'aprobada') {
      throw new ApiError(403, 'Solo puedes crear una orden de trabajo del flujo Post, o del flujo Pre a partir de una cotización ya aprobada.');
    }
  }
  if (!data.order_kind) data.order_kind = 'motor';
  // El numero se puede escribir a mano (el de la orden fisica del talonario); vacio = automatico.
  // OT PTAR tiene su propia serie/numeracion (ver 062_work_orders_ptar.sql).
  const documentType = data.order_kind === 'ptar' ? 'work_order_ptar' : 'work_order';
  const number = await numberingService.resolveNumber(documentType, requestedNumber, { findByNumber: workOrderRepository.findIdByNumber, label: 'una orden de trabajo' });
  if (data.total === '' || data.total === null || data.total === undefined) data.total = 0;
  if (data.kw === '') data.kw = null;
  if (data.rpm === '') data.rpm = null;
  if (data.hp === '') data.hp = null;
  if (data.quote_id === '' || data.quote_id === undefined) data.quote_id = null;
  if (data.machine_id === '' || data.machine_id === undefined) data.machine_id = null;
  if (data.project_id === '' || data.project_id === undefined) data.project_id = null;
  if (data.received_at === '') data.received_at = null;
  if (data.delivery_at === '') data.delivery_at = null;
  normalizePostPricing(data);
  normalizePaperForm(data);
  await syncProjectText(data);
  const order = await workOrderRepository.create({ ...data, number }, items);

  // Aviso de "orden creada" (lo manda n8n, ver services/notificationService.js).
  // NO se espera a que termine ni se revisa el resultado a proposito: la orden
  // ya quedo guardada, y que el correo salga o no es un asunto aparte. Si n8n
  // esta caido, quien creo la orden no tiene por que enterarse ni esperar.
  notificationService.emitWorkOrderCreated(order).catch(() => {});

  return order;
}

// Edita una orden de trabajo existente, con la misma limpieza de fechas/cotizacion
// vacias que al crear. Tambien se descartan client_name (no es una columna real),
// created_at/updated_at (fechas que MySQL controla solas; reenviarlas tal como las
// mando el servidor rompe el guardado por el formato) y report_id/report_status/
// quote_status/invoice_id/invoice_status (columnas derivadas que el repositorio
// agrega por JOIN solo para lectura -- ver FLOW_STATUS_SELECT en workOrderRepository
// -- reenviarlas rompe el UPDATE porque no existen en la tabla work_orders).
export async function update(id, { items, client_name, created_at, updated_at,
  report_id, report_status, quote_status, invoice_id, invoice_status, ...data }) {
  const existing = await workOrderRepository.findById(id);
  if (!existing) throw new ApiError(404, 'Orden de trabajo no encontrada');
  // El numero es editable (se copia el de la orden fisica); no puede repetirse ni quedar vacio.
  if (data.number !== undefined) {
    if (String(data.number).trim() === existing.number) delete data.number;
    else data.number = await numberingService.assertNumberAvailable(data.number, id, { findByNumber: workOrderRepository.findIdByNumber, label: 'una orden de trabajo' });
  }
  if (data.quote_id === '') data.quote_id = null;
  if (data.machine_id === '') data.machine_id = null;
  if (data.project_id === '') data.project_id = null;
  if (data.received_at === '') data.received_at = null;
  if (data.delivery_at === '') data.delivery_at = null;
  normalizePostPricing(data);
  normalizePaperForm(data);
  await syncProjectText(data);
  return workOrderRepository.update(id, data, items);
}

// Cambia solo el estado de una orden (ej. de "recibido" a "en_proceso").
export async function updateStatus(id, status) {
  const existing = await workOrderRepository.findById(id);
  if (!existing) throw new ApiError(404, 'Orden de trabajo no encontrada');
  return workOrderRepository.update(id, { status });
}

// Elimina una orden de trabajo. Se rechaza con un motivo explicito si tiene una
// factura asociada (fk_invoices_order es RESTRICT a proposito: una orden facturada
// tiene historial fiscal real detras y no debe poder borrarse). El resto de las
// tablas hijas (items, reporte y sus fotos/material, documentos adjuntos) cascadean
// solas al hacer el DELETE, asi que no hace falta revisarlas aqui.
export async function remove(id) {
  const existing = await workOrderRepository.findById(id);
  if (!existing) throw new ApiError(404, 'Orden de trabajo no encontrada');
  if (existing.invoice_id) {
    const invoice = await invoiceRepository.findById(existing.invoice_id);
    throw new ApiError(409, `No se puede eliminar la orden: tiene la factura No. ${invoice.number} asociada.`);
  }
  return workOrderRepository.remove(id);
}
