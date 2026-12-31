# 疯狂立水瓶的发布方法

适用于包含 `wechat/play.js`、`scripts/build-wechat.mjs`、`tests/mini.test.cjs` 的 `bottle-flip`。以仓库当次 README 和测试为准。先确认版本与实际提交。用 `git diff` 比较本地部署改动与公开源码，防止把本地工作流和环境配置一并推送。

## 一条命令从固定提交构建

前置条件为可信仓库、Git、Python 3.9+ 和 Node.js 24+（含 npm）。令 `REPO` 指向仓库根目录，`C` 指向源码以外的全新私有候选目录。`VERSION` 是微信版本号，`TAG` 是已有 Git 标签。`S` 是 skill 根目录。

```sh
S="${CODEX_HOME:-$HOME/.codex}/skills/wechat-minigame-release"
B="$S/scripts/bottle_build.py"
R="$S/scripts/release.py"
python3 "$B" --repo "$REPO" --tag "$TAG" --remote --version "$VERSION" --profile tourist --out "$C"
python3 "$R" check "$C"
```

标签之后如有隐私等修复，改用修复提交的完整 SHA。`--remote` 对 `--commit` 要求 origin/main 正好指向它。远端继续推进后可从本地已经核实的提交复现历史产物，省略 `--remote` 并记录实际核验范围。保留首个版本的标签，避免混淆两份游戏包。

| 配置 | 本地变量 | 适用范围 |
| --- | --- | --- |
| `tourist` | 忽略传入的微信环境配置 | 游客 AppID，默认不联网，可选连接测试服务。不得上传 |
| `offline` | `WX_APP_ID` | 真实小游戏 AppID，明确清空 `WX_API_ORIGIN`，只提供本机纪录和离线闯关 |
| `online` | `WX_APP_ID` 和 `WX_API_ORIGIN` | 真实小游戏 AppID，提供后台已核准、指向相同接口的 HTTPS 请求源。榜单和统计仍须玩家分别选择 |

注册版以已有本地配置为准。不要把游客 AppID 改成正式值后直接上传原包，游客构建可能包含测试 URL。先核实目标环境，再单独构建。

```sh
: "${WX_APP_ID:?请在本机设置小游戏 AppID}"
python3 "$B" --repo "$REPO" --commit "$SHA" --remote --version "$VERSION" --profile "$PROFILE" --out "$C"
python3 "$R" check "$C"
```

脚本建立临时独立 Git 检出，安装锁定依赖，执行 `npm test`，以选定配置构建原生项目，检查语法，运行成品通关模拟，再打包并清理临时检出。`build-evidence.json` 记录实际提交、游戏模拟和测试结果。`device_tested=false` 标明脚本未测真机。目录里不保存用户上传密钥。首次安装依赖需要访问 npm，已有缓存可用 `npm_config_cache` 指定。

单独重跑模拟时，`CHECKOUT` 必须是与包对应的源代码检出。脚本用仓库测试方案和可控时钟从真实 `game.js` 入口模拟触控，所有请求都被接管，不写线上。

```sh
node "$S/scripts/smoke_bottle.cjs" "$C/project" "$CHECKOUT"
```

## 玩法回归

- 游戏标题与「玩法」中的版本一致。第 1 关普通重力，上划力度、水平偏移、绿区正立、金区倒立，瓶底或瓶盖擦到杯垫边缘即算。核实四种瓶型、水量、刹车、冰面、风力、限时、通关奖励和最终庆祝。
- 开局 3 心，上限 6。单投超过 3 万加 1，余 1 心时超过 2 万加 1。达到 10 万加 2、20 万加 3、30 万回满。过关分按关卡保底加表现，同投不叠加回血档。
- 拾取冰晶后立稳、首通第 1 关或单投达到 1 万可得慢镜，同投最多 1 个，背包最多 3 个。核对预选、空中使用、取消和跨局保存。过第 2、4、7、10 关依次解锁额外 4、8、12、16 圈。
- 验证 50% 力度提示、刹车准备提示和原地重练。绿区锁定后分别上划追半圈、一圈和一圈半，检查二次刹车、失败扣心、低空禁追、每两连拾取和 3 / 5 / 10 / 15 / 20 连特效。
- 复核每关最高星级和表现分别保存，选关重玩能补星。移动垫、弹簧、交替风和冰面回放均应一致。好友挑战按零连立、无道具加成计算，返回后原局分数、背包、心数和计时不变。使用真机核验好友转发、冷启动和热启动。
- `bottle.flip.practice.v1` 保留旧存档。续关从上次通关分开始，未过关重试不重复累加。重新开局重置连立，历史最远通关保留。练习、同投和选关重玩不改正式成绩。
- 验证总分、单投、圈数、连立、通关五个记录，个人新高与联网登顶特效分开。在隔离服务测试离线重试、重名、改名、拒绝和授权失效，勿向公网写入模拟成绩。`/api/leaderboard` 和 `/api/activity` 分别验证。线上版核对域名、处理者、隐私指引和昵称安全策略。
- `dist-wechat-preview.html` 和线上 `/wechat` 是浏览器触控预览。其存档与原生小游戏、原版网页各自独立。Cloudflare Pages 发布和 Git 推送不会自动发布到微信。

真实编译、预览、体验、审核和上线按 [开发者工具与发布](delivery.md) 和 [后台材料](review.md) 继续。
