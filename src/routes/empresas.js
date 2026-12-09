const express = require("express");
const bcrypt = require("bcryptjs");
const { pool } = require("../db");
const { authenticate, requireRole } = require("../middleware/auth");
const { isStrongPassword } = require("../utils/password");

const router = express.Router();

router.post("/", async (req, res, next) => {
  const { usuario, empresa } = req.body;
  if (!usuario || !empresa) {
    return res.status(400).json({ error: "Datos de registro incompletos" });
  }

  const { nombre_usuario, contrasena_hash, correo: correoUsuario } = usuario;
  const { nombre, direccion = null, telefono = null, correo } = empresa;
  if (!nombre_usuario || !correoUsuario || !nombre || !correo || !isStrongPassword(contrasena_hash)) {
    return res.status(400).json({
      error: "Datos inválidos",
      glosa: "Revise los campos y use una contraseña de 12 caracteres con mayúscula, minúscula, número y símbolo",
    });
  }

  let connection;
  try {
    connection = await pool.connect();
    await connection.query("BEGIN");
    const passwordHash = await bcrypt.hash(contrasena_hash, 12);
    const userResult = await connection.query(
      "INSERT INTO usuarios (nombre_usuario, contrasena_hash, correo) VALUES ($1, $2, $3) RETURNING id, nombre_usuario, correo, created_at",
      [nombre_usuario, passwordHash, correoUsuario]
    );
    const companyResult = await connection.query(
      "INSERT INTO empresas (nombre, direccion, telefono, correo) VALUES ($1, $2, $3, $4) RETURNING *",
      [nombre, direccion, telefono, correo]
    );
    const companyId = companyResult.rows[0].id;
    const membership = await connection.query(
      `INSERT INTO empresa_usuarios (empresa_id, usuario_id, rol_id)
       SELECT $1, $2, id FROM roles WHERE nombre = 'administrador'
       RETURNING id`,
      [companyId, userResult.rows[0].id]
    );
    if (membership.rows.length === 0) throw new Error("Falta rol administrador inicial");
    await connection.query(
      "INSERT INTO auditoria (usuario_id, empresa_id, accion) VALUES ($1, $2, $3)",
      [nombre_usuario, companyId, "REGISTRO: creó una empresa y su cuenta administradora"]
    );
    await connection.query("COMMIT");
    res.status(201).json({
      usuario: userResult.rows[0],
      empresa: companyResult.rows[0],
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("No se pudo revertir el registro de empresa:", rollbackError);
      }
    }
    next(error);
  } finally {
    if (connection) connection.release();
  }
});

router.use(authenticate);

router.get("/", async (req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT * FROM empresas WHERE id = $1",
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
      "SELECT * FROM empresas WHERE id = $1 AND id = $2",
      [req.params.id, req.auth.empresaId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "No encontrado" });
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

router.put("/:id", requireRole("administrador"), async (req, res, next) => {
  const { nombre, direccion = null, telefono = null, correo } = req.body;
  try {
    const result = await pool.query(
      `UPDATE empresas
       SET nombre = $1, direccion = $2, telefono = $3, correo = $4
       WHERE id = $5 AND id = $6
       RETURNING *`,
      [nombre, direccion, telefono, correo, req.params.id, req.auth.empresaId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "No encontrado" });
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", requireRole("administrador"), async (req, res, next) => {
  try {
    const result = await pool.query(
      "DELETE FROM empresas WHERE id = $1 AND id = $2 RETURNING id",
      [req.params.id, req.auth.empresaId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "No encontrado" });
    res.json({ deleted: true });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
