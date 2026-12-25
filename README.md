<img src="docs/HNUST.png" alt="HNUST 刷题图标" width="80" align="right">

# HNUST 刷题

免费的 Android 离线练习工具，内置 49 份试卷、1,833 道 C 语言和 Python 题目。支持 Android 8.0 及以上版本。项目由个人维护，不代表湖南科技大学或原仿真平台。

**[下载最新版 APK](https://github.com/HiltyQAQ/HNUST-Exam/releases/latest)** · [历史版本](https://github.com/HiltyQAQ/HNUST-Exam/releases) · [反馈问题](https://github.com/HiltyQAQ/HNUST-Exam/issues)

**1.4.0 改为完全离线。** 新增每日目标、近七天练习图、分阶段错题复习、笔记搜索和[本地备份与恢复](#备份与恢复)。本版移除了联网和请求安装应用的权限，今后请从发布页下载新版 APK 覆盖安装。

<p>
  <img src="docs/home.png" width="31%" alt="练习首页和每日目标">
  <img src="docs/noteSaved.png" width="31%" alt="答题后的图文笔记">
  <img src="docs/account.png" width="31%" alt="我的页面与本地学习工具">
</p>

## 安装与更新

| 手机上当前的版本 | 安装方式 |
| --- | --- |
| 首次安装、1.1.0 及更早版本 | 从[发布页](https://github.com/HiltyQAQ/HNUST-Exam/releases/latest)的 **Assets** 下载 `HNUST-Exam-版本号.apk`，在手机上打开安装 |
| 1.2.0 或 1.3.0 | 可以最后一次通过旧版「我的 → 检查更新」升级到离线版。无法连接 GitHub 时也可手动下载安装 |
| 1.4.0 及以后 | 手动下载新版 APK，打开后选择「更新」或「覆盖安装」 |

**请勿卸载旧版或清除应用数据。** 在同一手机、同一安卓用户下，用同包名、同签名的 APK 覆盖安装，可沿用错题、收藏、进度、草稿、模考成绩和图文笔记。如果系统要求先卸载，请取消并检查安装包来源与签名。应用分身和不同安卓用户各有独立数据。

- 每个手机本地自然日首次进入时，阅读使用声明 5 秒后点「我已了解，进入刷题」。倒计时仅计算前台阅读时间，切到后台会暂停。确认后当天重开应用不会重复展示。跨日从系统选图或文件选择器返回时，可先完成原操作。
- 应用使用系统 WebView 展示包内页面。建议保持 Android 系统 WebView 为较新版本，尤其是运行 Python 时。声明中的项目与反馈网址可以长按复制。

## 备份与恢复

在「我的 → 备份与恢复」管理两门科目的记录。换手机前，先在旧设备上导出，等提示保存成功，再将文件复制到新手机。**备份文件未加密，包含笔记、照片和代码，请妥善保管，只导入可信副本。**

1. 点「导出到文件」，在系统文件选择器中指定本机保存位置。文件名默认为 `HNUST-年月日.hnust`。如果写入中断，所选位置可能留下不完整文件，请重新导出。
2. 在目标设备点「选择备份文件」，选中 `.hnust` 文件。应用会校验文件内容并预览新增的答题、收藏、笔记及成绩数量。
3. 核对后点「确认合并」。合并完成后页面会刷新。若只是查看预览，点「取消」即可。

| 数据 | 恢复规则 |
| --- | --- |
| 答题结果、错题、复习计划、收藏、近 30 天练习记录 | 补充缺失记录，同一题的结果、同一天同一题的统计均以本机为准 |
| 练习进度、每日目标、草稿、实验室代码、显示偏好 | 本机已有的设置和内容优先 |
| 图文笔记 | 按题号、保存时间及图文内容去重，追加到现有笔记 |
| 已交卷模考 | 按科目及起止时间去重，每科最多 20 份，只补空位 |

单个备份文件最大 96 MiB，最多 20,000 条笔记，备份中的单张图片最大 8 MiB。导出不包含进行中的模考、旧版社区数据或安装标识。需要保留模考成绩时，请先交卷。

## 离线与隐私

1.4.0 的题库、代码运行环境和练习页面都在安装包内。应用不上传作答、代码、笔记或图片，也不再检查和下载更新。学习记录保存在本机，系统文件选择器仅用于用户主动选择图片或备份文件。

旧版的笔记互通、点赞、联网统计和排名已停用。原 Cloudflare Worker 已停用，原 D1 数据库仍保留历史数据。升级不会删除此前上传的数据，也不会从数据库恢复本机记录。涉及历史数据的问题可通过 [GitHub Issues](https://github.com/HiltyQAQ/HNUST-Exam/issues) 联系维护者，请勿在公开反馈中附上个人信息或备份文件。

## 在手机上练习

### 每日目标与复习

- C 语言和 Python 的目标分别设置，默认每天 20 题，可选 5、10、20、30 或 50 题。点首页每日目标或进入「我的」可看近七天练习图，最多保留近 30 天统计。当天反复练同一题只计 1 题。
- 答错后从次日开始复习。后续答对时，复习间隔依次为 1 天、3 天、7 天。升级前已有的错题可以立即复习。
- 可集中练习反复答错的题，按题库原有难度筛选，或只重做本轮错题。模考交卷后也能重练答错和未答的题目。

### 选题与答题

- 切换 C 语言或 Python，点「开始练习」。顺序练习按题型排列，想按原卷顺序做题时，在「题库」选择一份试卷。
- 在答题页点右上角星标收藏，点字号按钮可更改字体、外观和代码换行方式。点击「答题卡」可跳题。系统返回键可退出当前练习，输入草稿和上次位置保存在本机。
- 答题页右上角的取景框按钮可切换专注模式。下滑阅读长题时收起顶栏，向上滚动时恢复。长答题卡每组 100 题。
- 选择题即时反馈。填空、程序填空和程序改错按照题库所列写法比对，保留大小写与内部空格。遇到等价写法可在对照答案后手动更正判定。

### 笔记与重做

- 在题目下方点「记笔记」，输入文字或添加图片，点「保存笔记」。一条可配 6 张图，单张最多 24 MB，保存时压缩到长边不超过 1920 像素。可给同一道题记多条，点缩略图可以放大。
- 每轮开始和重做时自动隐藏旧笔记。正常提交后显示，只点「查看答案」时需先完成自评。模拟考试期间可以写笔记，交卷后在试卷回顾里查看。
- 「我的 → 我的笔记」可按笔记正文、题干或知识点搜索，支持查看、编辑、删除和重新练习。不同试卷中的重复题仍然沿用各自的题号，笔记分开保存。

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

用 JDK 17 运行纯 Java 测试，核对手机本地日期、声明倒计时、备份编码和容量边界。

```powershell
pwsh -NoProfile -File .\tests\native\check.ps1
```

页面测试需要 Node.js、npm 和已安装的 Chrome。

```powershell
npm.cmd ci --prefix tests --ignore-scripts
node tests/flows.cjs
node tests/screens.cjs
node tests/bankcheck.cjs
node tests/notes.cjs
node tests/noteEdges.cjs
node tests/backup.cjs
node tests/study.cjs
node tests/offline.cjs
node tests/sharedNotes.cjs
```

可选升级测试需要先解压旧版 APK，保留对应的 `assets/` 文件夹。

| 旧版 | 旧版资源目录 | 测试命令 |
| --- | --- | --- |
| 1.0.1 | `.work/upgrade/old/assets/` | `node tests/upgrade.cjs` |
| 1.1.0、1.2.0 或 1.3.0 | 默认 `.work/v110/assets/`，也可用 `LEGACY_ASSETS` 指定旧版目录 | `node tests/upgradeNotes.cjs` |

新版页面默认读取 `web/`，可用 `TEST_ASSETS` 指定新版 APK 解包后的 `assets/` 绝对路径。浏览器测试在隔离环境中模拟同源升级。真机覆盖安装、声明跨日显示、系统选图和备份文件读写需另行验证。

## 维护者发布更新

发布需要原签名、干净的 `main` 分支，以及指向 [HiltyQAQ/HNUST-Exam](https://github.com/HiltyQAQ/HNUST-Exam) 的 `origin` 推送权限。签名和打包在本机完成，请勿将私钥或口令提交到 GitHub。

1. 修改代码并将更新说明写入 `RELEASE_NOTES.md`，使用 1 至 4,096 个字符的纯文本。
2. 已修改版本号或重试时，执行 `pwsh -NoProfile -File .\publish.ps1 -DryRun`。已有对应 APK 时可追加 `-SkipBuild`。如需自动升版，改用 `pwsh -NoProfile -File .\publish.ps1 -Bump patch` 或 `-Bump minor`，脚本会同步更新 `AndroidManifest.xml` 和 `web/app.js`，并将 `versionCode` 加一。
3. 核对 `dist/HNUST-Exam-版本号.apk` 和 `dist/update.json`。后者用于发布校验与旧客户端升级，1.4.0 不会请求该文件。测试通过后，将代码、版本变更和更新说明提交到本地 `main`，保持工作区干净。
4. 执行 `pwsh -NoProfile -File .\publish.ps1 -Publish`。脚本检查远端标签，重新构建并签名，随后一次性推送源码和版本标签。标签指向单独的发布提交，额外包含签好的 APK 和 `update.json`。
5. 在 [GitHub Actions](https://github.com/HiltyQAQ/HNUST-Exam/actions/workflows/release.yml) 核对发布结果。工作流会检查离线要求、版本、签名与摘要，上传两份附件至草稿，核对后再发布。完成后确认[最新发布页](https://github.com/HiltyQAQ/HNUST-Exam/releases/latest)的 APK 可下载。

正式发布会重新构建，请使用同一次发布的 APK 和清单。若中途失败，先检查 GitHub Releases 草稿和标签。标签已推送、仅需重试工作流时，在 `main` 上用 `git commit --allow-empty -m "retry-release v1.4.0"` 指定已有标签，再执行 `git push origin main`。工作流会重新校验标签中的原安装包。若需修改安装包，请提升版本号后重新发布。

## 许可与归属

- 本项目原创代码采用 [MIT 许可证](LICENSE)，© 2026 HiltyQAQ。
- 题库、题图、程序模板、原解析、使用声明页图片和用户笔记及图片由各自权利人保留权利，不在本项目 MIT 许可范围内。转载或再分发前，请核对相关许可。
- JSCPP、MicroPython 及相关依赖沿用各自许可，详见[第三方许可声明](web/runner/LICENSES.txt)。
