const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const app = require("../src/app");

test("GET / expone el estado básico y cabeceras de seguridad", async () => {
  const response = await request(app).get("/");

  assert.equal(response.status, 200);
  assert.equal(response.body.status, "ok");
  assert.equal(response.headers["x-powered-by"], undefined);
  assert.ok(response.headers["x-content-type-options"]);
});

test("rutas inexistentes conservan la CSP de Helmet", async () => {
  const response = await request(app).get("/sitemap.xml");
  const csp = response.headers["content-security-policy"];

  assert.equal(response.status, 404);
  assert.equal(response.body.error, "Ruta no encontrada");
  assert.match(csp, /base-uri 'self'/);
  assert.match(csp, /form-action 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
});

test("rechaza login sin credenciales", async () => {
  const response = await request(app)
    .post("/autenticacion/login")
    .send({});

  assert.equal(response.status, 400);
  assert.equal(response.body.error, "Datos incompletos");
});

test("rechaza origen CORS fuera de la lista permitida", async () => {
  const response = await request(app)
    .get("/")
    .set("Origin", "https://sitio-externo.example");

  assert.equal(response.headers["access-control-allow-origin"], undefined);
});

test("requiere sesión para datos privados y operaciones de contrato", async () => {
  const requests = [
    request(app).get("/usuarios"),
    request(app).get("/auditoria"),
    request(app).get("/empresas/1"),
    request(app).get("/contratos/1"),
    request(app).get("/contratos/1/file"),
    request(app).get("/roles"),
    request(app).get("/empresa-usuarios"),
    request(app).get("/metricas"),
    request(app).post("/contratos").field("titulo", "sin sesión"),
    request(app).delete("/contratos/1"),
  ];

  const responses = await Promise.all(requests);
  assert.deepEqual(responses.map((response) => response.status), Array(requests.length).fill(401));
});

test("registro público exige política de contraseña segura", async () => {
  const response = await request(app)
    .post("/empresas")
    .send({
      usuario: {
        nombre_usuario: "test",
        contrasena_hash: "weak",
        correo: "test@example.com",
      },
      empresa: { nombre: "Test", correo: "test-company@example.com" },
    });

  assert.equal(response.status, 400);
});
