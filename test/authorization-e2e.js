const { randomBytes } = require("node:crypto");
const { Pool } = require("pg");

const BASE_URL = process.env.ATLAS_API_URL || "http://localhost:4000";
const DATABASE_URL = process.env.ATLAS_TEST_DATABASE_URL;
const adminUsername = process.env.ATLAS_TEST_USERNAME;
const adminPassword = process.env.ATLAS_TEST_PASSWORD;
const results = [];
const pool = DATABASE_URL ? new Pool({ connectionString: DATABASE_URL }) : null;

let tenantId;
let tenantUserId;
let editorUserId;
let editorMembershipId;
let clientAId;
let clientBId;
let adminToken;
let tenantAdminToken;
let editorToken;

function check(name, passed, details) {
  results.push({ name, passed });
  console.log(`${passed ? "PASS" : "FAIL"} | ${name} | ${details}`);
}

async function call(method, route, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${BASE_URL}${route}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await response.json() : null;
  return { status: response.status, data };
}

async function login(nombre_usuario, password) {
  const response = await call("POST", "/autenticacion/login", {
    body: { nombre_usuario, password },
  });
  if (response.status !== 200 || !response.data.token) {
    throw new Error(`No se pudo iniciar sesión para el fixture: HTTP ${response.status}`);
  }
  return response.data.token;
}

async function cleanup() {
  if (!pool) return;
  const connection = await pool.connect();
  try {
    await connection.query("BEGIN");
    if (clientAId) await connection.query("DELETE FROM clientes WHERE id = $1", [clientAId]);
    if (tenantId) {
      await connection.query(
        `DELETE FROM documentos_contrato d
         USING contratos c, clientes cl
         WHERE d.contract_id = c.id AND c.cliente_id = cl.id AND cl.empresa_id = $1`,
        [tenantId]
      );
      await connection.query(
        "DELETE FROM contratos c USING clientes cl WHERE c.cliente_id = cl.id AND cl.empresa_id = $1",
        [tenantId]
      );
      await connection.query("DELETE FROM clientes WHERE empresa_id = $1", [tenantId]);
      await connection.query("DELETE FROM auditoria WHERE empresa_id = $1", [tenantId]);
      await connection.query("DELETE FROM empresa_usuarios WHERE empresa_id = $1", [tenantId]);
      await connection.query("DELETE FROM empresas WHERE id = $1", [tenantId]);
    }
    if (tenantUserId || editorUserId) {
      await connection.query(
        `DELETE FROM usuarios u
         WHERE u.id = ANY($1::bigint[])
           AND NOT EXISTS (
             SELECT 1 FROM empresa_usuarios eu WHERE eu.usuario_id = u.id
           )`,
        [[tenantUserId, editorUserId].filter(Boolean)]
      );
    }
    await connection.query("COMMIT");
  } catch (error) {
    await connection.query("ROLLBACK");
    throw error;
  } finally {
    connection.release();
    await pool.end();
  }
}

