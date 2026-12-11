# API_Eko

Backend REST API para **EKO+** (`eko_mobile` y cliente web), construido con **Node.js**, **Express** y **PostgreSQL (`pg`)** sobre **Neon**.

## Requisitos

- Node.js 20 o superior
- Base de datos PostgreSQL (Neon) inicializada con [`sql/schema.sql`](./sql/schema.sql)

## Migraciones SQL

Los archivos de [`sql/migrations`](./sql/migrations) no se ejecutan automáticamente. En una base existente, revisa y aplica cada migración pendiente en orden desde la consola SQL de Neon, después de contar con un respaldo. La migración `002_normalize_role_labels.sql` normaliza las etiquetas antiguas de roles a **Empleado** y **Administrador** cuando no existe ya el rol canónico.

## Instalación

```bash
npm install
```

Copia `.env.example` a `.env` y completa tus credenciales:

```bash
cp .env.example .env
```

## Variables de entorno

| Variable | Descripción | Ejemplo |
| --- | --- | --- |
| `DATABASE_URL` | Cadena de conexión de PostgreSQL (Neon) | `postgresql://USER:PASS@HOST/neondb?sslmode=require` |
| `PORT` | Puerto HTTP del servidor | `3000` |
| `JWT_SECRET` | Clave secreta para firmar tokens JWT | `clave-larga-segura` |
| `JWT_EXPIRES_IN` | Duración del JWT (opcional, defecto `12h`) | `12h` |
| `CORS_ORIGIN` | Orígenes permitidos separados por coma o `*` | `*` |
| `APP_TIMEZONE` | Zona horaria para citas y disponibilidad | `America/Bogota` |
| `SMTP_HOST` | Servidor SMTP | `smtp.gmail.com` |
| `SMTP_PORT` | Puerto SMTP | `587` |
| `SMTP_SECURE` | Usa TLS implícito (`true` normalmente para puerto 465) | `false` |
| `SMTP_USER` | Usuario SMTP | `correo@dominio.com` |
| `SMTP_PASS` | Contraseña o contraseña de aplicación SMTP | `secreto` |
| `MAIL_FROM` | Remitente visible del correo | `EKO+ <correo@dominio.com>` |
| `DEV_EXPOSE_RESET_CODE` | En desarrollo, expone `resetCodeDev` solo si SMTP no está configurado | `false` |

## Arranque

```bash
# Desarrollo (recarga automática con Node --watch)
npm run dev

# Producción
npm start

# Pruebas unitarias (validadores, fechas y middlewares)
npm test
```

## Endpoints principales

Todas las rutas protegidas requieren cabecera `Authorization: Bearer <token>` y validan permisos del rol activo del usuario autenticado.

### Salud
- `GET /` — Estado general del servicio
- `GET /health` — Verificación de conexión a PostgreSQL

### Autenticación y perfil (`/api/auth`)
- `POST /api/auth/login` — Inicio de sesión con control de intentos (`auth_login_attempts`) y JWT
- `POST /api/auth/forgot-password` — Envía un código numérico de 6 dígitos por correo
- `POST /api/auth/reset-password` — Restablece contraseña usando el código recibido
- `GET /api/auth/me` — Perfil del usuario autenticado, roles, permisos y accesos
- `PUT /api/auth/me` · `PATCH /api/auth/me` — Actualizar datos personales
- `PUT /api/auth/change-password` · `PATCH /api/auth/me/password` — Cambiar contraseña

### Roles y permisos (`/api/roles`, `/api/permisos`)
- `GET /api/permisos` — Catálogo de permisos y agrupados por módulo
- `GET /api/roles` — Listar roles con conteo de usuarios y permisos
- `GET /api/roles/:id` — Detalle de un rol
- `POST /api/roles` — Crear rol (y asignar permisos opcionalmente)
- `PUT /api/roles/:id` — Editar rol
- `PATCH /api/roles/:id/estado` — Activar/inactivar rol
- `PUT /api/roles/:id/permisos` — Asignar permisos al rol
- `DELETE /api/roles/:id` — Eliminar rol

### Usuarios y servicios por empleado (`/api/usuarios`, `/api/empleados`)
- `GET /api/usuarios` — Listar usuarios (`?search=&activo=&rol=&rolId=`)
- `GET /api/usuarios/:id` — Detalle de usuario (roles, especialidades, servicios)
- `POST /api/usuarios` — Crear usuario con hash `bcryptjs` y roles; los servicios del empleado se asignan automáticamente según sus especialidades
- `PUT /api/usuarios/:id` — Editar usuario; al cambiar sus especialidades se sincronizan sus servicios
- `PATCH /api/usuarios/:id/estado` — Activar/inactivar usuario
- `PUT /api/usuarios/:id/roles` — Asignar roles
- `PUT /api/usuarios/:id/especialidades` — Asignar especialidades y sincronizar servicios
- `GET /api/usuarios/:id/servicios` · `GET /api/empleados/:id/servicios` — Servicios habilitados del empleado
- `PUT /api/usuarios/:id/servicios` · `PUT /api/empleados/:id/servicios` — Administrar servicios habilitados (`empleado_servicio`); normalmente se derivan de las especialidades
- `DELETE /api/usuarios/:id` — Eliminar usuario

