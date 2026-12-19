/**
 * En palabras simples: este archivo es el que "dibuja" y arma los
 * documentos PDF que la gente descarga desde el sistema: la cotizacion, la
 * orden de trabajo, la factura y el reporte de trabajo. Cada funcion
 * `generar...PDF` recibe los datos de un registro (por ejemplo una
 * cotizacion) y devuelve el documento PDF ya armado, con el logo, colores
 * y formato de Taller AEG.
 *
 * El codigo de cada funcion tiene mucha repeticion porque va posicionando
 * cajas y texto punto por punto (coordenadas x/y) para que el PDF se vea
 * ordenado; no hace falta entender cada linea, solo las secciones grandes
 * marcadas con comentarios (encabezado, datos del cliente, tabla de items,
 * totales, pie de pagina, firmas).
 */
import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { UPLOADS_DIR } from '../middleware/upload.middleware.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Junta el PDF en memoria en vez de mandarlo a la respuesta HTTP.
 *
 * Las funciones `generar...PDF` devuelven un documento de pdfkit pensado para
 * hacerle `.pipe(res)` y que el navegador lo descargue. Cuando el PDF hay que
 * ADJUNTARLO a un correo no hay a donde canalizarlo, asi que se recogen los
 * pedazos y se devuelven como un solo Buffer. Ojo: llama a `doc.end()` por
 * dentro, asi que quien la use no debe llamarlo tambien.
 */
export function pdfABuffer(doc) {
  return new Promise((resolve, reject) => {
    const pedazos = [];
    doc.on('data', (p) => pedazos.push(p));
    doc.on('end', () => resolve(Buffer.concat(pedazos)));
    doc.on('error', reject);
    doc.end();
  });
}
// Colores de marca de Taller AEG usados en todos los PDF (azul marino,
// naranja) y algunos tonos neutros de apoyo (gris, negro, blanco).
const AZUL = '#0C1733';
const AZUL_MED = '#16285C';
const NARANJA = '#E8551C';
const GRIS = '#64748b';
const NEGRO = '#1e293b';
const BLANCO = '#ffffff';

// ── DATOS DEL TALLER ──────────────────────────────────────────────────
// Todos los generadores reciben como segundo parametro la configuracion del
// sistema (`settings`, de services/settingsService.js) para imprimir el nombre,
// direccion y telefono reales del taller — antes estaban escritos a mano aqui,
// con un telefono de relleno ("0000-0000"). Se editan en la pantalla
// Configuracion > Configuracion general.
//
// Estos valores de respaldo son los que estaban escritos a mano antes: si a un
// generador no se le pasa la configuracion, el PDF sale igual que siempre en vez
// de salir con campos vacios.
const EMPRESA_FALLBACK = {
  company_name: 'CENTRO DE SERVICIO AEG',
  company_tagline: 'CENTRO DE SERVICIOS INDUSTRIALES',
  company_slogan: 'Desde el año 2000, solidez, innovación y servicio',
  company_address: 'Guatemala, Guatemala',
  company_phone: '(+502) 5502-5055',
  company_mobile: '',
  company_email: '',
  company_nit: '',
  quote_valid_days: 15,
};

const empresa = (settings) => ({ ...EMPRESA_FALLBACK, ...(settings || {}) });

// ── ARCHIVOS QUE SE EMBEBEN EN EL PDF ─────────────────────────────────
/**
 * Devuelve la ruta EN DISCO de una foto o firma, que es lo unico que `pdfkit`
 * sabe embeber (no sabe abrir una URL).
 *
 * `locales` es el mapa que arma `lib/mediaUrl.js#prepararLocales` antes de
 * llamar al generador: trae ya bajadas a un temporal las imagenes que viven en
 * Google Cloud Storage, y resueltas contra la carpeta de siempre las que aun
 * viven en el disco del servidor. Si un archivo no esta (se borro, fallo la
 * bajada), se devuelve null y quien dibuja pinta el recuadro gris de siempre en
 * vez de romper el PDF entero.
 */
function archivoLocal(valor, locales) {
  if (!valor) return null;
  if (locales && locales.has(valor)) return locales.get(valor);
  if (typeof valor === 'string' && valor.startsWith('/uploads/')) {
    return join(UPLOADS_DIR, valor.replace('/uploads/', ''));
  }
  return null;
}

// Alto que ocupa un texto dentro de un ancho dado (para no encimar lo que se dibuja debajo).
function altoTexto(doc, texto, ancho, size = 9, font = 'Helvetica') {
  doc.font(font).fontSize(size);
  return doc.heightOfString(String(texto ?? ''), { width: ancho });
}

// Tamano de letra mas grande (entre `max` y `min`) con el que `texto` cabe en UNA linea de `ancho`.
function tamanoAjustado(doc, texto, font, max, min, ancho) {
  let size = max;
  doc.font(font);
  while (size > min) {
    doc.fontSize(size);
    if (doc.widthOfString(String(texto ?? '')) <= ancho) break;
    size -= 0.5;
  }
  return size;
}

// Dibuja el bloque de datos del taller dentro de la banda azul del encabezado (la misma en los
// PDF). El nombre ocupa el ancho completo de la primera fila (se achica si es largo en vez de
// pisar el titulo del documento, que va debajo a la derecha) y los demas datos van en una columna
// angosta a la izquierda; lo que no cabe se corta con "…" en vez de invadir la columna derecha.
function dibujarDatosEmpresa(doc, cfg, x = 160) {
  const nombre = String(cfg.company_name || '');
  const sizeNombre = tamanoAjustado(doc, nombre, 'Helvetica-Bold', 18, 10, 390);
  doc.fillColor(BLANCO).fontSize(sizeNombre).font('Helvetica-Bold')
     .text(nombre, x, 18, { width: 390, height: sizeNombre + 3, ellipsis: true });
  doc.fontSize(9).font('Helvetica');
  let y = 42;
  const linea = (texto) => {
    if (!texto) return;
    doc.text(texto, x, y, { width: 185, height: 11, ellipsis: true });
    y += 13;
  };
  linea(cfg.company_tagline);
  linea(cfg.company_address);
  linea([
    cfg.company_phone && 'Tel: ' + cfg.company_phone,
    cfg.company_mobile && 'Cel: ' + cfg.company_mobile,
  ].filter(Boolean).join('   '));
  linea(cfg.company_nit && 'NIT: ' + cfg.company_nit);
  linea(cfg.company_email);
}

// Banda azul del encabezado de TODOS los PDF: logo, datos del taller y, a la derecha, el titulo del
// documento con su numero y hasta dos lineas de fechas/referencias. El titulo se achica solo si es
// largo ("REPORTE DE TRABAJO") y va debajo de la fila del nombre del taller: en la misma fila no
// caben los dos cuando el nombre es largo.
function dibujarEncabezado(doc, cfg, { titulo, numero, lineas = [] }) {
  const W = doc.page.width;
  doc.rect(0, 0, W, 110).fill(AZUL);
  try {
    doc.image(join(__dirname, '../assets/logo.jpeg'), 40, 15, { height: 75 });
  } catch (e) {}
  dibujarDatosEmpresa(doc, cfg);

  const sizeTitulo = tamanoAjustado(doc, titulo, 'Helvetica-Bold', 18, 11, 200);
  doc.fontSize(sizeTitulo).font('Helvetica-Bold').fillColor(NARANJA)
     .text(titulo, 350, 44, { width: 200, align: 'right', lineBreak: false });
  const yNumero = 44 + sizeTitulo + 5;
  doc.fontSize(12).font('Helvetica').fillColor(BLANCO)
     .text('No. ' + numero, 350, yNumero, { width: 200, align: 'right', height: 14, ellipsis: true });
  lineas.forEach((texto, i) => {
    doc.fontSize(8).fillColor('#94a3b8')
       .text(texto, 350, yNumero + 17 + i * 11, { width: 200, align: 'right', height: 10, ellipsis: true });
  });
}

