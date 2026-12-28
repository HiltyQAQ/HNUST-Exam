package cn.hnust.practice.offline;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.webkit.WebView;

import java.io.IOException;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** 网页仅提供内容。保存位置由用户在系统文件选择器中指定，应用不保留长期文件授权。 */
final class BackupExport {
    static final int CREATE_BACKUP = 704;
    private enum Stage { IDLE, CHOOSING, BUSY, READY, CLOSING }

    private final MainActivity activity;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private Stage stage = Stage.IDLE;
    private WebView owner;
    private int generation;
    // 仅由单线程 io 读写，所有状态切换和网页通知均在主线程进行。
    private BackupStream stream;

    BackupExport(MainActivity activity) {
        this.activity = activity;
    }

    boolean active() { return stage != Stage.IDLE; }
    boolean choosing() { return stage == Stage.CHOOSING; }

    boolean accept(WebView view, String command) {
        if ("begin".equals(command)) {
            if (active()) return false;
            owner = view;
            stage = Stage.CHOOSING;
            int session = ++generation;
            ui.post(() -> {
                if (session != generation || !choosing()) return;
                String date = LocalDate.now().format(DateTimeFormatter.BASIC_ISO_DATE);
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/octet-stream")
                        .putExtra(Intent.EXTRA_LOCAL_ONLY, true)
                        .putExtra(Intent.EXTRA_TITLE, "HNUST-" + date + ".hnust");
                if (!activity.isCurrentPage(owner) || !activity.openPicker(intent, CREATE_BACKUP)) {
                    notifyPage(session, "error");
                }
            });
            return true;
        }
        if (command == null || owner != view || !active() || stage == Stage.CLOSING) return false;
        if ("abort".equals(command)) {
            // 等正在执行的写入退出后关闭文件，忽略较早任务的回调。
            ++generation;
            close("cancel");
            return true;
        }
        if (stage != Stage.READY) return false;
        if ("end".equals(command)) {
            close("done");
            return true;
        }
        if (!command.startsWith("write:") || command.length() <= 6
                || command.length() > BackupStream.MAX_CHARS + 6) return false;
        run(() -> stream.append(command.substring(6)), "next");
        return true;
    }

    void selected(int resultCode, Intent data) {
        if (!choosing()) return;
        if (resultCode != Activity.RESULT_OK) {
            notifyPage(generation, "cancel");
            return;
        }
        Uri uri = data == null ? null : data.getData();
        run(() -> {
            if (!document(activity, uri)) throw new IOException();
            stream = new BackupStream(activity.getContentResolver().openOutputStream(uri, "wt"));
        }, "ready");
    }

    // 备份导出、导入和固定课件导出共用相同的系统文档校验。
    static boolean document(Context context, Uri uri) {
        return uri != null && "content".equals(uri.getScheme()) && uri.getAuthority() != null
                && !uri.getAuthority().equals(context.getPackageName())
                && !uri.getAuthority().startsWith(context.getPackageName() + ".")
                && DocumentsContract.isDocumentUri(context, uri);
    }

    static boolean readable(Context context, Uri uri) {
        if (!document(context, uri)) return false;
        try (Cursor cursor = context.getContentResolver().query(uri,
                new String[] { OpenableColumns.SIZE }, null, null, null)) {
            // 部分文件提供方没有长度信息，网页在读取前还会核对 File.size 和文件格式。
            if (cursor == null || !cursor.moveToFirst()) return false;
            int index = cursor.getColumnIndex(OpenableColumns.SIZE);
            return index < 0 || cursor.isNull(index) || cursor.getLong(index) <= BackupStream.MAX_BYTES;
        }
    }

    private interface Job { void execute() throws IOException; }

    private void run(Job job, String success) {
        int session = generation;
        if (stage != Stage.CLOSING) stage = Stage.BUSY;
        io.execute(() -> {
            try {
                job.execute();
                ui.post(() -> notifyPage(session, success));
            } catch (IOException | RuntimeException failed) {
                discardStream();
                ui.post(() -> notifyPage(session, "error"));
            }
        });
    }

    private void close(String outcome) {
        stage = Stage.CLOSING;
        run(this::closeStream, outcome);
    }

    private void closeStream() throws IOException {
        BackupStream target = stream;
        stream = null;
        if (target != null) target.close();
    }

    private void discardStream() {
        try {
            closeStream();
        } catch (IOException | RuntimeException unavailable) {
            // 原导出任务已经失败或页面已经销毁，此处只释放系统授权的输出流。
        }
    }

    private void notifyPage(int session, String event) {
        if (session != generation) return;
        WebView view = owner;
        if (!activity.isCurrentPage(view)) {
            generation++;
            io.execute(this::discardStream);
            stage = Stage.IDLE;
            owner = null;
            return;
        }
        if ("ready".equals(event) || "next".equals(event)) {
            stage = Stage.READY;
        } else {
            stage = Stage.IDLE;
            owner = null;
        }
        // event 只能是本类中的固定字符串，不向网页回传文件路径、URI 或系统报错。
        view.evaluateJavascript("typeof window.onBackupResult==='function'&&window.onBackupResult('"
                + event + "')", null);
    }

    void destroy() {
        generation++;
        stage = Stage.IDLE;
        owner = null;
        io.execute(this::discardStream);
        io.shutdown();
    }
}
