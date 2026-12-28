package cn.hnust.practice.offline;

import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.InsetDrawable;
import android.text.format.Formatter;
import android.widget.ProgressBar;
import android.widget.Toast;

import java.io.File;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;

/** GitHub 版本检查和安装包下载。页面只能请求检查，下载始终由用户在原生弹窗中发起。 */
final class AppUpdates {
    private static final Executor IO = Executors.newSingleThreadExecutor();
    private final MainActivity activity;
    private final UpdateSession session = new UpdateSession();
    private final UpdateSave saver;
    private boolean foreground;
    private boolean hiddenForNotice;
    private boolean destroyed;
    private UpdateRequest job;
    private AlertDialog dialog;
    private Runnable deferred;
    private File verified;

    AppUpdates(MainActivity activity) {
        this.activity = activity;
        saver = new UpdateSave(activity, this::whenVisible, message -> whenVisible(() -> {
            dismiss();
            show(new AlertDialog.Builder(activity).setTitle("安装包下载")
                    .setMessage(message).setPositiveButton("知道了", null));
        }));
    }

    void open(boolean fromPicker) { session.open(fromPicker); }
    void pause() { foreground = false; }
    boolean saving() { return saver.active(); }
    boolean choosing() { return saver.choosing(); }
    void selected(int code, Intent data) { saver.selected(code, data); }

    void hideForNotice() {
        if (dialog != null && dialog.isShowing()) {
            dialog.hide();
            hiddenForNotice = true;
        }
    }

    void resume() {
        foreground = true;
        boolean opened = session.consumeOpen();
        if (hiddenForNotice && dialog != null) dialog.show();
        hiddenForNotice = false;
        if (deferred != null) {
            Runnable action = deferred;
            deferred = null;
            action.run();
        }
        if (opened && !busy()) check(false);
    }

    private boolean busy() {
        return saving() || (dialog != null && dialog.isShowing());
    }

    private void whenVisible(Runnable action) {
        if (destroyed || activity.isFinishing() || activity.isDestroyed()) return;
        if (foreground) action.run();
        else deferred = action;
    }

    void check() { check(true); }

    @SuppressWarnings("deprecation")
    private void check(boolean manual) {
        if (destroyed || !foreground || busy()) return;
        if (manual) toast("正在检测更新…");
        if (!session.begin(manual)) return;
        UpdateRequest request = new UpdateRequest();
        job = request;
        IO.execute(() -> {
            try {
                PackageInfo installed = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
                Release release = new Release(request.latest());
                checked(request, installed, release);
            } catch (Exception failure) {
                checked(request, null, null);
            }
        });
    }

    private void checked(UpdateRequest request, PackageInfo installed, Release release) {
        activity.runOnUiThread(() -> {
            if (job != request || destroyed) return;
            job = null;
            UpdateSession.Result result = session.finish(installed == null ? 0 : Release.version(installed),
                    release == null ? 0 : release.code);
            if (result == UpdateSession.Result.SILENT) return;
            whenVisible(() -> {
                switch (result) {
                    case AVAILABLE:
                        offer(installed.versionName, release);
                        break;
                    case CURRENT:
                        toast("已是最新版本 " + installed.versionName);
                        break;
                    case FAILED:
                        show(new AlertDialog.Builder(activity).setTitle("暂时无法检测更新")
                                .setMessage("请确认网络能访问 GitHub，稍后重试。离线时可以继续练习。")
                                .setNegativeButton("关闭", null)
                                .setPositiveButton("重试", (d, w) -> { dismiss(); check(); }));
                        break;
                    default: break;
                }
            });
        });
    }

    private void offer(String current, Release release) {
        String info = "当前版本 " + current + "　·　" + Formatter.formatShortFileSize(activity, release.size);
        if (!release.notes.isEmpty()) info += "\n\n" + release.notes;
        show(new AlertDialog.Builder(activity).setIcon(activity.getApplicationInfo().icon)
                .setTitle("发现新版本 " + release.name).setMessage(info)
                .setNegativeButton("稍后", null)
                .setPositiveButton("立即下载", (d, w) -> download(release)));
    }

