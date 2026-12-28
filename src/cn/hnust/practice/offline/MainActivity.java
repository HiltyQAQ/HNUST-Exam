package cn.hnust.practice.offline;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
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
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.time.Clock;
import java.util.Collections;
import java.util.Locale;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/index.html";
    private static final int PICK_NOTE_IMAGE = 701;
    private static final int OPEN_BACKUP = 703;
    private static final String CONFIRMED_DAY = "confirmed_day";
    private static final String READING_MS = "notice.readingMs";
    private FrameLayout root;
    private WebView page;
    private ValueCallback<Uri[]> fileCallback;
    private BackupExport backup;
    private GraphicsExport graphics;
    private AppUpdates updates;
    private SharedPreferences noticePreferences;
    private NoticeDialog notice;
    private boolean returningFromPicker;
    private long restoredReading;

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
        noticePreferences = getSharedPreferences("daily_notice", MODE_PRIVATE);
        backup = new BackupExport(this);
        graphics = new GraphicsExport(this);
        updates = new AppUpdates(this);
        if (savedInstanceState != null) restoredReading = savedInstanceState.getLong(READING_MS, 0);
        updateColors();
        // 仅清理旧版更新模块在应用缓存中写入的两个固定文件，保留网页存储和所有学习记录。
        File cache = getCacheDir();
        if (cache != null) {
            new Thread(() -> {
                new File(cache, "HNUST-Exam.download.apk").delete();
                new File(cache, "HNUST-Exam.apk").delete();
            }, "OldApkCleanup").start();
        }
    }

    private void enterPractice() {
        if (notice != null) {
            // 以点击进入时的手机本地日期为准，在声明页跨过午夜也不会重复弹窗。
            String today = DailyNotice.today(Clock.systemDefaultZone());
            noticePreferences.edit().putString(CONFIRMED_DAY, today).apply();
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
        page.setWebChromeClient(new LocalFiles());
        page.setWebViewClient(new LocalAssets(getAssets()));
        page.loadUrl(HOME);
    }

    boolean isCurrentPage(WebView view) {
        return view != null && page == view && !isFinishing() && !isDestroyed()
                && view.isAttachedToWindow() && HOME.equals(view.getUrl());
    }

    private final class LocalFiles extends WebChromeClient {
        @Override
        public boolean onJsPrompt(WebView view, String url, String message, String command,
                                  JsPromptResult result) {
            if ("hnust:update".equals(message)) {
                // 只接受主页面的固定检查指令，下载地址、版本和保存位置均由原生端决定。
                boolean valid = isCurrentPage(view) && HOME.equals(url) && notice == null
                        && "check".equals(command) && fileCallback == null;
                result.confirm(valid ? "ok" : "invalid");
                if (valid) view.post(updates::check);
                return true;
            }
            boolean pdf = "hnust:graphics".equals(message);
            if (!pdf && !"hnust:backup".equals(message)) {
                return super.onJsPrompt(view, url, message, command, result);
            }
            boolean valid = isCurrentPage(view) && HOME.equals(url) && fileCallback == null && !updates.saving();
            boolean accepted = valid && (pdf
                    ? notice == null && !backup.active() && graphics.accept(view, command)
                    : !graphics.active() && backup.accept(view, command));
            result.confirm(accepted ? "ok" : "invalid");
            return true;
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                         FileChooserParams params) {
            if (!isCurrentPage(view) || fileCallback != null || backup.active() || graphics.active() || updates.saving()
                    || params.getMode() != FileChooserParams.MODE_OPEN) return false;
            boolean acceptsImage = false;
            for (String type : params.getAcceptTypes()) {
                if (type.startsWith("image/")) acceptsImage = true;
                else if (!type.isEmpty() && !"*/*".equals(type)) return false;
            }
            fileCallback = callback;
            if (!acceptsImage) {
                Intent document = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .putExtra(Intent.EXTRA_LOCAL_ONLY, true)
                        .setType("*/*");
                if (!openPicker(document, OPEN_BACKUP)) {
                    finishPicking(null);
                    Toast.makeText(MainActivity.this, "无法打开系统文件选择器", Toast.LENGTH_SHORT).show();
                }
                return true;
            }
            // 一次只选一张，交给系统授予临时读取权，图片由页面存入本地笔记。
            if (Build.VERSION.SDK_INT >= 33 && openPicker(
                    new Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*"), PICK_NOTE_IMAGE)) {
                return true;
            }
            if (!openPicker(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("image/*"), PICK_NOTE_IMAGE)) {
                finishPicking(null);
                Toast.makeText(MainActivity.this, "无法打开系统图片选择器", Toast.LENGTH_SHORT).show();
            }
            return true;
        }
    }

    @SuppressWarnings("deprecation")
    boolean openPicker(Intent intent, int code) {
        try {
            startActivityForResult(intent, code);
            return true;
        } catch (ActivityNotFoundException | SecurityException unavailable) {
            return false;
        }
    }

    private void finishPicking(Uri uri) {
        ValueCallback<Uri[]> callback = fileCallback;
        fileCallback = null;
        if (callback != null) callback.onReceiveValue(uri == null ? null : new Uri[] {uri});
    }

    @Override
    @SuppressWarnings("deprecation")
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == UpdateSave.CREATE_APK) {
            updates.selected(resultCode, data);
            return;
        }
        if (requestCode == BackupExport.CREATE_BACKUP) {
            backup.selected(resultCode, data);
            return;
        }
        if (requestCode == GraphicsExport.CREATE_PDF) {
            graphics.selected(resultCode, data);
            return;
        }
        if ((requestCode != PICK_NOTE_IMAGE && requestCode != OPEN_BACKUP) || fileCallback == null) return;
        if (resultCode != RESULT_OK || data == null) {
            finishPicking(null);
            return;
        }
        Uri uri = data.getData();
        if (uri == null && data.getClipData() != null && data.getClipData().getItemCount() == 1) {
            uri = data.getClipData().getItemAt(0).getUri();
        }
        final Uri selected = uri;
        final ValueCallback<Uri[]> pending = fileCallback;
        final boolean document = requestCode == OPEN_BACKUP;
        // 仅接受系统返回的单个 content URI。查询文件提供方时不阻塞界面线程。
        new Thread(() -> {
            boolean valid = false;
            if (selected != null && "content".equals(selected.getScheme()) && selected.getAuthority() != null) {
                try {
                    if (document) {
                        valid = BackupExport.readable(MainActivity.this, selected);
                    } else {
                        String mime = getContentResolver().getType(selected);
                        valid = mime != null && mime.startsWith("image/") && !mime.contains("svg");
                    }
                } catch (RuntimeException unavailable) {
                    // 文件被移除或读取授权失效。
                }
            }
            final Uri result = valid ? selected : null;
            runOnUiThread(() -> {
                if (fileCallback != pending) return;
                finishPicking(result);
                if (result == null) Toast.makeText(this, document
                        ? "文件无法读取或超过 96 MiB" : "无法读取该图片，请换一张重试", Toast.LENGTH_SHORT).show();
            });
        }, "LocalFileCheck").start();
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
        if (notice != null || page == null) return;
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
        if (notice != null) state.putLong(READING_MS, notice.readingMillis());
        super.onSaveInstanceState(state);
    }

    boolean pickerBusy() {
        return fileCallback != null || backup.active() || graphics.active();
    }

    // onStart 对应冷启动和从后台再次打开。系统文件选择器回到原页面时跳过这一次。
    @Override
    protected void onStart() {
        super.onStart();
        updates.open(returningFromPicker);
    }

    @Override
    protected void onPause() {
        updates.pause();
        if (notice != null) notice.pauseReading();
        returningFromPicker = fileCallback != null || backup.choosing() || graphics.choosing() || updates.choosing();
        if (page != null) page.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        // 系统选图、导入与导出可能跨日，先完成用户操作，下次正常切回时再检查日期。
        boolean picker = returningFromPicker;
        returningFromPicker = false;
        if (notice == null && DailyNotice.shouldShow(noticePreferences.getString(CONFIRMED_DAY, ""),
                Clock.systemDefaultZone(), picker)) {
            updates.hideForNotice();
            notice = new NoticeDialog(this, this::enterPractice, restoredReading);
        }
        restoredReading = 0;
        if (notice != null) notice.resumeReading();
        else enterPractice();
    }

    @Override
    protected void onDestroy() {
        if (notice != null) notice.dismiss();
        updates.destroy();
        backup.destroy();
        graphics.destroy();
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
            if (page == view) {
                backup.destroy();
                backup = new BackupExport(MainActivity.this);
                graphics.detach(view);
                finishPicking(null);
            }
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
