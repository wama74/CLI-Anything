# Captura 3D · estado del proyecto

Comando: cuando walter escribe **"captura 3D"**, se lee este archivo, se revisa lo pendiente y se continúa desde aquí. Al terminar cada sesión de trabajo se actualiza la sección "Última actualización" y "Pendientes".

## Qué es
Web app de **Profesionales X Piñas** (ONG de pineños en EE. UU.) para capturar con el celular una calle del cantón Piñas y reconstruirla en 3D para Blender: regeneración urbana y animación con personas y vehículos.

- Calle piloto: **Calle Sucre, Piñas** (unos 100 m). Inicio -3.680361, -79.683635 · Final -3.680584, -79.682754.
- Quien captura: un amigo de walter en Piñas, sobre todo con Android (también iPhone).
- Logo: PROFESIONALES (negro) X (roja, dos brochazos) PIÑAS (negro). Diseño blanco, negro y rojo.

## Dónde está
- Publicada: https://cap3dwm.arqwama.com/ (Hostinger de walter). Para subir fotos solas: `?clave=CLAVE` (la clave está en `subir.php` del servidor).
- Código: repo `wama74/CLI-Anything`, rama `claude/project-thread-f2a28g`, carpeta `profesionales-x-pinas/captura-3d/` (index.html, app.js, app.css, subir.php, capturas/.htaccess).
- Paquete para Hostinger: `/mnt/project-files/pinas-3d/captura-3d-hostinger.zip`. Para actualizar: `captura-3d-actualizacion.zip` (todo menos `subir.php`, que tiene la clave).

## Dos proyectos (desde 2026-12-25)
Al tocar Empezar, el operador elige **Regeneración urbana** (calle Sucre, todo lo de abajo) o **Iglesia**.

### Iglesia · 60 tomas guiadas
- Paquete de Blender de walter (`iglesia_capture_pack.zip`) copiado en `captura-3d/iglesia/`: `manifest.json` (60 tomas E01–E16 exterior, I01–I44 interior; posición local, yaw, pitch, lente 1x/0.5x, umbral de encaje), `renders/`, `overlays/*_overlay.png` (bordes) y `*_edgemask_240x180.png` (máscara), `CONTRATO_RETORNO_BLENDER.md`. Código en `iglesia.js`.
- Al abrir el proyecto, la app guarda las 181 imágenes en el celular (caché `captura3d-iglesia-v1`) para trabajar sin internet.
- **Calibración** una vez en el sitio: en el centro de la puerta principal (local x=9.6, y=0), celular plano apuntando al altar → rumbo del eje de la iglesia + GPS de la puerta. Brújula real: Android `deviceorientationabsolute`, iPhone `webkitCompassHeading`.
- Tarjeta "siguiente toma": render, instrucciones, plano SVG con el punto y el cono de visión. Exterior: GPS dice cuántos metros y hacia dónde. Interior: solo plano.
- Cámara horizontal 4:3 con la imagen de Blender encima (Bordes, Fantasma, Mixto, transparencia), % de encaje = 0.65·bordes (Sobel 240×180, bordes ±2 px, descontando el azar, escala /0.5) + 0.35·orientación (yaw y pitch; solo pitch sin calibrar). Auto-captura con encaje ≥ umbral del manifiesto y horizonte ≤ 4° durante 650 ms; botón manual siempre. Lente 0.5x si el navegador lo permite (si no, aviso).
- Revisar (comparar con Blender) → Repetir o Usar y seguir (abre la próxima toma). "+ Foto extra de detalle" con etiqueta y toma más cercana.
- Exporta `capturas_iglesia_retorno.zip` según el contrato (capture_index.json, spatial_vectors.jsonl, photos/exterior|interior|extras, nombres `E01__Cam_Foto_E01__89pct.jpg`, `__v2`, `X01__vitral__I15.jpg`). Sube solo a `capturas/iglesia/` con el mismo `subir.php` (allí `recorrido.json` = capture_index.json).
- Pruebas: con un render como cámara da 100 % y dispara; con la calle u otra vista, 39–43 % y no dispara. **Falta afinar el umbral con fotos reales** (se puede usar el botón manual).

