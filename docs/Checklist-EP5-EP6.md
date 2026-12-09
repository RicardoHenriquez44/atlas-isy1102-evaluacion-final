# Checklist de Evaluación EP5 y EP6 - Atlas

Esta checklist registra el estado de cada entregable y evidencia. “Implementado” no significa “probado”: solo los elementos con evidencia de ejecución se consideran verificados. Los resultados históricos se identifican como tales y deberán repetirse si cambia el código, la configuración o el entorno.

## Estado general

- **EP5 (informe):** DOCX contrastado con la pauta oficial; contiene resultados repetidos, matriz de trazabilidad y plan de mantenimiento. Falta revisión visual final. La usuaria pidió omitir el nombre del docente, lo que incumple un requisito formal de portada; no se inventará.
- **EP6 (presentación y defensa):** 8 diapositivas en HTML y [PDF exportado](../reports/Presentacion-EP6.pdf), con una diapositiva por página y rejillas de escritorio preservadas al imprimir. La página de seguridad se revisó visualmente tras corregir la exportación; el guion suma 10 minutos y aún falta ensayo oral y preparación individual para 5 minutos de preguntas.
- **Avance de checklist:** 10 de 16 puntos verificados, 4 parciales y 2 pendientes. Si cada parcial cuenta como medio punto, el avance operativo es **75,0%**; no es una nota ni pondera los criterios oficiales. El 92,8% de la estimación EP5 es otro indicador, calculado con la rúbrica.
- **Evaluación estimada EP5 según la pauta oficial:** **92,8/100 (92,8%)** como estimación crítica del informe/evidencia, no una calificación docente. Se aplica el descriptor máximo de IE1 porque el criterio pide identificar los enfoques/herramientas principales, explicar su función y dar ejemplos pertinentes; no exige DAST exhaustivo. Los límites reales siguen declarados y no se presentan como resueltos. Los PDF no especifican conversión a escala 1–7. La nota de EP6 no puede estimarse sin observar la exposición individual.
- **Entorno actual:** Docker Compose se levantó sin eliminar el volumen; API, DB y frontend quedaron en ejecución saludable tras las pruebas.
- **Reejecución integral (29/11/2026) y comprobación posterior (01/12/2026):** unitarias 6/6; API E2E 21/21; autorización/tenant 16/16; Selenium 6/6; JMeter Full 359.259 muestras y 0 errores. Los informes de auditoría del 29/11 no registraron vulnerabilidades, pero una auditoría completa posterior del frontend, el 01/12, detectó 1 vulnerabilidad crítica transitiva en `cross-spawn@7.0.6` (dependencia de desarrollo vía ESLint); backend reportó 0. No se aplicaron cambios automáticos. ZAP baseline pasivo del 01/12: 67 PASS, 0 FAIL y una alerta `Non-Storable Content` con 2 instancias asociadas a `no-store`; el proceso devuelve código 2 por la alerta. El lint conserva 3 advertencias y el build advierte que el bundle JS supera 500 kB. La CI actual usa `npm audit --omit=dev` y no cubre el hallazgo de desarrollo.

### Estados

- [x] **Verificado:** existe evidencia de ejecución y resultado.
- [~] **Parcial:** hay avance/evidencia, pero falta completar alcance o corroboración.
- [ ] **Pendiente:** falta implementar, obtener datos o ejecutar la validación.

### Ponderaciones de las pautas

- **EP5 (encargo grupal, 11% de la asignatura):** IE1 seguridad 30%, IE3 diagrama/controles 14%, IE5 automatización/eficiencia 24%, IE7 mantenimiento 20%, IE9 documentación 12%.
- **EP6 (presentación individual, 24% de la asignatura):** IE2 seguridad 30%, IE4 explicación del diagrama 14%, IE6 evidencia e impacto en tiempo/recursos 24%, IE8 mantenimiento 20%, IE10 recursos visuales 12%. La defensa dura 10 minutos más 5 minutos de preguntas y el orden puede ser aleatorio.
- **Formalidades EP5:** entrega Word o PDF; portada con nombres completos, carrera, sección, docente y fecha; títulos Arial 12, cuerpo Arial 11, interlineado 1,5, texto justificado, redacción técnica formal y capturas legibles. La pauta solicita comentar evaluaciones previas y el feedback docente disponible.

