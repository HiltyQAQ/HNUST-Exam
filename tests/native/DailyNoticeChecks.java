package cn.hnust.practice.offline;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;

public final class DailyNoticeChecks {
    private static int count;

    private static void expect(boolean ok) {
        if (!ok) throw new AssertionError("Daily notice case " + (count + 1));
        count++;
    }

    public static void main(String[] args) {
        ZoneId shanghai = ZoneId.of("Asia/Shanghai");
        Clock evening = Clock.fixed(Instant.parse("2028-02-28T15:59:59Z"), shanghai);
        Clock midnight = Clock.fixed(Instant.parse("2028-02-28T16:00:00Z"), shanghai);
        expect(DailyNotice.shouldShow("", evening, false));
        String confirmed = DailyNotice.today(evening);
        expect("2028-02-28".equals(confirmed));
        expect(!DailyNotice.shouldShow(confirmed, evening, false));
        expect(!DailyNotice.shouldShow(confirmed, midnight, true));
        expect(DailyNotice.shouldShow(confirmed, midnight, false));
        expect("2028-02-29".equals(DailyNotice.today(midnight)));
        expect(!DailyNotice.shouldShow(DailyNotice.today(midnight), midnight, false));
        expect(!DailyNotice.shouldShow(confirmed, midnight.withZone(ZoneId.of("UTC")), false));
        Clock newYear = Clock.fixed(Instant.parse("2028-12-31T16:00:00Z"), shanghai);
        expect(DailyNotice.shouldShow("2028-12-31", newYear, false));
        expect(!DailyNotice.shouldShow("2029-01-01", newYear, false));
        System.out.println("PASS: " + count + " daily notice checks");
    }
}