// Una fila de tabla de items (cotizacion / factura): la descripcion puede ocupar varias lineas, asi
// que la fila crece con ella (antes era de alto fijo y la segunda linea quedaba cortada) y salta de
// pagina si ya no cabe. Devuelve la nueva posicion vertical.
function filaItem(doc, y, { L, R, CW }, { idx, par, descripcion, cantidad, precio, subtotal, gris = false }) {
  const alto = Math.max(15, altoTexto(doc, descripcion, CW - 220, 8) + 8);
  if (y + alto > doc.page.height - 50) { doc.addPage({ margin: 0 }); y = 40; }
  doc.rect(L, y, CW, alto).fill(idx % 2 === 0 ? par : BLANCO);
  doc.fillColor(gris ? '#94a3b8' : NEGRO).fontSize(8).font('Helvetica')
     .text(descripcion, L + 8, y + 4, { width: CW - 220 })
     .text(cantidad, R - 175, y + 4, { width: 45, align: 'center' })
     .text(precio, R - 125, y + 4, { width: 65, align: 'right' })
     .text(subtotal, R - 55, y + 4, { width: 55, align: 'right' });
  return y + alto + 1;
}

// Texto de contacto que va en su propio renglon, centrado y a todo lo ancho, en
// el pie de pagina (el nombre ya aparece en el encabezado y, en orden/reporte,
// tambien a la izquierda del pie — aqui solo direccion y telefono). Antes iba
// comprimido en una columna angosta junto a otro texto y la direccion real del
// taller (mas larga que el dato de relleno con el que se probo originalmente)
// se cortaba con "...": ahora el pie tiene su propio renglon a todo lo ancho,
// con espacio de sobra para address+telefono reales.
const pieEmpresa = (cfg) => {
  const telefonos = [
    cfg.company_phone && 'Tel: ' + cfg.company_phone,
    cfg.company_mobile && 'Cel: ' + cfg.company_mobile,
  ].filter(Boolean).join('   ');
  return [cfg.company_address, telefonos].filter(Boolean).join('   |   ');
};

// Arma el PDF de una COTIZACION: muestra los datos del cliente, la lista
// de equipos con su mano de obra y repuestos cotizados, y los totales
// (subtotal, descuento, total). Es el documento que se le entrega al
// cliente antes de aceptar el trabajo.
export function generarCotizacionPDF(quote, settings, { conDescuento = false } = {}) {
  const cfg = empresa(settings);
  const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: true });
  const W = doc.page.width;
  const L = 40;
  const R = W - 40;
  const CW = R - L;

  // ── HEADER ──────────────────────────────────────────────
  const fechaDoc = quote.date ? new Date(quote.date).toLocaleDateString('es-GT') : '-';
  const validaDoc = quote.valid_until ? new Date(quote.valid_until).toLocaleDateString('es-GT') : '-';
  dibujarEncabezado(doc, cfg, { titulo: 'COTIZACION', numero: quote.number || '0001', lineas: ['Fecha: ' + fechaDoc, 'Valida hasta: ' + validaDoc] });

  let y = 122;

  // ── DATOS DEL CLIENTE ────────────────────────────────────
  doc.rect(L, y, CW, 20).fill(AZUL_MED);
  doc.fillColor(BLANCO).fontSize(9).font('Helvetica-Bold')
     .text('DATOS DEL CLIENTE', L + 8, y + 6);
  y += 26;

  doc.fillColor(NEGRO).fontSize(9).font('Helvetica-Bold').text('Cliente:', L, y);
  doc.font('Helvetica').text(quote.client_name || '-', L + 55, y, { width: CW - 55 });
  y += Math.max(14, altoTexto(doc, quote.client_name || '-', CW - 55) + 2);

  if (quote.project_name) {
    doc.font('Helvetica-Bold').text('Proyecto:', L, y);
    doc.font('Helvetica').text(quote.project_name, L + 55, y, { width: CW - 55 });
    y += Math.max(14, altoTexto(doc, quote.project_name, CW - 55) + 2);
  }

  if (quote.work_type) {
    doc.font('Helvetica-Bold').text('Trabajo:', L, y);
    doc.font('Helvetica').text(quote.work_type, L + 55, y, { width: CW - 55 });
    y += Math.max(14, altoTexto(doc, quote.work_type, CW - 55) + 2);
  }
  if (quote.observations) {
    doc.font('Helvetica-Bold').text('Observaciones:', L, y);
    doc.font('Helvetica').text(quote.observations, L + 95, y, { width: CW - 95 });
    y += Math.max(14, altoTexto(doc, quote.observations, CW - 95) + 2);
  }
  y += 10;

  // ── EQUIPOS ──────────────────────────────────────────────
  const equipments = quote.equipment_data || [];
  const items = quote.items || [];

  equipments.forEach((eq, ei) => {
    if (y > 680) { doc.addPage({ margin: 0 }); y = 40; }

    doc.rect(L, y, CW, 20).fill(NARANJA);
    const eqTitle = eq.name || ('Equipo ' + (ei + 1));
    const eqSub = [eq.brand, eq.model, eq.serial].filter(Boolean).join(' - ');
    doc.fillColor(BLANCO).fontSize(9).font('Helvetica-Bold')
       .text(eqTitle + (eqSub ? '   |   ' + eqSub : ''), L + 8, y + 6, { width: CW - 16 });
    y += 24;

    const laborItems = items.filter(i => i.equipment_index === ei && i.item_type === 'labor');
    if (laborItems.length > 0) {
      doc.rect(L, y, CW, 17).fill('#1e3a5f');
      doc.fillColor(BLANCO).fontSize(8).font('Helvetica-Bold')
         .text('MANO DE OBRA', L + 8, y + 5)
         .text('CANT.', R - 175, y + 5, { width: 45, align: 'center' })
         .text('PRECIO UNIT.', R - 125, y + 5, { width: 65, align: 'right' })
         .text('SUBTOTAL', R - 55, y + 5, { width: 55, align: 'right' });
      y += 19;
      laborItems.forEach((item, idx) => {
        y = filaItem(doc, y, { L, R, CW }, {
          idx, par: '#f1f5f9', descripcion: item.description || '-',
          cantidad: Number(item.quantity).toFixed(2), precio: 'Q ' + Number(item.unit_price).toFixed(2), subtotal: 'Q ' + Number(item.subtotal).toFixed(2),
        });
      });
    }

    const partItems = items.filter(i => i.equipment_index === ei && i.item_type === 'part');
    if (partItems.length > 0) {
      y += 3;
      doc.rect(L, y, CW, 17).fill('#1a4731');
      doc.fillColor(BLANCO).fontSize(8).font('Helvetica-Bold')
         .text('REPUESTOS', L + 8, y + 5)
         .text('CANT.', R - 175, y + 5, { width: 45, align: 'center' })
         .text('PRECIO UNIT.', R - 125, y + 5, { width: 65, align: 'right' })
         .text('SUBTOTAL', R - 55, y + 5, { width: 55, align: 'right' });
      y += 19;
      partItems.forEach((item, idx) => {
        const sinStock = Number(item.unit_price) === 0;
        y = filaItem(doc, y, { L, R, CW }, {
          idx, par: '#f0fdf4', gris: sinStock, descripcion: (item.description || '-') + (sinStock ? ' (sin precio)' : ''),
          cantidad: Number(item.quantity).toFixed(2), precio: sinStock ? '-' : 'Q ' + Number(item.unit_price).toFixed(2), subtotal: sinStock ? '-' : 'Q ' + Number(item.subtotal).toFixed(2),
        });
      });
    }

    const eqSubtotal = [...laborItems, ...partItems].reduce((s, i) => s + Number(i.subtotal), 0);
    doc.rect(L, y, CW, 17).fill('#f1f5f9');
    doc.fillColor(GRIS).fontSize(8).font('Helvetica-Bold')
       .text('Subtotal equipo:', R - 175, y + 5, { width: 120, align: 'right' })
       .text('Q ' + eqSubtotal.toFixed(2), R - 55, y + 5, { width: 55, align: 'right' });
    y += 22;
  });

  // ── TOTALES ──────────────────────────────────────────────
  if (y > 700) { doc.addPage({ margin: 0 }); y = 40; }
  y += 6;
  doc.moveTo(L, y).lineTo(R, y).strokeColor('#e2e8f0').stroke();
  y += 10;

  // "Sin descuento" (el valor por defecto) imprime la cotizacion a precio completo:
  // sin la linea de descuento y con el total igual al subtotal. Solo es de
  // presentacion -- el descuento sigue guardado tal cual en la cotizacion.
  const subtotal = Number(quote.subtotal) || 0;
  const discount = conDescuento ? (Number(quote.discount) || 0) : 0;
  const total = conDescuento ? (Number(quote.total) || 0) : subtotal;

  doc.fillColor(NEGRO).fontSize(9).font('Helvetica')
     .text('Subtotal:', R - 200, y, { width: 125, align: 'right' })
     .text('Q ' + subtotal.toFixed(2), R - 70, y, { width: 70, align: 'right' });
  y += 16;

  if (discount > 0) {
    doc.text('Descuento:', R - 200, y, { width: 125, align: 'right' })
       .text('- Q ' + discount.toFixed(2), R - 70, y, { width: 70, align: 'right' });
    y += 16;
  }

  doc.rect(R - 200, y, 200, 26).fill(NARANJA);
  doc.fillColor(BLANCO).fontSize(11).font('Helvetica-Bold')
     .text('TOTAL:', R - 200, y + 8, { width: 100, align: 'right' })
     .text('Q ' + total.toFixed(2), R - 96, y + 8, { width: 88, align: 'right' });
  y += 36;

  // ── PIE DE PÁGINA ─────────────────────────────────────────
  const pageH = doc.page.height;
  doc.rect(0, pageH - 46, W, 46).fill(AZUL);
  doc.fillColor('#94a3b8').fontSize(7).font('Helvetica')
     .text('Esta cotizacion tiene validez de ' + cfg.quote_valid_days + ' dias a partir de la fecha de emision.', L, pageH - 38, { width: CW, height: 9, ellipsis: true })
     .text(pieEmpresa(cfg), L, pageH - 26, { width: CW, height: 9, ellipsis: true, align: 'center' });
  doc.fillColor(NARANJA).fontSize(8).font('Helvetica-Bold')
     .text(cfg.company_slogan, L, pageH - 13, { width: CW, height: 10, ellipsis: true, align: 'center' });

  return doc;
}

