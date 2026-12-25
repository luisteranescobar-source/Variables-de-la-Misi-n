# VARIABLES DE LA MISIÓN — Plataforma Táctica GIS (ME 1-132 / ME 30-32)

Aplicación web modular para el análisis del **Terreno**, evaluación de **Condiciones Meteorológicas (CCMM)** y confección del **Calco Modificado de Obstáculos Combinados (COC/CMOC)**.

## Estructura del Proyecto
```text
├── index.html          # Estructura principal (Portada y 3 interfaces)
├── README.md           # Documentación del repositorio
├── css/
│   └── styles.css      # Estilos tácticos, retícula y controles Leaflet oscuros
└── js/
    ├── config.js       # Estado global, umbrales ME 1-132, UTM y utilidades
    ├── terreno.js      # AO, motor DEM (Horn), Vegetación, Vías e Hidrografía
    ├── ccmm.js         # Open-Meteo, GloFAS, Tema Base, Tabla 24h y Semáforo
    ├── cmoc.js         # Corredores dinámicos, DDAA, Tiro/Zonas de Muerte y PC
    ├── export.js       # Exportadores KMZ (por capas y carpetas), PDF y JSON
    └── app.js          # Navegación de pestañas y enlaces de eventos
```

## Despliegue en GitHub Pages
1. Sube **el contenido interno** de esta carpeta (`index.html`, `README.md`, `css/` y `js/`) a la raíz de tu repositorio en GitHub.
2. Verifica en **Settings → Pages** que esté seleccionada la rama `main` y la carpeta `/ (root)`.
3. Espera ~1 minuto y recarga con `Ctrl + Shift + R`.
