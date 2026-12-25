package cn.hnust.practice.offline;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.util.JsonReader;
import android.util.JsonToken;
import android.webkit.JsPromptResult;
import android.webkit.WebView;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.StringReader;
import java.lang.ref.WeakReference;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.net.ssl.HttpsURLConnection;

/** 本机页面只能提交固定业务请求，不能读取安装标识或选择请求地址。 */
final class CommunityBridge {
    private static final int REQUEST_LIMIT = 700000;
    private static final int RESPONSE_LIMIT = 800000;
    private static final String LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
    private static final Pattern SOURCE = Pattern.compile(
            "https://" + LABEL + "\\." + LABEL + "\\.workers\\.dev/v1");
    private static final Pattern ENVELOPE = Pattern.compile(
            "\\A\\{\"id\":([1-9][0-9]{0,15}),\"body\":(?=\\{)");
    private static final Pattern QUESTION = Pattern.compile("(?:C|PY)-[A-Z0-9_-]{1,32}");
    private static final ThreadPoolExecutor READS = queue("CommunityRead");
    private static final ThreadPoolExecutor WRITES = queue("CommunityWrite");

    // 读写分开，避免大图请求阻塞隐私开关。写入依次处理，防止点赞、撤回等操作乱序。
    private static ThreadPoolExecutor queue(String name) {
        ThreadPoolExecutor executor = new ThreadPoolExecutor(1, 1, 30, TimeUnit.SECONDS,
                new ArrayBlockingQueue<>(12), job -> new Thread(job, name));
        executor.allowCoreThreadTimeOut(true);
        return executor;
    }

    static void submit(MainActivity activity, WebView view, String payload, JsPromptResult result) {
        CommunityBridge request;
        try {
            request = new CommunityBridge(payload);
        } catch (IOException | RuntimeException invalid) {
            result.confirm("invalid");
            return;
        }
        result.confirm("ok");
        Context app = activity.getApplicationContext();
        WeakReference<MainActivity> host = new WeakReference<>(activity);
        WeakReference<WebView> page = new WeakReference<>(view);
        Handler ui = new Handler(Looper.getMainLooper());
        try {
            request.executor.execute(() -> {
                String script;
                try {
                    script = request.send(app);
                } catch (IOException | RuntimeException unavailable) {
                    script = request.callback(0, "");
                }
                deliver(ui, host, page, script);
            });
        } catch (RejectedExecutionException busy) {
            deliver(ui, host, page, request.callback(0, ""));
        }
    }

    private final long id;
    private final byte[] body;
    private final ThreadPoolExecutor executor;

    private CommunityBridge(String payload) throws IOException {
        if (payload == null || payload.length() > REQUEST_LIMIT + 48 || !payload.endsWith("}}")) {
            throw new IOException();
        }
        Matcher prefix = ENVELOPE.matcher(payload);
        if (!prefix.find()) throw new IOException();
        id = Long.parseLong(prefix.group(1));
        if (id > 9007199254740991L) throw new IOException();
        // 按 JSON.stringify({id,body}) 解开外层。保留原始 JSON，避免图片中的斜杠被重复转义。
        String raw = payload.substring(prefix.end(), payload.length() - 1);
        body = raw.getBytes(StandardCharsets.UTF_8);
        if (body.length > REQUEST_LIMIT) throw new IOException();
        String op = null;
        boolean items = false, other = false;
        try (JsonReader reader = new JsonReader(new StringReader(raw))) {
            reader.beginObject();
            while (reader.hasNext()) {
                String field = reader.nextName();
                if ("op".equals(field)) {
                    if (op != null || reader.peek() != JsonToken.STRING) throw new IOException();
                    op = reader.nextString();
                } else if ("items".equals(field)) {
                    if (items) throw new IOException();
                    validateRecords(reader);
                    items = true;
                } else {
                    other = true;
                    reader.skipValue();
                }
            }
            reader.endObject();
            if (op == null || reader.peek() != JsonToken.END_DOCUMENT) throw new IOException();
        }
        if ("record".equals(op) ? (!items || other) : items) throw new IOException();
        switch (op) {
            case "question": case "summary": case "photos":
                executor = READS;
                break;
            case "record": case "privacy": case "like": case "publish": case "remove":
                executor = WRITES;
                break;
            default: throw new IOException();
        }
    }

