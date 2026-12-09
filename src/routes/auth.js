const express = require("express");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const { pool } = require("../db");
const { authenticate } = require("../middleware/auth");

const router = express.Router();

router.post("/login", async (req, res) => {
  const { nombre_usuario, password } = req.body;
  if (!nombre_usuario || !password) {
    return res.status(400).json({ error: "Datos incompletos" });
  }
  if (!process.env.JWT_SECRET) {
    console.error("JWT_SECRET no está configurado");
    return res.status(500).json({ error: "Configuración de seguridad incompleta" });
  }
  try {
    const result = await pool.query(
      "SELECT id, nombre_usuario, contrasena_hash FROM usuarios WHERE nombre_usuario = $1",
      [nombre_usuario]
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ error: "Credenciales inválidas" });
    }
    const user = result.rows[0];
    const passwordMatches = user.contrasena_hash.startsWith("$2")
      ? await bcrypt.compare(password, user.contrasena_hash)
      : user.contrasena_hash === password;
    if (!passwordMatches) {
      return res.status(401).json({ error: "Credenciales inválidas" });
    }
    if (!user.contrasena_hash.startsWith("$2")) {
      await pool.query(
        "UPDATE usuarios SET contrasena_hash=$1 WHERE id=$2",
        [await bcrypt.hash(password, 12), user.id]
      );
    }

    // Obtener el empresa_usuario id y empresa_id más reciente para este usuario
    const empresaUsuarioResult = await pool.query(
      `SELECT eu.id, eu.empresa_id, r.nombre AS rol
       FROM empresa_usuarios eu
       INNER JOIN roles r ON r.id = eu.rol_id
       WHERE eu.usuario_id = $1
       ORDER BY eu.id DESC
       LIMIT 1`,
      [user.id]
    );
    if (empresaUsuarioResult.rows.length === 0) {
      return res.status(403).json({ error: "Usuario sin empresa asignada" });
    }

    const membership = empresaUsuarioResult.rows[0];
    const jti = crypto.randomUUID();

    const token = jwt.sign(
      { 
        usuarioId: user.id, 
        nombreUsuario: user.nombre_usuario,
        empresaUsuarioId: membership.id,
        empresaId: membership.empresa_id,
        rol: membership.rol,
        jti,
      },
      process.env.JWT_SECRET,
      { expiresIn: "2h" }
    );

    // Registrar en auditoría
    await pool.query(
      "INSERT INTO auditoria (usuario_id, empresa_id, accion) VALUES ($1, $2, $3)",
      [user.nombre_usuario, membership.empresa_id, "LOGIN: usuario inició sesión"]
    );

    res.json({ token });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error en login" });
  }
});

router.post("/logout", authenticate, async (req, res, next) => {
  let connection;
  try {
    connection = await pool.connect();
    await connection.query("BEGIN");
    const expiresAt = new Date(req.auth.exp * 1000);
    await connection.query(
      "INSERT INTO jwt_revocados (jti, expira_en) VALUES ($1, $2) ON CONFLICT (jti) DO NOTHING",
      [req.auth.jti, expiresAt]
    );
    await connection.query(
      "INSERT INTO auditoria (usuario_id, empresa_id, accion) VALUES ($1, $2, $3)",
      [req.auth.nombreUsuario, req.auth.empresaId, "LOGOUT: usuario cerró sesión"]
    );
    await connection.query("COMMIT");
    res.status(204).end();
  } catch (error) {
    if (connection) {
      try {
        await connection.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("No se pudo revertir el cierre de sesión:", rollbackError);
      }
    }
    next(error);
  } finally {
    if (connection) connection.release();
  }
});

module.exports = router;
