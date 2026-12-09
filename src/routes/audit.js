const express = require("express");
const { pool } = require("../db");
const { authenticate, requireRole } = require("../middleware/auth");

const router = express.Router();
router.use(authenticate, requireRole("administrador"));

router.get("/", async (req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT * FROM auditoria WHERE empresa_id = $1 ORDER BY id DESC",
      [req.auth.empresaId]
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

router.all("/", (_req, res) => {
  res.status(405).json({ error: "La auditoría se genera automáticamente" });
});

module.exports = router;
