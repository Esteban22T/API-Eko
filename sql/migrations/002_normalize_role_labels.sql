UPDATE rol AS legacy
SET "Nombre" = CASE LOWER(legacy."Nombre")
  WHEN 'empleada' THEN 'Empleado'
  WHEN 'administradora' THEN 'Administrador'
END,
"Descripcion" = CASE LOWER(legacy."Nombre")
  WHEN 'empleada' THEN REPLACE(legacy."Descripcion", 'Empleada', 'Empleado')
  ELSE legacy."Descripcion"
END
WHERE LOWER(legacy."Nombre") IN ('empleada', 'administradora')
  AND NOT EXISTS (
    SELECT 1
    FROM rol AS canonical
    WHERE LOWER(canonical."Nombre") = CASE LOWER(legacy."Nombre")
      WHEN 'empleada' THEN 'empleado'
      WHEN 'administradora' THEN 'administrador'
    END
  );

UPDATE usuario
SET "Cargo" = 'Administrador'
WHERE LOWER("Cargo") = 'administradora';
