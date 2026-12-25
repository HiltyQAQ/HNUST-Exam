# 匿名学习社区

HNUST 刷题 1.3.0 的社区服务由项目维护者使用 Cloudflare Workers 和 D1 管理。当前接口为 `https://hnust-exam-community.hiltyqaq.workers.dev/v1`。这是非官方学习项目，社区统计和笔记仅供学习参考。页面通过 Android 原生层提交业务请求，刷题、模考、运行代码、查看私人笔记和保存进度仍可离线完成。

## 自行部署

服务端入口为 `src/index.js`，D1 绑定名为 `DB`。以下 PowerShell 命令在 `community` 目录执行。请使用自己的 Cloudflare 账号、Worker 名称和独立的 D1 数据库。测试数据只写入临时本地数据库。

1. 安装 Wrangler 并登录自己的账号。如果尚无本地配置，将示例复制为 `wrangler.jsonc`。本地配置已由项目忽略，无需提交。

   ```powershell
   wrangler login
   Copy-Item -LiteralPath .\wrangler.example.jsonc -Destination .\wrangler.jsonc
   ```

2. 创建自己的数据库，记下返回的数据库 ID。以下命令使用示例名称，可替换为自己的名称。

   ```powershell
   wrangler d1 create my-exam-community
   ```

3. 编辑 `wrangler.jsonc`。把顶层 `name` 改为自己的 Worker 名，`d1_databases` 中的 `database_name` 和 `database_id` 填为刚创建的数据库名称和 ID。保留 `binding` 为 `DB`，让 `observability`、日志和跟踪保持关闭。先按下文完成本地验证，确认配置指向自己的数据库后再初始化线上表并部署。

   ```powershell
   wrangler d1 execute DB --remote --file .\schema.sql
   wrangler deploy
   ```

4. 用浏览器访问新服务的 `/health` 检查 Worker 是否响应。将项目中的 `web/community-source.txt` 改为新服务地址，文件只写一行 `https://<Worker名>.<账号子域>.workers.dev/v1`，再重新构建并安装 APK。原生层严格限制 HTTPS、两段小写域名标签和 `/v1` 路径，不接受自定义域名、查询参数、额外路径或末尾斜杠。

更新前请确认维护者和数据归属。更换服务地址不会迁移已有线上笔记、点赞或统计，也不会自动撤回旧服务上的内容。

## 隐私与撤回

每次安装生成独立的随机标识，作为 `Authorization: Bearer <64 位小写十六进制字符串>` 凭据。它只放在请求头里。数据库只保留标识的 SHA-256 摘要，接口不会返回设备编号或摘要。请勿公开凭据，也不要在代理或客户端日志中记录请求头和正文。

「我的 → 笔记互通」默认开启。答题同步只发送开启后新提交的题号和正误，不补传旧版历史或关闭期间的答题记录，不发送答案正文、草稿或代码。每台设备每道题只保留最后一次结果。只有用户逐条勾选「公开给同学」并确认后，才会上传该条笔记的文字和压缩图片。内容对匿名访问者可见，公开前请移除姓名、学号等个人信息。已被他人另存的副本无法通过服务端撤回。

关闭开关后，本机立即停止新增共享并清空未同步的答题队列。`privacy` 请求到达服务端后，隐藏该设备公开的笔记和图片，排除其统计贡献，并停止接受该设备的新作答和新笔记。已保存的数据保留，重新开启后恢复。离线关闭时请等联网确认，确认前公开内容仍可能可见。

单条撤回用 `remove`，关闭互通后仍可操作。用原安装凭据和原本地笔记编号，可删除对应的线上笔记、图片及点赞，重复撤回安全。卸载或清除应用数据不会发起线上撤回，却会丢失原凭据。如需撤回，请先在原设备取消勾选并点「保存并撤回」，联网确认后再卸载。

### 统计口径