// Arma el PDF de una ORDEN DE TRABAJO: el talonario fisico A.E.G., campo por campo
// y en el mismo orden del papel (ver frontend/src/lib/workOrderTalonario.js, que es
// la misma definicion del lado de la pantalla). Muestra solo lo que esta marcado o
// lleno. A proposito NO muestra precios (eso es del modulo de Cotizaciones/
// Facturacion) — ver nota en backend/CLAUDE.md: aqui nunca se lee
// torno_price/torno_price_2/parts_price/labor_price.
const TALONARIO_WORK = [
  ['rebobinado', 'Rebobinado'], ['cambio_conexion', 'Cambio conexión'], ['calculo_voltaje', 'Cálculo de voltaje'],
  ['mantenimiento', 'Mantenimiento'], ['extraccion_humedad', 'Extracción de humedad'],
];
// Extraccion de lodo lleva CANTIDAD por renglon (no casilla de si/no), guardada en
// work_orders.lodo_items como [{key, quantity}] -- ver 065_work_orders_lodo_items.sql.
const LODO_ROWS = [
  ['extraccion_lodo_8m3', 'Extracción de lodo 8 mts³'], ['extraccion_lodo_12m3', 'Extracción de lodo 12 mts³'],
  ['limpieza_manual', 'Limpieza manual'], ['camion_vactor', 'Camión Vactor'],
  ['tonel_cloro', 'Tonel de cloro'], ['pastillas_cloro', 'Pastillas de cloro'],
  ['caneca_bacterias', 'Canecas de bacterias'],
];
const EQUIPMENT_LABELS = {
  motor_trifasico: 'Motor trifásico', motor_monofasico: 'Motor monofásico', motor_ventilador: 'Motor ventilador',
  motor_reductor: 'Motor reductor', bomba_sumergible: 'Bomba sumergible', bomba_centrifuga: 'Bomba centrífuga',
  blower: 'Blower', generador: 'Generador',
};
const AIREADOR_LABELS = { '1.5Kw': '1.5 Kw', '2Hp': '2Hp', '2.2Kw': '2.2 Kw', '3Hp': '3Hp', '3.7Kw': '3.7 Kw', '5Hp': '5Hp' };
const LEGACY_EQUIPMENT = {
  'motor:trifasico': 'motor_trifasico', 'motor:monofasico': 'motor_monofasico', 'motor:ventilador': 'motor_ventilador',
  'motor:reductor': 'motor_reductor', 'bomba:sumergible': 'bomba_sumergible', 'bomba:centrifuga': 'bomba_centrifuga',
};
const PUMP_SEAL_TYPE_LABELS = { viton: 'Vitón', nitrilo: 'Nitrilo', conico: 'Cónico' };
const PHYSICAL_PART_LABELS = { variador: 'Variador', estator: 'Estator', rotor: 'Rotor', otros: 'Otros' };
const SCREW_ROWS = [
  ['Motor', 'Tornillos de motor'], ['Tolva', 'Tornillos de tolva'], ['Caja de conexión', 'Tornillos de caja de conexión'],
  ['Tapa de conexión', 'Tornillos de tapa de conexión'], ['Bornera', 'Tornillos de bornera'], ['Bomba', 'Tornillos de bomba'],
  ['Retén cojinete delantero', 'Tornillos Reten. coj. delantero'], ['Retén cojinete trasero', 'Tornillos Reten. coj. trasero'],
  ['Impulsor', 'Tornillo Impulsor'], ['Turbina', 'Tornillo Turbina'], ['Castigadores de polea', 'Castigadores de polea'],
  ['Roldanas tornillo impulsor', 'Roldanas tornillo impulsor'], ['Tuercas', 'Tuercas'], ['Washas', 'Washas'],
];
const MEASUREMENT_LINE_FIELDS = [
  ['insulation', 'Medición de aislamiento'],
  ['ohms', 'Medición de OHMS'],
  ['amperage', 'Medición de amperaje'],
];

