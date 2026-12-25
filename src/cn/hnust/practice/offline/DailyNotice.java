package cn.hnust.practice.offline;

import java.time.Clock;
import java.time.LocalDate;

/** 自然日按设备当前时区划分。阅读时长单独使用系统单调时钟，修改日期不改变倒计时。 */
final class DailyNotice {
    static String today(Clock clock) {
        return LocalDate.now(clock).toString();
    }

    static boolean shouldShow(String confirmed, Clock clock, boolean returningFromPicker) {
        return !returningFromPicker && !today(clock).equals(confirmed);
    }

    static final class ReadingTime {
        static final long REQUIRED = 5000;
        private long elapsed;
        private long since = -1;

        ReadingTime(long restored) {
            elapsed = Math.max(0, Math.min(REQUIRED, restored));
        }

        void start(long now) {
            if (since < 0) since = now;
        }

        long remaining(long now) {
            return Math.max(0, REQUIRED - elapsed - (since < 0 ? 0 : now - since));
        }

        void pause(long now) {
            elapsed = REQUIRED - remaining(now);
            since = -1;
        }
    }
}
