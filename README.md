# Kinetia

Rutinas de fuerza y control corporal para quienes practican baile urbano, generadas con inteligencia artificial y
siempre dentro de límites seguros.

**Capstone (PTY4614)** · Sección 006D · Equipo 09 (trabajo individual) · Duoc UC, sede Maipú  
**Autora:** Karla Acuña Bravo · **Docente:** Aldo Alberto Martínez Órdenes

**Pruébala en la web:** https://kinetia.pages.dev (no necesita instalación ni cuenta).

## Qué es Kinetia

Kinetia complementa el entrenamiento de baile con rutinas de fuerza y control corporal para piernas, cadera, tobillos y
core, adaptadas a cada persona:

1. **Lo que la persona cuenta:** un cuestionario breve sobre su nivel, sus estilos de baile, su experiencia y lo que
   prefiere evitar, además de su edad, peso y estatura.
2. **Lo que las reglas permiten:** un motor de reglas deja solo los ejercicios compatibles y fija límites de carga según
   la edad y el IMC.
3. **Lo que decide la IA:** Claude (Anthropic) elige un ejercicio por bloque entre esas opciones, ajusta la dosis (nunca
   la sube) y explica por qué.
4. **Lo que comprueba la app:** valida cada elección antes de mostrarla. Si la IA no responde o se equivoca, usa la
   rutina por reglas y avisa el motivo.

Después, una sesión guiada acompaña cada ejercicio con animaciones propias. La respuesta a «¿Cómo te fue?» ajusta la
rutina siguiente; con dos sesiones seguidas fáciles, completas y sin molestias, se avanza a una variante más exigente.

Kinetia no enseña pasos de baile, no evalúa la técnica y no ofrece diagnóstico ni rehabilitación.

## Arquitectura

```mermaid
flowchart LR
  APP["App Kinetia<br/>teléfono o navegador<br/>(reglas, sesión guiada)"]
  BD[("SQLite local<br/>perfil, cuestionario, sesiones")]
  IA["Servidor de IA<br/>Cloudflare Pages o PC"]
  CL["API de Claude<br/>(Anthropic)"]
  APP --- BD
  APP -- "POST /api/rutina<br/>(sin nombre)" --> IA
  IA -- "Messages API<br/>(esquema JSON cerrado)" --> CL
```

| Parte | Tecnología |
|---|---|
| Aplicación | React Native 0.86, Expo SDK 57, Expo Router y TypeScript |
| Datos | SQLite (`expo-sqlite`), solo en el dispositivo |
| Inteligencia artificial | Claude Sonnet 5.5 (`claude-sonnet-5-5`) con salida estructurada (esquema JSON con opciones cerradas) |
| Servidor de IA | JavaScript estándar, sin dependencias: Node.js 18+ o Cloudflare Pages |
| Publicación web | Cloudflare Pages, con Wrangler |
| App Android | APK compilado con EAS Build (Expo) |

La clave de la API vive solo en el servidor; la app nunca la conoce. El nombre de la persona nunca se envía a la IA.

## Resultados principales (24-11-2026)

- **Pruebas automáticas:** 82 de 82 correctas (unitarias, de integración, de seguridad y de fallas repetidas), más una
  prueba de rendimiento.
- **Evaluación de la IA con un preparador físico** (31 historias con su elección; 30 con una preferencia clara):
  - Claude Sonnet 5.5, el modelo actual, coincidió en 30 de 30 y eligió lo mismo en las 3 repeticiones de cada historia;
  - Claude Haiku 5.5, el modelo anterior, coincidió en 29 de 30 (en 18 de 30 antes de ajustar las instrucciones);
  - los árboles de decisión de la Fase 2 coincidían en 23 de 30;
  - el resultado tiene límites que se explican en el documento técnico.
- **Tiempo de respuesta de la IA:** 10,9 segundos en promedio con Sonnet (9,8 con Haiku) en 20 consultas reales.
  Ninguna superó los 45 segundos que espera la app.
- **Costo de la IA:** unos 2 centavos de dólar por rutina con Sonnet.
- **Rutina por reglas:** se genera en 0,03 milisegundos en promedio.

## Cómo está organizado este repositorio

