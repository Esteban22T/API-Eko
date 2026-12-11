-- ============================
-- 1) LIMPIEZA Y ESTRUCTURA (POSTGRESQL / NEON)
-- ============================
DROP TABLE IF EXISTS usuario_rol CASCADE;
DROP TABLE IF EXISTS usuario_especialidad CASCADE;
DROP TABLE IF EXISTS rol_permiso CASCADE;
DROP TABLE IF EXISTS permiso CASCADE;
DROP TABLE IF EXISTS rol CASCADE;
DROP TABLE IF EXISTS password_reset_tokens CASCADE;
DROP TABLE IF EXISTS detalle_pago CASCADE;
DROP TABLE IF EXISTS pago CASCADE;
DROP TABLE IF EXISTS metodo_pago CASCADE;
DROP TABLE IF EXISTS horario_empleado CASCADE;
DROP TABLE IF EXISTS cita_servicio CASCADE;
DROP TABLE IF EXISTS empleado_servicio CASCADE;
DROP TABLE IF EXISTS usuario CASCADE;
DROP TABLE IF EXISTS servicio CASCADE;
DROP TABLE IF EXISTS especialidad CASCADE;
DROP TABLE IF EXISTS cita CASCADE;
DROP TABLE IF EXISTS cliente CASCADE;
DROP TABLE IF EXISTS auth_login_attempts CASCADE;