// Acepta el tipo de equipo en el formato nuevo (casillas) o en el viejo (categoria + subtipos).
function etiquetasEquipo(et, extra = {}) {
  const e = et && typeof et === 'object' ? et : {};
  const tipos = [];
  let aireadores = Array.isArray(e.aireador_sizes) ? e.aireador_sizes : [];
  let turbinaKw = e.turbina_kw || '';
  if ('category' in e) {
    if (e.category === 'blower') tipos.push('blower');
    if (e.category === 'generador') tipos.push('generador');
    for (const s of e.subtypes || []) if (LEGACY_EQUIPMENT[`${e.category}:${s}`]) tipos.push(LEGACY_EQUIPMENT[`${e.category}:${s}`]);
    aireadores = e.category === 'aireador' && e.aireador_size ? [e.aireador_size] : [];
    if (e.category !== 'turbina') turbinaKw = '';
  } else {
    tipos.push(...(Array.isArray(e.subtypes) ? e.subtypes : []));
  }
  return {
    tipos: tipos.map((t) => extra[t] || EQUIPMENT_LABELS[t] || t),
    aireadores: aireadores.map((a) => AIREADOR_LABELS[a] || a),
    turbinaKw, turbinaHp: e.turbina_hp || '',
  };
}
// Conexion y temperatura: tres cajas (L1/L2/L3) en el formato nuevo, un solo texto en el viejo.
const triple = (v) => (v && typeof v === 'object' ? v : { l1: v || '', l2: '', l3: '' });

const ESTADOS_ORDEN_TRABAJO = {
  recibido: 'Recibido', en_proceso: 'En Proceso', listo: 'Listo', entregado: 'Entregado',
  garantia: 'Garantía', devolucion: 'Devolución',
  // Estados de la Orden de Servicio (que usa este mismo formato).
  programada: 'Programada', completada: 'Completada', cancelada: 'Cancelada',
};

// La Orden de Trabajo y la Orden de Servicio comparten el mismo formulario (el talonario
// fisico), asi que comparten este PDF. La de Servicio ademas imprime las firmas
// capturadas en pantalla (`firmas`) y su propio titulo/pie.
// `tiposEquipo`: mapa codigo -> nombre de los tipos de equipo del catalogo (los creados desde
// Configuracion no estan en la lista fija de aqui abajo).
export function generarOrdenTrabajoPDF(order, settings, tiposEquipo = {}) {
  const titulo = order.order_kind === 'ptar' ? 'ORDEN DE TRABAJO - PTAR' : 'ORDEN DE TRABAJO';
  return armarTalonarioPDF(order, settings, { titulo, pie: 'Orden de Trabajo', tiposEquipo });
}

export function generarOrdenServicioPDF(order, settings, locales = null, tiposEquipo = {}) {
  return armarTalonarioPDF(order, settings, { titulo: 'ORDEN DE SERVICIO', pie: 'Orden de Servicio', firmas: true, locales, tiposEquipo });
}

