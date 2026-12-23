package mochilynapp.com;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.webkit.WebViewAssetLoader;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/index.html";
    private static final int REQ_FILE = 71, REQ_PERM = 72;

    private WebView web;
    private AppBridge bridge;
    private WebViewAssetLoader loader;
    private ValueCallback<Uri[]> fileCb;
    private PermissionRequest pendingPerm;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xFF3A0F2E);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);

        loader = new WebViewAssetLoader.Builder().setDomain(HOST).addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        bridge = new AppBridge(this, web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        s.setUserAgentString(s.getUserAgentString() + " MochiLynApp/1.0");
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookie(web, true);
        if (Build.VERSION.SDK_INT >= 26) web.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        web.setBackgroundColor(0xFF3A0F2E);
        web.addJavascriptInterface(bridge, "MochiApp");

        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                WebResourceResponse res = loader.shouldInterceptRequest(u);
                String p = u.getPath();
                if (res != null && ("/".equals(p) || "/index.html".equals(p))) return suntikHtml(res);
                return res;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (HOST.equals(u.getHost())) return false;
                String sc = u.getScheme() == null ? "" : u.getScheme();
                if (sc.equals("blob") || sc.equals("data") || sc.equals("about")) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Throwable e) { /* tidak ada aplikasi */ }
                return true;
            }
            @Override public void onPageStarted(WebView v, String url, Bitmap f) { super.onPageStarted(v, url, f); }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                try { startActivityForResult(p.createIntent(), REQ_FILE); } catch (Throwable e) { fileCb = null; return false; }
                return true;
            }
            @Override public void onPermissionRequest(final PermissionRequest req) {
                runOnUiThread(() -> {
                    boolean mic = false;
                    for (String r : req.getResources()) if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) mic = true;
                    if (!mic) { req.deny(); return; }
                    if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                        pendingPerm = req; requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_PERM);
                    } else req.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                });
            }
        });

        web.setDownloadListener((url, ua, cd, mime, len) -> {
            String name = android.webkit.URLUtil.guessFileName(url, cd, mime);
            if (url.startsWith("blob:")) {
                web.evaluateJavascript("window.__mochiBlob&&window.__mochiBlob(" + org.json.JSONObject.quote(url) + "," + org.json.JSONObject.quote(name) + "," + org.json.JSONObject.quote(mime == null ? "" : mime) + ")", null);
            } else if (url.startsWith("data:")) {
                web.evaluateJavascript("window.__mochiBlob&&window.__mochiBlob(" + org.json.JSONObject.quote(url) + "," + org.json.JSONObject.quote(name) + "," + org.json.JSONObject.quote(mime == null ? "" : mime) + ")", null);
            } else fetchToFolder(url, name, mime);
        });

        if (b == null) web.loadUrl(HOME); else web.restoreState(b);
    }

    /** Sisipkan token + overlay ke index.html (sebelum skrip situs jalan). */
    private WebResourceResponse suntikHtml(WebResourceResponse res) {
        try {
            InputStream in = res.getData();
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192]; int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            in.close();
            String html = bo.toString("UTF-8");
            String tag = "<script>window.__MOCHI_TOKEN='" + bridge.token + "';</script><script src=\"/mochi/mochi-app.js\"></script><link rel=\"stylesheet\" href=\"/mochi/mochi-app.css\">";
            int i = html.indexOf("<head>");
            html = i >= 0 ? html.substring(0, i + 6) + tag + html.substring(i + 6) : tag + html;
            WebResourceResponse out = new WebResourceResponse("text/html", "utf-8", new ByteArrayInputStream(html.getBytes(StandardCharsets.UTF_8)));
            out.setResponseHeaders(res.getResponseHeaders() == null ? new java.util.HashMap<String, String>() : res.getResponseHeaders());
            return out;
        } catch (Throwable e) { return res; }
    }

    /** Unduh URL http(s) ke Download/MochiLynD. */
    void fetchToFolder(final String url, final String name, final String mime) {
        new Thread(() -> {
            boolean ok = false; String where = "";
            String id = bridge.saveOpen(bridge.token, name, mime);
            try {
                if (id.isEmpty()) throw new RuntimeException("tidak bisa membuat berkas");
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(20000); c.setReadTimeout(60000);
                String ck = CookieManager.getInstance().getCookie(url); if (ck != null) c.setRequestProperty("Cookie", ck);
                if (c.getResponseCode() / 100 != 2) throw new RuntimeException("HTTP " + c.getResponseCode());
                OutputStream os = bridge.streamOf(id);
                try (InputStream in = c.getInputStream()) { byte[] buf = new byte[65536]; int n; while ((n = in.read(buf)) > 0) os.write(buf, 0, n); }
                ok = true;
            } catch (Throwable e) { ok = false; }
            if (!id.isEmpty()) where = bridge.saveClose(bridge.token, id, ok);
            final boolean f = ok; final String w = where;
            runOnUiThread(() -> {
                android.widget.Toast.makeText(this, f ? "Tersimpan: " + w : "Unduhan gagal", android.widget.Toast.LENGTH_LONG).show();
            });
        }).start();
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        if (req == REQ_FILE) {
            if (fileCb != null) { fileCb.onReceiveValue(res == RESULT_OK ? WebChromeClient.FileChooserParams.parseResult(res, data) : null); fileCb = null; }
        } else super.onActivityResult(req, res, data);
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (code == REQ_PERM && pendingPerm != null) {
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) pendingPerm.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); else pendingPerm.deny();
            pendingPerm = null;
        } else super.onRequestPermissionsResult(code, perms, results);
    }

    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); if (web != null) web.saveState(b); }
    @Override protected void onPause() { super.onPause(); if (web != null) web.onPause(); }
    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }
    @Override protected void onDestroy() { if (web != null) { web.destroy(); web = null; } super.onDestroy(); }
}
