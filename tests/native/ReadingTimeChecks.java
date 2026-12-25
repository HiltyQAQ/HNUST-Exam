package cn.hnust.practice.offline;
public final class ReadingTimeChecks {
    static int count;
    static DailyNotice.ReadingTime timer = new DailyNotice.ReadingTime(0);
    static void expect(long now, long value) {
        long actual = timer.remaining(now);
        if(actual != value) throw new AssertionError(actual+" != "+value+" at "+now);
        count++;
    }
    public static void main(String[] args) {
        expect(5010, 5000);
        timer.start(5100);
        expect(5101,4999);
        timer.start(5200);
        expect(5900,4200);
        timer.pause(6100);
        expect(50000,4000);
        timer.pause(51000);
        expect(52000,4000);
        timer.start(52100);
        expect(56099,1);
        expect(56100,0);
        expect(59000,0);
        timer.pause(60000);
        expect(61000,0);
        timer = new DailyNotice.ReadingTime(0);
        expect(65000,5000);
        timer.start(66000);
        timer.pause(66001);
        expect(75000,4999);
        timer.start(88000);
        expect(92998,1);
        expect(92999,0);
        timer = new DailyNotice.ReadingTime(0);
        timer.start(99999);
        expect(104998,1);
        expect(104999,0);
        timer = new DailyNotice.ReadingTime(2300);
        expect(400000,2700);
        timer.start(400000);
        expect(402699,1);
        expect(402700,0);
        System.out.println("PASS: "+count+" countdown checks");
    }
}
