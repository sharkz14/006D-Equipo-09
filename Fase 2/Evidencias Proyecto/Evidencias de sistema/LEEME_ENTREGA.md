# Kinetia · Evidencias de sistema

Karla Acuña Bravo · actualizado el 1 de diciembre de 2026

Esta carpeta reúne el código de Kinetia y las evidencias técnicas que lo acompañan.

| Carpeta | Contenido |
|---|---|
| [`Aplicacion`](Aplicacion/) | Código actual de la app y del servidor de IA, con sus pruebas automáticas (`pruebas/`) y herramientas (`herramientas/`). Su README explica cómo abrirla. |
| [`Base_de_datos`](Base_de_datos/) | Esquema SQLite entregado en el avance de la Fase 2 (versión 1). La versión 3 está en el código y en el documento técnico. |
| [`Kinetia_arbol_k11_k12_v0_3`](Kinetia_arbol_k11_k12_v0_3/) | Entrenamiento del árbol de decisión K11/K12 de la Fase 2. Sirvió de comparación para evaluar la IA; el flujo actual no lo usa. |

El documento técnico y el manual de usuario están en la carpeta
[`Evidencias de documentación`](../Evidencias%20de%20documentaci%C3%B3n/).

## Historia de esta carpeta

- **13 de octubre de 2026 (avance de la Fase 2):** primera entrega del código y de la base de datos. Se retiraron los
  restos de Angular/Ionic que la app no usaba y se reemplazó el README de ejemplo por instrucciones en español.
- **Noviembre de 2026:** la app se actualizó con la IA generativa, la sesión guiada, las animaciones y el rediseño, y se
  agregaron las pruebas automáticas.
- **24 y 25 de noviembre de 2026:** la IA pasó a Claude Sonnet 5.5 tras compararlo con Haiku, se agregaron reglas para
  fallas repetidas (82 pruebas en total) y se compiló el APK para Android con EAS Build.