### Evaluación crítica de EP5 con la rúbrica

Se aplica el nivel de logro que mejor corresponde a la evidencia actual y se usa el puntaje de ese nivel indicado en la rúbrica. No se asignan puntos extra por tener más archivos: la evidencia debe sustentar el criterio. La rúbrica no proporciona niveles intermedios; por eso los valores son discretos.

| Criterio | Máximo | Nivel estimado | Puntaje | Fundamento y descuento |
|---|---:|---|---:|---|
| IE1 · Enfoques y herramientas de seguridad | 30 | Muy buen desempeño | **30** | El descriptor máximo pide identificar con claridad los enfoques/herramientas principales, explicar su función y aportar ejemplos pertinentes. El informe lo hace con pruebas API/RBAC, ZAP baseline y npm audit, incluyendo ejemplos de sesión, aislamiento multiempresa, SQLi/XSS de prueba y dependencias. ZAP pasivo/no autenticado y SQLi acotado se mantienen como límites explícitos; el indicador no exige cobertura exhaustiva ni DAST autenticado. |
| IE3 · Diagrama y controles automatizados con referencias | 14 | Muy buen desempeño | **14** | El informe incluye un flujo de CI y una matriz que relaciona controles/evidencias con OWASP, ISO/IEC 25010, ISO/IEC/IEEE 29119 y legislación aplicable, declarando los límites de cumplimiento. La pauta evalúa el diseño y su documentación; no exige demostrar una ejecución remota de GitHub Actions. |
| IE5 · Automatización de casos y aseguramiento de calidad | 24 | Buen desempeño | **19,2** | Reejecución: suites automatizadas (6/6, 21/21, 16/16, 6/6) y JMeter Full con 359.259 muestras y 0 errores. API E2E y autorización completaron 37 comprobaciones en 0,51 s y 1,67 s en una ejecución local anterior; falta línea base manual equivalente y el p95 sigue elevado: 1.631 ms a 500 usuarios. Selenium IDE aparece en la plantilla operativa, aunque no en el criterio del PDF oficial. |
| IE7 · Mantenimiento, calidad, seguridad y cumplimiento | 20 | Muy buen desempeño | **20** | El informe analiza mitigaciones priorizadas y un plan con frecuencias (PR, release, mensual, trimestral y cambios legales), responsables sugeridos y evidencia de cierre. Los controles aún no desplegados están marcados como pendientes, sin presentarlos como hechos. |
| IE9 · Documentación de resultados y mejora continua | 12 | Buen desempeño | **9,6** | Informe estructurado con evidencia y límites explícitos. Descuento por revisión visual/paginación pendiente, nombre del docente omitido por instrucción de la usuaria y falta del feedback real de EV1/EV2 solicitado en el encargo. |
| **Total estimado EP5** | **100** |  | **92,8/100** | Estimación crítica según los niveles oficiales (100/80/60/30/0), no calificación docente. La conversión a escala 1–7 depende de la regla oficial del curso. |

**Lectura crítica:** el estimado supera 92 porque IE1 se puntúa contra su descriptor (explicación clara y ejemplos pertinentes), no contra requisitos de seguridad de producción que la pauta no exige demostrar. Las limitaciones ZAP/SQLi se mantienen visibles como riesgos y tareas futuras. Los descuentos restantes son eficiencia no comparada con una línea base manual y formalidades/feedback pendientes. El 0% de errores JMeter no compensa la latencia alta del perfil de 500 usuarios. EP5 y EP6 son evaluaciones distintas; este puntaje no predice el desempeño oral.

**SonarQube:** se revisaron las pautas oficiales EP5 y EP6 y la plantilla operativa del proyecto; ninguna lo solicita. Solo existía `sonar-project.properties` con exclusiones, sin workflow ni análisis ejecutado. Se eliminó esa configuración huérfana: mantenerla no aportaba cumplimiento ni evidencia.

## EP5 - Informe escrito

