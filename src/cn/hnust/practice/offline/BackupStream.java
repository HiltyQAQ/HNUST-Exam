package cn.hnust.practice.offline;

import java.io.Closeable;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.CharBuffer;
import java.nio.charset.CharsetEncoder;
import java.nio.charset.StandardCharsets;

/** 每次只保留一段，按编码后的实际字节数限制整个备份文件。 */
final class BackupStream implements Closeable {
    static final int MAX_CHARS = 48000;
    static final long MAX_BYTES = 96L * 1024 * 1024;
    private final OutputStream output;
    private final CharsetEncoder encoder = StandardCharsets.UTF_8.newEncoder();
    private long bytes;

    BackupStream(OutputStream output) throws IOException {
        if (output == null) throw new IOException();
        this.output = output;
    }

    void append(String chunk) throws IOException {
        if (chunk.isEmpty() || chunk.length() > MAX_CHARS) throw new IOException();
        // 编码器拒绝被截断的 UTF-16 代理对，以免静默替换为问号后损坏备份内容。
        ByteBuffer encoded = encoder.encode(CharBuffer.wrap(chunk));
        int count = encoded.remaining();
        if (bytes + count > MAX_BYTES) throw new IOException();
        output.write(encoded.array(), encoded.arrayOffset() + encoded.position(), count);
        bytes += count;
    }

    @Override public void close() throws IOException {
        output.close();
    }
}
