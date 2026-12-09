ALTER TABLE auditoria
  ADD COLUMN IF NOT EXISTS empresa_id bigint REFERENCES empresas (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS jwt_revocados (
  jti text PRIMARY KEY,
  expira_en timestamp with time zone NOT NULL
);

CREATE INDEX IF NOT EXISTS jwt_revocados_expira_en_idx
  ON jwt_revocados (expira_en);

UPDATE auditoria a
SET empresa_id = (
  SELECT MIN(eu.empresa_id)
  FROM usuarios u
  INNER JOIN empresa_usuarios eu ON eu.usuario_id = u.id
  WHERE u.nombre_usuario = a.usuario_id
)
WHERE a.empresa_id IS NULL
  AND (
    SELECT COUNT(*)
    FROM usuarios u
    INNER JOIN empresa_usuarios eu ON eu.usuario_id = u.id
    WHERE u.nombre_usuario = a.usuario_id
  ) = 1;
