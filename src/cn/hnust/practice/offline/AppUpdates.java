package cn.hnust.practice.offline;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.InsetDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.text.format.Formatter;
import android.widget.ProgressBar;
import android.widget.Toast;

import java.io.File;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;

/** 只在应用前台交互。检查和下载均不经过 WebView，也不访问刷题或笔记数据。 */
final class AppUpdates {
    static final int INSTALL_SETTINGS = 702;
    private static final String WAITING = "update.permission";
    private static final long CHECK_INTERVAL = 6 * 60 * 60 * 1000L;
    private static final Executor IO = Executors.newSingleThreadExecutor();

    private final Activity activity;
    private final SharedPreferences prefs;
    private boolean foreground;
    private boolean manual;
    private String awaitingPermission;
    private boolean installerOpen;
    private boolean hiddenForNotice;
    private UpdateRequest task;
    private Runnable deferred;
    private AlertDialog dialog;

    AppUpdates(Activity activity, Bundle state) {
        this.activity = activity;
        prefs = activity.getSharedPreferences("app_updates", Context.MODE_PRIVATE);
        if (state != null) awaitingPermission = state.getString(WAITING);
    }

    void saveState(Bundle state) {
        if (awaitingPermission != null) state.putString(WAITING, awaitingPermission);
    }

    void pause() { foreground = false; }

    boolean inSystemFlow() {
        return awaitingPermission != null || installerOpen;
    }

    void hideForNotice() {
        if (dialog != null && dialog.isShowing()) {
            dialog.hide();
            hiddenForNotice = true;
        }
    }

    void resume() {
        foreground = true;
        installerOpen = false;
        boolean restore = hiddenForNotice;
        hiddenForNotice = false;
        if (deferred != null) {
            Runnable result = deferred;
            deferred = null;
            result.run();
        } else if (restore) {
            dialog.show();
        } else {
            check(false);
        }
    }

    void destroy() {
        cancel();
        if (dialog != null) dialog.dismiss();
    }

    private void cancel() {
        if (task != null) task.cancel();
        task = null;
        deferred = null;
    }

    // 系统选图、锁屏等情况下推迟弹窗。已取消请求的回调不得影响后续请求。
    private void finish(UpdateRequest request, Runnable result) {
        activity.runOnUiThread(() -> {
            if (task != request || activity.isFinishing() || activity.isDestroyed()) return;
            task = null;
            if (foreground) result.run();
            else deferred = result;
        });
    }

    @SuppressWarnings("deprecation")
    void check(boolean userRequested) {
        if (!foreground || awaitingPermission != null || (dialog != null && dialog.isShowing())) return;
        if (userRequested) {
            manual = true;
            toast("正在检查更新…");
        }
        if (task != null || deferred != null) return;
        long now = System.currentTimeMillis();
        long age = now - prefs.getLong("checked", 0);
        if (!userRequested && age >= 0 && age < CHECK_INTERVAL) return;
        manual = userRequested;
        prefs.edit().putLong("checked", now).apply();
        UpdateRequest request = new UpdateRequest();
        task = request;
        IO.execute(() -> {
            try {
                UpdateRequest.partial(activity).delete();
                String base = UpdateRequest.source(activity);
                if (base == null) {
                    finish(request, () -> { if (manual) toast("此安装包尚未配置更新地址"); });
                    return;
                }
                PackageInfo installed = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
                if (prefs.getInt("cached", 0) <= Release.version(installed)) {
                    UpdateProvider.apk(activity).delete();
                }
                Release next = request.latest(base);
                finish(request, () -> {
                    if (next.code <= Release.version(installed)) {
                        if (manual) toast("已是最新版本 " + installed.versionName);
                    } else if (manual || next.code != prefs.getInt("ignored", 0)) {
                        offer(base, installed.versionName, next);
                    }
                });
            } catch (Exception failure) {
                finish(request, () -> { if (manual) toast("暂时无法检查更新，请检查网络后重试"); });
            }
        });
    }

    private void offer(String base, String installed, Release next) {
        String detail = "当前版本 " + installed + "   ·   " + Formatter.formatShortFileSize(activity, next.size);
        if (!next.notes.isEmpty()) detail += "\n\n" + next.notes;
        show(new AlertDialog.Builder(activity)
                .setIcon(activity.getApplicationInfo().icon)
                .setTitle("发现新版本 " + next.name)
                .setMessage(detail)
                .setNeutralButton("忽略此版", (d, w) -> prefs.edit().putInt("ignored", next.code).apply())
                .setNegativeButton("稍后", null)
                .setPositiveButton("立即更新", (d, w) -> download(base, next)));
    }

