/**
 * IMPORTANTE — este script esta OBSOLETO / ya no inicializa el sistema real.
 *
 * En palabras simples: este archivo llena de datos de ejemplo (usuarios,
 * roles, permisos, catalogos) los archivos .json viejos de src/data/
 * (ver lib/jsonStore.js), de la epoca antes de usar MySQL. Hoy el sistema
 * real usa una base de datos MySQL, y sus datos iniciales se cargan
 * aplicando los scripts SQL de la carpeta backend/migraciones/ (no con este
 * archivo). Correr `npm run seed` NO prepara la aplicacion para funcionar;
 * se conserva solo por referencia historica.
 *
 * Inicializa los archivos JSON con datos por defecto: catalogo de permisos,
 * roles base, su mapeo de permisos y un usuario administrador.
 *
 * Uso:
 *   npm run seed            -> inicializa solo si no hay datos previos
 *   FORCE=1 npm run seed     -> reinicia los datos (sobrescribe lo existente)
 *
 * Equivale, en el mundo JSON, a aplicar migraciones/001_init.sql + 002_seed.sql.
 */
import { writeCollection, readCollection, now } from './lib/jsonStore.js';
import { hashPassword } from './utils/password.js';

// Catalogo de permisos (ids deterministas = indice + 1 para que sean estables).
const PERMISSION_CATALOG = [
  { module: 'Panel', code: 'dashboard.view', description: 'Ver el panel principal' },
  { module: 'Usuarios', code: 'users.view', description: 'Ver usuarios' },
  { module: 'Usuarios', code: 'users.create', description: 'Crear usuarios' },
  { module: 'Usuarios', code: 'users.update', description: 'Editar usuarios' },
  { module: 'Usuarios', code: 'users.delete', description: 'Eliminar usuarios' },
  { module: 'Roles', code: 'roles.view', description: 'Ver roles' },
  { module: 'Roles', code: 'roles.create', description: 'Crear roles' },
  { module: 'Roles', code: 'roles.update', description: 'Editar roles y sus permisos' },
  { module: 'Roles', code: 'roles.delete', description: 'Eliminar roles' },
  { module: 'Permisos', code: 'permissions.view', description: 'Ver permisos' },
  { module: 'Inventario', code: 'articles.view', description: 'Ver articulos' },
  { module: 'Inventario', code: 'articles.create', description: 'Crear articulos' },
  { module: 'Inventario', code: 'articles.update', description: 'Editar articulos' },
  { module: 'Inventario', code: 'articles.delete', description: 'Eliminar articulos' },
  { module: 'Configuracion', code: 'article-types.view', description: 'Ver tipos de articulo' },
  { module: 'Configuracion', code: 'article-types.create', description: 'Crear tipos de articulo' },
  { module: 'Configuracion', code: 'article-types.update', description: 'Editar tipos de articulo' },
  { module: 'Configuracion', code: 'article-types.delete', description: 'Eliminar tipos de articulo' },
  { module: 'Configuracion', code: 'warehouses.view', description: 'Ver bodegas' },
  { module: 'Configuracion', code: 'warehouses.create', description: 'Crear bodegas' },
  { module: 'Configuracion', code: 'warehouses.update', description: 'Editar bodegas' },
  { module: 'Configuracion', code: 'warehouses.delete', description: 'Eliminar bodegas' },
  { module: 'Clientes', code: 'clients.view', description: 'Ver clientes' },
  { module: 'Clientes', code: 'clients.create', description: 'Crear clientes' },
  { module: 'Clientes', code: 'clients.update', description: 'Editar clientes' },
  { module: 'Clientes', code: 'clients.delete', description: 'Eliminar clientes' },
  { module: 'Configuracion', code: 'client-types.view', description: 'Ver tipos de cliente' },
  { module: 'Configuracion', code: 'client-types.create', description: 'Crear tipos de cliente' },
  { module: 'Configuracion', code: 'client-types.update', description: 'Editar tipos de cliente' },
  { module: 'Configuracion', code: 'client-types.delete', description: 'Eliminar tipos de cliente' },
  { module: 'Configuracion', code: 'loyalty.view', description: 'Ver niveles de fidelizacion' },
  { module: 'Configuracion', code: 'loyalty.create', description: 'Crear niveles de fidelizacion' },
  { module: 'Configuracion', code: 'loyalty.update', description: 'Editar niveles de fidelizacion' },
  { module: 'Configuracion', code: 'loyalty.delete', description: 'Eliminar niveles de fidelizacion' },
  // Permisos de validacion de clientes (ids 35 y 36; coherentes con 014_clients_validation.sql).
  { module: 'Clientes', code: 'clients.quick-create', description: 'Crear clientes rapidos (desde ordenes/cotizaciones)' },
  { module: 'Clientes', code: 'clients.validate', description: 'Validar clientes' },
];

const PERMISSIONS = PERMISSION_CATALOG.map((p, i) => ({ id: i + 1, ...p }));
const permissionId = (code) => PERMISSIONS.find((p) => p.code === code).id;
const allCodes = PERMISSIONS.map((p) => p.code);

