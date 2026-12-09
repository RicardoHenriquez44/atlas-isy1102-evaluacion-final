const jwt = require("jsonwebtoken");
const { pool } = require("../db");

function getToken(req) {
  const authorization = req.headers.authorization || "";
  if (!authorization.startsWith("Bearer ")) return null;
  return authorization.slice(7);
}

async function authenticate(req, res, next) {
  const token = getToken(req);
  if (!token || !process.env.JWT_SECRET) {
    return res.status(401).json({ error: "No autorizado" });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: "No autorizado" });
  }

  if (!decoded.usuarioId || !decoded.empresaUsuarioId || !decoded.empresaId || !decoded.jti) {
    return res.status(401).json({ error: "No autorizado" });
  }

  try {
    const membership = await pool.query(
      `SELECT r.nombre AS rol
       FROM empresa_usuarios eu
       INNER JOIN roles r ON r.id = eu.rol_id
       LEFT JOIN jwt_revocados jr
         ON jr.jti = $4 AND jr.expira_en > NOW()
       WHERE eu.id = $1
         AND eu.usuario_id = $2
         AND eu.empresa_id = $3
         AND jr.jti IS NULL`,
      [decoded.empresaUsuarioId, decoded.usuarioId, decoded.empresaId, decoded.jti]
    );

    if (membership.rows.length === 0) {
      return res.status(401).json({ error: "No autorizado" });
    }

    req.auth = {
      ...decoded,
      empresaId: Number(decoded.empresaId),
      usuarioId: Number(decoded.usuarioId),
      rol: membership.rows[0].rol,
    };
    next();
  } catch (error) {
    next(error);
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.auth || !roles.includes(req.auth.rol)) {
      return res.status(403).json({ error: "Prohibido", glosa: "No tiene permisos para esta operación" });
    }
    next();
  };
}

module.exports = { authenticate, requireRole };
