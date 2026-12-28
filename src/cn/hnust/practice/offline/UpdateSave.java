package cn.hnust.practice.offline;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

/** 只保存上游已校验的独立缓存文件。安装由用户在系统文件管理器中自行发起。 */
final class UpdateSave {
    static final int CREATE_APK = 706;
    private static final String APK = "application/vnd.android.package-archive";
    private static final String FAILURE = "安装包保存失败，请检查可用空间或换个位置重试。";

    private final MainActivity activity;
    private final Consumer<Runnable> whenVisible;
    private final Consumer<String> finished;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    // 主线程管理一次保存的归属。后台复制只使用交接时的文件和目标 URI。
    private File source;
    private boolean choosing;
    private volatile boolean destroyed;

    UpdateSave(MainActivity activity, Consumer<Runnable> whenVisible, Consumer<String> finished) {
        this.whenVisible = whenVisible;
        this.activity = activity;
        this.finished = finished;
    }

    boolean active() { return source != null; }
    boolean choosing() { return choosing; }

    void save(File verified, String fileName) {
        if (destroyed || active()) {
            if (verified != null && !verified.equals(source)) verified.delete();
            return;
        }
        source = verified;
        if (verified == null || fileName == null
                || !fileName.matches("HNUST-Exam-[a-zA-Z0-9][a-zA-Z0-9._-]*\\.apk")) {
            finish(FAILURE);
            return;
        }
        if (Build.VERSION.SDK_INT < 29) {
            chooseLocation(fileName);
            return;
        }
        io.execute(() -> {
            boolean saved = saveToDownloads(verified, fileName);
            ui.post(() -> {
                if (destroyed) return;
                if (saved) finish("已保存到系统「下载」文件夹，请打开刚保存的 APK 覆盖安装。");
                else whenVisible.accept(() -> chooseLocation(fileName));
            });
        });
    }

    private boolean saveToDownloads(File verified, String fileName) {
        ContentResolver resolver = activity.getContentResolver();
        Uri inserted = null;
        try {
            if (destroyed) return false;
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
            values.put(MediaStore.MediaColumns.MIME_TYPE, APK);
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/");
            values.put(MediaStore.MediaColumns.IS_PENDING, 1);
            // 总是插入新条目。同名时交给系统分配新文件名，不查找或替换旧文件。
            inserted = resolver.insert(MediaStore.Downloads.getContentUri(
                    MediaStore.VOLUME_EXTERNAL_PRIMARY), values);
            if (inserted == null) return false;
            copy(verified, inserted);
            values.clear();
            values.put(MediaStore.MediaColumns.IS_PENDING, 0);
            if (destroyed || resolver.update(inserted, values, null, null) != 1) {
                throw new IOException();
            }
            return true;
        } catch (IOException | RuntimeException failed) {
            if (inserted != null) {
                try {
                    resolver.delete(inserted, null, null);
                } catch (RuntimeException unavailable) {
                    // 提供方已移除介质，不能扩大删除范围。
                }
            }
            return false;
        }
    }

    private void chooseLocation(String fileName) {
        if (activity.isFinishing() || activity.isDestroyed()) {
            finish(FAILURE);
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(APK)
                .putExtra(Intent.EXTRA_LOCAL_ONLY, true)
                .putExtra(Intent.EXTRA_TITLE, fileName);
        choosing = true;
        if (!activity.openPicker(intent, CREATE_APK)) finish("无法打开系统文件选择器，请稍后重试。");
    }

    void selected(int resultCode, Intent data) {
        if (!choosing) return;
        choosing = false;
        if (resultCode != Activity.RESULT_OK) {
            finish("已取消保存安装包。");
            return;
        }
        final Uri target = data == null ? null : data.getData();
        final File verified = source;
        io.execute(() -> {
            boolean emptyDocument = false;
            try {
                if (!BackupExport.document(activity, target)) throw new IOException();
                // 只向本次新建的文档写入。若提供方返回非空文件，不截断也不删除。
                try (Cursor cursor = activity.getContentResolver().query(target,
                        new String[] { OpenableColumns.SIZE }, null, null, null)) {
                    if (cursor == null || !cursor.moveToFirst()) throw new IOException();
                    int index = cursor.getColumnIndex(OpenableColumns.SIZE);
                    if (index >= 0 && !cursor.isNull(index)) {
                        long size = cursor.getLong(index);
                        if (size > 0) throw new IOException();
                        emptyDocument = size == 0;
                    }
                }
                copy(verified, target);
                ui.post(() -> finish("已保存到你选择的位置，请打开刚保存的 APK 覆盖安装。"));
            } catch (IOException | RuntimeException failed) {
                if (emptyDocument) {
                    try {
                        DocumentsContract.deleteDocument(activity.getContentResolver(), target);
                    } catch (IOException | RuntimeException unavailable) {
                        // 部分提供方不支持删除，不能操作用户的其他文件。
                    }
                }
                ui.post(() -> finish(FAILURE));
            }
        });
    }

    private void copy(File verified, Uri target) throws IOException {
        if (destroyed) throw new IOException();
        try (FileInputStream input = new FileInputStream(verified);
             OutputStream output = activity.getContentResolver().openOutputStream(target, "w")) {
            if (output == null) throw new IOException();
            long remaining = input.getChannel().size();
            if (remaining <= 0) throw new IOException();
            byte[] buffer = new byte[64 * 1024];
            int count;
            while ((count = input.read(buffer)) != -1) {
                if (destroyed || count > remaining) throw new IOException();
                output.write(buffer, 0, count);
                remaining -= count;
            }
            if (remaining != 0) throw new IOException();
        }
    }

    private void release() {
        File verified = source;
        source = null;
        choosing = false;
        // 串行队列保证先结束复制并关闭输入流，再清理这次交接的临时文件。
        if (verified != null) io.execute(verified::delete);
    }

    private void finish(String message) {
        if (destroyed) return;
        release();
        if (!activity.isFinishing() && !activity.isDestroyed()) finished.accept(message);
    }

    void destroy() {
        if (destroyed) return;
        destroyed = true;
        release();
        io.shutdown();
    }
}
