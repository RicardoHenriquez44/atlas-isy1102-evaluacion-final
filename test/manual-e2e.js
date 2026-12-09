const BASE_URL = process.env.ATLAS_API_URL || "http://localhost:4000";
const username = process.env.ATLAS_TEST_USERNAME;
const password = process.env.ATLAS_TEST_PASSWORD;

const results = [];
const contractsCreated = new Set();
let clientId;
let token;
let unauthenticatedContractTitle;

async function call(method, route, { auth = false, body, form } = {}) {
  const headers = {};
  if (auth && token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${BASE_URL}${route}`, {
    method,
    headers,
    body: form || (body === undefined ? undefined : JSON.stringify(body)),
  });
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : await response.arrayBuffer();
  return { status: response.status, data, headers: response.headers };
}

function check(name, passed, details) {
  results.push({ name, passed, details });
  console.log(`${passed ? "PASS" : "FAIL"} | ${name} | ${details}`);
}

async function checkStatus(name, method, route, expected, options = {}) {
  const response = await call(method, route, options);
  check(name, response.status === expected, `esperado ${expected}, recibido ${response.status}`);
  return response;
}

function makeContractForm(title) {
  const form = new FormData();
  form.append("cliente_id", String(clientId));
  form.append("titulo", title);
  form.append("descripcion", "Contrato temporal de prueba de integración");
  form.append("fecha_inicio", new Date().toISOString().slice(0, 10));
  form.append("fecha_fin", new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
  form.append("file", new Blob(["%PDF-1.4\nAtlas test PDF\n%%EOF"], { type: "application/pdf" }), "atlas-test.pdf");
  return form;
}

async function cleanupContracts() {
  for (const id of contractsCreated) {
    try {
      const response = await call("DELETE", `/contratos/${id}`, { auth: true });
      if (response.status === 200 || response.status === 404) contractsCreated.delete(id);
    } catch (error) {
      console.error(`No se pudo limpiar contrato de prueba ${id}:`, error.message);
    }
  }
}

async function cleanup() {
  await cleanupContracts();
  if (clientId) {
    try {
      await call("DELETE", `/clientes/${clientId}`, { auth: true });
    } catch (error) {
      console.error(`No se pudo limpiar cliente de prueba ${clientId}:`, error.message);
    }
  }
}

async function run() {
  if (!username || !password) {
    throw new Error("Defina ATLAS_TEST_USERNAME y ATLAS_TEST_PASSWORD para ejecutar las pruebas E2E.");
  }

  try {
    const login = await call("POST", "/autenticacion/login", {
      body: { nombre_usuario: username, password },
    });
    check("API-01 Login válido", login.status === 200 && Boolean(login.data.token), `HTTP ${login.status}`);
    if (!login.data.token) throw new Error("No se obtuvo token; revise las credenciales de prueba.");
    token = login.data.token;

    const tokenPayload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    const userId = tokenPayload.usuarioId;
    const empresaId = tokenPayload.empresaId;

    await checkStatus("API-02 Clientes sin sesión", "GET", "/clientes", 401);
    await checkStatus("API-03 Contratos sin sesión", "GET", "/contratos", 401);
    await checkStatus("API-04 Usuarios sin sesión", "GET", `/usuarios/${userId}`, 401);
    await checkStatus("API-05 Auditoría sin sesión", "GET", "/auditoria", 401);
    await checkStatus("API-06 Empresa sin sesión", "GET", `/empresas/${empresaId}`, 401);

    const customer = {
      nombre: `Atlas E2E ${Date.now()}`,
      correo: `atlas-e2e-${Date.now()}@example.com`,
      es_empresa: false,
    };
    const createdClient = await call("POST", "/clientes", { auth: true, body: customer });
    check("API-07 Crear cliente", createdClient.status === 201, `HTTP ${createdClient.status}`);
    if (createdClient.status !== 201) throw new Error("No se pudo crear el cliente temporal.");
    clientId = createdClient.data.id;

    const listedClients = await call("GET", "/clientes", { auth: true });
    check("API-08 Listar clientes", listedClients.status === 200 && listedClients.data.some((item) => item.id === clientId), `HTTP ${listedClients.status}`);

    const sqlSearch = await call(
      "GET",
      `/clientes/search?name=${encodeURIComponent("' OR '1'='1 --")}`,
      { auth: true }
    );
    const sqlSearchIsScoped = Array.isArray(sqlSearch.data) &&
      sqlSearch.data.every((item) => String(item.empresa_id) === String(empresaId));
    check("SEC-05 Búsqueda con sintaxis SQL", sqlSearch.status === 200 && sqlSearchIsScoped, `HTTP ${sqlSearch.status}; resultados dentro de empresa: ${sqlSearchIsScoped}`);

    const updatedClient = await call("PUT", `/clientes/${clientId}`, {
      auth: true,
      body: { ...createdClient.data, nombre: `${customer.nombre} actualizado` },
    });
    check("API-09 Actualizar cliente", updatedClient.status === 200 && updatedClient.data.nombre.endsWith("actualizado"), `HTTP ${updatedClient.status}`);

    const unauthorizedCreate = await call("POST", "/contratos", {
      form: makeContractForm(unauthenticatedContractTitle = `Atlas E2E sin autorización ${Date.now()}`),
    });
    if (unauthorizedCreate.status === 201) contractsCreated.add(unauthorizedCreate.data.id);
    let unauthorizedCreatePersisted = unauthorizedCreate.status === 201;
    if (clientId) {
      const contractRows = await call("GET", "/contratos", { auth: true });
      for (const contract of contractRows.data || []) {
        if (contract.titulo === unauthenticatedContractTitle) {
          contractsCreated.add(contract.id);
          unauthorizedCreatePersisted = true;
        }
      }
    }
    check("SEG-01 Crear contrato sin sesión", unauthorizedCreate.status === 401, `esperado 401, recibido ${unauthorizedCreate.status}`);
    check("SEG-06 Crear contrato anónimo no deja datos", !unauthorizedCreatePersisted, `registro persistido: ${unauthorizedCreatePersisted}`);

    const authorizedContractTitle = `Atlas E2E autorizado ${Date.now()}`;
    const createdContract = await call("POST", "/contratos", {
      auth: true,
      form: makeContractForm(authorizedContractTitle),
    });
    check("API-10 Crear contrato con PDF", createdContract.status === 201, `HTTP ${createdContract.status}`);
    if (createdContract.status !== 201) throw new Error("No se pudo crear el contrato temporal.");
    const contractId = createdContract.data.id;
    contractsCreated.add(contractId);

    const contractDetails = await call("GET", `/contratos/${contractId}`);
    check("SEG-02 Leer contrato sin sesión", contractDetails.status === 401, `esperado 401, recibido ${contractDetails.status}`);

    const anonymousContractFile = await call("GET", `/contratos/${contractId}/file`);
    const contractFile = await call("GET", `/contratos/${contractId}/file`, { auth: true });
    const fileStartsWithPdf = contractFile.status === 200 &&
      Buffer.from(contractFile.data).toString("utf8").startsWith("%PDF-");
    check("SEG-03 Descargar archivo sin sesión", anonymousContractFile.status === 401, `esperado 401, recibido ${anonymousContractFile.status}`);
    check("API-11 PDF almacenado", contractFile.status === 200 && fileStartsWithPdf, `HTTP ${contractFile.status}, PDF ${fileStartsWithPdf}`);

    const dashboard = await call("GET", "/contratos/dashboard", { auth: true });
    check("API-12 Dashboard contratos", dashboard.status === 200 && typeof dashboard.data.totalClientes === "number", `HTTP ${dashboard.status}`);

    const updateForm = new FormData();
    updateForm.append("titulo", "Atlas E2E contrato actualizado");
    const updatedContract = await call("PUT", `/contratos/${contractId}`, {
      auth: true,
      form: updateForm,
    });
    check("API-13 Actualizar contrato", updatedContract.status === 200 && updatedContract.data.titulo === "Atlas E2E contrato actualizado", `HTTP ${updatedContract.status}`);

    const unauthorizedDelete = await call("DELETE", `/contratos/${contractId}`);
    if (unauthorizedDelete.status === 200) contractsCreated.delete(contractId);
    check("SEG-04 Eliminar contrato sin sesión", unauthorizedDelete.status === 401, `esperado 401, recibido ${unauthorizedDelete.status}`);
    const contractsAfterAnonymousDelete = await call("GET", "/contratos", { auth: true });
    const contractRemains = (contractsAfterAnonymousDelete.data || []).some(
      (contract) => contract.titulo === "Atlas E2E contrato actualizado"
    );
    check("SEG-07 DELETE anónimo conserva contrato", contractRemains, `contrato permanece: ${contractRemains}`);

    await cleanupContracts();
    const deletedClient = await call("DELETE", `/clientes/${clientId}`, { auth: true });
    check("API-14 Eliminar cliente", deletedClient.status === 200, `HTTP ${deletedClient.status}`);
    if (deletedClient.status === 200) clientId = undefined;
  } finally {
    await cleanup();
  }

  const failures = results.filter((result) => !result.passed);
  console.log(`\nResultado API E2E: ${results.length - failures.length}/${results.length} comprobaciones aprobadas.`);
  if (failures.length) process.exitCode = 1;
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
