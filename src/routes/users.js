const express = require("express");
const bcrypt = require("bcryptjs");
const { pool } = require("../db");
const { authenticate, requireRole } = require("../middleware/auth");
const { isStrongPassword } = require("../utils/password");

const router = express.Router();
router.use(authenticate, requireRole("administrador"));

router.get("/", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT DISTINCT u.id, u.nombre_usuario, u.correo, u.created_at
       FROM usuarios u
       INNER JOIN empresa_usuarios eu ON eu.usuario_id = u.id
       WHERE eu.empresa_id = $1
       ORDER BY u.id DESC`,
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
      `SELECT u.id, u.nombre_usuario, u.correo, u.created_at
       FROM usuarios u
       INNER JOIN empresa_usuarios eu ON eu.usuario_id = u.id
       WHERE u.id = $1 AND eu.empresa_id = $2`,
      [req.params.id, req.auth.empresaId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "No encontrado" });
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  const { nombre_usuario, contrasena_hash, correo, rol_id = 2 } = req.body;
  if (!nombre_usuario || !correo || !isStrongPassword(contrasena_hash)) {
    return res.status(400).json({
      error: "Datos inválidos",
      glosa: "Use una contraseña de 12 caracteres con mayúscula, minúscula, número y símbolo",
    });
  }

  let connection;
  try {
    connection = await pool.connect();
    await connection.query("BEGIN");
    const passwordHash = await bcrypt.hash(contrasena_hash, 12);
    const userResult = await connection.query(
      `INSERT INTO usuarios (nombre_usuario, contrasena_hash, correo)
       VALUES ($1, $2, $3)
       RETURNING id, nombre_usuario, correo, created_at`,
      [nombre_usuario, passwordHash, correo]
    );
    const membership = await connection.query(
      `INSERT INTO empresa_usuarios (empresa_id, usuario_id, rol_id)
       SELECT $1, $2, id FROM roles WHERE id = $3 AND nombre IN ('administrador', 'editor')
       RETURNING id`,
      [req.auth.empresaId, userResult.rows[0].id, rol_id]
    );
    if (membership.rows.length === 0) {
      await connection.query("ROLLBACK");
      return res.status(400).json({ error: "Rol inválido" });
    }
    await connection.query(
      "INSERT INTO auditoria (usuario_id, empresa_id, accion) VALUES ($1, $2, $3)",
      [req.auth.nombreUsuario, req.auth.empresaId, `USUARIOS_CREAR: creó usuario ${nombre_usuario}`]
    );
    await connection.query("COMMIT");
    res.status(201).json(userResult.rows[0]);
  } catch (error) {
    if (connection) {
      try {
        await connection.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("No se pudo revertir la creación del usuario:", rollbackError);
      }
    }
    next(error);
  } finally {
    if (connection) connection.release();
  }
});

router.put("/:id", async (req, res, next) => {
  const fields = [];
  const values = [];
  const { nombre_usuario, correo, contrasena_hash } = req.body;
  if (nombre_usuario !== undefined) {
    fields.push(`nombre_usuario = $${values.length + 1}`);
    values.push(nombre_usuario);
  }
  if (correo !== undefined) {
    fields.push(`correo = $${values.length + 1}`);
    values.push(correo);
  }
  if (contrasena_hash !== undefined) {
    if (!isStrongPassword(contrasena_hash)) {
      return res.status(400).json({
        error: "Contraseña inválida",
        glosa: "Use una contraseña de 12 caracteres con mayúscula, minúscula, número y símbolo",
      });
    }
    fields.push(`contrasena_hash = $${values.length + 1}`);
    values.push(await bcrypt.hash(contrasena_hash, 12));
  }
  if (fields.length === 0) return res.status(400).json({ error: "No hay campos para actualizar" });

  let connection;
  try {
    connection = await pool.connect();
    await connection.query("BEGIN");
    values.push(req.params.id, req.auth.empresaId);
    const result = await connection.query(
      `UPDATE usuarios u
       SET ${fields.join(", ")}
       WHERE u.id = $${values.length - 1}
         AND EXISTS (
           SELECT 1 FROM empresa_usuarios eu
           WHERE eu.usuario_id = u.id AND eu.empresa_id = $${values.length}
         )
       RETURNING u.id, u.nombre_usuario, u.correo, u.created_at`,
      values
    );
    if (result.rows.length === 0) {
      await connection.query("ROLLBACK");
      return res.status(404).json({ error: "No encontrado" });
    }
    await connection.query(
      "INSERT INTO auditoria (usuario_id, empresa_id, accion) VALUES ($1, $2, $3)",
      [req.auth.nombreUsuario, req.auth.empresaId, `USUARIOS_ACTUALIZAR: actualizó usuario ID ${req.params.id}`]
    );
    await connection.query("COMMIT");
    res.json(result.rows[0]);
  } catch (error) {
    if (connection) {
      try {
        await connection.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("No se pudo revertir la actualización del usuario:", rollbackError);
      }
    }
    next(error);
  } finally {
    if (connection) connection.release();
  }
});

router.delete("/:id", async (req, res, next) => {
  let connection;
  try {
    connection = await pool.connect();
    await connection.query("BEGIN");
    const membership = await connection.query(
      `DELETE FROM empresa_usuarios
       WHERE usuario_id = $1 AND empresa_id = $2
       RETURNING usuario_id`,
      [req.params.id, req.auth.empresaId]
    );
    if (membership.rows.length === 0) {
      await connection.query("ROLLBACK");
      return res.status(404).json({ error: "No encontrado" });
    }
    await connection.query(
      `DELETE FROM usuarios u
       WHERE u.id = $1
         AND NOT EXISTS (
           SELECT 1 FROM empresa_usuarios eu WHERE eu.usuario_id = u.id
         )`,
      [req.params.id]
    );
    await connection.query(
      "INSERT INTO auditoria (usuario_id, empresa_id, accion) VALUES ($1, $2, $3)",
      [req.auth.nombreUsuario, req.auth.empresaId, `USUARIOS_ELIMINAR: eliminó el vínculo del usuario ${req.params.id}`]
    );
    await connection.query("COMMIT");
    res.json({ deleted: true });
  } catch (error) {
    if (connection) {
      try {
        await connection.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("No se pudo revertir la eliminación del usuario:", rollbackError);
      }
    }
    next(error);
  } finally {
    if (connection) connection.release();
  }
});

module.exports = router;