| Carpeta | Contenido |
|---|---|
| [`Fase 1/`](Fase%201/) | Definición del proyecto, presentación, autoevaluación y diario de reflexión. |
| [`Fase 2/Evidencias Grupales/`](Fase%202/Evidencias%20Grupales/) | Guías de desarrollo e informe final de la Fase 2, y planillas de evaluación (avance y final). |
| [`Fase 2/Evidencias Proyecto/Evidencias de documentación/`](Fase%202/Evidencias%20Proyecto/Evidencias%20de%20documentaci%C3%B3n/) | **Documento técnico y manual de usuario** (Word y PDF, con sus fuentes), catálogo de ejercicios, fichas simples, reglas de generación y revisiones. |
| [`Fase 2/Evidencias Proyecto/Evidencias de sistema/Aplicacion/`](Fase%202/Evidencias%20Proyecto/Evidencias%20de%20sistema/Aplicacion/) | **Código actual de la app y del servidor de IA** (actualizado en noviembre de 2026) y sus pruebas automáticas. Su README explica cómo abrirla. |
| [`Fase 2/Evidencias Proyecto/Evidencias de sistema/Base_de_datos/`](Fase%202/Evidencias%20Proyecto/Evidencias%20de%20sistema/Base_de_datos/) | Esquema SQLite entregado en la Fase 2 (versión 1). La versión 3 está en el código y en el documento técnico. |
| [`Fase 2/Evidencias Proyecto/Evidencias de sistema/Kinetia_arbol_k11_k12_v0_3/`](Fase%202/Evidencias%20Proyecto/Evidencias%20de%20sistema/Kinetia_arbol_k11_k12_v0_3/) | Entrenamiento del árbol de decisión K11/K12 (Fase 2). |
| [`Fase 3/`](Fase%203/) | Diario de reflexión (Evidencias Individuales), y presentación final del proyecto y planilla de evaluación de la presentación final (Evidencias Grupales). |

## Documentación

- **Documento técnico:** arquitectura, modelo de datos, diagramas UML, requisitos no funcionales, despliegue, pruebas,
  innovación, y límites y trabajo futuro. [PDF](Fase%202/Evidencias%20Proyecto/Evidencias%20de%20documentaci%C3%B3n/Kinetia_documento_tecnico_v1.0.pdf) ·
  [Word](Fase%202/Evidencias%20Proyecto/Evidencias%20de%20documentaci%C3%B3n/Kinetia_documento_tecnico_v1.0.docx)
- **Manual de usuario:** cada pantalla explicada con capturas. [PDF](Fase%202/Evidencias%20Proyecto/Evidencias%20de%20documentaci%C3%B3n/Kinetia_manual_usuario_v1.0.pdf) ·
  [Word](Fase%202/Evidencias%20Proyecto/Evidencias%20de%20documentaci%C3%B3n/Kinetia_manual_usuario_v1.0.docx)
- [Pruebas automáticas: qué revisan y cómo correrlas](Fase%202/Evidencias%20Proyecto/Evidencias%20de%20sistema/Aplicacion/pruebas/LEEME.md)
- [Comparación de Claude Haiku 5.5 y Sonnet 5.5 (resultados)](Fase%202/Evidencias%20Proyecto/Evidencias%20de%20sistema/Aplicacion/herramientas/resultado_comparacion_modelos.json)
- [Evaluación de la IA con el preparador físico](Fase%202/Evidencias%20Proyecto/Evidencias%20de%20sistema/Aplicacion/evidencias/Evaluacion_IA_preparador.md)
- [Servidor de IA: cómo usarlo](Fase%202/Evidencias%20Proyecto/Evidencias%20de%20sistema/Aplicacion/servidor/LEEME.md)
- [Cómo publicar la versión web](Fase%202/Evidencias%20Proyecto/Evidencias%20de%20sistema/Aplicacion/herramientas/PUBLICAR_WEB.md)

## Cómo probarla

- **En la web:** https://kinetia.pages.dev, en un navegador actualizado (no en modo incógnito, porque puede borrar los
  datos).
- **En Android (APK):** se compila con EAS Build; los pasos están en el
  [README de la app](Fase%202/Evidencias%20Proyecto/Evidencias%20de%20sistema/Aplicacion/README.md). El APK no se
  publica en este repositorio.
- **En el PC con Android:** se necesitan dos ventanas, una para el servicio de IA (con clave o en modo de prueba, sin
  costo) y otra para Expo. El paso a paso está en el
  [README de la app](Fase%202/Evidencias%20Proyecto/Evidencias%20de%20sistema/Aplicacion/README.md).

## Estado

Kinetia es un prototipo académico. Las fichas, las dosis y los nombres de los ejercicios están en revisión con un
preparador físico; por eso la versión web funciona en modo demostración, con el aviso de prototipo. Los límites
conocidos y el trabajo futuro están en el documento técnico.