- 每题至少有 5 台设备参与时，客户端按正确率划分难度。低于 60% 为高难度和易错题，60% 至不足 85% 为中难度，85% 及以上为低难度。样本不足时使用题库原难度。
- C 语言和 Python 分开计算。某科目同步至少 10 道不同题目的设备才参与该科排名，且至少有 3 台其他符合条件的设备时客户端才显示超越比例。`peers` 是这些其他设备的数量，`below` 只计正确率严格低于当前设备的数量。自评题也参与，结果仅供参考。

## 接口

`GET /health` 返回 `{"ok":true}`，仅检查服务进程。下表中的命令都使用 `POST /v1`，正文为 `application/json`。`op` 为命令名，其他列出的字段与 `op` 同层。

| op | 参数 | 成功结果 |
| --- | --- | --- |
| record | items 为 1 至 100 个 `{qid,ok}`，ok 为布尔值 | `{ok:true}` |
| question | qid，offset 默认 0 | `{total,correct,notes,more}`，只列其他设备的公开笔记，按点赞数及首次发布时间倒序，每页 6 条 |
| publish | qid、key、text、photos | `{ok:true}`，同一设备同一 key 更新原笔记，题号不可改 |
| remove | key | `{ok:true}` |
| photos | 公开笔记的整数 id | `{photos}` |
| like | 整数 id、布尔值 liked | `{likes,liked}`，可取消，每台设备对同一笔记最多一赞，禁止自赞 |
| privacy | 布尔值 enabled | `{ok:true}` |
| summary | lang 为 `c` 或 `py` | `{total,correct,peers,below,questions}`，前两项为自己的已答题数和答对题数，questions 只返回有公开样本的题目 |

笔记列表项为 `{id,text,photoCount,likes,liked}`，查列表时不取图片。`key` 使用本地笔记正整数编号的十进制字符串。纯文字笔记传 `photos: []`，纯图片笔记传空字符串作为 `text`。每条最多 4,000 个 UTF-16 码元、6 张 JPEG，`data:image/jpeg;base64,...` 合计不超过 600,000 个字符。每台设备最多保存 300 条公开笔记，全部图片合计上限 6,000,000 个字符。请求体不超过 700,000 字节。

错误正文只有 `{"error":"错误代码"}`。400 表示参数错误，401 表示缺少有效凭据，403 表示关闭分享或自赞，404 表示笔记不存在或不可见，409 表示同一 key 被用于其他题目，413 表示内容过大，415 表示请求格式不符合，429 表示请求过快或容量不足，503 表示服务暂不可用。客户端应保留本地数据，稍后重试。

## 本地验证

以下命令在 `community` 目录中执行。Node.js 24 自带 SQLite，内存测试无需安装依赖或登录。

```sh
node generate-ids.mjs --check
node test.mjs
```

更新 `web/bank.js` 后运行 `node generate-ids.mjs`，再提交生成的 `src/ids.js`。生成脚本只提取题号，验证科目、格式和唯一性。

使用已安装的 Wrangler 和本地配置可以复测 D1。每次选择一个新的空临时目录作为 `--persist-to` 参数，两条命令使用相同目录。以下命令只操作本地数据库。

```sh
wrangler d1 execute DB --local --persist-to ../.work/community-test-1 --file schema.sql
wrangler dev --local --ip 127.0.0.1 --port 18789 --persist-to ../.work/community-test-1 --log-level error
```

另开终端进入同一目录，运行 `node test.mjs --local`。它只访问本机 `127.0.0.1:18789`，会写入专用测试记录，请勿指向真实数据。测试后关闭本地服务。

## 用量

程序会核对题号白名单和每台设备的笔记容量。数据库确保每台设备每题只保留一份最近作答，每条笔记最多点一次赞。每个 Worker 实例还会按分钟限制设备及网络地址请求量。计数只保存在实例内存中，实例重启会清空，无法保证跨实例的全站限流。匿名设备凭据也无法证明一人只使用一台设备。

免费额度按数据库读取和写入的行数计量，触发器和索引更新也会消耗配额。这里通过题目计数表、分页和按需获取图片减少重复读取。批量同步或切换隐私状态可能更新很多行，网络受限或达到额度时服务可能暂时不可用。请留意 [Cloudflare D1 官方用量说明](https://developers.cloudflare.com/d1/platform/pricing/)。
