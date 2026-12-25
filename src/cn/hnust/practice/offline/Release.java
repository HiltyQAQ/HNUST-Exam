package cn.hnust.practice.offline;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;
import android.util.JsonReader;
import android.util.JsonToken;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.StringReader;
import java.security.MessageDigest;
import java.util.HashSet;

/** 更新清单只描述候选版本，不能自行指定下载站点、包名或签名。 */
@SuppressWarnings("deprecation")
final class Release {
    final String json;
    final int code;
    final String name;
    final String notes;
    final String url;
    final int size;
    final String hash;

    Release(String base, String json) throws IOException {
        this.json = json;
        int versionCode = 0, bytes = 0;
        String versionName = "", message = null, digest = "", apk = "";
        HashSet<String> keys = new HashSet<>();
        try (JsonReader reader = new JsonReader(new StringReader(json))) {
            reader.beginObject();
            while (reader.hasNext()) {
                String key = reader.nextName();
                if (!keys.add(key)) throw new IOException();
                switch (key) {
                    case "versionCode": versionCode = positiveInteger(reader); break;
                    case "size": bytes = positiveInteger(reader); break;
                    case "versionName": versionName = string(reader); break;
                    case "notes": message = string(reader); break;
                    case "sha256": digest = string(reader); break;
                    case "apkUrl": apk = string(reader); break;
                    default: reader.skipValue();
                }
            }
            reader.endObject();
            if (reader.peek() != JsonToken.END_DOCUMENT) throw new IOException();
        }
        if (versionCode < 1 || bytes < 1 || bytes > 100 * 1024 * 1024
                || message == null || message.length() > 4096
                || !digest.matches("[a-f0-9]{64}") || !validAsset(base, versionName, apk)) {
            throw new IOException();
        }
        code = versionCode;
        name = versionName;
        notes = message.trim();
        size = bytes;
        hash = digest;
        url = apk;
    }

    private static int positiveInteger(JsonReader reader) throws IOException {
        if (reader.peek() != JsonToken.NUMBER) throw new IOException();
        String number = reader.nextString();
        if (!number.matches("[1-9][0-9]{0,9}")) throw new IOException();
        return Integer.parseInt(number);
    }

    private static String string(JsonReader reader) throws IOException {
        if (reader.peek() != JsonToken.STRING) throw new IOException();
        return reader.nextString();
    }

    static boolean validAsset(String base, String name, String url) {
        return name.matches("[0-9]{1,9}\\.[0-9]{1,9}\\.[0-9]{1,9}")
                && url.equals(base + "download/v" + name + "/HNUST-Exam-" + name + ".apk");
    }

    static long version(PackageInfo info) {
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }

    // 包括授权页面返回后的再次校验。只认可本应用当前使用的单一签名证书。
    void verify(Context context, File file) throws Exception {
        if (!file.isFile() || file.length() != size || !hash.equals(sha256(file))) {
            throw new SecurityException();
        }
        PackageManager pm = context.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28
                ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo current = pm.getPackageInfo(context.getPackageName(), flags);
        PackageInfo incoming = pm.getPackageArchiveInfo(file.getAbsolutePath(), flags);
        if (incoming == null || !current.packageName.equals(incoming.packageName)
                || !name.equals(incoming.versionName) || version(incoming) != code
                || version(current) >= code || !signer(current).equals(signer(incoming))) {
            throw new SecurityException();
        }
    }

    private static Signature signer(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= 28) {
            if (info.signingInfo == null || info.signingInfo.hasMultipleSigners()) {
                throw new SecurityException();
            }
            Signature[] history = info.signingInfo.getSigningCertificateHistory();
            if (history != null && history.length > 0) return history[history.length - 1];
        } else if (info.signatures != null && info.signatures.length == 1) {
            return info.signatures[0];
        }
        throw new SecurityException();
    }

    static String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (FileInputStream input = new FileInputStream(file)) {
            byte[] buffer = new byte[32768];
            int count;
            while ((count = input.read(buffer)) >= 0) digest.update(buffer, 0, count);
        }
        StringBuilder result = new StringBuilder(64);
        for (byte b : digest.digest()) {
            result.append(Character.forDigit((b & 255) >>> 4, 16));
            result.append(Character.forDigit(b & 15, 16));
        }
        return result.toString();
    }
}
