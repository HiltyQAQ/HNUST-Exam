package cn.hnust.practice.offline;

/** 仅在主线程调用。每次回到前台检查一次，手动操作可以复用正在进行的查询。 */
final class UpdateSession {
    enum Result { SILENT, CURRENT, AVAILABLE, FAILED }
    private boolean pendingOpen;
    private boolean checking;
    private boolean manual;

    void open(boolean fromPicker) {
        if (!fromPicker) pendingOpen = true;
    }

    boolean consumeOpen() {
        boolean opened = pendingOpen;
        pendingOpen = false;
        return opened;
    }

    boolean begin(boolean userRequested) {
        manual |= userRequested;
        if (checking) return false;
        checking = true;
        return true;
    }

    // 远端版本号为 0 表示请求失败。手动检测必须给出反馈，自动检测仅在有新版时提示。
    Result finish(long current, int remote) {
        boolean notify = manual;
        checking = false;
        manual = false;
        if (remote > current) return Result.AVAILABLE;
        if (!notify) return Result.SILENT;
        return remote > 0 ? Result.CURRENT : Result.FAILED;
    }
}