    private void download(Release release) {
        if (activity.pickerBusy() || saving()) {
            toast("请先完成当前文件操作，再点检测更新");
            return;
        }
        UpdateRequest request = new UpdateRequest();
        job = request;
        ProgressBar bar = new ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal);
        bar.setProgressTintList(ColorStateList.valueOf(accent()));
        bar.setPadding(dp(24), dp(16), dp(24), dp(10));
        bar.setMax(100);
        show(new AlertDialog.Builder(activity).setTitle("正在下载 " + release.name).setView(bar)
                .setNegativeButton("取消", (d, w) -> cancel())
                .setOnCancelListener(d -> cancel()));
        dialog.setCanceledOnTouchOutside(false);
        IO.execute(() -> {
            File temp = null;
            try {
                temp = File.createTempFile("hnust-update-", ".apk", activity.getCacheDir());
                int[] previous = { -1 };
                request.download(release, temp, bytes -> {
                    int percent = (int) (100L * bytes / release.size);
                    if (previous[0] == percent) return;
                    previous[0] = percent;
                    activity.runOnUiThread(() -> {
                        if (job != request) return;
                        bar.setProgress(percent);
                        dialog.setTitle(percent == 100 ? "正在校验安装包…" : "正在下载  " + percent + "%");
                    });
                });
                release.verify(activity, temp);
                File checkedFile = temp;
                activity.runOnUiThread(() -> downloaded(request, release, checkedFile));
            } catch (Exception failure) {
                if (temp != null) temp.delete();
                String message = failure instanceof SecurityException
                        ? "安装包未通过校验，已停止保存。请重新检测更新。"
                        : "请检查网络能否访问 GitHub，并确认手机有足够的可用空间。";
                activity.runOnUiThread(() -> {
                    if (job != request || destroyed) return;
                    job = null;
                    whenVisible(() -> show(new AlertDialog.Builder(activity)
                            .setTitle("下载未完成").setMessage(message)
                            .setNegativeButton("稍后", null)
                            .setPositiveButton("重新检测", (d, w) -> { dismiss(); check(); })));
                });
            }
        });
    }

    // 用户可能在校验期间取消或切到后台。过期回调不得保存文件，也不得启动文件选择器。
    private void downloaded(UpdateRequest request, Release release, File file) {
        if (job != request || destroyed || activity.isFinishing() || activity.isDestroyed()) {
            file.delete();
            return;
        }
        job = null;
        verified = file;
        whenVisible(() -> {
            if (activity.pickerBusy() || saving()) {
                cancel();
                dismiss();
                toast("文件选择器正忙，请稍后重试");
                return;
            }
            show(new AlertDialog.Builder(activity).setTitle("校验通过，正在保存…").setCancelable(false));
            verified = null;
            saver.save(file, "HNUST-Exam-" + release.name + ".apk");
        });
    }

    private void cancel() {
        if (job != null) job.cancel();
        job = null;
        deferred = null;
        if (verified != null) verified.delete();
        verified = null;
    }

    void destroy() {
        destroyed = true;
        cancel();
        saver.destroy();
        dismiss();
    }

    private void dismiss() {
        if (dialog != null) dialog.dismiss();
        dialog = null;
    }

    private void show(AlertDialog.Builder builder) {
        dismiss();
        dialog = builder.create();
        GradientDrawable surface = new GradientDrawable();
        surface.setColor(dark() ? 0xff1b2839 : 0xffffffff);
        surface.setCornerRadius(dp(20));
        dialog.getWindow().setBackgroundDrawable(new InsetDrawable(surface, dp(12)));
        dialog.show();
        android.widget.Button positive = dialog.getButton(AlertDialog.BUTTON_POSITIVE);
        android.widget.Button negative = dialog.getButton(AlertDialog.BUTTON_NEGATIVE);
        if (positive != null) positive.setTextColor(accent());
        if (negative != null) negative.setTextColor(dark() ? 0xffa1b1c9 : 0xff576883);
    }

    private boolean dark() {
        return (activity.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
    }

    private int accent() { return dark() ? 0xff91b5ff : 0xff2556df; }
    private int dp(int value) { return Math.round(activity.getResources().getDisplayMetrics().density * value); }
    private void toast(String text) { Toast.makeText(activity, text, Toast.LENGTH_SHORT).show(); }
}