// Roles base y los permisos (por code) que tiene cada uno.
const ROLE_DEFS = [
  {
    id: 1,
    name: 'Administrador',
    description: 'Acceso total al sistema',
    permissions: allCodes,
  },
  {
    id: 2,
    name: 'Operador',
    description: 'Gestiona usuarios e inventario; consulta catalogos',
    permissions: [
      'dashboard.view',
      'users.view',
      'users.create',
      'users.update',
      'roles.view',
      'permissions.view',
      'articles.view',
      'articles.create',
      'articles.update',
      'article-types.view',
      'warehouses.view',
      'clients.view',
      'clients.create',
      'clients.update',
      'clients.quick-create',
      'client-types.view',
      'loyalty.view',
    ],
  },
  {
    id: 3,
    name: 'Consulta',
    description: 'Solo lectura',
    permissions: [
      // Sin 'dashboard.view': ese permiso abre crear/editar/borrar cotizaciones,
      // OT, maquinas y mantenimientos (ver migraciones/060_consulta_sin_dashboard.sql).
      'users.view',
      'roles.view',
      'permissions.view',
      'articles.view',
      'article-types.view',
      'warehouses.view',
      'clients.view',
      'client-types.view',
      'loyalty.view',
    ],
  },
];

// Catalogos iniciales del inventario.
const ARTICLE_TYPES = [
  { id: 1, name: 'Maquina', description: 'Maquinas y equipos' },
  { id: 2, name: 'Repuesto', description: 'Repuestos y partes' },
  { id: 3, name: 'Articulo electronico', description: 'Componentes y articulos electronicos' },
];

const WAREHOUSES = [
  { id: 1, name: 'Bodega Central', description: 'Bodega principal', color: '#16285C' },
  { id: 2, name: 'Bodega de Repuestos', description: 'Almacen de repuestos', color: '#E8551C' },
];

// Catalogos iniciales del modulo de clientes.
const CLIENT_TYPES = [
  { id: 1, name: 'Particular', description: 'Persona individual' },
  { id: 2, name: 'Empresa', description: 'Empresa o negocio' },
  { id: 3, name: 'Gobierno', description: 'Entidad gubernamental' },
];

const LOYALTY_TIERS = [
  { id: 1, name: 'Bronce', discount: 5, benefits: 'Descuento basico en servicios', color: '#CD7F32', icon: 'shield' },
  { id: 2, name: 'Plata', discount: 10, benefits: 'Descuento y atencion prioritaria', color: '#9CA3AF', icon: 'medal' },
  { id: 3, name: 'Oro', discount: 15, benefits: 'Descuento maximo, atencion VIP y entregas express', color: '#D4AF37', icon: 'crown' },
];

// Funcion principal: revisa si ya hay datos guardados; si no hay (o si se
// fuerza con FORCE=1), escribe permisos, roles, el usuario administrador y
// los catalogos iniciales en los archivos .json (metodo viejo, ver aviso
// arriba).
async function seed() {
  const force = process.env.FORCE === '1' || process.argv.includes('--force');
  const hasData = readCollection('users').length > 0;

  if (hasData && !force) {
    console.log('Ya existen datos. Usa "FORCE=1 npm run seed" para reinicializar.');
    return;
  }

  // permissions
  writeCollection('permissions', PERMISSIONS);

  // roles (sin el campo auxiliar "permissions")
  const timestamp = now();
  const roles = ROLE_DEFS.map(({ permissions, ...role }) => ({
    ...role,
    is_active: true,
    created_at: timestamp,
    updated_at: timestamp,
  }));
  writeCollection('roles', roles);

  // role_permissions (relacion N:M)
  const rolePermissions = ROLE_DEFS.flatMap((role) =>
    role.permissions.map((code) => ({
      role_id: role.id,
      permission_id: permissionId(code),
    })),
  );
  writeCollection('role_permissions', rolePermissions);

  // usuario administrador
  const adminPassword = 'Admin123!';
  const users = [
    {
      id: 1,
      name: 'Administrador',
      email: 'admin@talleraeg.com',
      password_hash: await hashPassword(adminPassword),
      role_id: 1,
      is_active: true,
      created_at: timestamp,
      updated_at: timestamp,
    },
  ];
  writeCollection('users', users);

  // catalogos de inventario
  const catalog = (rows) =>
    rows.map((r) => ({ ...r, is_active: true, created_at: timestamp, updated_at: timestamp }));
  writeCollection('article_types', catalog(ARTICLE_TYPES));
  writeCollection('warehouses', catalog(WAREHOUSES));
  writeCollection('articles', []);

  // catalogos y datos del modulo de clientes
  writeCollection('client_types', catalog(CLIENT_TYPES));
  writeCollection('loyalty_tiers', catalog(LOYALTY_TIERS));
  writeCollection('clients', []);

  console.log('Datos inicializados:');
  console.log(`  ${PERMISSIONS.length} permisos, ${roles.length} roles, 1 usuario.`);
  console.log(`  ${ARTICLE_TYPES.length} tipos de articulo, ${WAREHOUSES.length} bodegas, 0 articulos.`);
  console.log(`  ${CLIENT_TYPES.length} tipos de cliente, ${LOYALTY_TIERS.length} niveles de fidelizacion, 0 clientes.`);
  console.log('  Admin -> admin@talleraeg.com / Admin123!');
}

seed().catch((err) => {
  console.error('Error en el seed:', err);
  process.exit(1);
});