    private void download(String base, Release next) {
        UpdateRequest request = new UpdateRequest();
        task = request;
        ProgressBar bar = new ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal);
        bar.setProgressTintList(ColorStateList.valueOf(accent()));
        bar.setPadding(dp(24), dp(18), dp(24), dp(12));
        bar.setMax(100);
        show(new AlertDialog.Builder(activity)
                .setTitle("准备更新 " + next.name)
                .setView(bar)
                .setNegativeButton("取消", (d, w) -> cancel())
                .setOnCancelListener(d -> cancel()));
        dialog.setCanceledOnTouchOutside(false);
        IO.execute(() -> {
            try {
                File apk = UpdateProvider.apk(activity);
                boolean verified = false;
                if (apk.isFile()) {
                    try {
                        next.verify(activity, apk);
                        verified = true;
                    } catch (Exception stale) {
                        apk.delete();
                    }
                }
                if (!verified) {
                    int[] previous = { -1 };
                    request.download(activity, base, next, bytes -> {
                        int percent = (int) (100L * bytes / next.size);
                        if (previous[0] == percent) return;
                        previous[0] = percent;
                        activity.runOnUiThread(() -> {
                            if (task != request) return;
                            bar.setProgress(percent);
                            dialog.setTitle(percent == 100 ? "正在校验安装包…" : "正在下载  " + percent + "%");
                        });
                    });
                }
                finish(request, () -> {
                    prefs.edit().putInt("cached", next.code).apply();
                    dialog.dismiss();
                    install(next);
                });
            } catch (Exception failure) {
                String message = failure instanceof SecurityException
                        ? "安装包未通过安全校验，已停止更新。"
                        : "请检查网络连接和手机可用空间后重试。";
                finish(request, () -> show(new AlertDialog.Builder(activity)
                        .setTitle("更新未完成")
                        .setMessage(message)
                        .setNegativeButton("稍后", null)
                        .setPositiveButton("重试", (d, w) -> download(base, next))));
            }
        });
    }

    private void install(Release next) {
        try {
            if (!activity.getPackageManager().canRequestPackageInstalls()) {
                show(new AlertDialog.Builder(activity)
                        .setTitle("允许安装更新")
                        .setMessage("请在系统设置中允许「HNUST 刷题」安装应用。返回后，系统会请你确认更新。")
                        .setNegativeButton("稍后", null)
                        .setPositiveButton("去设置", (d, w) -> openSettings(next)));
                return;
            }
            Uri uri = UpdateProvider.uri(activity);
            Intent intent = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, UpdateProvider.TYPE)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.setClipData(ClipData.newRawUri("HNUST", uri));
            activity.startActivity(intent);
            installerOpen = true;
        } catch (RuntimeException unavailable) {
            toast("无法打开系统安装器，请检查安装权限");
        }
    }

    @SuppressWarnings("deprecation")
    private void openSettings(Release next) {
        try {
            awaitingPermission = next.json;
            activity.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.getPackageName())), INSTALL_SETTINGS);
        } catch (RuntimeException unavailable) {
            awaitingPermission = null;
            toast("请在系统设置中允许「HNUST 刷题」安装应用");
        }
    }

    // 从系统设置返回时，Activity 甚至整个进程都可能已重建。重新检查权限和缓存内容。
    void returnedFromSettings() {
        String json = awaitingPermission;
        awaitingPermission = null;
        if (json == null) return;
        UpdateRequest request = new UpdateRequest();
        task = request;
        IO.execute(() -> {
            try {
                if (!activity.getPackageManager().canRequestPackageInstalls()) {
                    finish(request, () -> toast("未获得安装权限，已暂停更新"));
                    return;
                }
                String base = UpdateRequest.source(activity);
                if (base == null) throw new SecurityException();
                Release next = new Release(base, json);
                next.verify(activity, UpdateProvider.apk(activity));
                finish(request, () -> install(next));
            } catch (Exception failure) {
                finish(request, () -> toast("更新已中断，请重新检查更新"));
            }
        });
    }

    private void show(AlertDialog.Builder builder) {
        if (dialog != null) dialog.dismiss();
        dialog = builder.create();
        GradientDrawable surface = new GradientDrawable();
        surface.setColor(dark() ? 0xff1b2839 : 0xffffffff);
        surface.setCornerRadius(dp(20));
        dialog.getWindow().setBackgroundDrawable(new InsetDrawable(surface, dp(12)));
        dialog.show();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(accent());
        int muted = dark() ? 0xffa1b1c9 : 0xff576883;
        dialog.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(muted);
        dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setTextColor(muted);
    }

    private boolean dark() {
        return (activity.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
    }

    private int accent() { return dark() ? 0xff91b5ff : 0xff2556df; }

    private int dp(int value) {
        return Math.round(activity.getResources().getDisplayMetrics().density * value);
    }

    private void toast(String text) {
        Toast.makeText(activity, text, Toast.LENGTH_SHORT).show();
    }
}
