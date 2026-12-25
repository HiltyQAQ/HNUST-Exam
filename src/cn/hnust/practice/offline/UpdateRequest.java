package cn.hnust.practice.offline;

import android.content.Context;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.function.IntConsumer;

import javax.net.ssl.HttpsURLConnection;

/** 每次检查、下载各使用一个请求对象，取消后不再发起新连接。 */
final class UpdateRequest {
    private volatile boolean cancelled;
    private volatile HttpsURLConnection active;

    static String source(Context context) {
        try (InputStream input = context.getAssets().open("update-source.txt")) {
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            copy(input, output, 160, null);
            return baseUrl(new String(output.toByteArray(), StandardCharsets.US_ASCII));
        } catch (IOException missing) {
            return null;
        }
    }

    static String baseUrl(String source) {
        String repo = source.replaceFirst("\\r?\\n\\z", "");
        if (!repo.matches("[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?/[a-zA-Z0-9_.-]{1,100}")
                || repo.endsWith("/.") || repo.endsWith("/..")) return null;
        return "https://github.com/" + repo + "/releases/";
    }

    Release latest(String base) throws Exception {
        ByteArrayOutputStream data = new ByteArrayOutputStream();
        fetch(base, base + "latest/download/update.json", data, 32768, null);
        return new Release(base, new String(data.toByteArray(), StandardCharsets.UTF_8));
    }

    static File partial(Context context) {
        return new File(context.getCacheDir(), "HNUST-Exam.download.apk");
    }

    void download(Context context, String base, Release release, IntConsumer progress) throws Exception {
        File pending = partial(context);
        try {
            try (FileOutputStream stream = new FileOutputStream(pending)) {
                fetch(base, release.url, stream, release.size, progress);
            }
            if (cancelled) return;
            release.verify(context, pending);
            // 同目录原子替换，未完成或校验失败的文件从不对外可读。
            if (!cancelled && !pending.renameTo(UpdateProvider.apk(context))) throw new IOException();
        } finally {
            pending.delete();
        }
    }

    void cancel() {
        cancelled = true;
        HttpsURLConnection connection = active;
        if (connection != null) new Thread(connection::disconnect, "UpdateCancel").start();
    }

    // GitHub 的 latest 地址会跳转到带版本号的地址，再跳转到限时签名的资源域。
    static boolean trusted(String base, URI uri) {
        if (!"https".equals(uri.getScheme()) || uri.getRawFragment() != null) return false;
        String authority = uri.getRawAuthority();
        if ("github.com".equals(authority)) {
            String url = uri.toString();
            return url.equals(base + "latest/download/update.json")
                    || (url.startsWith(base + "download/") && !url.contains("..")
                    && uri.getRawPath().matches("[a-zA-Z0-9._/-]+") && uri.getRawQuery() == null);
        }
        return "release-assets.githubusercontent.com".equals(authority)
                || "objects.githubusercontent.com".equals(authority)
                || "github-releases.githubusercontent.com".equals(authority);
    }

    private void fetch(String base, String address, OutputStream stream, int limit,
                       IntConsumer progress) throws Exception {
        URI uri = new URI(address);
        for (int hop = 0; hop < 6 && !cancelled; hop++) {
            if (!trusted(base, uri)) throw new SecurityException();
            HttpsURLConnection connection = (HttpsURLConnection) uri.toURL().openConnection();
            active = connection;
            try {
                if (cancelled) throw new IOException();
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(8000);
                connection.setReadTimeout(15000);
                connection.setUseCaches(false);
                connection.setRequestProperty("User-Agent", "HNUST-Exam-Android");
                connection.setRequestProperty("Accept-Encoding", "identity");
                int status = connection.getResponseCode();
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                    String next = connection.getHeaderField("Location");
                    if (next == null) throw new IOException();
                    uri = uri.resolve(new URI(next));
                    continue;
                }
                if (status != 200 || connection.getContentLengthLong() > limit) throw new IOException();
                try (InputStream input = connection.getInputStream()) {
                    copy(input, stream, limit, bytes -> {
                        if (cancelled) throw new java.util.concurrent.CancellationException();
                        if (progress != null) progress.accept(bytes);
                    });
                }
                return;
            } finally {
                active = null;
                connection.disconnect();
            }
        }
        throw new IOException();
    }

    static void copy(InputStream input, OutputStream output, int limit, IntConsumer progress)
            throws IOException {
        byte[] buffer = new byte[Math.min(limit, 32768)];
        int count, total = 0;
        while ((count = input.read(buffer)) >= 0) {
            total += count;
            if (total > limit) throw new IOException();
            output.write(buffer, 0, count);
            if (progress != null) progress.accept(total);
        }
    }
}
