# Captura 3D · Contrato de proyectos (versión 2.0)

Profesionales X Piñas · app **Captura 3D** (Android, iPhone y web).

La app se instala **una sola vez**. Cada equipo que modela en Blender manda un **ZIP de proyecto**.
El operador lo carga en la app ("+ Cargar proyecto (.zip)") y elige el proyecto al inicio.
Desde ahí la app guía cada toma, revisa la luz, la nitidez y la quietud, y dispara sola.
Al terminar entrega un **ZIP de retorno** para Blender.

```
Equipo Blender ──(proyecto.zip)──► Operador en el sitio ──(capturas_<id>_retorno.zip)──► Equipo Blender
```

---

## 1. Cómo enviar un proyecto (para los equipos de Blender)

1. Renderiza desde Blender una imagen por cada cámara de referencia (1024×768, 4:3), con la misma óptica que tendrá el celular.
2. Genera para cada toma:
   - el **overlay de bordes** (PNG transparente),
   - la **máscara de encaje** de 240×180 (bordes blancos sobre fondo negro).
3. Escribe `manifest.json` (formato abajo).
4. Comprime todo en un ZIP normal, sin contraseña: `nombre_del_proyecto.zip`.
5. Envíalo al operador por WhatsApp (como **Documento**), correo o Drive. El operador lo descarga y lo carga una vez en la app.

Estructura del ZIP:

```
mi_proyecto.zip
├── manifest.json            ← obligatorio
├── renders/E01.jpg          ← imagen de Blender de cada toma
├── overlays/E01_overlay.png
├── overlays/E01_edgemask_240x180.png
└── LEEME.md                 ← opcional: notas para el equipo
```

Las rutas de `assets` en el manifest son relativas a la carpeta donde está `manifest.json`.

---

## 2. `manifest.json` (entrada)

```jsonc
{
  "schema_version": "2.0.0",
  "project": "CAPILLA_SAN_JOSE_PhotoMatching",
  "project_info": {
    "id": "capilla-san-jose",                       // corto, sin espacios: es la carpeta del servidor
    "title_es": "Capilla San José",                 // lo que ve el operador
    "description_es": "24 tomas: fachada, nave y altar.",
    "location": {"lat": -3.6805, "lng": -79.6829, "name": "Piñas, El Oro"},
    "contact_es": "Equipo Blender · Ana (WhatsApp)"
  },
  "site_dimensions_m": {"width_x": 12.0, "length_y": 30.0, "height_z": 14.0},
  "site_labels_es": {"top": "ALTAR", "bottom": "ENTRADA"},   // textos del plano
  "calibration": {
    "reference_point_local_m": {"x": 6.0, "y": 0},           // dónde se para el operador para calibrar
    "reference_point_name_es": "la puerta principal",
    "instructions_es": "Párate en el centro de la puerta, de espaldas a la calle. Pon el celular plano apuntando al altar y toca Calibrar.",
    "church_north_bearing_deg": null                         // si ya se conoce (ej. 281.4); si no, la app lo mide
  },
  "coordinate_system": {"units": "meters", "axes": "+X derecha mirando al fondo, +Y hacia el fondo, +Z arriba"},
  "groups": [{"id": "exterior", "label": "Exterior"}, {"id": "presbiterio", "label": "Interior — Presbiterio y altar"}],
  "occlusion_check_groups": ["presbiterio"],                 // grupos donde se pregunta por adornos o gente
  "occlusion_question_es": "¿Hay adornos temporales, árboles o escaleras tapando el altar?",
  "reference_scale_cm": null,
  "global_capture_rules": {
    "heading_tolerance_deg": 12, "pitch_tolerance_deg": 8, "roll_tolerance_deg": 3,
    "steady_hold_ms": 650, "default_overlay_opacity": 0.45,
    "min_sharpness_laplacian": 40,                           // nitidez mínima (más alto = más exigente)
    "max_gyro_deg_s": 3                                      // quietud máxima en °/s (0,8 = muy exigente)
  },
  "shots": [ /* ver abajo */ ]
}
```

### Cada toma (`shots[]`)

