<?php
// Recibe las fotos de la app y las guarda en capturas/<sesion>/.
// 1) Cambia la clave de abajo. 2) Comparte el enlace con ?clave=LA_MISMA_CLAVE.
$CLAVE = 'CAMBIA_ESTA_CLAVE';

header('Content-Type: application/json; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); exit('{"ok":false}'); }
if ($CLAVE === 'CAMBIA_ESTA_CLAVE' || !hash_equals($CLAVE, (string)($_POST['clave'] ?? ''))) { http_response_code(403); exit('{"ok":false,"error":"clave"}'); }

$sesion = preg_replace('/[^A-Za-z0-9_-]/', '', (string)($_POST['sesion'] ?? 'general')) ?: 'general';
$dir = __DIR__ . '/capturas/' . $sesion;
if (!is_dir($dir) && !mkdir($dir, 0755, true)) { http_response_code(500); exit('{"ok":false,"error":"carpeta"}'); }

if (!empty($_POST['recorrido'])) {
  $r = json_decode($_POST['recorrido'], true);
  if (is_array($r)) file_put_contents($dir . '/recorrido.json', json_encode($r, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
}

if (empty($_FILES['foto']) || $_FILES['foto']['error'] !== UPLOAD_ERR_OK) { http_response_code(400); exit('{"ok":false,"error":"foto"}'); }
$nombre = preg_replace('/[^A-Za-z0-9_.-]/', '', basename((string)$_FILES['foto']['name']));
if (!preg_match('/^[A-Za-z0-9_-]+\.jpg$/', $nombre)) { http_response_code(400); exit('{"ok":false,"error":"nombre"}'); }
$info = @getimagesize($_FILES['foto']['tmp_name']);
if (!$info || $info[2] !== IMAGETYPE_JPEG) { http_response_code(400); exit('{"ok":false,"error":"tipo"}'); }
if (!move_uploaded_file($_FILES['foto']['tmp_name'], $dir . '/' . $nombre)) { http_response_code(500); exit('{"ok":false,"error":"guardar"}'); }

$meta = json_decode((string)($_POST['meta'] ?? ''), true);
if (is_array($meta)) file_put_contents($dir . '/fotos.jsonl', json_encode($meta, JSON_UNESCAPED_UNICODE) . "\n", FILE_APPEND | LOCK_EX);

echo '{"ok":true}';