function armarTalonarioPDF(order, settings, { titulo, pie, firmas = false, locales = null, tiposEquipo = {} }) {
  const cfg = empresa(settings);
  const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: true });
  const W = doc.page.width;
  const L = 40;
  const R = W - 40;
  const CW = R - L;
  const col2 = L + CW / 2;

  const ensureSpace = (needed) => {
    if (y + needed > doc.page.height - 50) { doc.addPage({ margin: 0 }); y = 40; }
  };
  const sectionHeader = (title, color = AZUL_MED) => {
    ensureSpace(26 + 30);
    doc.rect(L, y, CW, 20).fill(color);
    doc.fillColor(BLANCO).fontSize(9).font('Helvetica-Bold').text(title, L + 8, y + 6);
    y += 26;
  };
  // Cada fila mide lo que ocupe su valor mas alto (un cliente o proyecto largo se parte en dos
  // lineas): finFila() baja lo que corresponda. Con un alto fijo de 14 el texto partido se
  // encimaba con la fila de abajo.
  let filaAlto = 14;
  const field = (label, value, x, labelW) => {
    const ancho = CW / 2 - labelW - 10;
    doc.fillColor(NEGRO).fontSize(9).font('Helvetica-Bold').text(label, x, y);
    doc.font('Helvetica').text(value || '-', x + labelW, y, { width: ancho });
    filaAlto = Math.max(filaAlto, altoTexto(doc, value || '-', ancho) + 3);
  };
  const finFila = () => { y += filaAlto; filaAlto = 14; };
  // Una fila con dos campos (izquierda / derecha); la fila solo se imprime si alguno tiene dato.
  const fila = (a, b, labelWA = 110, labelWB = 110) => {
    if (!a[1] && !(b && b[1])) return;
    ensureSpace(14);
    field(a[0], a[1], L, labelWA);
    if (b) field(b[0], b[1], col2, labelWB);
    finFila();
  };
  const threeColList = (items) => {
    if (!items.length) return;
    const cols3 = Math.floor(CW / 3);
    ensureSpace(Math.ceil(items.length / 3) * 14);
    items.forEach((label, idx) => {
      const col = idx % 3;
      const px = L + col * cols3;
      doc.fillColor(NEGRO).fontSize(8).font('Helvetica').text('- ' + label, px, y, { width: cols3 - 10 });
      if (col === 2 || idx === items.length - 1) y += 14;
    });
  };
  const yesNo = (v) => (v === 'si' ? 'Sí' : v === 'no' ? 'No' : null);
  const marcados = (lista, valores) => lista.filter(([k]) => valores.includes(k)).map(([, label]) => label);

  // ── ENCABEZADO ───────────────────────────────────────────
  const fechaRecibido = order.received_at ? new Date(order.received_at).toLocaleDateString('es-GT') : '-';
  const fechaEntrega = order.delivery_at ? new Date(order.delivery_at).toLocaleDateString('es-GT') : '-';
  dibujarEncabezado(doc, cfg, { titulo, numero: order.number || '0001', lineas: ['Recibido: ' + fechaRecibido, 'Entrega: ' + fechaEntrega] });

  let y = 122;

  const statusLabel = ESTADOS_ORDEN_TRABAJO[order.status] || order.status || '-';
  const fechaProximo = order.next_service_at ? new Date(order.next_service_at).toLocaleDateString('es-GT') : null;
  const isPtar = order.order_kind === 'ptar';

  // ── DATOS GENERALES (encabezado del talonario) ───────────
  sectionHeader('INFORMACION GENERAL');
  field('Cliente:', order.client_name, L, 60);
  field('Estado:', statusLabel, col2, 50);
  finFila();
  // "Codigo" y "Maquina del cliente" no aplican a una OT PTAR (son pozos, no equipo con
  // ficha propia en el sistema -- ver GeneralTab en TalonarioSections.jsx).
  if (isPtar) fila(['Proyecto:', order.project], null, 60);
  else fila(['Código:', order.code], ['Proyecto:', order.project], 60, 60);
  fila(['Autorizado por:', order.authorized_by], ['Próximo servicio:', fechaProximo], 90, 100);
  y += 6;

  // ── TRABAJO A REALIZAR (+ aireadores, turbina y tipo de equipo) ──
  sectionHeader('TRABAJO A REALIZAR', NARANJA);
  const workTypes = Array.isArray(order.work_types) ? order.work_types : [];
  // Rebobinado/cambio de conexion/calculo de voltaje/extraccion de humedad son tareas de
  // reparacion de motor electrico: no aplican a una OT PTAR (bombas/extraccion de lodo).
  if (!isPtar) threeColList(marcados(TALONARIO_WORK, workTypes));
  // Aireadores/Turbina y Tipo de equipo son equipo de motores -- no aplican a una OT PTAR
  // (mantenimiento de pozos, sin equipo propio que clasificar).
  if (!isPtar) {
    const eq = etiquetasEquipo(order.equipment_type, tiposEquipo);
    if (eq.aireadores.length) fila(['Aireadores:', eq.aireadores.join(', ')], null, 75);
    fila(['Turbina Kw:', eq.turbinaKw], ['Turbina Hp:', eq.turbinaHp], 75, 75);
    if (eq.tipos.length) {
      ensureSpace(14);
      doc.fillColor(NEGRO).fontSize(9).font('Helvetica-Bold').text('Tipo de equipo:', L, y);
      y += 14;
      threeColList(eq.tipos);
    }
  }
  y += 6;

  // ── EXTRACCIÓN DE LODO (solo OT PTAR; una OT Motores no la usa) ──
  const lodoItemsAll = Array.isArray(order.lodo_items) ? order.lodo_items : [];
  const lodoConCantidad = LODO_ROWS.filter(([key]) => String(lodoItemsAll.find((i) => i.key === key)?.quantity || '').trim() !== '');
  if (lodoConCantidad.length || order.sludge_trucks_count || order.oxygen_measurement || order.sludge_measurement) {
    sectionHeader('EXTRACCIÓN DE LODO', NARANJA);
    doc.fontSize(8);
    const lcCols = Math.floor(CW / 2);
    lodoConCantidad.forEach(([key, label], idx) => {
      const row = lodoItemsAll.find((i) => i.key === key) || {};
      const col = idx % 2;
      const px = L + col * lcCols;
      if (col === 0) ensureSpace(13);
      doc.fillColor(NEGRO).font('Helvetica-Bold').text(label + ':', px, y, { width: lcCols - 60 });
      doc.font('Helvetica').text(row.quantity || '-', px + lcCols - 55, y, { width: 50 });
      if (col === 1 || idx === lodoConCantidad.length - 1) y += 13;
    });
    doc.fontSize(9);
    if (lodoConCantidad.length) y += 3;
    fila(['No. de camiones:', order.sludge_trucks_count], ['Medición de oxígeno:', order.oxygen_measurement], 100, 110);
    fila(['Medición de lodo:', order.sludge_measurement], null, 100);
    y += 6;
  }

  // ── FISICO / TORNO (solo OT Motores: una OT PTAR no desarma motores) ──
  if (!isPtar) {
    sectionHeader('FÍSICO / TORNO', NARANJA);
    const physicalParts = Array.isArray(order.physical_parts) ? order.physical_parts : [];
    threeColList(physicalParts.map((p) => PHYSICAL_PART_LABELS[p] || p));
    fila(['Cojinete 1 No.:', order.bearings_count], ['Medida 1 (mm):', order.bearings_mm], 90, 100);
    fila(['Cojinete 2 No.:', order.bearings_count_2], ['Medida 2 (mm):', order.bearings_mm_2], 90, 100);
    fila(['Retenedores No.:', order.retainers_count], null, 100);
    fila(['Torno:', order.lathe_note], ['Rectificar eje (mm):', order.shaft_rectify_mm], 45, 115);
    fila(['Tapa delantera (mm):', order.front_cover_mm], ['Tapa trasera (mm):', order.rear_cover_mm], 115, 105);
    fila(['Camisa sello (mm):', order.seal_liner_mm], ['Perforación ventilador (mm):', order.fan_hole_mm], 105, 145);
    fila(['Otros:', order.physical_other], null, 45);
    y += 6;
  }

  // ── DATOS DEL EQUIPO ("ficha" del motor/bomba) -- no aplica a una OT PTAR ──
  if (!isPtar) {
    sectionHeader('DATOS DEL EQUIPO');
    const equipoFields = [
      ['HP:', order.hp, 30], ['Kw:', order.kw, 30], ['Volt.:', order.voltage, 40], ['Amp.:', order.amperage, 40],
      ['Marca:', order.brand, 45], ['RPM:', order.rpm, 40],
      ['Modelo:', order.model, 50], ['Frame:', order.frame, 45],
      ['Bomba marca:', order.pump_brand, 80], ['Serie:', order.serial, 40],
      ['Impeller:', order.pump_impeller, 55], ['B.M.:', order.pump_bm, 35],
      ['Medida de sello:', order.pump_seal_size, 90],
      ['Tipo de sello:', PUMP_SEAL_TYPE_LABELS[order.pump_seal_type] || order.pump_seal_type, 80],
    ];
    for (let i = 0; i < equipoFields.length; i += 2) {
      const [l1, v1, w1] = equipoFields[i];
      const next = equipoFields[i + 1];
      fila([l1, v1], next ? [next[0], next[1]] : null, w1, next ? next[2] : undefined);
    }
  }
  if (order.reported_problem) {
    ensureSpace(24);
    doc.fillColor(NEGRO).font('Helvetica-Bold').fontSize(9).text('Falla o problema:', L, y);
    doc.font('Helvetica').text(order.reported_problem, L + 100, y, { width: CW - 100 });
    y += doc.heightOfString(order.reported_problem, { width: CW - 100 }) + 6;
  }
  y += 6;

  // ── MEDICION ─────────────────────────────────────────────
  const drawMeasurementBlock = (title, raw, variant) => {
    const m = raw || {};
    ensureSpace(175); // el bloque de medicion completo (~9 filas) no se parte entre dos paginas
    sectionHeader(title, NARANJA);
    doc.fontSize(9);
    const tres = (label, valor) => {
      const t = triple(valor);
      ensureSpace(13);
      doc.fillColor(NEGRO).font('Helvetica-Bold').text(label + ':', L, y, { width: 150 });
      doc.font('Helvetica').text('L1: ' + (t.l1 || '-') + '   L2: ' + (t.l2 || '-') + '   L3: ' + (t.l3 || '-'), L + 150, y, { width: CW - 150 });
      y += 13;
    };
    for (const [key, label] of MEASUREMENT_LINE_FIELDS) tres(label, m[key]);
    ensureSpace(13);
    field('Voltaje aplicado:', m.applied_voltage ? m.applied_voltage + ' V' : null, L, 105);
    field('Medición de tierra:', yesNo(m.ground), col2, 110);
    y += 13;
    // "Conexión" es un solo valor (ej. "Triángulo"), no L1/L2/L3 como el resto -- una orden
    // vieja puede haberlo guardado como {l1,l2,l3} por error; en ese caso se imprime l1.
    ensureSpace(13);
    field('Conexión:', typeof m.connection === 'object' ? (m.connection?.l1 || null) : (m.connection || null), L, 90);
    y += 13;
    tres('Medición de temperatura', m.temperature);
    ensureSpace(13);
    field('Distancia polea:', m.pulley_distance, L, 90);
    field('Distancia acople:', m.coupling_distance, col2, 100);
    y += 13;
    ensureSpace(13);
    if (variant === 'intake') {
      field('Distancia turbina:', m.turbine_distance, L, 100);
      field('Balanceo Rotor:', yesNo(m.balance_rotor), col2, 90);
      y += 13;
      ensureSpace(13);
      field('Balanceo Turbina:', yesNo(m.balance_turbine), L, 100);
      y += 13;
    } else {
      field('Distancia turbina:', m.turbine_distance, L, 100);
      field('Alambre:', m.wire_type === 'ultrashield' ? 'UltraShield' : m.wire_type === 'normal' ? 'Normal' : null, col2, 55);
      y += 13;
    }
    y += 6;
  };
  // Mediciones electricas, componentes recibidos y tornillos: solo OT Motores
  // (ver nota de "FISICO / TORNO" arriba -- una OT PTAR no los usa).
  if (!isPtar) {
    drawMeasurementBlock('MEDICIÓN COMO INGRESA EQUIPO', order.measurement_intake, 'intake');

    // ── COMPONENTES (partes del equipo recibidas) ─────────────
    const partes = (order.items || []).filter(i => i.has_item);
    if (partes.length > 0) {
      sectionHeader('COMPONENTES RECIBIDOS');
      threeColList(partes.map(p => p.name));
      y += 6;
    }

    // ── TORNILLOS ────────────────────────────────────────────
    sectionHeader('TORNILLOS');
    const screws = Array.isArray(order.screws) ? order.screws : [];
    doc.fontSize(8);
    const scCols = Math.floor(CW / 2);
    SCREW_ROWS.forEach(([part, label], idx) => {
      const row = screws.find(s => s.part === part) || {};
      const col = idx % 2;
      const px = L + col * scCols;
      if (col === 0) ensureSpace(13);
      doc.fillColor(NEGRO).font('Helvetica-Bold').text(label + ':', px, y, { width: scCols - 60 });
      doc.font('Helvetica').text(row.quantity || '-', px + scCols - 55, y, { width: 50 });
      if (col === 1 || idx === SCREW_ROWS.length - 1) y += 13;
    });
    doc.fontSize(9);
    y += 6;
  }

  // ── OBSERVACIONES ──────────────────────────────────────────
  sectionHeader('OBSERVACIONES', NARANJA);
  if (order.observations) {
    ensureSpace(20);
    doc.fillColor(NEGRO).font('Helvetica').fontSize(9).text(order.observations, L, y, { width: CW });
    y += doc.heightOfString(order.observations, { width: CW }) + 6;
  }
  ensureSpace(14);
  doc.fillColor('#ef4444').font('Helvetica-Bold').fontSize(8).text('IMPORTANTE: ', L, y, { continued: true })
     .fillColor(NEGRO).font('Helvetica').text('No nos hacemos responsables por equipos recibidos después de 30 días', { width: CW });
  y += 18;

  if (!isPtar) drawMeasurementBlock('MEDICIÓN COMO SE ENTREGA EQUIPO', order.measurement_delivery, 'delivery');

  // ── CIERRE ───────────────────────────────────────────────
  ensureSpace(firmas ? 300 : 215); // el cierre y las firmas van juntos: no dejar solo las lineas de firma en otra pagina
  sectionHeader('CIERRE');
  field('Técnico A.E.G. desarma:', order.tech_disarm, L, 125);
  field('Técnico A.E.G. arma:', order.tech_assemble, col2, 105);
  finFila();
  field('Superv. A.E.G. recibe:', order.supervisor_aeg_receive, L, 115);
  field('Superv. cliente entrega:', order.supervisor_client_deliver, col2, 130);
  finFila();
  field('Superv. A.E.G. entrega:', order.supervisor_aeg_deliver, L, 125);
  field('Superv. cliente recibe:', order.supervisor_client_receive, col2, 125);
  finFila();
  field('Envío:', order.shipping, L, 40);
  field('Cotización #:', order.quotation_number, col2, 75);
  finFila();
  field('DTE #:', order.dte_number, L, 45);
  field('O.C. #:', order.oc_number, col2, 45);
  finFila();
  field('WhatsApp:', order.whatsapp_number, L, 60);
  finFila();
  y += 6;

  // ── FIRMAS ─────────────────────────────────────────────────
  ensureSpace(firmas ? 120 : 60);
  y += 20;
  if (firmas) {
    const sigW = 200;
    const sigH = 70;
    const dibujar = (x, url, nombre, etiqueta) => {
      doc.rect(x, y, sigW, sigH).lineWidth(0.7).strokeColor('#cbd5e1').stroke();
      const filePath = archivoLocal(url, locales);
      if (filePath) {
        try { doc.image(filePath, x + 5, y + 5, { fit: [sigW - 10, sigH - 10], align: 'center', valign: 'center' }); } catch (e) {}
      }
      doc.fillColor(NEGRO).fontSize(8).font('Helvetica')
         .text(nombre || '_______________________', x, y + sigH + 4, { width: sigW, align: 'center' });
      doc.fillColor(GRIS).fontSize(7).font('Helvetica').text(etiqueta, x, y + sigH + 16, { width: sigW, align: 'center' });
    };
    dibujar(L, order.client_signature_url, order.client_signature_name, 'Firma Cliente');
    dibujar(R - sigW, order.tech_signature_url, order.tech_signature_name, 'Firma Técnico');
  } else {
    doc.moveTo(L, y + 30).lineTo(L + 150, y + 30).strokeColor('#94a3b8').lineWidth(0.5).stroke();
    doc.moveTo(R - 150, y + 30).lineTo(R, y + 30).strokeColor('#94a3b8').lineWidth(0.5).stroke();
    doc.fillColor(GRIS).fontSize(8).font('Helvetica')
       .text('Firma Cliente', L, y + 34, { width: 150, align: 'center' })
       .text('Firma Tecnico', R - 150, y + 34, { width: 150, align: 'center' });
  }

  // ── PIE DE PÁGINA ─────────────────────────────────────────
  const pageH = doc.page.height;
  doc.rect(0, pageH - 46, W, 46).fill(AZUL);
  doc.fillColor('#94a3b8').fontSize(7).font('Helvetica')
     .text(pie + ' - ' + cfg.company_name, L, pageH - 38, { width: CW, height: 9, ellipsis: true })
     .text(pieEmpresa(cfg), L, pageH - 26, { width: CW, height: 9, ellipsis: true, align: 'center' });
  doc.fillColor(NARANJA).fontSize(8).font('Helvetica-Bold')
     .text(cfg.company_slogan, L, pageH - 13, { width: CW, height: 10, ellipsis: true, align: 'center' });

  return doc;
}

