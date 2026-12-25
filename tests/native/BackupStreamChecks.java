package cn.hnust.practice.offline;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

public final class BackupStreamChecks {
    private static int count;

    private static void check(boolean ok) {
        if (!ok) throw new AssertionError("Backup stream case " + (count + 1));
        count++;
    }

    private static void reject(BackupStream output, String chunk) throws IOException {
        try {
            output.append(chunk);
            throw new AssertionError("Invalid chunk accepted");
        } catch (IOException expected) {
            count++;
        }
    }

    public static void main(String[] args) throws IOException {
        ByteArrayOutputStream sample = new ByteArrayOutputStream();
        try (BackupStream stream = new BackupStream(sample)) {
            stream.append("中文 📚");
            stream.append("\nHNUST");
            reject(stream, "");
            reject(stream, "\ud800");
            reject(stream, "\udc00");
            reject(stream, "a".repeat(48001));
            check(sample.toString(StandardCharsets.UTF_8).equals("中文 📚\nHNUST"));
        }

        // 用计数器代替真实文件，验证达到容量边界时不会越界或写入半段内容。
        long[] written = { 0 };
        OutputStream sink = new OutputStream() {
            @Override public void write(int b) { written[0]++; }
            @Override public void write(byte[] b, int offset, int length) { written[0] += length; }
        };
        try (BackupStream stream = new BackupStream(sink)) {
            String chunk = "x".repeat(48000);
            while (written[0] + chunk.length() < BackupStream.MAX_BYTES - 3) stream.append(chunk);
            int gap = (int) (BackupStream.MAX_BYTES - written[0]);
            stream.append(chunk.substring(0, gap - 3));
            reject(stream, "📚");
            check(written[0] == BackupStream.MAX_BYTES - 3);
            stream.append("题");
            check(written[0] == 96L * 1024 * 1024);
            reject(stream, "!");
        }
        System.out.println("PASS: " + count + " backup stream checks");
    }
}