async function run() {
  if (!DATABASE_URL) {
    throw new Error("Defina ATLAS_TEST_DATABASE_URL para ejecutar y limpiar los fixtures de autorización.");
  }
  if (!adminUsername || !adminPassword) {
    throw new Error("Defina ATLAS_TEST_USERNAME y ATLAS_TEST_PASSWORD para ejecutar las pruebas de autorización.");
  }

  try {
    const tenantPassword = `Atlas-${randomBytes(32).toString("hex")}A1!`;
    const editorPassword = `Atlas-${randomBytes(32).toString("hex")}A1!`;
    adminToken = await login(adminUsername, adminPassword);
    const adminPayload = JSON.parse(Buffer.from(adminToken.split(".")[1], "base64url").toString());
    const companyAId = adminPayload.empresaId;

    const createdClientA = await call("POST", "/clientes", {
      token: adminToken,
      body: {
        nombre: `Atlas E2E A ${Date.now()}`,
        correo: `atlas-e2e-a-${Date.now()}@example.com`,
        es_empresa: false,
      },
    });
    check("RBAC-01 Administrador crea cliente en su empresa", createdClientA.status === 201, `HTTP ${createdClientA.status}`);
    clientAId = createdClientA.data?.id;

    const suffix = Date.now();
    const registration = await call("POST", "/empresas", {
      body: {
        usuario: {
          nombre_usuario: `atlas-e2e-tenant-${suffix}`,
          contrasena_hash: tenantPassword,
          correo: `atlas-e2e-tenant-${suffix}@example.com`,
        },
        empresa: {
          nombre: `Atlas E2E Tenant ${suffix}`,
          correo: `empresa-e2e-${suffix}@example.com`,
        },
      },
    });
    check("TENANT-01 Registro crea empresa y administrador", registration.status === 201, `HTTP ${registration.status}`);
    tenantId = registration.data?.empresa?.id;
    tenantUserId = registration.data?.usuario?.id;
    tenantAdminToken = await login(`atlas-e2e-tenant-${suffix}`, tenantPassword);

    const createdClientB = await call("POST", "/clientes", {
      token: tenantAdminToken,
      body: {
        nombre: `Atlas E2E B ${suffix}`,
        correo: `atlas-e2e-b-${suffix}@example.com`,
        es_empresa: false,
      },
    });
    check("TENANT-02 Administrador B crea cliente propio", createdClientB.status === 201, `HTTP ${createdClientB.status}`);
    clientBId = createdClientB.data?.id;

    const listA = await call("GET", "/clientes", { token: adminToken });
    const sqlInjectionPayloads = ["' OR '1'='1 --", "%' OR 1=1 --"];
    const searchResponses = await Promise.all(
      sqlInjectionPayloads.map((payload) =>
        call("GET", `/clientes/search?name=${encodeURIComponent(payload)}`, { token: adminToken })
      )
    );
    check(
      "TENANT-03 Listado y búsqueda A no exponen clientes B",
      listA.status === 200 &&
        !listA.data.some((client) => client.id === clientBId) &&
        searchResponses.every(
          (response) =>
            response.status === 200 &&
            response.data.every((client) => String(client.empresa_id) === String(companyAId))
        ),
      `listado HTTP ${listA.status}; búsquedas HTTP ${searchResponses.map((response) => response.status).join(",")}`
    );
    const readClientB = await call("GET", `/clientes/${clientBId}`, { token: adminToken });
    check("TENANT-04 A no puede leer cliente B", readClientB.status === 404, `HTTP ${readClientB.status}`);
    const readCompanyB = await call("GET", `/empresas/${tenantId}`, { token: adminToken });
    check("TENANT-05 A no puede leer empresa B", readCompanyB.status === 404, `HTTP ${readCompanyB.status}`);
    check("TENANT-06 Token A pertenece a empresa distinta", companyAId !== tenantId, `empresa A=${companyAId}, B=${tenantId}`);

    const editor = await call("POST", "/empresa-usuarios", {
      token: adminToken,
      body: {
        nombre_usuario: `atlas-e2e-editor-${suffix}`,
        contrasena_hash: editorPassword,
        correo: `atlas-e2e-editor-${suffix}@example.com`,
        rol_id: 2,
      },
    });
    check("RBAC-02 Administrador asigna rol editor", editor.status === 201, `HTTP ${editor.status}`);
    editorMembershipId = editor.data?.id;
    editorUserId = editor.data?.usuario_id;
    editorToken = await login(`atlas-e2e-editor-${suffix}`, editorPassword);

    const editorRead = await call("GET", "/clientes", { token: editorToken });
    check("RBAC-03 Editor puede leer su empresa", editorRead.status === 200, `HTTP ${editorRead.status}`);
    const editorCreate = await call("POST", "/clientes", {
      token: editorToken,
      body: { nombre: "No debe crearse", correo: `no-creado-${suffix}@example.com` },
    });
    check("RBAC-04 Editor no puede crear clientes", editorCreate.status === 403, `HTTP ${editorCreate.status}`);
    const editorUpdate = await call("PUT", `/clientes/${clientAId}`, {
      token: editorToken,
      body: { nombre: "No debe actualizarse" },
    });
    check("RBAC-05 Editor no puede modificar clientes", editorUpdate.status === 403, `HTTP ${editorUpdate.status}`);
    const editorDelete = await call("DELETE", `/clientes/${clientAId}`, { token: editorToken });
    check("RBAC-06 Editor no puede eliminar clientes", editorDelete.status === 403, `HTTP ${editorDelete.status}`);
    const editorAudit = await call("GET", "/auditoria", { token: editorToken });
    check("RBAC-07 Editor no puede leer auditoría", editorAudit.status === 403, `HTTP ${editorAudit.status}`);
    const editorContractCreate = await call("POST", "/contratos", { token: editorToken });
    check("RBAC-08 Editor no puede crear contratos", editorContractCreate.status === 403, `HTTP ${editorContractCreate.status}`);

    const logout = await call("POST", "/autenticacion/logout", { token: editorToken });
    check("SESS-01 Logout revoca token", logout.status === 204, `HTTP ${logout.status}`);
    const revokedRequest = await call("GET", "/clientes", { token: editorToken });
    check("SESS-02 Token revocado no accede", revokedRequest.status === 401, `HTTP ${revokedRequest.status}`);
  } finally {
    try {
      if (editorMembershipId && adminToken) {
        await call("DELETE", `/empresa-usuarios/${editorMembershipId}`, { token: adminToken });
      }
      if (tenantId && tenantAdminToken) {
        const membership = await pool.query(
          "SELECT id FROM empresa_usuarios WHERE empresa_id = $1 AND usuario_id = $2",
          [tenantId, tenantUserId]
        );
        if (membership.rows[0]) {
          await call("DELETE", `/empresa-usuarios/${membership.rows[0].id}`, { token: tenantAdminToken });
        }
      }
    } finally {
      await cleanup();
    }
  }

  const failures = results.filter((result) => !result.passed);
  console.log(`\nResultado autorización E2E: ${results.length - failures.length}/${results.length} comprobaciones aprobadas.`);
  if (failures.length) process.exitCode = 1;
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
