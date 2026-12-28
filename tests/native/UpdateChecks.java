package cn.hnust.practice.offline;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;

/** 仅检查更新模块中的纯 Java 逻辑，无需联网、签名文件或 Android 设备。 */
public final class UpdateChecks {
    private static final String BASE = "https://github.com/HiltyQAQ/HNUST-Exam/releases/";
    private static final String APK = BASE + "download/v1.2.1/HNUST-Exam-1.2.1.apk";
    private static int checks;

    private static void check(boolean passed, String test) {
        if (!passed) throw new AssertionError(test);
        checks++;
    }

    public static void main(String[] args) throws Exception {
        check(BASE.equals(UpdateRequest.BASE), "fixed repository");
        check(UpdateRequest.MANIFEST.equals(BASE + "latest/download/update.json"), "latest manifest");
        UpdateSession session = new UpdateSession();
        session.open(false);
        check(session.consumeOpen(), "cold start");
        check(!session.consumeOpen(), "duplicate resume");
        check(session.begin(false), "auto query");
        check(!session.begin(true), "manual tap joins query");
        check(!session.begin(true), "second tap joins query");
        check(session.finish(8, 8) == UpdateSession.Result.CURRENT, "joined manual result");
        session.open(true);
        check(!session.consumeOpen(), "return from system picker");
        session.open(false);
        check(session.consumeOpen(), "immediate reopen without cooldown");
        check(session.begin(false) && session.finish(8, 8) == UpdateSession.Result.SILENT, "same auto");
        check(session.begin(false) && session.finish(8, 0) == UpdateSession.Result.SILENT, "offline auto");
        check(session.begin(true) && session.finish(8, 0) == UpdateSession.Result.FAILED, "offline manual");
        check(session.begin(false) && session.finish(8, 9) == UpdateSession.Result.AVAILABLE, "upgrade auto");
        check(session.begin(true) && session.finish(8, 9) == UpdateSession.Result.AVAILABLE, "upgrade manual");
        check(session.begin(false) && session.finish(8, 7) == UpdateSession.Result.SILENT, "no downgrade");
        check(session.begin(true) && session.finish(8, 7) == UpdateSession.Result.CURRENT, "newer installed");

        check(Release.validAsset("1.2.1", APK), "asset");
        for (String version : new String[] {"1.2", "v1.2.1", "1a2b1", "1.2.1/", "1.2.1\n"}) {
            check(!Release.validAsset(version, APK.replace("1.2.1", version)), "version: " + version);
        }
        for (String url : new String[] {
                APK + "?", APK + "#1", APK.replace("HiltyQAQ", "someone"), APK.replace("1.2.1", "1.2.0"),
                "", "https://example.org/file.apk"}) {
            check(!Release.validAsset("1.2.1", url), "asset: " + url);
        }
        for (String url : new String[] {
                BASE + "latest/download/update.json", BASE + "download/v1.2.1/update.json", APK,
                "https://release-assets.githubusercontent.com/asset/123?a=1&b=%25",
                "https://objects.githubusercontent.com/asset/123"}) {
            check(UpdateRequest.trusted(URI.create(url)), "allow: " + url);
        }
        for (String url : new String[] {
                APK.replace("https", "http"), APK.replace("github.com", "github.com.example.org"),
                APK.replace("HiltyQAQ", "someone"), APK.replace("github.com", "a@github.com"),
                APK.replace("com/", "com:8080/"), "https://release-assets.githubusercontent.com.example.org/file",
                "https://release-assets.githubusercontent.com@example.org/file",
                "https://github.com/other/repo/releases/download/v1.2.1/app.apk", "https://github.com/",
                "file:///sample.txt", "http://objects.githubusercontent.com/file",
                APK + "?foo", APK + "#fragment", BASE + "download/v1.0.0/other.apk",
                BASE + "download/../outside.apk"}) {
            check(!UpdateRequest.trusted(URI.create(url)), "reject: " + url);
        }

        byte[] data = new byte[32769];
        data[data.length - 1] = 1;
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        try {
            UpdateRequest.copy(new ByteArrayInputStream(data), output, 32768, null);
            throw new AssertionError("oversized response accepted");
        } catch (IOException expected) {
            check(output.size() <= 32768, "response limit");
        }
        output.reset();
        int[] progress = {0};
        UpdateRequest.copy(new ByteArrayInputStream(data), output, data.length, n -> progress[0] = n);
        check(Arrays.equals(data, output.toByteArray()) && progress[0] == data.length, "progress");

        // 标准测试向量 abc，文件中没有换行符。
        Path sample = Files.createTempFile(Path.of(args[0]), "sample-", ".txt");
        try {
            Files.writeString(sample, "abc");
            check(Release.sha256(sample.toFile()).equals(
                    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"), "SHA-256");
        } finally {
            Files.deleteIfExists(sample);
        }
        System.out.println("PASS: " + checks + " offline update checks");
    }
}
