package org.profesionalesxpinas.captura3d;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Captura 3D (Profesionales X Piñas). La web app va dentro del .apk (assets/www) y se sirve como
 * https://appassets.androidplatform.net/assets/www/ — funciona sin internet. Las fotos se suben al
 * servidor de siempre (cap3dwm.arqwama.com/subir.php). La pantalla gira sola aunque la rotación esté bloqueada.
 */
public class MainActivity extends Activity {
    private static final int ELEGIR_ZIP = 77;
    private android.webkit.ValueCallback<Uri[]> archivoCb;

    @Override
    protected void onActivityResult(int code, int res, Intent data) {
        super.onActivityResult(code, res, data);
        if (code != ELEGIR_ZIP || archivoCb == null) return;
        Uri u = (res == RESULT_OK && data != null) ? data.getData() : null;
        archivoCb.onReceiveValue(u != null ? new Uri[]{u} : null);
        archivoCb = null;
    }

    private static final String INICIO = "https://appassets.androidplatform.net/assets/www/index.html";
    private static final int PEDIR = 7;
    private WebView web;
    private PermissionRequest pendienteCam;
    private GeolocationPermissions.Callback pendienteGeoCb;
    private String pendienteGeoOrigen;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setGeolocationEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        final WebViewAssetLoader cargador = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return cargador.shouldInterceptRequest(r.getUrl());
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("appassets.androidplatform.net".equals(u.getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;   // enlaces externos (Google Maps, WhatsApp) se abren fuera de la app
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest req) {
                runOnUiThread(() -> {
                    if (tiene(Manifest.permission.CAMERA)) req.grant(req.getResources());
                    else { pendienteCam = req; pedir(new String[]{Manifest.permission.CAMERA}); }
                });
            }
            // "+ Cargar proyecto (.zip)": abre el selector de archivos de Android (Descargas, WhatsApp, Drive...)
            @Override
            public boolean onShowFileChooser(WebView v, android.webkit.ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (archivoCb != null) archivoCb.onReceiveValue(null);
                archivoCb = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/zip", "application/x-zip-compressed", "application/octet-stream"});
                try { startActivityForResult(Intent.createChooser(i, "Elige el proyecto (.zip)"), ELEGIR_ZIP); }
                catch (Exception e) { archivoCb = null; return false; }
                return true;
            }
            @Override
            public void onGeolocationPermissionsShowPrompt(String origen, GeolocationPermissions.Callback cb) {
                if (tiene(Manifest.permission.ACCESS_FINE_LOCATION)) cb.invoke(origen, true, false);
                else { pendienteGeoOrigen = origen; pendienteGeoCb = cb;
                    pedir(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}); }
            }
        });

        web.addJavascriptInterface(new Puente(), "AndroidPXP");
        if (b != null) web.restoreState(b); else web.loadUrl(INICIO);

        // Pedir cámara y ubicación de entrada, así el operador lo acepta una sola vez al abrir
        if (!tiene(Manifest.permission.CAMERA) || !tiene(Manifest.permission.ACCESS_FINE_LOCATION))
            pedir(new String[]{Manifest.permission.CAMERA, Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION});
    }

    private boolean tiene(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }
    private void pedir(String[] ps) { requestPermissions(ps, PEDIR); }

    @Override
    public void onRequestPermissionsResult(int code, String[] ps, int[] res) {
        if (pendienteCam != null) {
            if (tiene(Manifest.permission.CAMERA)) pendienteCam.grant(pendienteCam.getResources()); else pendienteCam.deny();
            pendienteCam = null;
        }
        if (pendienteGeoCb != null) {
            pendienteGeoCb.invoke(pendienteGeoOrigen, tiene(Manifest.permission.ACCESS_FINE_LOCATION), false);
            pendienteGeoCb = null;
        }
    }

    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }

    /** Guarda archivos (ZIP para Blender, lotes de fotos) en la carpeta Descargas, por partes. */
    private class Puente {
        private final Map<String, OutputStream> abiertos = new HashMap<>();
        private final Map<String, String> rutas = new HashMap<>();
        private int n = 0;

        @JavascriptInterface
        public String guardarInicio(String nombre) {
            String id = "f" + (++n);
            String limpio = nombre.replaceAll("[^A-Za-z0-9._-]", "_");
            try {
                OutputStream out;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.Downloads.DISPLAY_NAME, limpio);
                    cv.put(MediaStore.Downloads.MIME_TYPE, limpio.endsWith(".zip") ? "application/zip" : "application/octet-stream");
                    cv.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Captura3D");
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                    out = getContentResolver().openOutputStream(uri);
                    rutas.put(id, "Descargas/Captura3D/" + limpio);
                } else {
                    File dir = new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "Captura3D");
                    dir.mkdirs();
                    File f = new File(dir, limpio);
                    out = new FileOutputStream(f);
                    rutas.put(id, f.getAbsolutePath());
                }
                abiertos.put(id, out);
            } catch (Exception e) { return ""; }
            return id;
        }

        @JavascriptInterface
        public boolean guardarParte(String id, String b64) {
            OutputStream out = abiertos.get(id);
            if (out == null) return false;
            try { out.write(Base64.decode(b64, Base64.DEFAULT)); return true; } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public String guardarFin(String id) {
            OutputStream out = abiertos.remove(id);
            try { if (out != null) out.close(); } catch (Exception ignored) { }
            return rutas.remove(id);
        }

        @JavascriptInterface
        public String version() { return "2.0"; }
    }
}
