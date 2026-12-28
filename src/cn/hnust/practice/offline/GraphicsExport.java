package cn.hnust.practice.offline;

import android.app.Activity;
import android.content.Intent;
import android.content.res.AssetManager;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** 网页只能选定一份内置课件，保存目标由系统文件选择器返回。 */
final class GraphicsExport {
    static final int CREATE_PDF = 705;

    private enum Material {
        GUIDE("graphics/guide.pdf", "工程图学-期末图解课.pdf"),
        PAPER("graphics/paper.pdf", "工程图学-模拟试卷.pdf"),
        KEY("graphics/key.pdf", "工程图学-答案与解析.pdf");

        final String asset;
        final String title;

        Material(String asset, String title) {
            this.asset = asset;
            this.title = title;
        }
    }

    private final MainActivity activity;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private Material pending;
    private WebView owner;
    private boolean choosing;

    GraphicsExport(MainActivity activity) {
        this.activity = activity;
    }

    boolean active() { return pending != null; }
    boolean choosing() { return choosing; }

    boolean accept(WebView view, String key) {
        if (active() || key == null) return false;
        switch (key) {
            case "guide": pending = Material.GUIDE; break;
            case "paper": pending = Material.PAPER; break;
            case "key": pending = Material.KEY; break;
            default: return false;
        }
        owner = view;
        choosing = true;
        // 先让同步 prompt 返回，再交给系统询问保存位置。
        ui.post(() -> {
            if (!choosing) return;
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("application/pdf")
                    .putExtra(Intent.EXTRA_LOCAL_ONLY, true)
                    .putExtra(Intent.EXTRA_TITLE, pending.title);
            if (!activity.isCurrentPage(owner) || !activity.openPicker(intent, CREATE_PDF)) {
                finish("error");
            }
        });
        return true;
    }

    void selected(int resultCode, Intent data) {
        if (!choosing) return;
        choosing = false;
        if (resultCode != Activity.RESULT_OK) {
            finish("cancel");
            return;
        }
        final Uri target = data == null ? null : data.getData();
        final Material file = pending;
        // 文件提供方可能较慢。始终等输出流关闭成功后才回报完成。
        new Thread(() -> {
            try {
                if (!BackupExport.document(activity, target)) throw new IOException();
                try (InputStream input = activity.getAssets().open(file.asset, AssetManager.ACCESS_STREAMING);
                     OutputStream output = activity.getContentResolver().openOutputStream(target, "wt")) {
                    if (output == null) throw new IOException();
                    byte[] buffer = new byte[32 * 1024];
                    int size;
                    while ((size = input.read(buffer)) != -1) output.write(buffer, 0, size);
                }
                ui.post(() -> finish("done"));
            } catch (IOException | RuntimeException unavailable) {
                ui.post(() -> finish("error"));
            }
        }, "GraphicsPdfExport").start();
    }

    private void finish(String event) {
        WebView view = owner;
        destroy();
        // 只通知发起请求的网页，不向网页暴露系统 URI。
        if (activity.isCurrentPage(view)) {
            view.evaluateJavascript("typeof window.onGraphicsResult==='function'&&window.onGraphicsResult('"
                    + event + "')", null);
        }
    }

    void detach(WebView view) {
        // 渲染进程重建时保留已启动的任务，防止旧选择器的结果被新页面误领。
        if (owner == view) owner = null;
    }

    void destroy() {
        owner = null;
        choosing = false;
        pending = null;
    }
}