```jsonc
{
  "id": "H02",
  "title": "Retablo dorado — centro",
  "zone": "interior",                                   // "exterior" | "interior"
  "group": "presbiterio",
  "blender_camera_name": "Cam_Foto_H02",
  "instructions_es": "Párate frente al retablo, a 3 pasos, con el celular recto.",
  "where_es": "Frente al altar, a 3 m de las gradas.",  // opcional: si no, la app lo arma con el plano
  "position_local_m": {"x": 6.0, "y": 24.5, "z": 1.5},
  "orientation_local_deg": {"yaw_from_church_north": 0, "pitch": 5},
  "optics": {"phone_zoom_label": "1x", "focal_length_35mm_eq": 26, "hfov_deg": 69.4, "vfov_deg": 55.0},
  "distance_to_target_m": 3.0,
  "guidance": {"min_alignment_score_pct": 60, "use_gps": false, "gps_acceptance_radius_m": 5},
  "assets": {
    "reference_render": "renders/H02.jpg",
    "transparent_edge_overlay": "overlays/H02_overlay.png",
    "alignment_edge_mask_240x180": "overlays/H02_edgemask_240x180.png"
  },

  // ---- Hiperrealismo (opcional; si falta, la app usa geometry_parallax) ----
  "capture_purpose": "pbr_ortho",          // ver tabla
  "material_family": "gold_leaf",          // ver tabla
  "bracketing": "dual_ev",                 // fuerza doble exposición (EV −2 y EV 0)
  "sequence": "relief_triad",              // atajo: tríada de relieve
  "capture_sequence": [                    // o una secuencia propia (reemplaza la automática)
    {"key": "sheen", "title_es": "Brillo del dorado", "instruction_es": "Da 1 paso al lado y apunta al mismo punto.", "capture_purpose": "pbr_grazing_sheen", "yaw_offset_deg": 40}
  ],
  "reference_scale_cm": 90,
  "landmarks_2d": []
}
```

### Propósitos (`capture_purpose`) y lo que hace la app

| Propósito | Para qué lo usa Blender | Qué hace la app sola |
|---|---|---|
| `geometry_parallax` | Geometría y fotogrametría | Encaje con la imagen de Blender y disparo automático |
| `pbr_ortho` | Albedo y textura PBR | Foto recta. Después pide **1 paso al lado** para el brillo (`pbr_grazing_sheen`, a 35–45°) |
| `pbr_grazing_sheen` | Roughness, Specular y Clearcoat | Foto rasante enlazada por `pair_group_id` |
| `stained_glass_dual` | Vitrales sin quemar y color | **Doble exposición** EV −2 / EV 0 y aviso de hora ideal (sol a 20–55°) |
| `water_caustics` | Agua, ondas y cáusticas | Foto a 45° y luego a 80° desde arriba. En exteriores ofrece un video de 3 s |
| `atmosphere_godrays` | Haces de luz volumétricos | Aviso de hora ideal. Marca rayos visibles y velas o incienso |
| `sky_clouds` | Cielo y nubes volumétricas | Foto del cielo sobre el sitio |
| `cloth_drape` | Simulación de tela | Caída completa y luego macro a 50 cm |
| `sss_translucency` | Cera, mármol y porcelana (SSS) | Pide luz lateral que ilumine el borde |

`sequence: "relief_triad"` toma **frente (0°) → 2 pasos a la izquierda (−35°) → 2 pasos a la derecha (+35°)**.

`material_family`: `mahogany_wood`, `gold_leaf`, `satin_paint`, `marble_floor`, `glazed_ceramic`, `concrete`, `stained_glass`, `brocade_cloth`, `water` o `wax_marble_sss`. Si falta, la app la deduce del título.

La doble exposición también se activa sola cuando el material es `gold_leaf` o `stained_glass` y la imagen tiene más de 4 % de zonas quemadas.

---

## 3. Lo que la app controla sola (el operador no toca nada técnico)

- **Semáforo de luz** (verde, amarillo o rojo), con mensajes simples:
  - "☀️ Luz muy fuerte — si puedes, toma esta foto con luz más suave o más tarde"
  - "✨ Sol entrando por los vitrales — ideal para capturar rayos de luz y color"
  - "💧 Toca suave el agua y espera 1 segundo para capturar ondas y destellos"
  - "💡 Muy oscuro — enciende las luces cercanas"
- **Posición del sol** calculada sin internet, con el GPS, la hora y la calibración del sitio.
- **No dispara** si el celular se mueve ("✋ Mantén quieto el celular…"), si la foto sale borrosa (varianza del laplaciano) o si está muy oscuro.
- **Cámara**:
  - pide la resolución 4:3 más alta que permite el celular (hasta 4032×3024);
  - en Android usa la foto completa del sensor cuando puede;
  - guarda en JPEG 0,95, sin filtros;
  - enfoca justo antes de disparar;
  - fija el **balance de blancos por zona** (exterior e interior).
- **Luz natural primero**: si está oscuro, sube la exposición. Si sigue muy oscuro 3 s, **enciende sola la luz del celular**. Nunca lo hace en vitrales, rayos de sol, cielo ni translucidez (SSS). Queda marcado con `phone_torch_used` para que Blender no la tome como luz de la escena. Se puede prohibir con `global_capture_rules.allow_phone_torch: false`.
- **Zoom automático**: iguala la focal de la cámara de Blender (`focal_length_35mm_eq`) con la del celular (principal ≈ 26 mm, configurable con `phone_main_focal_35mm`), hasta 4x. Si el celular permite bajar de 1x, también abre a gran angular. Queda en `zoom_factor`.
- **Enfoque**: punto de enfoque al centro. Si la imagen sale borrosa con el celular quieto, reenfoca solo.
- **Pregunta de adornos**: se hace una vez por grupo marcado. Si la respuesta es "Sí", empieza por las tomas de costado.

