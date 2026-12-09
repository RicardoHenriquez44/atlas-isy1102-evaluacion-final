const express = require("express");
const bcrypt = require("bcryptjs");
const { pool } = require("../db");
const { authenticate, requireRole } = require("../middleware/auth");
const { isStrongPassword } = require("../utils/password");

const router = express.Router();
router.use(authenticate, requireRole("administrador"));

router.post("/", async (req, res, next) => {
  const { usuario_id, rol_id, nombre_usuario, contrasena_hash, correo } = req.body;
  if (!rol_id) return res.status(400).json({ error: "El campo rol_id es requerido" });
  if (!usuario_id && (!nombre_usuario || !correo || !isStrongPassword(contrasena_hash))) {
    return res.status(400).json({
      error: "Datos inválidos",
      glosa: "Proporcione un usuario existente o complete los datos con contraseña segura",
    });
  }

  let connection;
  try {
    connection = await pool.connect();
    await connection.query("BEGIN");
    let userId = usuario_id;
    if (!userId) {
      const passwordHash = await bcrypt.hash(contrasena_hash, 12);
      const userResult = await connection.query(
        `INSERT INTO usuarios (nombre_usuario, contrasena_hash, correo)
         VALUES ($1, $2, $3) RETURNING id`,
        [nombre_usuario, passwordHash, correo]
      );
      userId = userResult.rows[0].id;
    } else {
      const userResult = await connection.query(
        "SELECT id FROM usuarios WHERE id = $1",
        [userId]
      );
      if (userResult.rows.length === 0) {
        await connection.query("ROLLBACK");
        return res.status(404).json({ error: "Usuario no encontrado" });
      }
    }

    const result = await connection.query(
      `INSERT INTO empresa_usuarios (empresa_id, usuario_id, rol_id)
       SELECT $1, $2, id FROM roles
       WHERE id = $3 AND nombre IN ('administrador', 'editor')
       RETURNING id, empresa_id, usuario_id, rol_id, created_at`,
      [req.auth.empresaId, userId, rol_id]
    );
    if (result.rows.length === 0) {
      await connection.query("ROLLBACK");
      return res.status(400).json({ error: "Rol inválido" });
    }
    await connection.query(
      "INSERT INTO auditoria (usuario_id, empresa_id, accion) VALUES ($1, $2, $3)",
      [req.auth.nombreUsuario, req.auth.empresaId, `EMPRESA_USUARIOS_CREAR: vinculó usuario ${userId} con rol ${rol_id}`]
    );
    await connection.query("COMMIT");
    res.status(201).json(result.rows[0]);
  } catch (error) {
    if (connection) {
      try {
        await connection.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("No se pudo revertir la creación del vínculo:", rollbackError);
      }
    }
    next(error);
  } finally {
    if (connection) connection.release();
  }
});

router.get("/", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT u.id, u.nombre_usuario, u.correo, eu.id AS empresa_usuario_id,
              eu.created_at, eu.rol_id, r.nombre AS rol_nombre
       FROM empresa_usuarios eu
       INNER JOIN usuarios u ON u.id = eu.usuario_id
       INNER JOIN roles r ON r.id = eu.rol_id
       WHERE eu.empresa_id = $1
       ORDER BY eu.created_at DESC`,
      [req.auth.empresaId]
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, empresa_id, usuario_id, rol_id, created_at
       FROM empresa_usuarios
       WHERE id = $1 AND empresa_id = $2`,
      [req.params.id, req.auth.empresaId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "No encontrado" });
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

router.put("/:id", async (req, res, next) => {
  const { usuario_id, rol_id } = req.body;
  if (!usuario_id || !rol_id) return res.status(400).json({ error: "Datos inválidos" });
  try {
    const result = await pool.query(
      `UPDATE empresa_usuarios eu
       SET usuario_id = $1, rol_id = r.id
       FROM roles r
       WHERE eu.id = $2
         AND eu.empresa_id = $3
         AND r.id = $4
         AND r.nombre IN ('administrador', 'editor')
       RETURNING eu.id, eu.empresa_id, eu.usuario_id, eu.rol_id, eu.created_at`,
      [usuario_id, req.params.id, req.auth.empresaId, rol_id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "Vínculo o rol no encontrado" });
    await pool.query(
      "INSERT INTO auditoria (usuario_id, empresa_id, accion) VALUES ($1, $2, $3)",
      [req.auth.nombreUsuario, req.auth.empresaId, `EMPRESA_USUARIOS_ACTUALIZAR: actualizó vínculo ${req.params.id}`]
    );
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const result = await pool.query(
      "DELETE FROM empresa_usuarios WHERE id = $1 AND empresa_id = $2 RETURNING usuario_id",
      [req.params.id, req.auth.empresaId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "No encontrado" });
    await pool.query(
      `DELETE FROM usuarios u
       WHERE u.id = $1
         AND NOT EXISTS (
           SELECT 1 FROM empresa_usuarios eu WHERE eu.usuario_id = u.id
         )`,
      [result.rows[0].usuario_id]
    );
    await pool.query(
      "INSERT INTO auditoria (usuario_id, empresa_id, accion) VALUES ($1, $2, $3)",
      [req.auth.nombreUsuario, req.auth.empresaId, `EMPRESA_USUARIOS_ELIMINAR: eliminó vínculo ${req.params.id}`]
    );
    res.json({ deleted: true });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
