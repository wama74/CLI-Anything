# Profesionales X Piñas

Herramientas de la organización Profesionales X Piñas para proponer la regeneración urbana del cantón Piñas (El Oro, Ecuador).

## captura-3d

Web app para capturar una calle con el celular y reconstruirla en 3D (fotogrametría) para Blender. Funciona en Android y iPhone desde el navegador (necesita https).

**Lógica de captura**
1. Medir: inicio y final con GPS (promedio de 9 s) y anchos de calzada y aceras con cinta.
2. Estaciones: la app reparte estaciones cada ~3 m en cada acera y cada ~6 m en el centro. En cada una pide 6 tomas: hacia el final de la calle (calibra el giro), de frente a la acera opuesta (medio, arriba, abajo) y dos diagonales. Dispara sola cuando el celular está en el giro y la inclinación pedidos, quieto y nítido. Entre estaciones cuenta los pasos.
3. Pasadas caminando: letreros, materiales, portales, monumento, escala y ambiente.
4. Preguntas en el sitio: anchos, alto de puerta, estatura de referencia, pisos y material de cada fachada.

**Datos para reconstruir**: cada foto se nombra `D05_frente-arriba_123.jpg` (estación y toma) y lleva en el JSON su posición planificada `x_m` (desde el inicio) e `y_m` (+ izquierda), giro objetivo y medido, inclinación, GPS y medidas de escala.

**Envío**: lotes .zip de 50 fotos, o subida automática a un servidor PHP (Hostinger) con `subir.php`.

Parámetros por URL: `?clave=` (subida automática), `?drive=` (carpeta de Drive), `?calle=`, `?res=alta` (4K; por defecto 1920 px).

**Instalar en Hostinger**: sube el contenido de `captura-3d/` a la carpeta del subdominio, cambia `$CLAVE` en `subir.php` y comparte `https://subdominio/?clave=TU_CLAVE`. Las fotos quedan en `capturas/<fecha>/`.

Próximo paso (en la PC): quitar autos y personas con máscaras automáticas, reconstruir con COLMAP o Meshroom usando las posiciones planificadas e importar a Blender.

## Dos proyectos

Al tocar **Empezar** se elige:

- **Regeneración urbana**: plan por estaciones de la calle Sucre (lo de arriba).
- **Iglesia**: 60 tomas guiadas del paquete de Blender en `captura-3d/iglesia/` (`iglesia.js`). Calibración en la puerta principal, imagen de Blender encima de la cámara con % de encaje y auto-captura, fotos extra de detalle y exportación `capturas_iglesia_retorno.zip` según `iglesia/CONTRATO_RETORNO_BLENDER.md`. Las fotos se suben a `capturas/iglesia/`.

## App para Android (.apk)

`android/` es una app Android con todo incluido: la web app (`captura-3d/`) y las imágenes de Blender se copian dentro del .apk y se abren con un WebView desde `https://appassets.androidplatform.net/assets/www/` (sin internet). La app pide cámara y ubicación, gira sola aunque la rotación esté bloqueada, mantiene la pantalla encendida, guarda los ZIP en Descargas/Captura3D y sube las fotos a `https://cap3dwm.arqwama.com/subir.php` (el `.htaccess` del servidor permite ese origen). La clave de subida se escribe dentro de la app.

El .apk compilado se publica como `captura-3d/captura3d.apk` y la página lo ofrece como "Opción 2". La firma no está en el repo. Para compilar: `PXP_KEYSTORE=<ruta .jks> PXP_KS_PASS=<clave> gradle assembleRelease` con el SDK de Android en `local.properties`.
