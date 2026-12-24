# VARIABLES DE LA MISIÓN (ME 1-132 / ME 30-32)

Aplicación web modular para Estudio de Terreno, Condiciones Meteorológicas (CCMM) y Calco Modificado de Obstáculos Combinados (COC / CMOC).

## Estructura del proyecto
- `index.html` — Estructura principal de las 3 interfaces y portada.
- `styles.css` — Estilos oscuros de alto contraste y soporte móvil.
- `js/core.js` — Estado global, conversión UTM/WGS84, mapas base, guardado `.json`, exportador KMZ y PDF.
- `js/terreno.js` — Interfaz 1 (AO, Relieve DEM AWS Terrarium, Vegetación manual, Vías OSM y Hidrografía).
- `js/ccmm.js` — Interfaz 2 (Open-Meteo, GloFAS arrastrable, Tema Base editable, Tabla de Visibilidad PNG/SVG y Semáforo).
- `js/cmoc.js` — Interfaz 3 (Corredores de ancho dinámico, DDAA, Campos de Tiro/Zonas de Muerte, Cubiertas/Abrigos y Puntos Críticos).

## Cómo publicar en GitHub Pages
1. Descomprime el archivo ZIP.
2. Sube el contenido de la carpeta (`index.html`, `styles.css`, `README.md` y la carpeta `js/`) a la raíz de tu repositorio público en GitHub.
3. Verifica que el archivo principal se llame exactamente `index.html` (sin doble extensión).
4. Ve a **Settings > Pages**, selecciona la rama **main** y carpeta **/ (root)**, y guarda.