Lo que depende del celular: el ISO, la velocidad de obturación, el balance fijo y la doble exposición solo funcionan si el celular los expone al navegador. Casi todos los Android con Chrome lo hacen; el iPhone no. Si no se puede, la toma se marca en el índice (`exposure_bracket.method = "unsupported"`) y el campo queda en `null`.

---

## 4. ZIP de retorno (`capturas_<id>_retorno.zip`)

```
capturas_capilla-san-jose_retorno.zip
├── capture_index.json          ← índice v2.0
├── spatial_vectors.jsonl       ← 1 línea por toma (la mejor), igual que v1
└── photos/
    ├── exterior/E01__Cam_Foto_E01__87pct.jpg
    ├── interior/H02__Cam_Foto_H02__EVm2.jpg    ← doble exposición
    ├── interior/H02__Cam_Foto_H02__EV0.jpg
    ├── interior/H02__sheen.jpg                 ← foto de seguimiento
    ├── interior/P01__water_video_3s.webm
    └── extras/X01__retablo__H02.jpg
```

Las fotos también se suben solas al servidor (`capturas/<id>/`) cuando hay Wi-Fi y la clave está puesta. Los videos van solo en el ZIP.

### `capture_index.json` v2.0

Mantiene todos los campos de la versión 1.0 y agrega:

```jsonc
{
  "return_schema_version": "2.0.0",
  "project_id": "capilla-san-jose", "project_title": "Capilla San José",
  "site_conditions": {"seasonal_or_crowd_occlusion_by_group": {"presbiterio": false}, "white_balance_kelvin_by_zone": {"interior": 4100}},
  "captures": [{
    "...campos v1...": "",
    "exposure_bracket": {"method": "exposure_compensation", "files": {"ev_minus2": "photos/interior/H02__Cam_Foto_H02__EVm2.jpg", "ev0": "photos/interior/H02__Cam_Foto_H02__EV0.jpg"}},
    "photo_source": "sensor",            // "sensor" (foto completa) o "video" (cuadro del video)
    "blender_hyperrealism_meta": {
      "capture_purpose": "pbr_ortho",
      "pair_group_id": "H02_17",
      "solar_eval": {"local_time_hhmm": "09:40", "sun_elevation_deg": 38.2, "sun_azimuth_deg": 101.5, "sky_condition": "interior_only", "lighting_suitability": "optimal"},
      "camera_optical_telemetry": {"iso": 400, "shutter_speed_s": 0.02, "ev_bias": 0, "white_balance_kelvin": 4100, "sharpness_laplacian_score": 182.4, "motion_blur_detected": false, "highlight_clipping_pct": 1.2, "shadow_clipping_pct": 0.4, "gyro_stability_deg_s": 0.6, "phone_torch_used": false, "zoom_factor": 1.62},
      "surface_and_effects_tags": {"material_family": "gold_leaf", "visible_paint_or_varnish_sheen": false, "visible_volumetric_sunbeams": false, "visible_water_caustics": false, "visible_sss_translucency": false, "visible_particles_or_incense": false, "seasonal_or_crowd_occlusion": false, "reference_scale_cm": 90}
    }
  }],
  "sequence_captures": [{"capture_uid": "seq_H02_sheen_01", "shot_id": "H02", "sequence_key": "sheen", "media": "photo", "file_path": "photos/interior/H02__sheen.jpg", "blender_hyperrealism_meta": {"capture_purpose": "pbr_grazing_sheen", "pair_group_id": "H02_17"}}],
  "extra_details": [{"...campos v1...": "", "blender_hyperrealism_meta": {}}]
}
```

Los campos que el celular no puede medir quedan en `null`; nunca se inventan.

---

## 5. Instrucciones para el operador (resumen)

1. Instala Captura 3D una vez (botón **Instalar** o la app `Captura3D.apk`).
2. Cuando te manden un proyecto, descarga el ZIP y en la primera pantalla toca **+ Cargar proyecto (.zip)**.
3. Elige el proyecto, toca **Revisar el celular** la primera vez y luego **Calibrar** en el punto indicado.
4. Sigue la tarjeta de **Siguiente toma**: párate en el punto, apunta como en la imagen y espera. La foto se toma sola.
5. Al final, **Descargar ZIP para Blender** (queda en Descargas/Captura3D) o deja que las fotos se suban solas con Wi-Fi.