// Arma el PDF de una FACTURA: los datos del cliente, el detalle de lo
// facturado y los totales, mas el estado de certificacion (certificada con su
// UUID/serie/numero, no certificada o anulada). Es la representacion INTERNA del
// taller; la oficial es la que emite Digifact (invoiceService.getFelFile).
export function generarFacturaPDF(invoice, settings) {
  const cfg = empresa(settings);
  const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: true });
  const W = doc.page.width;
  const L = 40;
  const R = W - 40;
  const CW = R - L;

  // ── ENCABEZADO ───────────────────────────────────────────
  const fechaDoc = invoice.date ? new Date(invoice.date).toLocaleDateString('es-GT') : '-';
  dibujarEncabezado(doc, cfg, { titulo: 'FACTURA', numero: invoice.number || '0001', lineas: ['Fecha: ' + fechaDoc, 'Orden No. ' + (invoice.work_order_number || '-')] });

  let y = 122;

  // ── DATOS DEL CLIENTE ────────────────────────────────────
  doc.rect(L, y, CW, 20).fill(AZUL_MED);
  doc.fillColor(BLANCO).fontSize(9).font('Helvetica-Bold')
     .text('DATOS DEL CLIENTE', L + 8, y + 6);
  y += 26;

  doc.fillColor(NEGRO).fontSize(9).font('Helvetica-Bold').text('Cliente:', L, y);
  doc.font('Helvetica').text(invoice.client_name || '-', L + 55, y, { width: CW - 55 });
  y += Math.max(14, altoTexto(doc, invoice.client_name || '-', CW - 55) + 2);
  if (invoice.client_email) {
    doc.font('Helvetica-Bold').text('Correo:', L, y);
    doc.font('Helvetica').text(invoice.client_email, L + 55, y, { width: CW - 55 });
    y += Math.max(14, altoTexto(doc, invoice.client_email, CW - 55) + 2);
  }
  y += 10;

  // ── LINEAS (tabla de items facturados) ────────────────────
  const items = invoice.items || [];
  doc.rect(L, y, CW, 17).fill('#1e3a5f');
  doc.fillColor(BLANCO).fontSize(8).font('Helvetica-Bold')
     .text('DESCRIPCION', L + 8, y + 5)
     .text('CANT.', R - 175, y + 5, { width: 45, align: 'center' })
     .text('PRECIO UNIT.', R - 125, y + 5, { width: 65, align: 'right' })
     .text('SUBTOTAL', R - 55, y + 5, { width: 55, align: 'right' });
  y += 19;
  items.forEach((item, idx) => {
    y = filaItem(doc, y, { L, R, CW }, {
      idx, par: '#f1f5f9', descripcion: item.description || '-',
      cantidad: Number(item.quantity).toFixed(2), precio: 'Q ' + Number(item.unit_price).toFixed(2), subtotal: 'Q ' + Number(item.subtotal).toFixed(2),
    });
  });

  // ── TOTALES ──────────────────────────────────────────────
  if (y > 680) { doc.addPage({ margin: 0 }); y = 40; }
  y += 6;
  doc.moveTo(L, y).lineTo(R, y).strokeColor('#e2e8f0').stroke();
  y += 10;

  const subtotal = Number(invoice.subtotal) || 0;
  const discount = Number(invoice.discount) || 0;
  const total = Number(invoice.total) || 0;

  doc.fillColor(NEGRO).fontSize(9).font('Helvetica')
     .text('Subtotal:', R - 200, y, { width: 125, align: 'right' })
     .text('Q ' + subtotal.toFixed(2), R - 70, y, { width: 70, align: 'right' });
  y += 16;

  if (discount > 0) {
    doc.text('Descuento:', R - 200, y, { width: 125, align: 'right' })
       .text('- Q ' + discount.toFixed(2), R - 70, y, { width: 70, align: 'right' });
    y += 16;
  }

  doc.rect(R - 200, y, 200, 26).fill(NARANJA);
  doc.fillColor(BLANCO).fontSize(11).font('Helvetica-Bold')
     .text('TOTAL:', R - 200, y + 8, { width: 100, align: 'right' })
     .text('Q ' + total.toFixed(2), R - 96, y + 8, { width: 88, align: 'right' });
  y += 36;

  // ── ESTADO DE CERTIFICACION ──────────────────────────────
  // Solo el estado, sin explicaciones: certificada (con UUID, serie y numero), no certificada o
  // anulada. "Certificada" quiere decir que tiene UUID de Digifact; si se certifico en su ambiente
  // de pruebas lleva "(PRUEBAS)", porque ese UUID no existe para la SAT.
  if (y > 700) { doc.addPage({ margin: 0 }); y = 40; }
  const certificada = Boolean(invoice.fel_uuid);
  const estado = invoice.status === 'anulada'
    ? { texto: 'FACTURA ANULADA' + (invoice.cancel_reason ? ' — ' + invoice.cancel_reason : ''), fondo: '#fee2e2', color: '#991b1b' }
    : certificada
      ? { texto: 'FACTURA CERTIFICADA' + (invoice.fel_environment === 'test' ? ' (PRUEBAS)' : ''), fondo: '#d1fae5', color: '#065f46' }
      : { texto: 'FACTURA NO CERTIFICADA', fondo: '#fef3c7', color: '#92400e' };
  const altoEstado = Math.max(24, altoTexto(doc, estado.texto, CW - 16, 9, 'Helvetica-Bold') + 16);
  doc.rect(L, y, CW, altoEstado).fill(estado.fondo);
  doc.fillColor(estado.color).fontSize(9).font('Helvetica-Bold').text(estado.texto, L + 8, y + 8, { width: CW - 16 });
  y += altoEstado + 6;
  if (certificada) {
    doc.fillColor(NEGRO).font('Helvetica').fontSize(7)
       .text('UUID: ' + invoice.fel_uuid, L, y)
       .text('Serie: ' + (invoice.fel_series || '-') + '   No.: ' + (invoice.fel_number || '-'), L, y + 10);
    y += 24;
  }

  // ── PIE DE PÁGINA ─────────────────────────────────────────
  const pageH2 = doc.page.height;
  doc.rect(0, pageH2 - 46, W, 46).fill(AZUL);
  doc.fillColor('#94a3b8').fontSize(7).font('Helvetica')
     .text('Factura interna - ' + cfg.company_name, L, pageH2 - 38, { width: CW, height: 9, ellipsis: true })
     .text(pieEmpresa(cfg), L, pageH2 - 26, { width: CW, height: 9, ellipsis: true, align: 'center' });
  doc.fillColor(NARANJA).fontSize(8).font('Helvetica-Bold')
     .text(cfg.company_slogan, L, pageH2 - 13, { width: CW, height: 10, ellipsis: true, align: 'center' });

  return doc;
}