| Estado | Requisito / criterio | Evidencia actual o acción pendiente |
|---|---|---|
| [~] | Portada con integrantes, carrera, sección, docente y fecha | Integrantes confirmados como completos por la usuaria: Verónica Ávila y Ricardo Henriquez. El DOCX incluye carrera, sección 002D y fecha; “Evaluación 3” será el título. Por instrucción de la usuaria se omitirá el nombre del docente, lo que deja incumplido ese punto formal de la pauta. |
| [x] | Contexto del sistema, propósito, criterios de calidad y estructura del informe | Incluido en `reports/Evaluacion-3-Atlas.docx`. |
| [~] | Trabajo de evaluaciones previas y ajustes basados en feedback docente | Se usa el informe EV2 como antecedente. El DOCX ahora declara que no se recibió feedback docente de EV1/EV2 y que no se atribuyen comentarios inexistentes; los ajustes se relacionan con hallazgos de pruebas. Sigue siendo parcial porque no se pudo contrastar con feedback real. |
| [x] | Enfoques y herramientas de seguridad explicados con alcance y ejemplos | El informe documenta pruebas de API/autorización, rate limit, XSS de prueba y OWASP ZAP baseline; aclara que ZAP fue pasivo y no autenticado. |
| [x] | Diagrama de controles automatizados y referencias normativas/legales | El informe incorpora el flujo de CI y referencias a OWASP, ISO/IEC 25010, ISO/IEC/IEEE 29119 y legislación chilena. Se declara expresamente que citar normas no demuestra cumplimiento legal. |
| [x] | Casos automatizados funcionales y no funcionales, con eficiencia y trazabilidad | Reejecución actual: backend unitario 6/6, API E2E 21/21, autorización/multiempresa 16/16 y Selenium WebDriver 6/6. Evidencias: [unitarias](../reports/eval3-validation/fresh-20261129/unit-tests-rerun.log), [API E2E](../reports/eval3-validation/fresh-20261129/api-e2e-rerun.log), [autorización](../reports/eval3-validation/fresh-20261129/authorization-e2e-rerun.log) y [Selenium](../reports/eval3-validation/fresh-20261129/selenium-rerun/selenium-rerun.log). Los fixtures fueron limpiados. La regresión multiempresa cubre dos patrones SQLi y verifica el aislamiento. Falta comparar duración/recursos con una línea base manual; el `.side` de Selenium IDE sigue pendiente solo para completar la plantilla operativa. |
| [x] | Perfiles de rendimiento requeridos y reporte de métricas | Reejecución JMeter 5.6.3: 359.259 muestras, 0 errores; métricas por perfil en [JSON](../reports/eval3-validation/fresh-20261129/jmeter-profile-summary.json), [JTL](../reports/jmeter/run-20261129-150938/results.jtl) y [dashboard](../reports/jmeter/run-20261129-150938/dashboard/index.html). 10 usuarios/60 s: p95 33 ms; 500/5 min: p95 1.631 ms; pico 200/10+120 s: media 237,38 ms y p95 575 ms. API y DB quedaron saludables al finalizar. La telemetría detallada de 40 muestras corresponde a la corrida previa, no a esta repetición. |
| [x] | Resultados de seguridad, hallazgos, criticidad y mitigaciones | [ZAP baseline del 01/12](../reports/capturas-EP5-20261201/09-zap-baseline.html): 67 PASS, 0 FAIL y una alerta `Non-Storable Content` con 2 instancias asociadas a `Cache-Control: no-store`; análisis pasivo y no autenticado. Auditoría completa del 01/12: [backend](../reports/capturas-EP5-20261201/02-backend-audit.log) con 0 vulnerabilidades y [frontend](../reports/capturas-EP5-20261201/05-frontend-audit.log) con 1 crítica transitiva de desarrollo (`cross-spawn@7.0.6`), sin cambios automáticos aplicados. La CI usa `npm audit --omit=dev`, por lo que este hallazgo requiere remediación/justificación y una verificación que incluya dependencias de desarrollo. |
| [x] | Incidentes y riesgos residuales con acciones de mejora | El informe registra hallazgos corregidos y residuales, evidencia, criticidad y acción priorizada; incluye tareas específicas para p95, TLS, cifrado, secretos, backup/restore, RTO/RPO, accesibilidad y DAST. Los controles no demostrados siguen marcados como pendientes, no como defectos cerrados. |
| [x] | Plan de mantenimiento relacionado con calidad, seguridad y cumplimiento | Incluido en el informe: controles de release, actualización/auditoría, CI y seguimiento de hallazgos; la ejecución remota de CI sigue pendiente. |
| [~] | Formato, tablas, evidencias legibles y versión final Word/PDF | El DOCX usa estilos Arial 11, justificado e interlineado 1,5; los títulos son Arial 12. Se ajustó el tamaño de tablas y pies de figura a 11 para alinearlos con la pauta. Falta revisar visualmente la paginación; el nombre del docente se omitió por instrucción expresa. Word es un formato de entrega aceptado; PDF no es obligatorio si se entrega el DOCX. |
| [ ] | Entrega final revisada | Cerrar los pendientes anteriores, revisar que cada resultado tenga evidencia y guardar el paquete final para AVA. |

