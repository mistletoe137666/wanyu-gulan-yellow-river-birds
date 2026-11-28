package cn.wanyugulanlan.atlas;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.Charset;
import java.util.Locale;

/**
 * Single-screen host for the packaged atlas. The site is served from the
 * loopback HTTP server so that absolute paths, ES modules, fetch() and media
 * byte ranges all behave exactly as they do in a browser.
 */
public final class MainActivity extends Activity {

    private static final String TAG = "AtlasMain";
    private static final Charset UTF8 = Charset.forName("UTF-8");
    private static final int REQ_LOCATION = 4101;

    private FrameLayout root;
    private WebView webView;

    private FrameLayout overlay;
    private ProgressBar progress;
    private TextView statusTitle;
    private TextView statusDetail;
    private TextView statusHint;
    private Button retryButton;

    private boolean mainFrameFailed;
    private int loadGeneration;

    private String pendingGeoOrigin;
    private GeolocationPermissions.Callback pendingGeoCallback;

    private final Handler handler = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        enterImmersiveMode();
        buildUi();
        createWebView();
    }

    private void buildUi() {
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(247, 242, 228));
        setContentView(root);

        overlay = new FrameLayout(this);
        overlay.setBackgroundColor(Color.rgb(247, 242, 228));
        root.addView(overlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER);
        int pad = dp(32);
        column.setPadding(pad, pad, pad, pad);
        overlay.addView(column, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));

        statusTitle = new TextView(this);
        statusTitle.setText(R.string.app_name);
        statusTitle.setTextColor(Color.rgb(35, 48, 41));
        statusTitle.setTypeface(Typeface.create(Typeface.SERIF, Typeface.BOLD));
        statusTitle.setTextSize(32f);
        statusTitle.setGravity(Gravity.CENTER);
        column.addView(statusTitle);

        statusDetail = new TextView(this);
        statusDetail.setText(R.string.loading_subtitle);
        statusDetail.setTextColor(Color.rgb(79, 91, 84));
        statusDetail.setTextSize(16f);
        statusDetail.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams detailParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        detailParams.topMargin = dp(14);
        column.addView(statusDetail, detailParams);

        progress = new ProgressBar(this);
        LinearLayout.LayoutParams progressParams = new LinearLayout.LayoutParams(dp(38), dp(38));
        progressParams.topMargin = dp(22);
        column.addView(progress, progressParams);

        statusHint = new TextView(this);
        statusHint.setText(R.string.loading_hint);
        statusHint.setTextColor(Color.rgb(120, 129, 122));
        statusHint.setTextSize(13f);
        statusHint.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams hintParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        hintParams.topMargin = dp(18);
        column.addView(statusHint, hintParams);

        retryButton = new Button(this);
        retryButton.setText(R.string.retry);
        retryButton.setAllCaps(false);
        retryButton.setVisibility(View.GONE);
        LinearLayout.LayoutParams retryParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        retryParams.topMargin = dp(24);
        column.addView(retryButton, retryParams);
        retryButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (webView == null) {
                    createWebView();
                } else {
                    loadSite();
                }
            }
        });
    }

    private void createWebView() {
        if (webView != null) {
            return;
        }
        WebView view = new WebView(this);
        view.setBackgroundColor(Color.rgb(247, 242, 228));
        view.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        view.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setGeolocationEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setTextZoom(100);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setDefaultTextEncodingName("UTF-8");
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        if (Build.VERSION.SDK_INT >= 26) {
            settings.setSafeBrowsingEnabled(true);
        }

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(view, true);

        WebViewClient client = Build.VERSION.SDK_INT >= 26
                ? new AtlasWebViewClientApi26()
                : new AtlasWebViewClient();
        view.setWebViewClient(client);
        view.setWebChromeClient(new AtlasChromeClient());
        view.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            Uri uri = Uri.parse(url);
            if (isLoopback(uri)) {
                String path = uri.getPath();
                String lower = path == null ? "" : path.toLowerCase(Locale.US);
                if (lower.endsWith(".mp4")) {
                    openVideo(url);
                } else if (lower.endsWith(".json")) {
                    showLedger(path);
                }
            } else if (isWebUri(uri)) {
                openExternally(uri);
            }
        });

        webView = view;
        root.addView(view, 0, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        loadSite();
    }

    private void destroyWebView() {
        WebView view = webView;
        webView = null;
        if (view == null) {
            return;
        }
        root.removeView(view);
        try {
            view.stopLoading();
            view.loadUrl("about:blank");
            view.removeAllViews();
            view.destroy();
        } catch (Throwable t) {
            Log.w(TAG, "destroy webview", t);
        }
    }

    private void loadSite() {
        final int generation = ++loadGeneration;
        mainFrameFailed = false;
        showLoading();

        final LocalHttpServer server = AtlasApplication.getInstance().getHttpServer();
        new Thread(new Runnable() {
            @Override
            public void run() {
                boolean ready = server.awaitReady(20000);
                final String base = server.getBaseUrl();
                final Throwable error = server.getStartupError();
                handler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (generation != loadGeneration || isFinishing()) {
                            return;
                        }
                        WebView view = webView;
                        if (view == null) {
                            return;
                        }
                        if (ready && base != null) {
                            view.loadUrl(base);
                        } else {
                            String reason = error == null ? "本地资源服务未能在规定时间内启动" : error.getMessage();
                            showError("本地资源服务启动失败", reason);
                        }
                    }
                });
            }
        }, "atlas-load-site").start();
    }

    private void showLoading() {
        overlay.animate().cancel();
        overlay.setAlpha(1f);
        overlay.setVisibility(View.VISIBLE);
        statusTitle.setText(R.string.app_name);
        statusDetail.setText(R.string.loading_subtitle);
        statusHint.setText(R.string.loading_hint);
        statusHint.setVisibility(View.VISIBLE);
        progress.setVisibility(View.VISIBLE);
        retryButton.setVisibility(View.GONE);
    }

    private void hideOverlay() {
        if (overlay.getVisibility() != View.VISIBLE) {
            return;
        }
        overlay.animate().alpha(0f).setDuration(220).withEndAction(new Runnable() {
            @Override
            public void run() {
                overlay.setVisibility(View.GONE);
            }
        });
    }

    private void showError(String title, String detail) {
        mainFrameFailed = true;
        overlay.animate().cancel();
        overlay.setAlpha(1f);
        overlay.setVisibility(View.VISIBLE);
        statusTitle.setText(title);
        statusDetail.setText(detail == null || detail.isEmpty() ? "请检查网络后重试" : detail);
        statusHint.setVisibility(View.GONE);
        progress.setVisibility(View.GONE);
        retryButton.setVisibility(View.VISIBLE);
    }

    private class AtlasWebViewClient extends WebViewClient {

        @SuppressWarnings("deprecation")
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return handleUri(Uri.parse(url));
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return handleUri(request.getUrl());
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            if (url != null && url.startsWith("http://127.0.0.1:")) {
                mainFrameFailed = false;
            }
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (url != null && url.startsWith("http://127.0.0.1:") && !mainFrameFailed) {
                hideOverlay();
            }
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) {
                CharSequence description = error == null ? null : error.getDescription();
                showError("页面加载失败", description == null ? null : description.toString());
            }
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request,
                                        android.webkit.WebResourceResponse errorResponse) {
            if (request.isForMainFrame() && errorResponse != null && errorResponse.getStatusCode() >= 400) {
                showError("页面加载失败", "本地资源返回 HTTP " + errorResponse.getStatusCode());
            }
        }

    }

    @android.annotation.TargetApi(26)
    private final class AtlasWebViewClientApi26 extends AtlasWebViewClient {
        @Override
        public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
            if (view == webView) {
                Log.w(TAG, "render process gone");
                destroyWebView();
                showError("页面渲染进程已退出", "请点击下方按钮重新载入应用");
            }
            return true;
        }
    }

    private final class AtlasChromeClient extends WebChromeClient {

        @Override
        public void onGeolocationPermissionsShowPrompt(String origin,
                                                       GeolocationPermissions.Callback callback) {
            if (hasLocationPermission()) {
                callback.invoke(origin, true, false);
                return;
            }
            pendingGeoOrigin = origin;
            pendingGeoCallback = callback;
            requestPermissions(new String[]{
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION}, REQ_LOCATION);
        }

        @Override
        public void onPermissionRequest(PermissionRequest request) {
            request.deny();
        }

        @Override
        public boolean onConsoleMessage(android.webkit.ConsoleMessage message) {
            if (message != null) {
                Log.d("AtlasWeb", message.message() + " @" + message.sourceId() + ":" + message.lineNumber());
            }
            return true;
        }
    }

    private boolean handleUri(Uri uri) {
        if (uri == null) {
            return true;
        }
        String scheme = uri.getScheme();
        if (isLoopback(uri)) {
            String path = uri.getPath();
            String lower = path == null ? "" : path.toLowerCase(Locale.US);
            if (lower.endsWith(".mp4")) {
                openVideo(uri.toString());
                return true;
            }
            if (lower.endsWith(".json")) {
                showLedger(path);
                return true;
            }
            return false;
        }
        if (isWebUri(uri) || "mailto".equalsIgnoreCase(scheme) || "tel".equalsIgnoreCase(scheme)) {
            openExternally(uri);
            return true;
        }
        if ("blob".equalsIgnoreCase(scheme) || "data".equalsIgnoreCase(scheme)
                || "about".equalsIgnoreCase(scheme)) {
            return false;
        }
        Log.w(TAG, "blocked scheme: " + scheme);
        return true;
    }

    private boolean isWebUri(Uri uri) {
        String scheme = uri.getScheme();
        return "http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme);
    }

    private boolean isLoopback(Uri uri) {
        if (!isWebUri(uri)) {
            return false;
        }
        String host = uri.getHost();
        return "127.0.0.1".equals(host) || "localhost".equalsIgnoreCase(host);
    }

    private void openExternally(Uri uri) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "未找到可打开该链接的应用", Toast.LENGTH_SHORT).show();
        } catch (Throwable t) {
            Log.w(TAG, "open external", t);
            Toast.makeText(this, "无法打开链接", Toast.LENGTH_SHORT).show();
        }
    }

    private void openVideo(String url) {
        Intent intent = new Intent(this, VideoActivity.class);
        intent.putExtra(VideoActivity.EXTRA_VIDEO_URL, url);
        try {
            startActivity(intent);
        } catch (Throwable t) {
            Log.w(TAG, "open video", t);
            Toast.makeText(this, "无法播放该视频", Toast.LENGTH_SHORT).show();
        }
    }

    private void showLedger(final String path) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                String text;
                try {
                    text = readAssetText("site" + path);
                } catch (Throwable t) {
                    Log.w(TAG, "read ledger", t);
                    text = null;
                }
                final String pretty = prettyJson(text);
                handler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (isFinishing()) {
                            return;
                        }
                        showLedgerDialog(pretty);
                    }
                });
            }
        }, "atlas-ledger").start();
    }

    private void showLedgerDialog(String text) {
        TextView content = new TextView(this);
        content.setText(text == null ? "来源台账读取失败。" : text);
        content.setTextSize(12f);
        content.setTextIsSelectable(true);
        content.setTypeface(Typeface.MONOSPACE);
        content.setTextColor(Color.rgb(35, 48, 41));
        int pad = dp(18);
        content.setPadding(pad, pad, pad, pad);

        ScrollView scroll = new ScrollView(this);
        scroll.addView(content);
        scroll.setBackgroundColor(Color.WHITE);

        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle("来源台账")
                .setView(scroll)
                .setPositiveButton("关闭", null)
                .create();
        dialog.show();
    }

    private String readAssetText(String assetPath) throws Exception {
        InputStream in = getAssets().open(assetPath);
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream(65536);
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) >= 0) {
                out.write(buffer, 0, read);
            }
            return new String(out.toByteArray(), UTF8);
        } finally {
            try {
                in.close();
            } catch (Exception ignored) {
            }
        }
    }

    private static String prettyJson(String text) {
        if (text == null) {
            return null;
        }
        try {
            Object value = new JSONTokener(text).nextValue();
            if (value instanceof JSONObject) {
                return ((JSONObject) value).toString(2);
            }
            if (value instanceof JSONArray) {
                return ((JSONArray) value).toString(2);
            }
        } catch (Throwable ignored) {
        }
        return text;
    }

    private boolean hasLocationPermission() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQ_LOCATION) {
            return;
        }
        boolean granted = hasLocationPermission();
        GeolocationPermissions.Callback callback = pendingGeoCallback;
        String origin = pendingGeoOrigin;
        pendingGeoCallback = null;
        pendingGeoOrigin = null;
        if (callback != null) {
            callback.invoke(origin, granted, false);
        }
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        handleBack();
    }

    private void handleBack() {
        WebView view = webView;
        if (view != null && view.canGoBack()) {
            view.goBack();
        } else {
            finish();
        }
    }

    @SuppressWarnings("deprecation")
    private void enterImmersiveMode() {
        Window window = getWindow();
        window.getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override
    protected void onResume() {
        super.onResume();
        enterImmersiveMode();
        WebView view = webView;
        if (view != null) {
            view.onResume();
            view.resumeTimers();
        }
    }

    @Override
    protected void onPause() {
        WebView view = webView;
        if (view != null) {
            view.onPause();
            view.pauseTimers();
        }
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        loadGeneration++;
        destroyWebView();
        if (pendingGeoCallback != null) {
            try {
                pendingGeoCallback.invoke(pendingGeoOrigin, false, false);
            } catch (Throwable ignored) {
            }
            pendingGeoCallback = null;
        }
        super.onDestroy();
    }

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
