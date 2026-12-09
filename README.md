# Atlas

Sistema web para administrar empresas, clientes, contratos y documentos, compuesto por una SPA en React, una API REST en Express y PostgreSQL.

## Requisitos

- Docker Desktop con Docker Compose
- Node.js 18 o superior para ejecutar pruebas fuera de Docker
- Python 3.12 y Selenium para la suite de interfaz
- Apache JMeter 5.6.3 para pruebas de carga

## Inicio local

1. Copie `.env.example` a `.env` y reemplace ambos valores de ejemplo por secretos locales propios. Use un valor seguro de al menos 32 caracteres para `JWT_SECRET`.
2. Desde la raíz del proyecto:

   ```powershell
   docker compose up --build -d
   ```

- Frontend: `http://localhost:5173`
- API y documentación Swagger: `http://localhost:4000` y `http://localhost:4000/docs`
- Registre una empresa desde la interfaz para crear la primera cuenta administradora.

Las credenciales de Compose son solo para desarrollo. No exponga este entorno a Internet ni reutilice sus secretos en producción. `http://localhost` no ofrece TLS; la terminación TLS debe configurarse en un proxy/ingress de producción.

## Base de datos y migraciones

`sql/init.sql` se ejecuta automáticamente al crear el volumen por primera vez. Para bases ya existentes, aplique las migraciones explícitamente. En PowerShell:

```powershell
Get-Content -Raw .\sql\migrations\20261125_authz_sessions.sql |
  docker compose exec -T db psql -U postgres -d atlas -v ON_ERROR_STOP=1
```

La migración añade el ámbito de empresa a auditoría, crea el registro de tokens revocados y asocia registros históricos únicamente cuando existe una asociación de empresa inequívoca.

## Autenticación y permisos

- `POST /autenticacion/login` emite un JWT de dos horas, con usuario, asociación, empresa y `jti`.
- Las rutas privadas verifican el JWT, la asociación vigente en la base de datos y que el token no haya sido revocado.
- `POST /autenticacion/logout` revoca el JWT actual.
- Las rutas inexistentes responden JSON `404` y conservan la política CSP de Helmet.
- Administradores pueden gestionar datos dentro de su empresa.
- Editores pueden consultar clientes y contratos de su empresa; las mutaciones retornan `403`.
- Las rutas de usuarios, auditoría, vínculos y administración de roles están restringidas al administrador.
- El registro de empresa es público, limitado por IP y crea usuario, empresa, asociación y auditoría en una transacción.
- Las descargas de contratos se sirven por una ruta autenticada y limitada a la empresa del usuario.

## Pruebas

```powershell
npm.cmd test
node .\test\manual-e2e.js
$env:ATLAS_TEST_USERNAME = 'usuario-administrador-local'
$env:ATLAS_TEST_PASSWORD = 'contraseña-local'
$env:ATLAS_TEST_DATABASE_URL = "postgres://postgres:$env:POSTGRES_PASSWORD@localhost:5432/atlas"
node .\test\authorization-e2e.js
Set-Location .\Atlas-Frontend-main
npm.cmd run lint
npm.cmd run build
```

Defina `ATLAS_TEST_USERNAME` y `ATLAS_TEST_PASSWORD` con una cuenta administradora local antes de ejecutar las pruebas E2E o Selenium. Defina `ATLAS_TEST_DATABASE_URL` con una URL que use el mismo `POSTGRES_PASSWORD` local de `.env` para la suite de autorización. La suite Selenium WebDriver se ejecuta con el Python que tenga Selenium instalado:

```powershell
& "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe" .\selenium\atlas_selenium_test.py
```

Para JMeter, ejecute `jmeter\ejecutar-jmeter.ps1 -Profile Full`; el script obtiene un JWT local y crea JTL, dashboard y resumen en `reports\jmeter\`. El perfil completo mide 10 usuarios durante 60 s, 500 usuarios con rampa de 30 s durante 300 s y un pico de 200 usuarios con rampa de 10 s durante 120 s, de acuerdo con la plantilla de evaluación. Las cifras locales sirven para comparar este entorno, no para declarar capacidad de producción.

## Evidencia y límites conocidos

- Los informes generados y capturas temporales bajo `reports\` no se versionan. El informe EFT final está en `docs\evaluacion-final\`.
- Los casos de autorización y aislamiento entre empresas se prueban con fixtures temporales y limpieza.
- La aplicación local no configura TLS ni cifrado de columnas en reposo; ambos requieren configuración y gestión de claves antes de producción.
- Las copias de seguridad y restauraciones deben ejecutarse y verificarse como parte de un entorno operativo; el desarrollo local no constituye un DRP certificado.
- La CI ejecuta pruebas unitarias, API E2E, autorización/aislamiento multiempresa, auditorías de dependencias, lint, build y un ZAP baseline; el baseline sin autenticación no reemplaza pruebas DAST autenticadas. Las suites E2E se ejecutan contra un Compose de CI con base de datos efímera.
