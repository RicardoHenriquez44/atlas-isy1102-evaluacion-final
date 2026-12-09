const path = require("path");
const fs = require("fs");
const express = require("express");
const multer = require("multer");
const { pool } = require("../db");
const { authenticate, requireRole } = require("../middleware/auth");

const router = express.Router();
router.use(authenticate);

const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype !== "application/pdf") {
      return cb(new Error("Solo se permiten archivos PDF"));
    }
    cb(null, true);
  },
});

// Crear contrato con archivo PDF (guardado en DB como bytea)
router.post("/", requireRole("administrador"), upload.single("file"), async (req, res) => {
  const {
    cliente_id,
    titulo,
    descripcion = null,
    fecha_inicio,
    fecha_fin,
  } = req.body;
  let connection;
  try {
    connection = await pool.connect();
    await connection.query("BEGIN");
    const clientIdNum = Number(cliente_id);
    const clientResult = await connection.query(
      "SELECT id FROM clientes WHERE id = $1 AND empresa_id = $2",
      [clientIdNum, req.auth.empresaId]
    );
    if (clientResult.rows.length === 0) {
      await connection.query("ROLLBACK");
      return res.status(404).json({ error: "Cliente no encontrado" });
    }

    const contractInsert = await connection.query(
      "INSERT INTO contratos (cliente_id, titulo, descripcion, fecha_inicio, fecha_fin) VALUES ($1, $2, $3, $4, $5) RETURNING *",
      [clientIdNum, titulo, descripcion, fecha_inicio, fecha_fin]
    );

    if (req.file && req.file.buffer) {
      await connection.query(
        "INSERT INTO documentos_contrato (contract_id, document) VALUES ($1, $2)",
        [contractInsert.rows[0].id, req.file.buffer]
      );
    }

    const authUser = req.auth;
    await connection.query(
      "INSERT INTO auditoria (usuario_id, empresa_id, accion) VALUES ($1, $2, $3)",
      [
        authUser.nombreUsuario,
        authUser.empresaId,
        `CONTRATOS_CREAR: creó contrato ${titulo} para cliente ${cliente_id}`,
      ]
    );

    await connection.query("COMMIT");
    res.status(201).json(contractInsert.rows[0]);
  } catch (err) {
    if (connection) {
      try {
        await connection.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("No se pudo revertir la creación del contrato:", rollbackError);
      }
    }
    console.error(err);
    res.status(500).json({
      error: "Error al crear contrato",
      glosa: "No fue posible crear el contrato",
    });
  } finally {
    if (connection) connection.release();
  }
});