// Nombres en español, para mostrar en el PDF, de las 4 etapas fijas con las
// que nacio este modulo (reportes con photo_schema_version=1 -- ver
// workReportService.js/037_work_report_photo_categories.sql).
const STAGE_LABELS = {
  antes: 'Antes de Desarmar',
  desarmado: 'Desarmado + Piezas Nuevas',
  piezas_nuevas: 'Piezas Instaladas + Piezas Usadas',
  armado_final: 'Armado Final',
};

// Las 8 categorias nuevas (photo_schema_version=2), mismas llaves y orden que
// PHOTO_CATEGORIES en workReportService.js (se duplica aqui a proposito, como
// ya pasaba con STAGE_LABELS: este archivo no depende de los services).
const PHOTO_CATEGORY_LABELS = {
  ingreso: 'Ingreso de Equipo',
  placa_datos: 'Placa de Datos',
  mediciones_ingreso: 'Mediciones Eléctricas de Ingreso',
  desarme: 'Proceso de Desarme',
  mantenimiento: 'Mantenimiento o Rebobinado',
  repuestos: 'Repuestos',
  armado: 'Equipo Armado',
  mediciones_finales: 'Mediciones Eléctricas Finales',
};

// Arma el PDF de un REPORTE DE TRABAJO: la informacion general de la orden, y
// por cada etapa/categoria de fotos (las 4 de siempre o las 8 nuevas, segun
// report.photo_schema_version) su nota y las fotos que se subieron; en los
// reportes nuevos tambien la duracion del video de prueba final (un PDF no
// puede reproducirlo, solo deja constancia de que existe); y las firmas del
// tecnico y del cliente al final. Las fotos y firmas se insertan leyendo el
// archivo real desde la carpeta de "uploads" del servidor; si algun archivo
// ya no existe en disco, se dibuja un recuadro gris en su lugar en vez de
// fallar.
export function generarReportePDF(report, settings, locales = null) {
  const cfg = empresa(settings);
  const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: true });
  const W = doc.page.width;
  const L = 40;
  const R = W - 40;
  const CW = R - L;

  // ── ENCABEZADO ───────────────────────────────────────────
  dibujarEncabezado(doc, cfg, { titulo: 'REPORTE DE TRABAJO', numero: report.number || '0001', lineas: ['Orden No. ' + (report.work_order_number || '-')] });

  let y = 122;

  // ── INFORMACION GENERAL ──────────────────────────────────
  doc.rect(L, y, CW, 20).fill(AZUL_MED);
  doc.fillColor(BLANCO).fontSize(9).font('Helvetica-Bold').text('INFORMACION GENERAL', L + 8, y + 6);
  y += 26;

  doc.fillColor(NEGRO).fontSize(9).font('Helvetica-Bold').text('Cliente:', L, y);
  doc.font('Helvetica').text(report.client_name || '-', L + 55, y, { width: CW - 55 });
  y += Math.max(14, altoTexto(doc, report.client_name || '-', CW - 55) + 2);
  doc.font('Helvetica-Bold').text('Equipo:', L, y);
  doc.font('Helvetica').text(report.equipment_name || '-', L + 55, y, { width: CW - 55 });
  y += Math.max(16, altoTexto(doc, report.equipment_name || '-', CW - 55) + 4);

  if (report.general_notes) {
    doc.font('Helvetica-Bold').text('Notas generales:', L, y);
    doc.font('Helvetica').text(report.general_notes, L + 100, y, { width: CW - 100 });
    y += doc.heightOfString(report.general_notes, { width: CW - 100 }) + 6;
  }
  y += 8;

  // ── ETAPAS/CATEGORIAS: nota + fotos ────────────────────────
  // Version 1 (reportes viejos) imprime las 4 etapas de siempre; version 2
  // (las 8 categorias nuevas del manual de Abdias) imprime esas -- mismo
  // criterio de compatibilidad que el resto del modulo (ver
  // workReportService.js).
  const stageLabels = report.photo_schema_version === 1 ? STAGE_LABELS : PHOTO_CATEGORY_LABELS;
  const stageNotes = report.stage_notes || {};
  const photosByStage = (stage) => (report.photos || []).filter((p) => p.stage === stage);
  const THUMB = 100, GAP = 8;
  const perRow = Math.max(1, Math.floor((CW + GAP) / (THUMB + GAP)));

  Object.keys(stageLabels).forEach((stageKey) => {
    if (y > 690) { doc.addPage({ margin: 0 }); y = 40; }

    doc.rect(L, y, CW, 20).fill(NARANJA);
    doc.fillColor(BLANCO).fontSize(9).font('Helvetica-Bold')
       .text(stageLabels[stageKey].toUpperCase(), L + 8, y + 6);
    y += 26;

    const note = stageNotes[stageKey];
    if (note) {
      doc.fillColor(NEGRO).fontSize(8).font('Helvetica').text(note, L, y, { width: CW });
      y += doc.heightOfString(note, { width: CW }) + 8;
    }

    const photos = photosByStage(stageKey);
    if (photos.length === 0) {
      doc.fillColor(GRIS).fontSize(8).font('Helvetica-Oblique').text('Sin fotos en esta etapa.', L, y);
      y += 18;
    } else {
      photos.forEach((p, idx) => {
        const col = idx % perRow;
        if (col === 0 && idx !== 0) y += THUMB + 22;
        if (y > 650) { doc.addPage({ margin: 0 }); y = 40; }
        const x = L + col * (THUMB + GAP);
        try {
          const filePath = archivoLocal(p.photo_url, locales);
          doc.rect(x, y, THUMB, THUMB).fill('#f1f5f9');
          if (filePath) {
            doc.image(filePath, x, y, { fit: [THUMB, THUMB], align: 'center', valign: 'center' });
          }
        } catch(e) {
          doc.rect(x, y, THUMB, THUMB).fill('#f1f5f9');
        }
        if (p.caption) {
          doc.fillColor(GRIS).fontSize(6).font('Helvetica')
             .text(p.caption, x, y + THUMB + 2, { width: THUMB });
        }
      });
      y += THUMB + 22;
    }
    y += 4;
  });

  // ── VIDEO DE PRUEBA FINAL (solo reportes version 2) ────────
  // Un PDF no puede reproducir video: se imprime su duracion/tamaño como
  // constancia de que existe, y el archivo real se ve/descarga desde el
  // sistema (GET /uploads/<archivo>).
  if (report.photo_schema_version !== 1) {
    if (y > 690) { doc.addPage({ margin: 0 }); y = 40; }
    doc.rect(L, y, CW, 20).fill(NARANJA);
    doc.fillColor(BLANCO).fontSize(9).font('Helvetica-Bold')
       .text('VIDEO DE PRUEBA FINAL', L + 8, y + 6);
    y += 26;
    if (report.final_video_url) {
      const size = report.final_video_size_bytes ? (report.final_video_size_bytes / (1024 * 1024)).toFixed(1) + ' MB' : '';
      doc.fillColor(NEGRO).fontSize(8).font('Helvetica')
         .text(`Duración: ${report.final_video_duration_seconds || '-'}s${size ? ' · ' + size : ''} (disponible en el sistema)`, L, y);
    } else {
      doc.fillColor(GRIS).fontSize(8).font('Helvetica-Oblique').text('Sin video.', L, y);
    }
    y += 22;
  }

  // ── FIRMAS ─────────────────────────────────────────────────
  if (y > 630) { doc.addPage({ margin: 0 }); y = 40; }
  y += 6;
  doc.moveTo(L, y).lineTo(R, y).strokeColor('#e2e8f0').stroke();
  y += 14;
  doc.fillColor(NEGRO).fontSize(9).font('Helvetica-Bold').text('FIRMAS', L, y);
  y += 20;

  const sigW = (CW - 30) / 2;
  const sigH = 70;
  const sigX2 = L + sigW + 30;

  const drawSignature = (x, url, name, label) => {
    doc.rect(x, y, sigW, sigH).lineWidth(0.7).strokeColor('#cbd5e1').stroke();
    const filePath = archivoLocal(url, locales);
    if (filePath) {
      try {
        doc.image(filePath, x + 5, y + 5, { fit: [sigW - 10, sigH - 10], align: 'center', valign: 'center' });
      } catch(e) {}
    }
    doc.fillColor(NEGRO).fontSize(8).font('Helvetica')
       .text(name || '_______________________', x, y + sigH + 4, { width: sigW, align: 'center' });
    doc.fillColor(GRIS).fontSize(7).font('Helvetica')
       .text(label, x, y + sigH + 16, { width: sigW, align: 'center' });
  };

  drawSignature(L, report.tech_signature_url, report.tech_signature_name, 'Tecnico que entrega');
  drawSignature(sigX2, report.client_signature_url, report.client_signature_name, 'Recibido por');
  y += sigH + 30;

  // ── PIE DE PÁGINA ─────────────────────────────────────────
  const pageH3 = doc.page.height;
  doc.rect(0, pageH3 - 46, W, 46).fill(AZUL);
  doc.fillColor('#94a3b8').fontSize(7).font('Helvetica')
     .text('Reporte de Trabajo - ' + cfg.company_name, L, pageH3 - 38, { width: CW, height: 9, ellipsis: true })
     .text(pieEmpresa(cfg), L, pageH3 - 26, { width: CW, height: 9, ellipsis: true, align: 'center' });
  doc.fillColor(NARANJA).fontSize(8).font('Helvetica-Bold')
     .text(cfg.company_slogan, L, pageH3 - 13, { width: CW, height: 10, ellipsis: true, align: 'center' });

  return doc;
}