### Especialidades (`/api/especialidades`)
- `GET /api/especialidades` — Listar especialidades
- `GET /api/especialidades/:id` — Detalle
- `POST /api/especialidades` — Crear especialidad
- `PUT /api/especialidades/:id` — Editar especialidad
- `PATCH /api/especialidades/:id/estado` — Activar/inactivar especialidad
- `DELETE /api/especialidades/:id` — Eliminar especialidad

### Servicios (`/api/servicios`)
- `GET /api/servicios` — Listar servicios (`?search=&activo=&especialidadId=`)
- `GET /api/servicios/:id` — Detalle de servicio
- `POST /api/servicios` — Crear servicio
- `PUT /api/servicios/:id` — Editar servicio
- `PATCH /api/servicios/:id/estado` — Activar/inactivar servicio
- `DELETE /api/servicios/:id` — Eliminar servicio

### Horarios y disponibilidad (`/api/horarios`)
- `GET /api/horarios` — Listar turnos (`?empleadoId=&diaSemana=&activo=`)
- `GET /api/horarios/empleado/:empleadoId` — Horario semanal de un empleado
- `PUT /api/horarios/empleado/:empleadoId` — Reemplazar horario semanal (días `1..7`)
- `POST /api/horarios` — Crear turno individual
- `PUT /api/horarios/:id` — Editar turno
- `PATCH /api/horarios/:id/estado` — Activar/inactivar turno
- `DELETE /api/horarios/:id` — Eliminar turno
- `GET /api/horarios/disponibilidad` — Consultar turnos y bloques ocupados (`?fecha=YYYY-MM-DD&empleadoId=&servicioId=`)

### Citas (`/api/citas`)
- `GET /api/citas` — Listar citas (`?search=&estado=&estadoPago=&clienteId=&empleadoId=&servicioId=&fecha=YYYY-MM-DD`)
- `GET /api/citas/:id` — Detalle de cita y servicios planificados
- `POST /api/citas` — Crear cita validando servicios habilitados (`empleado_servicio`), turno laboral y cruces de horario
- `PUT /api/citas/:id` — Editar cita y recalcular tiempos/precios
- `PATCH /api/citas/:id/estado` — Cambiar estado (`Programada`, `Confirmada`, `Atendida`, `Cancelada`)
- `DELETE /api/citas/:id` — Eliminar cita (si no tiene pagos asociados)

### Clientes (`/api/clientes`)
- `GET /api/clientes` — Listar clientes (`?search=&activo=`)
- `GET /api/clientes/:id` — Detalle de cliente e historial de citas
- `POST /api/clientes` — Crear cliente
- `PUT /api/clientes/:id` — Editar cliente
- `PATCH /api/clientes/:id/estado` — Activar/inactivar cliente
- `DELETE /api/clientes/:id` — Eliminar cliente

### Métodos de pago y pagos/abonos (`/api/metodos-pago`, `/api/pagos`)
- `GET /api/metodos-pago` — Listar métodos de pago
- `POST /api/metodos-pago` — Crear método de pago
- `PUT /api/metodos-pago/:id` — Editar método de pago
- `DELETE /api/metodos-pago/:id` — Eliminar método de pago
- `GET /api/pagos/citas-pendientes` — Citas con saldo pendiente por cobrar
- `GET /api/pagos` — Listar pagos/abonos (`?search=&estado=&empleadoId=&fecha=YYYY-MM-DD`)
- `GET /api/pagos/:id` — Detalle de pago y abonos (`detalle_pago`)
- `POST /api/pagos` — Registrar pago o abono inicial; si el saldo llega a `0`, actualiza `EstadoPago = 'Pagada'` y `cita.Estado = 'Atendida'`
- `POST /api/pagos/:id/abonos` — Registrar abono adicional sobre un pago existente
- `PATCH /api/pagos/:id/anular` — Anular o restaurar un pago

### Dashboard (`/api/dashboard`)
- `GET /api/dashboard/resumen` — Métricas principales (ingresos, saldo pendiente, citas por atender, clientes activos/VIP, usuarios activos)
- `GET /api/dashboard/reportes` — Reporte por rango (`?desde=YYYY-MM-DD&hasta=YYYY-MM-DD`)
