# Contrato Estricto de Etiquetado y Exportación de Retorno (`capturas_iglesia_retorno.zip`)

> **Propósito:** Esta especificación define el **formato exacto** que debe producir tu Web App cuando el usuario termine de tomar las fotos y pulse **"Exportar ZIP para Blender 3D"**. Siguiendo este contrato al pie de la letra, bastará con subir ese único `.zip` para que Blender reconozca automáticamente cada foto, la vincule a su cámara exacta `Cam_Foto_<ID>`, verifique su encaje geométrico, extraiga texturas reales y reconozca también cualquier foto extra de detalle.

---

## 1. Estructura Exacta del ZIP de Retorno (`capturas_iglesia_retorno.zip`)

```text
capturas_iglesia_retorno.zip
├── capture_index.json                 # Índice maestro estructurado (leído directo por Python/Blender)
├── spatial_vectors.jsonl              # 1 línea JSON por foto con vector espacial normalizado + metadata semántica
├── photos/
│   ├── exterior/
│   │   ├── E01__Cam_Foto_E01__89pct.jpg
│   │   ├── E02__Cam_Foto_E02__84pct.jpg
│   │   └── ... (hasta E16)
│   ├── interior/
│   │   ├── I01__Cam_Foto_I01__78pct.jpg
│   │   ├── I02__Cam_Foto_I02__86pct.jpg
│   │   └── ... (hasta I44)
│   └── extras/                        # (Opcional) Fotos libres de detalle cercano (tallas, pisos, vitrales, santos)
│       ├── X01__retablo_detalle__I06.jpg
│       └── X02__piso_baldosa__I20.jpg
└── debug_overlays/                    # (Opcional) Miniaturas foto+overlay para auditoría visual rápida
    └── E01_check.jpg
```

---

## 2. Regla Estricta de Nombrado de Archivos (Etiquetado Automático)

La Web App **nunca** debe exportar nombres genéricos del celular como `IMG_4821.jpg` o `PXL_20261225.jpg`. Debe renombrar cada archivo automáticamente según estas 2 plantillas:

1. **Tomas guiadas del manifiesto (`E01–E16`, `I01–I44`):**
   - Formato: `<ID>__Cam_Foto_<ID>__<SCORE>pct.jpg`
   - Ejemplo: `E01__Cam_Foto_E01__89pct.jpg`, `I05__Cam_Foto_I05__84pct.jpg`
   - Si el usuario toma varias repeticiones de la misma toma, añadir sufijo `__v2`, `__v3` (ej. `I05__Cam_Foto_I05__88pct__v2.jpg`) y marcar `"is_best_take": true` en la de mayor puntaje dentro de `capture_index.json`.
   - Calidad recomendada: JPEG calidad `0.94` en resolución nativa `4:3` sin recortes ni filtros de color.

2. **Fotos extra libres de detalles religiosos (`extras/`):**
   - Permitir un botón **"+ Foto Extra de Detalle"** (por ejemplo, un primer plano de un santo, un capitel, un vitral específico o la baldosa del piso).
   - La app le pide elegir 1 etiqueta rápida de tipo (`retablo`, `altar`, `vitral`, `puerta`, `columna`, `piso`, `techo`, `cupula`, `banca`, `fachada`, `torre`, `otro`) y la toma guiada más cercana (`nearest_shot_id`, ej. `I06`).
   - Formato: `X<NN>__<etiqueta>__<nearest_shot_id>.jpg` (ejemplo: `X01__vitral__I15.jpg`).

---

## 3. Esquema Exacto de `capture_index.json` (Ingesta Directa en Blender)

```json
{
  "return_schema_version": "1.0.0",
  "source_pack_project": "IGLESIA_FF_PhotoMatching_60Shots",
  "exported_at_iso": "2026-12-25T18:30:00Z",
  "device_info": {
    "platform": "iOS | Android",
    "user_agent": "...",
    "screen_aspect": "4:3"
  },
  "church_gps_calibration": {
    "origin_lat": -0.123456,
    "origin_lng": -78.123456,
    "church_north_bearing_deg": 42.5,
    "calibrated_at_iso": "2026-12-25T17:45:00Z"
  },
  "summary": {
    "total_manifest_shots": 60,
    "captured_unique_shots": 34,
    "extra_detail_photos": 4,
    "avg_alignment_score_pct": 83.4
  },
  "captures": [
    {
      "capture_uid": "cap_E01_001",
      "shot_id": "E01",
      "blender_camera_name": "Cam_Foto_E01",
      "zone": "exterior",
      "group": "exterior_fachada",
      "file_path": "photos/exterior/E01__Cam_Foto_E01__89pct.jpg",
      "is_best_take": true,
      "capture_mode": "auto",
      "captured_at_iso": "2026-12-25T17:50:12Z",
      "image_resolution": { "width": 4032, "height": 3024, "aspect_ratio": "4:3" },
      "optics_used": {
        "phone_zoom_label": "1x",
        "target_focal_35mm_eq": 24.0,
        "target_hfov_deg": 73.74
      },
      "alignment_metrics": {
        "total_score_pct": 89.2,
        "edge_match_pct": 86.5,
        "orientation_match_pct": 94.2,
        "delta_yaw_deg": 0.8,
        "delta_pitch_deg": -0.5,
        "roll_deg": 0.2
      },
      "pose_measured": {
        "gps": { "lat": -0.123690, "lng": -78.123510, "accuracy_m": 3.2 },
        "local_m_estimated": { "x": 9.4, "y": -26.8, "z": 0.2 },
        "compass_heading_deg": 39.7,
        "pitch_deg": 26.5,
        "roll_deg": 0.2
      },
      "semantic_tags": ["fachada_principal", "torre", "vitral_triangular", "tres_puertas"],
      "lighting_condition": "daylight_clear | overcast | interior_lights_on",
      "photographer_note": ""
    }
  ],
  "extra_details": [
    {
      "capture_uid": "extra_001",
      "file_path": "photos/extras/X01__retablo__I06.jpg",
      "detail_tag": "retablo",
      "nearest_shot_id": "I06",
      "zone": "interior",
      "use_as_pbr_texture": true,
      "pose_measured": {
        "compass_heading_deg": 43.0,
        "pitch_deg": 12.0,
        "roll_deg": 0.4
      },
      "photographer_note": "Primer plano del dorado central del retablo mayor"
    }
  ]
}
```

