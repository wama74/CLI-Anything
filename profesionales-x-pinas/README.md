# Profesionales X Piñas

Herramientas de la organización Profesionales X Piñas para proponer la regeneración urbana del cantón Piñas (El Oro, Ecuador).

## captura-3d

Web app para capturar una calle con el celular y reconstruirla en 3D (fotogrametría) para Blender.

- Funciona en Android y iPhone desde el navegador. Necesita https para usar la cámara.
- La persona camina despacio; la app toma las fotos sola cuando la imagen avanzó lo suficiente (unas 80 % de superposición), descarta las movidas y avisa por voz si va rápido o si el celular está muy inclinado.
- Guarda cada foto con GPS, rumbo e inclinación en el propio celular (IndexedDB).
- Exporta lotes `.zip` de 50 fotos más un `.json` con los datos, para subirlos a Google Drive.
- Parámetros por URL: `?drive=<enlace de la carpeta de Drive>` y `?calle=<nombre>`.

Próximo paso (en la PC): quitar autos y personas con máscaras automáticas, reconstruir con COLMAP o Meshroom e importar a Blender.
