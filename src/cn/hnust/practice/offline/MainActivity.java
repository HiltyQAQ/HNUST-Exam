package cn.hnust.practice.offline;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.AssetManager;
import android.content.res.Configuration;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JsPromptResult;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.Locale;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/index.html";
    private static final int PICK_NOTE_IMAGE = 701;
    private static final String SYSTEM_FLOW = "hnust.systemFlow";
    private FrameLayout root;
    private WebView page;
    private ValueCallback<Uri[]> imageCallback;
    private AppUpdates updates;
    private NoticeDialog notice;
    private boolean needsNotice;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        root = new FrameLayout(this);
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            // 统一扣除系统栏、刘海、键盘占用的区域，横屏及分屏时重新计算。
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, windowInsets) -> {
                Insets insets = windowInsets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(insets.left, insets.top, insets.right, insets.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::requestBack);
        }
        updates = new AppUpdates(this, savedInstanceState);
        needsNotice = savedInstanceState == null || !savedInstanceState.getBoolean(SYSTEM_FLOW);
        updateColors();
    }

    private void enterPractice() {
        needsNotice = false;
        if (notice != null) {
            notice.dismiss();
            notice = null;
        }
        // 首次进入才加载网页。切回应用时只恢复原页面，保留输入框和未保存的图文笔记。
        if (page == null) showPage();
        else page.onResume();
        updates.resume();
    }

    private void showPage() {
        page = new WebView(this);
        root.addView(page, FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT);
        updateColors();
        WebSettings settings = page.getSettings();
        settings.setUserAgentString(settings.getUserAgentString() + " HNUST/Android");
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        page.setWebChromeClient(new NoteImages());
        page.setWebViewClient(new LocalAssets(getAssets()));
        page.loadUrl(HOME);
    }

    boolean isCommunityPage(WebView view) {
        return view != null && view == page && !isFinishing() && !isDestroyed()
                && view.isAttachedToWindow() && HOME.equals(view.getUrl());
    }

    private final class NoteImages extends WebChromeClient {
        // 仅允许包内主页发起固定操作，目标地址由原生端读取。
        @Override
        public boolean onJsPrompt(WebView view, String url, String message, String defaultValue,
                                  JsPromptResult result) {
            if (view == page && HOME.equals(view.getUrl()) && HOME.equals(url)
                    && "hnust:community".equals(message)) {
                CommunityBridge.submit(MainActivity.this, view, defaultValue, result);
                return true;
            }
            if (view == page && HOME.equals(view.getUrl()) && HOME.equals(url)
                    && "hnust:check-update".equals(message)) {
                result.confirm("ok");
                updates.check(true);
                return true;
            }
            return super.onJsPrompt(view, url, message, defaultValue, result);
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                         FileChooserParams params) {
            if (view != page || !HOME.equals(view.getUrl()) || imageCallback != null
                    || params.getMode() != FileChooserParams.MODE_OPEN) return false;
            boolean acceptsImage = false;
            for (String type : params.getAcceptTypes()) {
                if (type.startsWith("image/")) acceptsImage = true;
            }
            if (!acceptsImage) return false;
            imageCallback = callback;
            // 一次只选一张，交给系统授予临时读取权，图片由页面存入本地笔记。
            if (Build.VERSION.SDK_INT >= 33 && openPicker(new Intent(MediaStore.ACTION_PICK_IMAGES))) {
                return true;
            }
            if (!openPicker(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE))) {
                finishPicking(null);
                Toast.makeText(MainActivity.this, "无法打开系统图片选择器", Toast.LENGTH_SHORT).show();
            }
            return true;
        }
    }

    @SuppressWarnings("deprecation")
    private boolean openPicker(Intent intent) {
        try {
            startActivityForResult(intent.setType("image/*"), PICK_NOTE_IMAGE);
            return true;
        } catch (ActivityNotFoundException | SecurityException unavailable) {
            return false;
        }
    }

    private void finishPicking(Uri image) {
        ValueCallback<Uri[]> callback = imageCallback;
        imageCallback = null;
        if (callback != null) callback.onReceiveValue(image == null ? null : new Uri[] {image});
    }

    @Override
    @SuppressWarnings("deprecation")
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == AppUpdates.INSTALL_SETTINGS) {
            updates.returnedFromSettings();
            return;
        }
        if (requestCode != PICK_NOTE_IMAGE || imageCallback == null) return;
        if (resultCode != RESULT_OK || data == null) {
            finishPicking(null);
            return;
        }
        Uri image = data.getData();
        if (image == null && data.getClipData() != null && data.getClipData().getItemCount() == 1) {
            image = data.getClipData().getItemAt(0).getUri();
        }
        final Uri selected = image;
        final ValueCallback<Uri[]> pending = imageCallback;
        // 第三方图库可能返回非图片或已失效的 URI。查询提供方时不阻塞界面线程。
        new Thread(() -> {
            boolean valid = false;
            if (selected != null && "content".equals(selected.getScheme()) && selected.getAuthority() != null) {
                try {
                    String mime = getContentResolver().getType(selected);
                    valid = mime != null && mime.startsWith("image/") && !mime.contains("svg");
                } catch (RuntimeException unavailable) {
                    // 读取授权失效或提供方异常，统一按选图失败处理。
                }
            }
            final Uri result = valid ? selected : null;
            runOnUiThread(() -> {
                if (imageCallback != pending) return;
                finishPicking(result);
                if (result == null) Toast.makeText(this, "无法读取该图片，请换一张重试", Toast.LENGTH_SHORT).show();
            });
        }, "NoteImageCheck").start();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        updateColors();
        if (notice != null) notice.refreshLayout();
        root.requestApplyInsets();
    }

    @SuppressWarnings("deprecation")
    private void updateColors() {
        boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        int background = dark ? 0xff101924 : 0xfff5f7fb;
        root.setBackgroundColor(background);
        if (page != null) page.setBackgroundColor(background);
        getWindow().setStatusBarColor(background);
        getWindow().setNavigationBarColor(background);
        if (Build.VERSION.SDK_INT >= 30) {
            int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) controller.setSystemBarsAppearance(dark ? 0 : mask, mask);
        } else {
            int mask = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            getWindow().getDecorView().setSystemUiVisibility(dark ? 0 : mask);
        }
    }

    // Android 12 及以下仍然通过这个方法派发系统返回键。
    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        requestBack();
    }

    private void requestBack() {
        if (needsNotice || page == null) return;
        // 先让网页关闭弹窗或返回上一页，主页返回时保留任务和答题进度。
        page.evaluateJavascript("typeof window.appBack==='function' && window.appBack()===true",
                handled -> {
                    if (!"true".equals(handled) && !isFinishing() && !moveTaskToBack(true)) {
                        finish();
                    }
                });
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        state.putBoolean(SYSTEM_FLOW, inSystemFlow());
        updates.saveState(state);
        super.onSaveInstanceState(state);
    }

    private boolean inSystemFlow() {
        return imageCallback != null || updates.inSystemFlow();
    }

    @Override
    protected void onPause() {
        if (notice != null) notice.pauseReading();
        updates.pause();
        if (page != null) page.onPause();
        super.onPause();
    }

    @Override
    protected void onStop() {
        // 仅在真正离开应用后重新展示。授权安装与图片选择属于应用内发起的连续操作。
        if (!isChangingConfigurations() && !inSystemFlow()) {
            needsNotice = true;
            if (notice != null) notice.resetReading();
        }
        super.onStop();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (!needsNotice) {
            enterPractice();
            return;
        }
        if (notice == null) {
            updates.hideForNotice();
            notice = new NoticeDialog(this, this::enterPractice);
        }
        notice.resumeReading();
    }

    @Override
    protected void onDestroy() {
        if (notice != null) notice.dismiss();
        updates.destroy();
        finishPicking(null);
        if (page != null) {
            root.removeView(page);
            page.destroy();
            page = null;
        }
        super.onDestroy();
    }

    private final class LocalAssets extends WebViewClient {
        private final AssetManager assets;

        LocalAssets(AssetManager assets) {
            this.assets = assets;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !HOME.equals(request.getUrl().toString());
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String path = uri.getPath();
            // 只提供包内资源，未命中时直接返回 404，不回退到真实网络。
            if (!"GET".equals(request.getMethod()) || !"https".equals(uri.getScheme())
                    || !HOST.equals(uri.getAuthority()) || path == null || !path.startsWith("/")
                    || path.startsWith("//") || path.contains("..") || path.indexOf('\\') >= 0) {
                return missing();
            }
            String resource = path.substring(1);
            String mime = mimeType(resource);
            String encoding = mime.startsWith("text/") || mime.equals("application/json") ? "UTF-8" : null;
            try {
                InputStream stream = assets.open(resource, AssetManager.ACCESS_STREAMING);
                return new WebResourceResponse(mime, encoding, 200, "OK",
                        Collections.singletonMap("Cache-Control", "no-store"), stream);
            } catch (IOException error) {
                return missing();
            }
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (page == view) finishPicking(null);
            root.removeView(view);
            view.destroy();
            if (page == view) {
                page = null;
                if (!isFinishing() && !isDestroyed()) showPage();
            }
            return true;
        }
    }

    private static WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private static String mimeType(String resource) {
        String ext = resource.substring(resource.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        switch (ext) {
            case "html": return "text/html";
            case "js": case "mjs": return "text/javascript";
            case "css": return "text/css";
            case "json": return "application/json";
            case "svg": return "image/svg+xml";
            case "png": return "image/png";
            case "gif": return "image/gif";
            case "jpg": case "jpeg": return "image/jpeg";
            case "webp": return "image/webp";
            case "woff": return "font/woff";
            case "woff2": return "font/woff2";
            case "ttf": return "font/ttf";
            case "wasm": return "application/wasm";
            case "zip": return "application/zip";
            case "txt": return "text/plain";
            default: return "application/octet-stream";
        }
    }
}
