const express = require("express");
const { pool } = require("../db");
const { authenticate, requireRole } = require("../middleware/auth");

const router = express.Router();
router.use(authenticate, requireRole("administrador"));

router.get("/", async (req, res, next) => {
  try {
    const result = await pool.query("SELECT id, nombre FROM roles ORDER BY id");
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT id, nombre FROM roles WHERE id = $1",
      [req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "No encontrado" });
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

router.all(["/", "/:id"], (_req, res) => {
  res.status(405).json({ error: "Los roles del sistema son predefinidos" });
});

module.exports = router;
