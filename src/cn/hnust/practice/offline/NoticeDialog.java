package cn.hnust.practice.offline;

import android.app.Activity;
import android.app.Dialog;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import static android.view.ViewGroup.LayoutParams.MATCH_PARENT;
import static android.view.ViewGroup.LayoutParams.WRAP_CONTENT;

/** 单独的原生窗口不修改刷题页的焦点、路由、滚动位置或草稿。 */
final class NoticeDialog extends Dialog {
    private static final String REPO = "https://github.com/HiltyQAQ/HNUST-Exam";
    private final Activity activity;
    private final Runnable enter;
    private final DailyNotice.ReadingTime reading;
    private final Runnable tick = this::updateClock;
    private boolean foreground, focused, dark;
    private int heading, body, blue;
    private ScrollView scroll;
    private Button action;

    NoticeDialog(Activity activity, Runnable enter, long restoredReading) {
        super(activity, android.R.style.Theme_Material_Light_NoActionBar);
        this.activity = activity;
        this.enter = enter;
        this.reading = new DailyNotice.ReadingTime(restoredReading);
        setCancelable(false);
        setCanceledOnTouchOutside(false);
        setTitle("HNUST 刷题使用声明");
        refreshLayout();
    }

    long readingMillis() {
        return DailyNotice.ReadingTime.REQUIRED - reading.remaining(SystemClock.uptimeMillis());
    }

    void resumeReading() {
        foreground = true;
        if (!isShowing()) show();
        updateClock();
    }

