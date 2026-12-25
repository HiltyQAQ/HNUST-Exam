<img src="docs/HNUST.png" alt="HNUST 刷题图标" width="80" align="right">

# HNUST 刷题

面向 Android 8.0 及以上设备的非官方 C 语言和 Python 练习工具。内置 49 份试卷、1,833 道题，支持离线练习、模拟考试、错题重做、图文笔记和本地代码运行。

**[下载最新版 APK](https://github.com/HiltyQAQ/HNUST-Exam/releases/latest)** · [历史版本](https://github.com/HiltyQAQ/HNUST-Exam/releases)

<p>
  <img src="docs/home.png" width="31%" alt="C 语言练习首页">
  <img src="docs/noteSaved.png" width="31%" alt="答题后的图文笔记">
  <img src="docs/account.png" width="31%" alt="我的页面和检查更新入口">
</p>

## 安装与更新

1. 在发布页的 **Assets** 中下载 `HNUST-Exam-版本号.apk`，在手机上打开并按系统提示安装。建议保持 Android 系统 WebView 为较新版本，尤其是运行 Python 时。
2. **已安装 1.1.0 或更早版本的用户需要手动覆盖安装一次。** 在原手机、原安卓用户下选择「更新」或「覆盖安装」。若系统要求先卸载，请取消，检查安装包来源和签名。
3. 从 1.2.0 起，应用在打开或回到前台时自动检查更新，两次自动检查至少间隔 6 小时。发现新版后，可选「立即更新」「稍后」或「忽略此版」。在「我的 → 检查更新」可随时手动检查，包括已忽略的版本。
4. 点「立即更新」后开始下载。应用会校验文件大小、SHA-256、包名、版本和签名，再打开 Android 系统安装器。首次更新时可能需要在系统设置中允许「HNUST 刷题」安装应用，返回后确认安装即可。

**请勿卸载旧版或清除应用数据。** 同包名、同签名覆盖安装会沿用错题、收藏、进度、草稿、模考记录和笔记。记录只保存在当前设备，图文笔记单独保存在 IndexedDB 中。应用分身和其他安卓用户有各自的数据。应用没有云端备份或恢复功能。

刷题和运行代码可离线使用。应用通过 GitHub Releases 检查和下载更新，不上传作答记录、笔记或照片。网络不可用时仍可继续练习。

## 在手机上练习

### 选题与答题

- 切换 C 语言或 Python，点「开始练习」。顺序练习按题型排列，想按原卷顺序做题时，在「题库」选择一份试卷。
- 在答题页点右上角星标收藏，点字号按钮可更改字体、外观和代码换行方式。点击「答题卡」可跳题。系统返回键可退出当前练习，输入草稿和上次位置保存在本机。
- 答题页右上角的取景框按钮可切换专注模式。下滑阅读长题时收起顶栏，向上滚动时恢复。长答题卡每组 100 题。
- 选择题即时反馈。填空、程序填空和程序改错按照题库所列写法比对，保留大小写与内部空格。遇到等价写法可在对照答案后手动更正判定。答错进入错题本，重新答对会移出。

### 笔记与重做

- 在题目下方点「记笔记」，输入文字或添加图片，点「保存笔记」。一条可配 6 张图，单张最多 24 MB，保存时压缩到长边不超过 1920 像素。可给同一道题记多条，点缩略图可以放大。
- 每轮开始和重做时自动隐藏旧笔记。正常提交后显示，只点「查看答案」时需先完成自评。模拟考试期间可以写笔记，交卷后在试卷回顾里查看。
- 「我的 → 我的笔记」可按当前科目查看、编辑、删除笔记，也可以重新练习。不同试卷中的重复题仍然沿用各自的题号，笔记分开保存。

### 模考与代码运行

- 模考从单选和判断题中抽题，排除原卷标明仅供参考的题目，百分制等分。离开后仍按截止时间结算，应用后台暂停或退出时会在恢复后检查是否到时。「我的」保留每科最近 20 次成绩。
- 程序设计题可编辑模板，填写标准输入后点「运行代码」，再对照参考答案自评。「实验室」可以独立试跑代码。使用 JSCPP 和 MicroPython，每次最多运行 5 秒，输出最多 16,384 个字符。仅支持部分语法与标准库，涉及文件、平台特有函数或编译器差异的题目请在课程环境复核。

## 题库与校对

题库整理自 HNUST 仿真平台 1.2.5 的公开学习资料，数据版本为 `2026.12.17.1725`。C 语言 1,153 题，Python 680 题，保留跨卷重复题、295 份程序模板和 9 张配图。

手机端整理了填空编号、缩进和多个参考写法，补充了原题操作占位文字及部分模板缺失内容。12 道 Python 题附有校对说明，可展开查看原答案和解析。4 道缺图题根据原程序推算公式并标注。部分解析只有通用提示，原答案未逐题验证。

## 本地构建与测试

原生 Android 代码在 `src/`，页面、题库和运行环境在 `web/`，图标与主题在 `res/`。仓库已包含构建所需的题库，无需桌面端程序。

在 Windows 上安装 PowerShell 7、JDK 17、Android SDK Platform 34 和 Build Tools 34.0.0，设置 `JAVA_HOME` 和 `ANDROID_HOME`。在项目根目录执行以下命令。

```powershell
pwsh -NoProfile -File .\build.ps1
```

输出文件为 `dist/HNUST-Android.apk`。首次构建会在 `%LOCALAPPDATA%\HNUST-Android\signing` 生成本机签名，口令由当前 Windows 用户保护。请妥善保管签名材料。自行生成的签名无法覆盖本项目发布的 APK，建议用独立测试设备或模拟器。

页面测试需要 Node.js、npm 和已安装的 Chrome。

```powershell
npm.cmd ci --prefix tests --ignore-scripts
node tests/flows.cjs
node tests/screens.cjs
node tests/bankcheck.cjs
node tests/notes.cjs
node tests/noteEdges.cjs
node tests/update.cjs
```

运行 `pwsh -NoProfile -File .\tests\native\check.ps1` 可离线测试更新地址、文件大小限制和摘要校验。

可选升级测试需要先解压旧版 APK，保留对应的 `assets/` 文件夹。

| 旧版 | 旧版资源目录 | 测试命令 |
| --- | --- | --- |
| 1.0.1 | `.work/upgrade/old/assets/` | `node tests/upgrade.cjs` |
| 1.1.0（含图文笔记） | `.work/v110/assets/` 或用 `LEGACY_ASSETS` 指定 | `node tests/upgradeNotes.cjs` |

新版测试页面默认读取 `web/`，可用 `TEST_ASSETS` 指定新版 APK 解包后的 `assets/` 绝对路径。测试在隔离浏览器中模拟同源数据升级，真机覆盖安装、选图和安装授权需另行验证。

## 维护者发布更新

仅持有原签名的维护者可发布兼容更新。请在独立 Git 仓库的 `main` 分支操作，确保能用 Git 推送至 `origin`，且仓库 [HiltyQAQ/HNUST-Exam](https://github.com/HiltyQAQ/HNUST-Exam) 与 `web/update-source.txt` 一致。签名和打包在本机完成，不要将私钥或口令提交到 GitHub。

1. 修改代码并将本次更新说明写入 `RELEASE_NOTES.md`，使用 1 至 4,096 个字符的纯文本。
2. 根据当前版本选择一条命令，完成本地构建和校验。
   - **首次发布、已改好版本号或重试**　执行 `pwsh -NoProfile -File .\publish.ps1 -DryRun`，避免重复升版。已有本次构建的 APK 时可追加 `-SkipBuild`。
   - **需要提升版本号**　执行 `pwsh -NoProfile -File .\publish.ps1 -Bump patch`，例如从 1.2.0 升至 1.2.1。改用 `-Bump minor` 可从 1.2.0 升至 1.3.0。两者都会更新 `AndroidManifest.xml` 和 `web/app.js`，并将 `versionCode` 加一。
3. 检查 `dist/HNUST-Exam-版本号.apk` 和 `dist/update.json`。确认测试通过后，将代码、版本变更和更新说明提交到本地 `main`，保持工作区干净。
4. 执行 `pwsh -NoProfile -File .\publish.ps1 -Publish`。脚本检查远端标签，重新构建并签名，一次性推送源码和版本标签。标签指向一个比 `main` 多出两份文件的提交，只有签好的 APK 和 `update.json` 会随该标签额外保存。
5. 打开 [发布安卓更新](https://github.com/HiltyQAQ/HNUST-Exam/actions/workflows/release.yml) 查看结果。GitHub Actions 会复核版本、签名和摘要，上传两份附件至草稿，再核对附件后发布。推送成功后，要等任务成功、[最新更新清单](https://github.com/HiltyQAQ/HNUST-Exam/releases/latest/download/update.json) 可下载，手机才能获取新版本。

正式发布会重新构建，请以同一次发布生成的 APK 和清单为准。若中途失败，请先检查 GitHub Releases 中的草稿及标签。脚本不会覆盖同名版本。

若标签已推送，且在创建草稿前因云端工具或流程出错，可修复工作流后从 `main` 重试。用 `git commit --allow-empty -m "retry-release v1.2.0"` 指定待重试的已有标签，然后执行 `git push origin main`。工作流会重新校验该标签中的原始安装包。若要修改安装包，请提升版本号后重新发布。

## 许可与归属

- 本项目原创代码采用 [MIT 许可证](LICENSE)，© 2026 HiltyQAQ。
- 本项目由个人维护，不代表校方或原仿真平台。题库、题图、程序模板和原解析的权利归各自权利人所有，不在本项目 MIT 许可范围内。转载或再分发这些资料前，请核对原资料的许可条件。
- JSCPP、MicroPython 及相关依赖沿用各自许可，详见[第三方许可声明](web/runner/LICENSES.txt)。