// Listar contratos
router.get("/", async (req, res) => {
  try {
    const authUser = req.auth;

    if (!authUser || !authUser.empresaId) {
      return res.status(401).json({
        error: "No autorizado",
        glosa: "Token inválido o sin empresa asociada",
      });
    }
    const empresaId = authUser.empresaId;
    const result = await pool.query(
      `
      SELECT 
        c.id, 
        c.titulo, 
        c.descripcion, 
        c.fecha_inicio, 
        c.fecha_fin, 
        c.created_at,
        cl.nombre AS cliente_nombre
      FROM contratos c
      INNER JOIN clientes cl ON cl.id = c.cliente_id
      WHERE cl.empresa_id = $1
      ORDER BY c.id DESC
    `,
      [empresaId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({
      error: "Error al listar contratos",
      glosa: "No fue posible completar la operación",
    });
  }
});

// Servicio 1: Contratos por estado (por_vencer y vencido)
router.get("/estados", async (req, res) => {
  try {
    const authUser = req.auth;

    // Validar token y empresaId
    if (!authUser || !authUser.empresaId) {
      return res.status(401).json({
        error: "No autorizado",
        glosa: "Token inválido o sin empresa asociada",
      });
    }

    const empresaId = authUser.empresaId;
    const hoy = new Date();
    const hoyFormateado = hoy.toISOString().split("T")[0]; // YYYY-MM-DD
    const fecha30Dias = new Date(hoy);
    fecha30Dias.setDate(fecha30Dias.getDate() + 30);
    const fecha30DiasFormateada = fecha30Dias.toISOString().split("T")[0];

    // Contratos por vencer (fecha_fin entre hoy y 30 días)
    const porVencer = await pool.query(
      `SELECT c.id, c.cliente_id, c.titulo, c.descripcion, c.fecha_inicio, c.fecha_fin, c.created_at
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE cl.empresa_id = $1 
         AND c.fecha_fin >= $2 
         AND c.fecha_fin <= $3
       ORDER BY c.fecha_fin ASC
       LIMIT 3`,
      [empresaId, hoyFormateado, fecha30DiasFormateada]
    );

    // Contratos vencidos (fecha_fin ya pasó)
    const vencidos = await pool.query(
      `SELECT c.id, c.cliente_id, c.titulo, c.descripcion, c.fecha_inicio, c.fecha_fin, c.created_at
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE cl.empresa_id = $1 
         AND c.fecha_fin < $2
       ORDER BY c.fecha_fin DESC
       LIMIT 3`,
      [empresaId, hoyFormateado]
    );

    // Agregar estado a cada contrato
    const porVencerConEstado = porVencer.rows.map((contrato) => ({
      ...contrato,
      estado: "por_vencer",
    }));

    const vencidosConEstado = vencidos.rows.map((contrato) => ({
      ...contrato,
      estado: "vencido",
    }));

    res.json([...porVencerConEstado, ...vencidosConEstado]);
  } catch (err) {
    console.error(err);
    res.status(500).json({
      error: "Error al obtener contratos por estado",
      glosa: "No fue posible completar la operación",
    });
  }
});

// Servicio 2: Dashboard con estadísticas de la empresa
router.get("/dashboard", async (req, res) => {
  try {
    const authUser = req.auth;

    // Validar token y empresaId
    if (!authUser || !authUser.empresaId) {
      return res.status(401).json({
        error: "No autorizado",
        glosa: "Token inválido o sin empresa asociada",
      });
    }

    const empresaId = authUser.empresaId;
    const hoy = new Date();
    const hoyFormateado = hoy.toISOString().split("T")[0];

    // Fechas para los próximos 7, 15 y 30 días
    const fecha7Dias = new Date(hoy);
    fecha7Dias.setDate(fecha7Dias.getDate() + 7);
    const fecha7DiasFormateada = fecha7Dias.toISOString().split("T")[0];

    const fecha15Dias = new Date(hoy);
    fecha15Dias.setDate(fecha15Dias.getDate() + 15);
    const fecha15DiasFormateada = fecha15Dias.toISOString().split("T")[0];

    const fecha30Dias = new Date(hoy);
    fecha30Dias.setDate(fecha30Dias.getDate() + 30);
    const fecha30DiasFormateada = fecha30Dias.toISOString().split("T")[0];

    // Total de usuarios de la empresa
    const totalUsuariosResult = await pool.query(
      "SELECT COUNT(*) as total FROM empresa_usuarios WHERE empresa_id = $1",
      [empresaId]
    );
    const totalUsuarios = parseInt(totalUsuariosResult.rows[0].total);

    // Total de clientes asociados a la empresa
    const totalClientesResult = await pool.query(
      "SELECT COUNT(*) as total FROM clientes WHERE empresa_id = $1",
      [empresaId]
    );
    const totalClientes = parseInt(totalClientesResult.rows[0].total);

    // Total de contratos que vencen en los próximos 7 días
    const contratos7DiasResult = await pool.query(
      `SELECT COUNT(*) as total 
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE cl.empresa_id = $1 
         AND c.fecha_fin >= $2 
         AND c.fecha_fin <= $3`,
      [empresaId, hoyFormateado, fecha7DiasFormateada]
    );
    const contratos7Dias = parseInt(contratos7DiasResult.rows[0].total);

    // Total de contratos que vencen en los próximos 15 días
    const contratos15DiasResult = await pool.query(
      `SELECT COUNT(*) as total 
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE cl.empresa_id = $1 
         AND c.fecha_fin >= $2 
         AND c.fecha_fin <= $3`,
      [empresaId, hoyFormateado, fecha15DiasFormateada]
    );
    const contratos15Dias = parseInt(contratos15DiasResult.rows[0].total);

    // Total de contratos que vencen en los próximos 30 días
    const contratos30DiasResult = await pool.query(
      `SELECT COUNT(*) as total 
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE cl.empresa_id = $1 
         AND c.fecha_fin >= $2 
         AND c.fecha_fin <= $3`,
      [empresaId, hoyFormateado, fecha30DiasFormateada]
    );
    const contratos30Dias = parseInt(contratos30DiasResult.rows[0].total);

    res.json({
      totalUsuarios,
      totalClientes,
      contratosVencen7Dias: contratos7Dias,
      contratosVencen15Dias: contratos15Dias,
      contratosVencen30Dias: contratos30Dias,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      error: "Error al obtener estadísticas",
      glosa: "No fue posible completar la operación",
    });
  }
});

// Obtener contrato por id
router.get("/:id", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT c.id, c.cliente_id, c.titulo, c.descripcion, c.fecha_inicio, c.fecha_fin, c.created_at
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE c.id = $1 AND cl.empresa_id = $2`,
      [req.params.id, req.auth.empresaId]
    );
    if (result.rows.length === 0)
      return res.status(404).json({ error: "No encontrado" });
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({
      error: "Error al obtener contrato",
      glosa: "No fue posible completar la operación",
    });
  }
});

// Actualizar contrato
router.put("/:id", requireRole("administrador"), upload.single("file"), async (req, res) => {
  let connection;
  try {
    const authUser = req.auth;
    connection = await pool.connect();
    await connection.query("BEGIN");
    const empresaId = authUser.empresaId;
    const contratoId = req.params.id;

    // Verificar que el contrato pertenezca a la empresa del token
    const contratoExistente = await connection.query(
      `SELECT c.id, c.cliente_id, c.titulo
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE c.id = $1 AND cl.empresa_id = $2`,
      [contratoId, empresaId]
    );

    if (contratoExistente.rows.length === 0) {
      await connection.query("ROLLBACK");
      return res.status(404).json({
        error: "No encontrado",
        glosa: "Contrato no encontrado o no pertenece a tu empresa",
      });
    }

    const { cliente_id, titulo, descripcion, fecha_inicio, fecha_fin } =
      req.body;

    // Construir la consulta dinámicamente solo con los campos que se envían
    const updates = [];
    const values = [];
    let paramIndex = 1;

    if (cliente_id !== undefined) {
      const clientResult = await connection.query(
        "SELECT id FROM clientes WHERE id = $1 AND empresa_id = $2",
        [Number(cliente_id), empresaId]
      );
      if (clientResult.rows.length === 0) {
        await connection.query("ROLLBACK");
        return res.status(404).json({ error: "Cliente no encontrado" });
      }
      updates.push(`cliente_id = $${paramIndex}`);
      values.push(Number(cliente_id));
      paramIndex++;
    }

    if (titulo !== undefined) {
      updates.push(`titulo = $${paramIndex}`);
      values.push(titulo);
      paramIndex++;
    }

    if (descripcion !== undefined) {
      updates.push(`descripcion = $${paramIndex}`);
      values.push(descripcion);
      paramIndex++;
    }

    if (fecha_inicio !== undefined) {
      updates.push(`fecha_inicio = $${paramIndex}`);
      values.push(fecha_inicio);
      paramIndex++;
    }

    if (fecha_fin !== undefined) {
      updates.push(`fecha_fin = $${paramIndex}`);
      values.push(fecha_fin);
      paramIndex++;
    }

    let result;
    if (updates.length > 0) {
      values.push(contratoId);
      values.push(empresaId);
      result = await connection.query(
        `UPDATE contratos 
         SET ${updates.join(", ")}
         WHERE id = $${paramIndex}
           AND EXISTS (
             SELECT 1 FROM clientes cl
             WHERE cl.id = contratos.cliente_id AND cl.empresa_id = $${paramIndex + 1}
           )
         RETURNING *`,
        values
      );
    } else {
      result = await connection.query(
        `SELECT c.* FROM contratos c
         INNER JOIN clientes cl ON cl.id = c.cliente_id
         WHERE c.id = $1 AND cl.empresa_id = $2`,
        [contratoId, empresaId]
      );
    }

    // Si se envía un nuevo archivo, actualizarlo
    if (req.file && req.file.buffer) {
      await connection.query(
        "INSERT INTO documentos_contrato (contract_id, document) VALUES ($1, $2)",
        [contratoId, req.file.buffer]
      );
    }

    await connection.query(
      "INSERT INTO auditoria (usuario_id, empresa_id, accion) VALUES ($1, $2, $3)",
      [
        authUser.nombreUsuario,
        empresaId,
        `CONTRATOS_ACTUALIZAR: actualizó contrato ID ${contratoId} - ${
          titulo || contratoExistente.rows[0].titulo
        }`,
      ]
    );

    await connection.query("COMMIT");
    res.json(result.rows[0]);
  } catch (err) {
    if (connection) {
      try {
        await connection.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("No se pudo revertir la actualización del contrato:", rollbackError);
      }
    }
    console.error(err);
    res.status(500).json({
      error: "Error al actualizar contrato",
      glosa: "No fue posible actualizar el contrato",
    });
  } finally {
    if (connection) connection.release();
  }
});

// Descargar/visualizar el último documento asociado al contrato
router.get("/:id/file", async (req, res) => {
  try {
    const doc = await pool.query(
      `SELECT d.document
       FROM documentos_contrato d
       INNER JOIN contratos c ON c.id = d.contract_id
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE c.id = $1 AND cl.empresa_id = $2
       ORDER BY d.id DESC
       LIMIT 1`,
      [req.params.id, req.auth.empresaId]
    );
    if (doc.rows.length === 0)
      return res.status(404).json({ error: "Documento no encontrado" });
    const buffer = doc.rows[0].document;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", 'inline; filename="contrato.pdf"');
    res.send(buffer);
  } catch (err) {
    console.error(err);
    res.status(500).json({
      error: "Error al obtener archivo",
      glosa: "No fue posible completar la operación",
    });
  }
});

// Eliminar contrato y su archivo
router.delete("/:id", requireRole("administrador"), async (req, res) => {
  let connection;
  try {
    connection = await pool.connect();
    await connection.query("BEGIN");
    const existing = await connection.query(
      `SELECT c.id FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE c.id = $1 AND cl.empresa_id = $2`,
      [req.params.id, req.auth.empresaId]
    );
    if (existing.rows.length === 0) {
      await connection.query("ROLLBACK");
      return res.status(404).json({ error: "No encontrado" });
    }

    await connection.query("DELETE FROM documentos_contrato WHERE contract_id=$1", [
      req.params.id,
    ]);
    await connection.query(
      "DELETE FROM contratos WHERE id=$1",
      [req.params.id]
    );

    await connection.query(
      "INSERT INTO auditoria (usuario_id, empresa_id, accion) VALUES ($1, $2, $3)",
      [
        req.auth.nombreUsuario,
        req.auth.empresaId,
        `CONTRATOS_ELIMINAR: eliminó contrato ID ${req.params.id}`,
      ]
    );

    await connection.query("COMMIT");
    res.json({ deleted: true });
  } catch (err) {
    if (connection) {
      try {
        await connection.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("No se pudo revertir la eliminación del contrato:", rollbackError);
      }
    }
    console.error(err);
    res.status(500).json({
      error: "Error al eliminar contrato",
      glosa: "No fue posible eliminar el contrato",
    });
  } finally {
    if (connection) connection.release();
  }
});

module.exports = router;