    // 统计接口只接受题号和对错。若页面误传答案、笔记或其他字段，整批留在本机。
    private static void validateRecords(JsonReader reader) throws IOException {
        reader.beginArray();
        int count = 0;
        while (reader.hasNext()) {
            if (++count > 100) throw new IOException();
            reader.beginObject();
            boolean hasId = false, hasResult = false;
            while (reader.hasNext()) {
                String key = reader.nextName();
                if ("qid".equals(key) && !hasId && reader.peek() == JsonToken.STRING) {
                    hasId = QUESTION.matcher(reader.nextString()).matches();
                    if (!hasId) throw new IOException();
                } else if ("ok".equals(key) && !hasResult && reader.peek() == JsonToken.BOOLEAN) {
                    reader.nextBoolean();
                    hasResult = true;
                } else {
                    throw new IOException();
                }
            }
            reader.endObject();
            if (!hasId || !hasResult) throw new IOException();
        }
        reader.endArray();
        if (count == 0) throw new IOException();
    }

    private static URL endpoint(Context context) throws IOException {
        try (InputStream input = context.getAssets().open("community-source.txt")) {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            UpdateRequest.copy(input, buffer, 160, null);
            String source = new String(buffer.toByteArray(), StandardCharsets.US_ASCII)
                    .replaceFirst("\\r?\\n\\z", "");
            if (!SOURCE.matcher(source).matches()) throw new IOException();
            return new URL(source);
        }
    }

    // 标识仅随机生成一次，首次并发读写也使用同一个值，持久化完成后才发起请求。
    private static synchronized String installation(Context context) throws IOException {
        SharedPreferences preferences = context.getSharedPreferences("community_installation", Context.MODE_PRIVATE);
        String saved = preferences.getString("token", "");
        if (saved.matches("[a-f0-9]{64}")) return saved;
        byte[] random = new byte[32];
        new SecureRandom().nextBytes(random);
        StringBuilder hex = new StringBuilder(64);
        for (byte b : random) {
            hex.append(Character.forDigit((b & 255) >>> 4, 16));
            hex.append(Character.forDigit(b & 15, 16));
        }
        String token = hex.toString();
        if (!preferences.edit().putString("token", token).commit()) throw new IOException();
        return token;
    }

    private String send(Context context) throws IOException {
        HttpsURLConnection connection = (HttpsURLConnection) endpoint(context).openConnection();
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(6000);
            connection.setReadTimeout(12000);
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            connection.setFixedLengthStreamingMode(body.length);
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("User-Agent", "HNUST-Exam-Android");
            connection.setRequestProperty("Authorization", "Bearer " + installation(context));
            try (OutputStream output = connection.getOutputStream()) {
                output.write(body);
            }
            int status = connection.getResponseCode();
            if (status < 200 || (status >= 300 && status < 400) || status > 599
                    || connection.getContentLengthLong() > RESPONSE_LIMIT) throw new IOException();
            String type = connection.getContentType();
            if (type == null || !"application/json".equalsIgnoreCase(type.split(";", 2)[0].trim())) {
                throw new IOException();
            }
            try (InputStream input = status >= 400 ? connection.getErrorStream() : connection.getInputStream()) {
                if (input == null) throw new IOException();
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                UpdateRequest.copy(input, output, RESPONSE_LIMIT, null);
                return callback(status, Base64.getEncoder().encodeToString(output.toByteArray()));
            }
        } finally {
            connection.disconnect();
        }
    }

    private String callback(int status, String base64) {
        // 字符串只包含本地生成的标准 Base64，响应正文绝不直接拼进脚本。
        return "typeof window.onCommunityResult==='function'&&window.onCommunityResult("
                + id + "," + status + ",'" + base64 + "')";
    }

    private static void deliver(Handler ui, WeakReference<MainActivity> host,
                                WeakReference<WebView> page, String script) {
        ui.post(() -> {
            MainActivity activity = host.get();
            WebView view = page.get();
            if (activity != null && activity.isCommunityPage(view)) view.evaluateJavascript(script, null);
        });
    }
}