## EP6 - Apoyo visual y defensa individual

| Estado | Requisito / criterio | Evidencia actual o acción pendiente |
|---|---|---|
| [x] | Presentación visual coherente con el informe | `docs/Presentacion-EP6.html` y [PDF](../reports/Presentacion-EP6.pdf): 8 diapositivas, guion de 10 minutos y una diapositiva por página. Se corrigieron los hechos del audit frontend del 01/12, el alcance de ZAP y la omisión de dependencias dev en CI; el PDF fue regenerado y la página de seguridad revisada visualmente. Las notas de exposición quedan en el HTML y no aparecen en el PDF. |
| [~] | Exposición de 10 minutos y preparación para 5 minutos de preguntas | El guion reparte 10 minutos entre diapositivas; falta ensayar con cronómetro y preparar/practicar respuestas para los 5 minutos de preguntas. |
| [ ] | Dominio individual de la solución y participación | Cada integrante debe poder explicar arquitectura, controles, casos, resultados y límites sin depender de otro integrante. |
| [x] | Apoyo visual y evidencia técnica legibles | PDF de 8 páginas con contraste y contenido ajustado al formato apaisado, más dashboard JMeter, capturas Selenium, logs y reporte ZAP enlazados. Sigue pendiente elegir qué evidencias mostrar oralmente y cuantificar comparación frente a pruebas manuales. |

## Evidencia existente

- Informe: `reports/Evaluacion-3-Atlas.docx`
- Presentación EP6: `docs/Presentacion-EP6.html` y `reports/Presentacion-EP6.pdf`
- Plan JMeter: `jmeter/atlas-load.jmx`
- Ejecución JMeter vigente: `reports/jmeter/run-20261129-150938/` y `reports/eval3-validation/fresh-20261129/jmeter-profile-summary.json`
- Logs reejecutados unitarias/API/RBAC/Selenium/auditorías/lint/build: `reports/eval3-validation/fresh-20261129/`
- Telemetría Docker detallada de una ejecución anterior: `reports/eval3-validation/full-20261129-140530/`
- Dashboard JMeter previo: `reports/jmeter/eval3-full-20261125-0212/dashboard/index.html`
- Pruebas backend/API: `reports/eval3-validation/unit-tests.log`, `api-e2e.log`, `authorization-e2e.log`
- Pruebas Selenium: `reports/eval3-validation/selenium-final.log` y `reports/selenium/`
- Auditorías de dependencias: `reports/eval3-validation/npm-audit.json` y `frontend-audit-final.json`
- Auditoría frontend/backend posterior (01/12), ZAP y resumen de calidad: `reports/capturas-EP5-20261201/`
- ZAP: `reports/zap/zap-baseline-final.html` y `zap-baseline-final.json`
- CI declarada: `.github/workflows/ci.yml` (no se ha confirmado ejecución remota en GitHub)

## Próxima secuencia de trabajo

1. Revisar visualmente la paginación final del informe DOCX; la portada omite el docente por indicación previa y el feedback docente de EV1/EV2 no estaba disponible.
2. Ensayar individualmente los 10 minutos y preparar respuestas para los 5 minutos de defensa; la nota de EP6 depende de esa evaluación oral.
3. Decidir si se quiere incorporar el nombre real del docente y aportar feedback auténtico de EV1/EV2, si existe.
4. Confirmar política de limpieza/estado del entorno y cierre de servicios cuando terminen las pruebas manuales.
