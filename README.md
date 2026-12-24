# VARIABLES DE LA MISIÓN — Estudio de Terreno, CCMM y CMOC

Aplicación web táctica basada en la doctrina del Ejército del Perú:
- **ME 1-132** (*Preparación de Inteligencia del Campo de Batalla — PICB*)
- **ME 30-32** (*Topografía Común y Lectura de Cartas*)

## Módulos Incluidos
1. **TERRENO (Estudio y Calcos):**
   - Trazado georreferenciado del Área de Operaciones (AO) por clic en mapa o coordenadas **UTM (WGS84)** / **Lat-Lon**.
   - **Relieve (DEM en vivo):** Cálculo real de pendientes (% y °) y clasificación doctrinal (*Adecuado, Restrictivo, Impeditivo*) para *Tropas a Pie, Vehículos sobre Ruedas y Vehículos sobre Orugas*.
   - **Vegetación (Manual):** Polígonos Restrictivos e Impeditivos con achurado doctrinal.
   - **Sistema de Transportes:** Descarga de red vial (OpenStreetMap / Overpass) con espejos automáticos.
   - **Hidrografía:** Descarga de ríos y lagos (OSM) + trazado manual de cauces.
   - Exportación **KMZ individual** por capa y **KMZ General** separado en carpetas para Google Earth.
2. **CCMM (Condiciones Meteorológicas):**
   - Datos en vivo de **Open-Meteo (ECMWF / NOAA GFS)** y **GloFAS (Copernicus)** con enlaces directos a cada fuente.
   - **Datos del Tema Base (Modo Académico):** Edición manual de Día "D", ICNM/FCNV, las 4 fases lunares generales, salida/puesta lunar y horas de neblina/lluvia.
   - **Tabla de Visibilidad (1800 a 1700):** Interactiva y exportable a **PNG** y **SVG editable**.
   - **Matriz Semáforo de CCMM:** Evaluación doctrinal (*Favorable, Marginal, Desfavorable*) sobre Visibilidad, Transitabilidad, Personal, Equipos y Comunicaciones.
   - **Mapa de Efectos CCMM:** Pin arrastrable de caudal fluvial posicionado sobre el cauce real más cercano y leyenda de alto contraste.
3. **COC / CMOC (Calco Modificado de Obstáculos Combinados):**
   - Integración visual de obstáculos de Terreno + CCMM.
   - **Corredores de Movilidad (CM) con ancho dinámico:** Vista previa en vivo según escalón (*Comando Operacional, EO/DE, Brigada, Batallón*) que se ajusta automáticamente ante terreno impeditivo y alerta si el espacio es menor al mínimo reglamentario.
   - **Direcciones de Aproximación (DDAA):** Agrupación de 2 o más corredores en DDAA numeradas (Amigo Azul / Enemigo Rojo).
   - **Observación, Campos de Tiro y Zonas de Muerte:** Detección automática de cotas dominantes desde el DEM, radios de alcance por arma y cálculo geométrico automático de **Zonas de Muerte** por intersección.
   - **Cubiertas y Abrigos:** Detección de abrigos en el relieve DEM, cubiertas por vegetación/CCMM y recordatorio doctrinal de cubierta contra observación aérea.
   - **Puntos Críticos (Terreno Clave):** Sugerencia automática y edición/eliminación manual.
   - Exportación **KMZ individual por capa CMOC** y **KMZ General CMOC** separado en carpetas.
4. **Proyecto y Reportes:**
   - **Guardar / Cargar Proyecto (`.json`)** para retomar el trabajo sin perder datos.
   - **Exportar PDF:** Incluye mapa compuesto, estadísticas del AO, Matriz Semáforo de CCMM y Resumen Ejecutivo del CMOC.

## Despliegue en GitHub Pages
1. Sube todo el contenido de esta carpeta a la raíz de tu repositorio en GitHub (asegurándote de que `index.html` quede en la raíz).
2. Ve a **Settings → Pages → Branch: `main` / `/ (root)` → Save**.
3. Abre el enlace generado por GitHub Pages desde PC, iPad o móvil.