## Requisitos de Blender (regeneración urbana)
`requisitos-captura.md` (en la carpeta de la app y en /mnt/project-files/pinas-3d/) dice qué necesita Blender para el hiperrealismo y trae el bloque ```json `plan` que **la app lee al abrir**: líneas de estaciones, recorridos en arco o vuelta (iglesia 12 puntos × 4 alturas, monumento 16 × 3, luz y cielo 360°), pasadas (detalles de la iglesia, materiales PBR con hoja blanca, pisos y bordillos, letreros, árboles, portales, escala, ambiente, noche) y preguntas (cuándo y a quién). Para cambiar lo que pide la app, se edita ese bloque y se sube el .md.

## Modo operador (pantalla principal)
Una sola tarjeta "Siguiente tarea" con un botón grande: marcar inicio → marcar final → acera derecha → acera izquierda → centro → iglesia → monumento → luz y cielo → pasadas del markdown. "Saltar esta tarea" para lo que no se pueda hacer (queda en el plan completo, plegado debajo).

## Cómo funciona (versión actual)
1. **Medir**: marcar inicio y final con GPS (promedio de 9 s). Anchos de calzada y aceras con cinta (la app los pregunta en el sitio si faltan).
2. **Estaciones**: cada ~3 m en acera derecha (D01…) e izquierda (I01…), cada ~6 m en el centro (C01…, solo sin tráfico). En cada estación, 6 tomas guiadas con flecha y voz: hacia el final (calibra el giro), de frente a la acera opuesta (medio, arriba, abajo) y 2 diagonales. Dispara sola cuando el celular está en giro e inclinación correctos, quieto y nítido. Entre estaciones cuenta los pasos (botón "Ya llegué" de respaldo).
3. **Preguntas en el sitio**: cada 4 estaciones, pisos y material de la fachada de enfrente. Alto de puerta y estatura de referencia.
4. **Pasadas caminando**: letreros y elementos urbanos, materiales y texturas, portales, monumento y esquinas, referencias de escala, ambiente (autos y personas, solo referencia).
5. **Datos**: fotos `D05_frente-arriba_123.jpg` con JSON: posición planificada x_m (desde el inicio) e y_m (+ izquierda), giro objetivo y medido, inclinación, GPS, respuestas y medidas. Envío por subida automática a `capturas/<fecha>/` o por lotes .zip (Drive).
6. **Sin internet**: service worker (`sw.js`) guarda la app; abre sin conexión (también desde el ícono de inicio, recuerda `?clave`). Indicador arriba: "Con internet" / "Sin internet · todo se guarda · N por subir". Las fotos se suben solas al volver la conexión, solo cuando no se está capturando, por defecto solo con Wi-Fi (Android; en iPhone se intenta). Carpeta en el servidor por fecha de cada foto. El GPS espera hasta 60 s sin internet para marcar inicio/final.
7. **Resolución**: Android 1920 px; iPhone 1280×720 de cámara y fotos de 1600 px (para evitar cierres por memoria). `?res=alta` para 4K.

## Historial
- 2026-12-20: viabilidad (Street View no se puede extraer como 3D; Google 3D Tiles limitado). Se eligió la captura propia con el celular.
- 2026-12-20: primera app (pasadas caminando), luego plan por estaciones con preguntas guiadas y subida a Hostinger.
- 2026-12-20: walter la publicó en cap3dwm.arqwama.com. En iPhone salía "A problem repeatedly occurred" (cierre por memoria). Corregido: menos resolución y ritmo en iPhone, reutilización de memoria, cámara apagada en segundo plano y aviso de la etapa del cierre. Android sin cambios de rendimiento. Walter debía reemplazar `app.js` en el servidor.

- 2026-12-25: modo sin internet (pedido de walter: en Piñas casi no hay señal). Probado en Android simulado: abre sin conexión, captura y sube al reconectar.

- 2026-12-25: requisitos de Blender en markdown que manejan el plan de la app; recorridos para iglesia, monumento y cielo; bandas "muy arriba" para la torre; alto del bordillo.

- 2026-12-25: modo operador simple ("Siguiente tarea" + Continuar), probado sin internet en Android y iPhone simulados.

- 2026-12-25: dos proyectos (Iglesia con el paquete de Blender de 60 tomas + Regeneración urbana). Probado sin internet en Android y iPhone simulados: auto-captura, revisión, extra, ZIP de retorno y subida.

## Pendientes
- Walter debe subir a Hostinger el contenido de `captura-3d-actualizacion.zip` (incluye la carpeta `iglesia/`, unos 14 MB; no incluye `subir.php`, para no pisar la clave).
- Primera prueba real en la iglesia: calibrar en la puerta y revisar si el % de encaje llega al umbral (ajustar la escala en `encaje()` de iglesia.js si queda corto).
- Confirmar que el iPhone ya no se cierra.
- Primera captura real del amigo en Piñas y revisión de las fotos recibidas.
- Fase PC: quitar autos y personas (máscaras), reconstruir con COLMAP o Meshroom usando las posiciones planificadas, importar a Blender con escala real.
- Confirmar si la gráfica de la PC de walter es NVIDIA (32 GB RAM, 8 GB de video).
- Luego: modelo limpio, propuesta de regeneración y animación.

## Última actualización
2026-12-25, 6:30 PM (hora de Nueva York).