---

## 4. Índice Vectorial Espacial (`spatial_vectors.jsonl`) — Precisión Espacial + Semántica

Para que cualquier sistema (o agente IA / base vectorial / script Blender) pueda indexar y consultar las fotos por **proximidad espacial 3D, ángulo de cámara y contenido arquitectónico**, la Web App también debe escribir **`spatial_vectors.jsonl`** (1 objeto JSON por línea, sin saltos internos) dentro del ZIP de retorno:

```json
{"id":"E01","blender_camera":"Cam_Foto_E01","file":"photos/exterior/E01__Cam_Foto_E01__89pct.jpg","zone":"exterior","group":"exterior_fachada","pose_vector_12d":[9.6,-27.0,0.2,357.19,26.62,0.0,73.74,58.72,31.47,89.2,0.8,0.2],"normalized_pose_vec":[0.498,-0.457,0.006,0.992,0.296,0.0],"semantic_text":"Exterior fachada principal completa de la iglesia: torre campanario calada a la izquierda, 3 puertas, frontón triangular con vitral, escalinata. Cámara Cam_Foto_E01 a 27m frente al acceso, lente 1x 24mm, encaje 89.2%."}
```

### Definición exacta de `pose_vector_12d` (siempre en este orden)
1. `x_m` — Coordenada local X (metros desde Eje A)
2. `y_m` — Coordenada local Y (metros desde Eje 14)
3. `z_m` — Altura local Z (metros desde piso nave)
4. `yaw_deg` — Orientación respecto al Norte del templo (`0–360°`)
5. `pitch_deg` — Inclinación vertical (`-90°` a `+90°`)
6. `roll_deg` — Nivel de horizonte real capturado (`°`)
7. `hfov_deg` — Campo visual horizontal objetivo (`°`)
8. `vfov_deg` — Campo visual vertical objetivo (`°`)
9. `distance_m` — Distancia al elemento arquitectónico objetivo (`m`)
10. `alignment_score_pct` — Porcentaje de encaje logrado (`0–100`)
11. `delta_yaw_deg` — Error angular horizontal real (`°`)
12. `delta_pitch_deg` — Error angular vertical real (`°`)

> **Por qué este diseño es superior para reconstrucción 3D:** Combina la **exactitud geométrica rígida** (`blender_camera_name` + `pose_vector_12d` para proyectar directamente sobre el modelo en Blender sin adivinar) con **`semantic_text` + `detail_tag`** para búsqueda vectorial / agrupación automática cuando el usuario sube fotos extra o varias tomas de un mismo sector.

---

## 5. Código TypeScript Listo para Exportar el ZIP de Retorno en la Web App

```ts
import JSZip from "jszip";

export async function exportReturnZipForBlender(
  calibration: any,
  captures: Array<{ meta: any; blob: Blob; poseVec12: number[]; semanticText: string }>,
  extras: Array<{ meta: any; blob: Blob }>
): Promise<Blob> {
  const zip = new JSZip();
  const vectorLines: string[] = [];

  for (const c of captures) {
    zip.file(c.meta.file_path, c.blob);
    vectorLines.push(JSON.stringify({
      id: c.meta.shot_id,
      blender_camera: c.meta.blender_camera_name,
      file: c.meta.file_path,
      zone: c.meta.zone,
      group: c.meta.group,
      is_best_take: c.meta.is_best_take,
      pose_vector_12d: c.poseVec12,
      semantic_text: c.semanticText,
    }));
  }

  for (const ex of extras) {
    zip.file(ex.meta.file_path, ex.blob);
    vectorLines.push(JSON.stringify({
      id: ex.meta.capture_uid,
      blender_camera: null,
      nearest_shot_id: ex.meta.nearest_shot_id,
      file: ex.meta.file_path,
      zone: ex.meta.zone,
      detail_tag: ex.meta.detail_tag,
      use_as_pbr_texture: ex.meta.use_as_pbr_texture,
      semantic_text: `Detalle cercano (${ex.meta.detail_tag}) cerca de ${ex.meta.nearest_shot_id}: ${ex.meta.photographer_note || ""}`,
    }));
  }

  const captureIndex = {
    return_schema_version: "1.0.0",
    source_pack_project: "IGLESIA_FF_PhotoMatching_60Shots",
    exported_at_iso: new Date().toISOString(),
    church_gps_calibration: calibration,
    summary: {
      total_manifest_shots: 60,
      captured_unique_shots: new Set(captures.map((c) => c.meta.shot_id)).size,
      extra_detail_photos: extras.length,
      avg_alignment_score_pct:
        captures.length > 0
          ? Number((captures.reduce((a, c) => a + c.meta.alignment_metrics.total_score_pct, 0) / captures.length).toFixed(1))
          : 0,
    },
    captures: captures.map((c) => c.meta),
    extra_details: extras.map((e) => e.meta),
  };

  zip.file("capture_index.json", JSON.stringify(captureIndex, null, 2));
  zip.file("spatial_vectors.jsonl", vectorLines.join("\n"));

  return await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
}
```
