package cn.hnust.practice.offline;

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

    static final String BASE = "https://github.com/HiltyQAQ/HNUST-Exam/releases/";
    static final String MANIFEST = BASE + "latest/download/update.json";

    String latest() throws Exception {
        ByteArrayOutputStream data = new ByteArrayOutputStream();
        fetch(MANIFEST, data, 32768, null);
        return new String(data.toByteArray(), StandardCharsets.UTF_8);
    }

    void download(Release release, File pending, IntConsumer progress) throws Exception {
        try (FileOutputStream stream = new FileOutputStream(pending)) {
            fetch(release.url, stream, release.size, progress);
        }
        if (cancelled || pending.length() != release.size) throw new IOException();
    }

    void cancel() {
        cancelled = true;
        HttpsURLConnection connection = active;
        if (connection != null) new Thread(connection::disconnect, "UpdateCancel").start();
    }

    // GitHub 的 latest 地址会跳转到带版本号的地址，再跳转到限时签名的资源域。
    static boolean trusted(URI uri) {
        if (!"https".equals(uri.getScheme()) || uri.getRawFragment() != null) return false;
        String authority = uri.getRawAuthority();
        if ("github.com".equals(authority)) {
            String url = uri.toString();
            if (MANIFEST.equals(url)) return true;
            if (!url.startsWith(BASE + "download/v") || uri.getRawQuery() != null) return false;
            String[] parts = url.substring((BASE + "download/v").length()).split("/", -1);
            return parts.length == 2 && parts[0].matches("[0-9]{1,9}\\.[0-9]{1,9}\\.[0-9]{1,9}")
                    && (parts[1].equals("update.json") || Release.validAsset(parts[0], url));
        }
        return "release-assets.githubusercontent.com".equals(authority)
                || "objects.githubusercontent.com".equals(authority)
                || "github-releases.githubusercontent.com".equals(authority);
    }

    private void fetch(String address, OutputStream stream, int limit,
                       IntConsumer progress) throws Exception {
        URI uri = new URI(address);
        for (int hop = 0; hop < 6 && !cancelled; hop++) {
            if (!trusted(uri)) throw new SecurityException();
            HttpsURLConnection connection = (HttpsURLConnection) uri.toURL().openConnection();
            active = connection;
            try {
                if (cancelled) throw new IOException();
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(8000);
                connection.setReadTimeout(MANIFEST.equals(address) ? 8000 : 15000);
                connection.setUseCaches(false);
                connection.setRequestProperty("Cache-Control", "no-cache");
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