CREATE TABLE auth_login_attempts (
  "Email" varchar(254) PRIMARY KEY NOT NULL,
  "FailedAttempts" smallint NOT NULL DEFAULT 0,
  "LockedUntil" timestamptz,
  "UpdatedAt" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE cliente (
  "Id" serial PRIMARY KEY NOT NULL,
  "PrimerNombre" varchar(25) NOT NULL,
  "SegundoNombre" varchar(25),
  "PrimerApellido" varchar(25) NOT NULL,
  "SegundoApellido" varchar(25),
  "Telefono" varchar(15) NOT NULL,
  "Email" varchar(80) UNIQUE,
  "Activo" boolean NOT NULL DEFAULT true,
  "FechaRegistro" timestamptz NOT NULL,
  "Documento" varchar(20) NOT NULL DEFAULT '',
  "TipoDocumento" varchar(40) NOT NULL DEFAULT '',
  "Notas" varchar(120),
  "Visitas" integer NOT NULL DEFAULT 0
);

CREATE TABLE cita (
  "Id" serial PRIMARY KEY NOT NULL,
  "ClienteId" integer NOT NULL,
  "FechaCreacion" timestamptz NOT NULL,
  "FechaHoraInicio" timestamptz NOT NULL,
  "Estado" varchar(15) NOT NULL DEFAULT 'Programada',
  "Observaciones" varchar(120),
  "EstadoPago" varchar(15) NOT NULL DEFAULT 'Sin pago',
  "MontoPagado" numeric(8,2) NOT NULL DEFAULT 0
);

CREATE TABLE especialidad (
  "Id" serial PRIMARY KEY NOT NULL,
  "Nombre" varchar(25) UNIQUE NOT NULL,
  "Activo" boolean NOT NULL DEFAULT true
);

CREATE TABLE servicio (
  "Id" serial PRIMARY KEY NOT NULL,
  "Nombre" varchar(40) NOT NULL,
  "Precio" numeric(8,2) NOT NULL,
  "DuracionEstimada" integer NOT NULL,
  "Activo" boolean NOT NULL DEFAULT true,
  "FechaCreacion" timestamptz NOT NULL,
  "FechaActualizacion" timestamptz,
  "Descripcion" varchar(100),
  "EspecialidadId" integer
);

CREATE TABLE usuario (
  "Id" serial PRIMARY KEY NOT NULL,
  "PrimerNombre" varchar(25) NOT NULL,
  "SegundoNombre" varchar(25),
  "PrimerApellido" varchar(25) NOT NULL,
  "SegundoApellido" varchar(25) NOT NULL,
  "Telefono" varchar(15) NOT NULL,
  "Email" varchar(80) UNIQUE NOT NULL,
  "Password" varchar(255) NOT NULL,
  "Activo" boolean NOT NULL DEFAULT true,
  "FechaRegistro" timestamptz NOT NULL,
  "Documento" varchar(20) NOT NULL DEFAULT '',
  "TipoDocumento" varchar(40) NOT NULL DEFAULT '',
  "Cargo" varchar(25),
  "UltimoAcceso" timestamptz,
  "HistorialAcceso" text
);

CREATE TABLE empleado_servicio (
  "EmpleadoId" integer NOT NULL,
  "ServicioId" integer NOT NULL,
  PRIMARY KEY ("EmpleadoId", "ServicioId")
);

CREATE TABLE cita_servicio (
  "Id" serial PRIMARY KEY NOT NULL,
  "CitaId" integer NOT NULL,
  "ServicioId" integer NOT NULL,
  "EmpleadoId" integer NOT NULL,
  "InicioPlanificado" timestamptz NOT NULL,
  "FinPlanificado" timestamptz NOT NULL,
  "DuracionAplicada" integer,
  "PrecioAplicado" numeric(8,2) NOT NULL
);

CREATE TABLE horario_empleado (
  "Id" serial PRIMARY KEY NOT NULL,
  "EmpleadoId" integer NOT NULL,
  "DiaSemana" smallint NOT NULL,
  "HoraInicio" time NOT NULL,
  "HoraFin" time NOT NULL,
  "Activo" boolean NOT NULL DEFAULT true
);

CREATE TABLE metodo_pago (
  "Id" serial PRIMARY KEY NOT NULL,
  "Nombre" varchar(20) UNIQUE NOT NULL
);

CREATE TABLE pago (
  "Id" serial PRIMARY KEY NOT NULL,
  "CitaId" integer NOT NULL,
  "Fecha" timestamptz NOT NULL,
  "MontoTotal" numeric(8,2) NOT NULL DEFAULT 0,
  "Descuento" numeric(8,2) NOT NULL DEFAULT 0
);

CREATE TABLE detalle_pago (
  "Id" serial PRIMARY KEY NOT NULL,
  "PagoId" integer NOT NULL,
  "MetodoPagoId" integer NOT NULL,
  "FechaPago" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "Monto" numeric(8,2) NOT NULL,
  "Abono" numeric(8,2) NOT NULL DEFAULT 0,
  "SaldoDeber" numeric(8,2) NOT NULL DEFAULT 0
);

CREATE TABLE password_reset_tokens (
  "TokenHash" char(64) PRIMARY KEY NOT NULL,
  "UsuarioId" integer NOT NULL,
  "ExpiresAt" timestamptz NOT NULL,
  "UsedAt" timestamptz,
  "CreatedAt" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE rol (
  "Id" serial PRIMARY KEY NOT NULL,
  "Nombre" varchar(15) UNIQUE NOT NULL,
  "Descripcion" varchar(60) NOT NULL DEFAULT '',
  "Activo" boolean NOT NULL DEFAULT true
);

CREATE TABLE permiso (
  "Id" serial PRIMARY KEY NOT NULL,
  "Modulo" varchar(15) NOT NULL,
  "Accion" varchar(15) NOT NULL,
  "Nombre" varchar(25) NOT NULL
);

CREATE TABLE rol_permiso (
  "RolId" integer NOT NULL,
  "PermisoId" integer NOT NULL,
  PRIMARY KEY ("RolId", "PermisoId")
);

CREATE TABLE usuario_especialidad (
  "UsuarioId" integer NOT NULL,
  "EspecialidadId" integer NOT NULL,
  PRIMARY KEY ("UsuarioId", "EspecialidadId")
);

CREATE TABLE usuario_rol (
  "UsuarioId" integer NOT NULL,
  "RolId" integer NOT NULL,
  PRIMARY KEY ("UsuarioId", "RolId")
);

CREATE INDEX "IX_AUTH_LOGIN_ATTEMPTS_LockedUntil" ON auth_login_attempts ("LockedUntil");
CREATE INDEX "IX_DETALLE_PAGO_FechaPago" ON detalle_pago ("FechaPago");
CREATE INDEX "IX_PASSWORD_RESET_TOKENS_UsuarioId_ExpiresAt" ON password_reset_tokens ("UsuarioId", "ExpiresAt");

ALTER TABLE cita ADD FOREIGN KEY ("ClienteId") REFERENCES cliente ("Id");
ALTER TABLE cita_servicio ADD FOREIGN KEY ("CitaId") REFERENCES cita ("Id");
ALTER TABLE cita_servicio ADD FOREIGN KEY ("ServicioId") REFERENCES servicio ("Id");
ALTER TABLE cita_servicio ADD FOREIGN KEY ("EmpleadoId", "ServicioId") REFERENCES empleado_servicio ("EmpleadoId", "ServicioId");
ALTER TABLE detalle_pago ADD FOREIGN KEY ("PagoId") REFERENCES pago ("Id");
ALTER TABLE detalle_pago ADD FOREIGN KEY ("MetodoPagoId") REFERENCES metodo_pago ("Id");
ALTER TABLE empleado_servicio ADD FOREIGN KEY ("EmpleadoId") REFERENCES usuario ("Id");
ALTER TABLE empleado_servicio ADD FOREIGN KEY ("ServicioId") REFERENCES servicio ("Id");
ALTER TABLE horario_empleado ADD FOREIGN KEY ("EmpleadoId") REFERENCES usuario ("Id");
ALTER TABLE pago ADD FOREIGN KEY ("CitaId") REFERENCES cita ("Id");
ALTER TABLE password_reset_tokens ADD FOREIGN KEY ("UsuarioId") REFERENCES usuario ("Id") ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE rol_permiso ADD FOREIGN KEY ("RolId") REFERENCES rol ("Id");
ALTER TABLE rol_permiso ADD FOREIGN KEY ("PermisoId") REFERENCES permiso ("Id");
ALTER TABLE servicio ADD FOREIGN KEY ("EspecialidadId") REFERENCES especialidad ("Id");
ALTER TABLE usuario_especialidad ADD FOREIGN KEY ("UsuarioId") REFERENCES usuario ("Id");
ALTER TABLE usuario_especialidad ADD FOREIGN KEY ("EspecialidadId") REFERENCES especialidad ("Id");
ALTER TABLE usuario_rol ADD FOREIGN KEY ("UsuarioId") REFERENCES usuario ("Id");
ALTER TABLE usuario_rol ADD FOREIGN KEY ("RolId") REFERENCES rol ("Id");

-- =====================================================================
-- 2) CATÁLOGOS BASE Y USUARIO ADMINISTRADOR INICIAL
-- =====================================================================
INSERT INTO especialidad ("Id", "Nombre", "Activo") VALUES
(1, 'Manicure', true),
(2, 'Pedicure', true),
(3, 'Uñas acrílicas y gel', true),
(4, 'Cejas y pestañas', false);

INSERT INTO rol ("Id", "Nombre", "Descripcion", "Activo") VALUES
(1, 'Administrador', 'Acceso total al sistema', true),
(2, 'Empleado', 'Atiende citas, clientes y ventas', true);

INSERT INTO permiso ("Id", "Modulo", "Accion", "Nombre") VALUES
(1, 'Configuración', 'Buscar', 'Buscar y filtrar Roles'),
(2, 'Configuración', 'Ver', 'Ver roles'),
(3, 'Configuración', 'Crear', 'Crear roles'),
(4, 'Configuración', 'Editar', 'Editar roles'),
(5, 'Configuración', 'Eliminar', 'Eliminar roles'),
(6, 'Configuración', 'Cambiar', 'Cambiar estado rol'),
(7, 'Configuración', 'Asignar', 'Asignar permisos'),
(8, 'Usuarios', 'Buscar', 'Buscar y filtrar Usuarios'),
(9, 'Usuarios', 'Ver', 'Ver usuarios'),
(10, 'Usuarios', 'Crear', 'Crear usuarios'),
(11, 'Usuarios', 'Editar', 'Editar usuarios'),
(12, 'Usuarios', 'Eliminar', 'Eliminar usuarios'),
(13, 'Usuarios', 'Cambiar', 'Cambiar estado usuario'),
(14, 'Usuarios', 'Asignar', 'Asignar rol'),
(15, 'Servicios', 'Buscar', 'Buscar y filtrar Servicio'),
(16, 'Servicios', 'Ver', 'Ver servicios'),
(17, 'Servicios', 'Crear', 'Crear servicios'),
(18, 'Servicios', 'Editar', 'Editar servicios'),
(19, 'Servicios', 'Cambiar', 'Cambiar estado servicio'),
(20, 'Empleados', 'Buscar', 'Buscar y filtrar Empleado'),
(21, 'Empleados', 'Ver', 'Ver empleados'),
(22, 'Empleados', 'Crear', 'Crear empleados'),
(23, 'Empleados', 'Editar', 'Editar empleados'),
(24, 'Empleados', 'Cambiar', 'Cambiar estado empleado'),
(25, 'Empleados', 'Ver', 'Ver disponibilidad'),
(26, 'Citas', 'Buscar', 'Buscar y filtrar Citas'),
(27, 'Citas', 'Ver', 'Ver citas'),
(28, 'Citas', 'Crear', 'Crear citas'),
(29, 'Citas', 'Editar', 'Editar citas'),
(30, 'Citas', 'Cambiar', 'Cambiar estado cita'),
(31, 'Clientes', 'Buscar', 'Buscar y filtrar Clientes'),
(32, 'Clientes', 'Ver', 'Ver clientes'),
(33, 'Clientes', 'Crear', 'Crear clientes'),
(34, 'Clientes', 'Editar', 'Editar clientes'),
(35, 'Clientes', 'Cambiar', 'Cambiar estado cliente'),
(36, 'Ventas', 'Buscar', 'Buscar y filtrar Ventas'),
(37, 'Ventas', 'Ver', 'Ver ventas'),
(38, 'Ventas', 'Crear', 'Crear ventas'),
(39, 'Ventas', 'Editar', 'Editar ventas'),
(40, 'Ventas', 'Anular', 'Anular ventas'),
(41, 'Dashboard', 'Ver', 'Ver dashboard'),
(42, 'Dashboard', 'Generar', 'Generar reportes'),
(43, 'Clientes', 'Eliminar', 'Eliminar clientes'),
(44, 'Servicios', 'Eliminar', 'Eliminar servicios');

INSERT INTO rol_permiso ("RolId", "PermisoId") VALUES
(1, 1),(1, 2),(1, 3),(1, 4),(1, 5),(1, 6),(1, 7),
(1, 8),(1, 9),(1, 10),(1, 11),(1, 12),(1, 13),(1, 14),
(1, 15),(1, 16),(1, 17),(1, 18),(1, 19),
(1, 20),(1, 21),(1, 22),(1, 23),(1, 24),(1, 25),
(1, 26),(1, 27),(1, 28),(1, 29),(1, 30),
(1, 31),(1, 32),(1, 33),(1, 34),(1, 35),
(1, 36),(1, 37),(1, 38),(1, 39),(1, 40),
(1, 41),(1, 42),(1, 43),(1, 44),
(2, 8),(2, 9),(2, 15),(2, 16),(2, 20),(2, 21),(2, 25),
(2, 26),(2, 27),(2, 28),(2, 29),(2, 30),
(2, 31),(2, 32),(2, 36),(2, 37),(2, 38),(2, 39);

INSERT INTO metodo_pago ("Id", "Nombre") VALUES
(1, 'Efectivo'),
(2, 'Nequi'),
(3, 'Daviplata'),
(4, 'Tarjeta'),
(5, 'Transferencia');

INSERT INTO usuario (
  "Id", "PrimerNombre", "SegundoNombre", "PrimerApellido", "SegundoApellido",
  "Telefono", "Email", "Password", "Activo", "FechaRegistro",
  "Documento", "TipoDocumento", "Cargo", "UltimoAcceso", "HistorialAcceso"
) VALUES (
  1, 'Administración', '', 'EKO+', '',
  '3104567890', 'admin@gmail.com',
  '$2a$12$QEuqDS/wqtUfdoxpj9GbWuxwxBH39Sm.jDXaYtSxggexYPDX2fp7K',
  true, CURRENT_TIMESTAMP,
  'ADMIN-001', 'Interno', 'Administrador', NULL, NULL
);

INSERT INTO usuario_rol ("UsuarioId", "RolId") VALUES (1, 1);

SELECT setval(pg_get_serial_sequence('especialidad', 'Id'), COALESCE((SELECT MAX("Id") FROM especialidad), 1), true);
SELECT setval(pg_get_serial_sequence('rol', 'Id'), COALESCE((SELECT MAX("Id") FROM rol), 1), true);
SELECT setval(pg_get_serial_sequence('permiso', 'Id'), COALESCE((SELECT MAX("Id") FROM permiso), 1), true);
SELECT setval(pg_get_serial_sequence('metodo_pago', 'Id'), COALESCE((SELECT MAX("Id") FROM metodo_pago), 1), true);
SELECT setval(pg_get_serial_sequence('usuario', 'Id'), COALESCE((SELECT MAX("Id") FROM usuario), 1), true);
