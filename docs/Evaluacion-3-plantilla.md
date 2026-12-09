# Evaluacion 3 - Atlas

## Identificacion
- Proyecto: Atlas
- Entorno: Docker Compose local
- Fecha:
- Responsable:

## 3.1 Seguridad
| ID | Tipo | Herramienta | Resultado obtenido | Severidad |
|---|---|---|---|---|
| SEG-01 | Enumeracion | WPScan | Adaptado a Atlas: revisar dependencia de expresiones, rutas expuestas y datos sensibles | |
| SEG-02 | Fuerza bruta | Prueba HTTP/rate-limit | Registrar intentos bloqueados | |
| SEG-03 | SQL injection | ZAP / casos negativos | Verificar consultas parametrizadas | |
| SEG-04 | XSS | ZAP / formularios | Verificar sanitizacion y cabeceras | |

## 3.2 CI/CD y ZAP
Adjuntar `reports/zap-baseline.html` y `reports/zap-baseline.json`.
Interpretar cada alerta con URL, severidad, impacto, recomendacion y estado.

## 3.3 Automatizacion
| ID | Nombre | Herramienta | Resultado | Observaciones |
|---|---|---|---|---|
| AUT-01 | Login exitoso | Selenium IDE | | |
| AUT-02 | Crear cliente | Selenium IDE | | |
| AUT-03 | Cerrar sesion | Selenium IDE | | |

Ejecutar el archivo `selenium/atlas-automatizacion.side` desde Selenium IDE.

## 3.4.2 Prueba de estres
Ejecutar `jmeter/atlas-load.jmx` con JMeter en modo no GUI.

| Escenario | Usuarios | Duracion | Throughput | Latencia | Error % | Hallazgo |
|---|---:|---:|---:|---:|---:|---|
| Carga constante | 10 | 60 s | | | | |
| Estres | 500 | 5 min | | | | |
| Pico | 200 | 10 s + 120 s | | | | |

Incluir CPU, memoria, dashboard JMeter y grafico Usuarios vs Tiempo de Respuesta.