    void pauseReading() {
        foreground = false;
        updateClock();
    }

    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        focused = hasFocus;
        updateClock();
    }

    @Override public void dismiss() {
        pauseReading();
        super.dismiss();
    }

    private void updateClock() {
        action.removeCallbacks(tick);
        long now = SystemClock.uptimeMillis();
        if (!foreground || !focused || !isShowing()) {
            reading.pause(now);
            return;
        }
        if (!action.isLaidOut() || !action.isShown()) {
            reading.pause(now);
            action.postOnAnimation(tick);
            return;
        }
        reading.start(now);
        long remaining = reading.remaining(now);
        displayTime(remaining);
        if (remaining > 0) action.postDelayed(tick, (remaining - 1) % 1000 + 1);
    }

    private void displayTime(long remaining) {
        boolean ready = remaining == 0;
        action.setEnabled(ready);
        action.setText(ready ? "我已了解，进入刷题" : "请阅读声明  ·  " + ((remaining + 999) / 1000) + " 秒");
        action.setTextColor(ready ? 0xffffffff : blue);
        int color = ready ? 0xff2556df : dark ? 0xff223b64 : 0xffe8efff;
        action.setBackground(new RippleDrawable(ColorStateList.valueOf(0x33ffffff), rounded(color, 14), null));
    }

    @SuppressWarnings("deprecation")
    void refreshLayout() {
        final int offset = scroll == null ? 0 : scroll.getScrollY();
        if (action != null) action.removeCallbacks(tick);
        reading.pause(SystemClock.uptimeMillis());
        Configuration config = activity.getResources().getConfiguration();
        dark = (config.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        heading = dark ? 0xffecf2ff : 0xff14213c;
        body = dark ? 0xffc2cee2 : 0xff42516a;
        blue = dark ? 0xffa6c5ff : 0xff2556df;
        int surface = dark ? 0xff101924 : 0xffffffff;
        Window window = getWindow();
        window.setLayout(MATCH_PARENT, MATCH_PARENT);
        window.setStatusBarColor(surface);
        window.setNavigationBarColor(surface);
        window.getDecorView().setSystemUiVisibility(dark ? 0 :
                View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);

        FrameLayout canvas = new FrameLayout(activity);
        canvas.setBackgroundColor(surface);
        LinearLayout column = vertical();
        int width = config.screenWidthDp > 600 ? dp(600) : MATCH_PARENT;
        canvas.addView(column, new FrameLayout.LayoutParams(width, MATCH_PARENT, Gravity.CENTER_HORIZONTAL));
        scroll = new ScrollView(activity);
        scroll.setOverScrollMode(View.OVER_SCROLL_IF_CONTENT_SCROLLS);
        column.addView(scroll, new LinearLayout.LayoutParams(MATCH_PARENT, 0, 1));
        LinearLayout content = vertical();
        scroll.addView(content, MATCH_PARENT, WRAP_CONTENT);

        // 保留完整横幅。横屏限制图片高度，声明正文与横幅一起滚动。
        ImageView banner = new ImageView(activity);
        int image = activity.getResources().getIdentifier("notice_header", "drawable", activity.getPackageName());
        banner.setImageResource(image);
        banner.setContentDescription("为人民服务");
        banner.setAdjustViewBounds(true);
        banner.setScaleType(ImageView.ScaleType.FIT_CENTER);
        banner.setMaxHeight(dp(Math.max(60, config.screenHeightDp * 2 / 5)));
        banner.setBackgroundColor(0xffdb2417);
        content.addView(banner, MATCH_PARENT, WRAP_CONTENT);

        LinearLayout text = vertical();
        text.setPadding(dp(22), dp(20), dp(22), dp(22));
        content.addView(text, MATCH_PARENT, WRAP_CONTENT);
        text.addView(label("使用声明", 25, heading, true));
        paragraph(text, "HNUST 刷题由个人维护，免费开源，不代表湖南科技大学或原仿真平台。");
        paragraph(text, "你可以离线练习 C 语言、Python 和工程图学，模拟考试、重做错题、记录图文笔记，也可以在手机上运行代码。");

        LinearLayout privacy = vertical();
        privacy.setPadding(dp(16), dp(14), dp(16), dp(16));
        privacy.setBackground(rounded(dark ? 0xff1a2b43 : 0xfff0f5ff, 16));
        LinearLayout.LayoutParams inset = new LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT);
        inset.topMargin = dp(18);
        text.addView(privacy, inset);
        privacy.addView(label("版本更新与数据保存", 17, blue, true));
        paragraph(privacy, "每次打开应用时会向 GitHub 检测更新。仅在你点击下载后获取安装包，不会自动安装。离线时也能正常练习。答题记录、笔记和图片保存在本机，不会上传。");
        paragraph(privacy, "卸载应用或清除应用数据会删除本机记录。更新时请保留原应用，直接覆盖安装。");

        section(text, "题库与许可");
        paragraph(text, "C 语言和 Python 题库整理自 HNUST 仿真平台 1.2.5 的公开学习资料。工程图学讲义、练习和模拟卷为自编学习材料。答案、解析和判题结果仅供复习参考。");
        paragraph(text, "MIT 许可仅适用于本项目的原创代码。题目、配图、模板和原解析的权利归各自权利人所有。JSCPP、MicroPython 等第三方组件沿用各自许可。");
        section(text, "项目与反馈");
        paragraph(text, "长按复制网址，可在浏览器中查看 GitHub 源码或通过 Issues 反馈问题。");
        address(text, REPO);
        address(text, REPO + "/issues");
        section(text, "特别感谢");
        paragraph(text, "Codex、Deepseek harness、Antigravity");

        View divider = new View(activity);
        divider.setBackgroundColor(dark ? 0xff2b3a51 : 0xffe6eaf2);
        column.addView(divider, MATCH_PARENT, dp(1));
        action = new Button(activity);
        action.setAllCaps(false);
        action.setTextSize(16);
        action.setTypeface(Typeface.DEFAULT_BOLD);
        action.setPadding(dp(12), dp(10), dp(12), dp(10));
        action.setMinHeight(dp(50));
        action.setStateListAnimator(null);
        action.setOnClickListener(v -> {
            if (foreground && focused && reading.remaining(SystemClock.uptimeMillis()) == 0) enter.run();
        });
        LinearLayout.LayoutParams footer = new LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT);
        int gap = dp(config.screenHeightDp < 400 ? 8 : 14);
        footer.setMargins(dp(20), gap, dp(20), gap);
        column.addView(action, footer);
        displayTime(reading.remaining(SystemClock.uptimeMillis()));
        setContentView(canvas);
        if (offset > 0) scroll.post(() -> scroll.scrollTo(0, offset));
        if (foreground) updateClock();
    }

    private LinearLayout vertical() {
        LinearLayout layout = new LinearLayout(activity);
        layout.setOrientation(LinearLayout.VERTICAL);
        return layout;
    }

    private TextView label(String text, int size, int color, boolean bold) {
        TextView view = new TextView(activity);
        view.setText(text);
        view.setTextSize(size);
        view.setTextColor(color);
        view.setLineSpacing(dp(2), 1.12f);
        if (bold) view.setTypeface(Typeface.DEFAULT_BOLD);
        return view;
    }

    private void section(LinearLayout parent, String title) {
        TextView view = label(title, 18, heading, true);
        view.setPadding(0, dp(20), 0, 0);
        parent.addView(view);
    }

    private void paragraph(LinearLayout parent, String text) {
        TextView view = label(text, 15, body, false);
        view.setPadding(0, dp(7), 0, 0);
        parent.addView(view);
    }

    private void address(LinearLayout parent, String url) {
        TextView view = label(url, 14, blue, false);
        view.setGravity(Gravity.CENTER_VERTICAL);
        view.setMinHeight(dp(48));
        view.setTextIsSelectable(true);
        view.setLinksClickable(false);
        parent.addView(view);
    }

    private GradientDrawable rounded(int color, int radius) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dp(radius));
        return drawable;
    }

    private int dp(int value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }
}
