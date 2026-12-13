# Better file viewer 发布流程

维护者操作手册。以下命令在**完整源码检出目录**中执行，不在已安装的插件目录中执行。编写或更新本文不代表获准发布；上传资产、创建 tag、推送、npm 发布、更新市场及升级真实 Profile 均需相应授权。

## 1. 当前发布方式与参考

截至 2026-11-19，本项目的发布基线（GitHub 历史发行仍为 0.1.12，npm 前版为 0.1.20，本次候选为 0.1.21）：

| 项目 | 当前约定 |
| --- | --- |
| 包与版本 | `dsh-better-file-viewer`，当前版本见 [package.json](<package.json>)；本次候选为 0.1.21 |
| 主分发渠道 | npm 预构建包；历史 GitHub tgz 继续保留，安装方式见 [README](<README.md>) |
| npm | `private: false`，publishConfig 固定官方 registry、public 和 latest；必须上传已经审计的 tgz，`npm publish` 成功即完成本次发布；registry 可见与下载可用可能延迟几十分钟，另行记录，不作为完成门禁 |
| 运行基线 | Node >=24；当前固定 DSH 基线为 0.2.2-rc.5；声明的 engines 范围不等于该范围内每个版本都已实测 |
| 依赖 | 已有 [pnpm-lock.yaml](<pnpm-lock.yaml>)；packageManager 已固定 pnpm 11.28.5，发布记录仍须保存实际版本 |
| 构建与测试 | 提供 `build`、`test`、`vendor`、`test:host-contracts` scripts；尚无本仓库的自动发布 CI |
| 集成形态 | 官方侧栏 `files` extension 与单例文件浏览器，不注册中央「文件」视图；按需纯内容标签；`changes-review` 保持原生，不改写 DSH 方法 |

参考了本机兄弟目录中的下列实际材料，公开源码链接供其他维护者查阅：

- **Better Tasks** 的[发布流程](<https://github.com/chanyuenpang/dsh-better-tasks/blob/main/docs/release.md>)、[发布证据](<https://github.com/chanyuenpang/dsh-better-tasks/blob/main/docs/release-verification-0.3.1.md>)和[回滚说明](<https://github.com/chanyuenpang/dsh-better-tasks/blob/main/docs/rollback.md>)：采用候选包审计、验证后冻结、不可变资产、分层证据及不清理用户数据的原则。其六个原生包 fork、hoist 配置和禁用原生条目步骤**不适用于本项目**；参考文档也有历史版本段落，不能混用。
- **Codex Subscription** 的[发布工作流](<https://github.com/WSL043/dsh-codex-subscription/blob/main/.github/workflows/publish.yml>)：采用固定 source SHA、先验收候选 artifact 再发布、校验与发布分离、预发布渠道与稳定渠道区分的原则。该仓库的 workflow_dispatch 参数和兼容性脚本**不是本项目现有命令**。

## 2. 发布前置门禁

以下任一项未满足，停止发布，不以跳过保护或“安装成功”代替验收。

- [ ] 确认这次是内部候选、GitHub 正式版还是预发布，以及是否允许升级真实安装。
- [ ] 核对 [第三方说明](<THIRD_PARTY_NOTICES.md>)、[主许可证](<LICENSE>)和[依赖许可证](<THIRD_PARTY_LICENSES.txt>)。现有说明已记录作者在 2026-11-13 对 super-json-editor 快照及编译插件的公开再分发授权；**不是仍未授权，也不意味着独立 editor 被改成 MIT**。快照变更时重新核对授权范围及其 [provenance](<vendor/super-json-editor/provenance.json>)。
- [ ] 保留官方代码来源、固定版本及完整许可证。原始 vendor 不就地改写；适配在构建期完成。更新官方基线属于单独的兼容性变更，不是常规发布动作。
- [ ] 选定新的 SemVer，同步 [package.json](<package.json>) 与 [DIAGNOSTIC_BUILD](<src/diagnostics.mjs>)，更新变更说明、安装 URL 和实际兼容性结论。
- [ ] 不为补文档重发或覆盖已发布的 0.1.12 资产。本流程面向后续新版本；发布后即使只改说明而重打包，也会改变字节和 SHA。
- [ ] 固定 Node、pnpm、锁文件及源码 commit。鉴权只检查状态，不输出 token、cookie、认证 URL、真实 Profile 或会话日志。
- [ ] 将源码、文档、生成产物按实际差异逐项审查入库，禁止 `git add .`。当前工作区可能有未跟踪的 `.claw`；它不是公共发布源或附件。

建议在独立、干净的源码检出或 worktree 制作候选。若维护者工作区已有大量待提交功能且本次未授权提交或推送，可使用独立临时 Git index，仅将明确列出的公共源码、vendor、测试、文档与生成构件保存为本地不可变 snapshot commit，并从其 archive 制作候选；保存 snapshot SHA 和 archive 校验，不改用户 index、HEAD 或分支，不含 `.claw`。候选文件须与通过测试的工作区文件逐一核对。此时第 3 节的源码冻结用该 snapshot commit，而非把脏工作区 HEAD 冒充完整来源。开发环境可能直接链接当前工作区，不能把“链接目录下能运行”当成最终 tgz 安装验收，也不要在发布过程中擅自重载用户正在使用的版本。

## 3. 构建、回归与源码冻结

PowerShell 示例；先确认当前目录就是候选源码根目录。函数中的退出码检查不可省略：`$ErrorActionPreference` 本身不保证原生命令失败后停止。

```powershell
$ErrorActionPreference = 'Stop'
function Invoke-ReleaseStep([scriptblock]$Step) {
    & $Step
    if ($LASTEXITCODE -ne 0) { throw "发布步骤失败，退出码 $LASTEXITCODE；停止后续步骤。" }
}

Invoke-ReleaseStep { node --version }
Invoke-ReleaseStep { pnpm --version }
Invoke-ReleaseStep { pnpm install --frozen-lockfile --ignore-scripts }
Invoke-ReleaseStep { pnpm run build }
Invoke-ReleaseStep { pnpm test }
```

- 构建必须在测试之前完成，避免发行检查读到旧产物。以当次测试结果为准；0.1.12 的历史基线为 94 项通过，不把 94 写成后续版本的固定成功条件。
- [构建脚本](<scripts/build.mjs>)生成主入口、三个懒加载 chunk 和依赖许可证，并检查无私有 Harness UI 模块导入、不改写侧栏服务方法；插件自身通过官方类型注册和公开标签操作接入；[隔离适配](<scripts/fork-preview.mjs>)及[链接收集适配](<scripts/native-link-collector.mjs>)的固定上游锚点变更会使构建失败，不能移除断言硬过关。
- `pnpm run vendor` 会联网下载并写入 vendor，并非只读检查；仅在需要恢复/有意更新快照时使用。其 [脚本](<scripts/fetch-vendor.mjs>)校验固定版本 tgz 的 SHA-512。编辑器快照更新使用 [快照脚本](<scripts/snapshot-editor.mjs>)，另行审查来源、授权和文件哈希。
- 先完成所需源码、版本、文档和生成产物的提交，再记录候选的 source commit。打包与验收后若修改任何包内文件，必须重新执行相关门禁，产生新候选并重新验收。

```powershell
# 先逐项审查/提交本次实际变更；以下只读取冻结后的状态。
Invoke-ReleaseStep { git diff --exit-code }
Invoke-ReleaseStep { git diff --cached --exit-code }
$Commit = (git rev-parse HEAD).Trim()
if ($LASTEXITCODE -ne 0) { throw '无法确定 source commit。' }
$Manifest = Get-Content -LiteralPath package.json -Raw | ConvertFrom-Json
$Version = $Manifest.version
if ($Manifest.name -ne 'dsh-better-file-viewer') { throw '包身份迁移须另行设计。' }
$Tag = "v$Version"
git status --short
```

未跟踪的本机资料必须留在候选源和资产之外；存在未知未提交变更时先审查，不把整份目录压缩上传。不在一次普通补丁发布中混入包名、ModuleLoader ID 或 locale 身份迁移。

## 4. 只打一次候选包，审计并记录 SHA

使用新目录，避免覆盖已验收或已交付的同名包：

```powershell
$Out = Join-Path (Get-Location) ('.release-candidates/{0}-{1}' -f $Version,(Get-Date -Format 'yyyyMMdd-HHmmss'))
if (Test-Path -LiteralPath $Out) { throw '候选目录已存在，请另选目录。' }
New-Item -ItemType Directory -Path $Out | Out-Null
Invoke-ReleaseStep { pnpm pack --pack-destination $Out }
$Package = Join-Path $Out "dsh-better-file-viewer-$Version.tgz"
if (-not (Test-Path -LiteralPath $Package -PathType Leaf)) { throw '没有生成预期安装包。' }
Invoke-ReleaseStep { tar -tf $Package }
$Hash = (Get-FileHash -LiteralPath $Package -Algorithm SHA256).Hash.ToLowerInvariant()
$Checksum = Join-Path $Out 'SHA256SUMS.txt'
'{0}  {1}' -f $Hash,(Split-Path -Leaf $Package) | Set-Content -LiteralPath $Checksum -Encoding ascii
```

核对包内路径与 [files 白名单](<package.json>)，而不是只看文件大小。当前交付应包含：

```text
package/package.json
package/index.js
package/client.js
package/client.pdf.js
package/client.excel.js
package/client.frontmatter-fields.js
package/cordis.patch.yml
package/locale/en.json
package/locale/zh.json
package/icon.svg
package/README.md
package/RELEASING.md
package/LICENSE
package/THIRD_PARTY_NOTICES.md
package/THIRD_PARTY_LICENSES.txt
```

检查 tgz 内的版本、exports、Client inject、图标/语言资源、DSH engines 及所有懒加载文件。禁止混入 `.git`、`.claw`、`.build`、本机参考下载、vendor 源码/原始压缩包、开发依赖目录、真实 Profile、会话/凭据/运行日志或备份。安装包应包含预构建浏览器代码，不应要求用户克隆源码构建。

## 5. 验收的是这份 tgz，不是可变工作区

1. 在独立测试 Profile/存储中通过插件管理器安装 **$Package 指定的 tgz**。自动化 Agent 可用 `plugin_manager install_bundle` 并读取 `application`、`warnings`，但工具只操作**当前 Harness Profile**，不能通过参数切换测试 Profile；仅当当前实例已是测试环境时使用。否则先准备经授权的隔离实例/指定 Profile 安装入口，不要误装进真实 Profile，也不要手改其依赖清单或补丁。
2. 验证导出的标题、图标、语言资源和「文件」会话视图；真实运行时 `BetterFilesDiagnostics.snapshot` 的 build 必须等于候选版本。先发现 Inspect Provider，再查询；不要把 Inspect 当业务导航 API。
3. 若管理器要求刷新/重启，明确记录并由用户决定何时执行；不另起服务器冒充更新了现有 GUI。至少做一次目标宿主的干净安装/启动检查，记录确切 DSH 版本。不要绕过版本检查或降低包管理器默认保护。
4. 人工或授权浏览器实测下列清单。测试工程使用无敏感信息的夹具，不把真实会话详情附到公共 Release。
5. 保留前一个可用包、SHA、安装目标及回退方法；测试结束清理自己创建的临时进程/监听，不动真实 DSH 进程。

### 必测清单

- [ ] 无中央「文件」视图，侧栏文件页通过官方扩展接入；普通文件复用一个浏览器，纯图标按钮按需创建内容标签，卸载恢复原生文件页；不丢失聊天草稿。
- [ ] 左/右文件树，上/下层级分栏，展开/收起、切根、分隔拖动及四布局切换；导航与预览独立滚动。
- [ ] 空目录留白；读取中、失败、重试及截断状态仍明确显示。
- [ ] 聊天普通文件链接及交付的图片／文档产物进入同一浏览器；重复打开和会话隔离正确，不按文案猜路径、不卡祖先目录 loading。**变更文件清单必须保留原生 changes-review，不得再次接管。**
- [ ] 图片目录缩略图、单图、前后翻页、返回目录、Ctrl 加减、Ctrl 滚轮及单图平移；正常滚动与编辑器输入不被抢占。
- [ ] JSON 合法/非法/大文件及默认样式；文本、Markdown、代码、HTML、PDF、表格/Excel 和 Office 分支。Office 缺转换服务时须有明确提示；缺条件的分支标注“未测”，不能写通过。
- [ ] 跨会话/同会话不同 Conversation occurrence 不串定位；外链、内嵌图片按钮、上传附件和修饰键保持原行为。
- [ ] 关闭/切换视图后释放请求；真实 Profile 的外观、其他插件及用户数据未被测试过程重置。

分别保存**测试通过、包审计、实际安装/启动、功能/视觉验收**四类证据。Slot/Provider 注册成功和探针有输出，只能证明相应能力已加载，不等于图片已经显示。浏览器未登录或不可控制时报告限制，不能模拟 DOM 后称端到端通过。

## 6. GitHub 发布：只上传已验收字节

以下是**另行获准发布后**的操作，不是本次编写文档要执行的命令。

- 先检查远程 tag/Release 是否存在；本地没有 tag 不等于远程没有。已有公开版本一律视作不可变，不能强推 tag、覆盖资产或自动删除 Release 来重试。
- tag 必须指向 $Commit；先确认所需源码提交已在正确远程分支。不要盲目推送全部分支或私有历史。
- Release 说明写入本次新的维护者说明文件，以 $Notes 指向它。包含用户变化、精确安装 URL、确切已测 DSH/Node、已知限制、许可说明及回退版本。

```powershell
$Repo = 'chanyuenpang/dsh-better-file-viewer'
# 先单独核查：git ls-remote --tags origin，以及 gh release view $Tag --repo $Repo。
# 已有该版本则停止；不要把权限/网络错误当成“不存在”。
# 审批后，把冻结源码推到已确认的分支，并为 $Commit 创建/推送新 tag。
# 示例：git tag -a $Tag $Commit -m "Release $Version"；git push origin $Tag。
# 先设置 $Notes 为已审核的本次 Release 说明文件的绝对路径。
if ([string]::IsNullOrWhiteSpace($Notes) -or -not (Test-Path -LiteralPath $Notes -PathType Leaf)) { throw '请先设置本次 Release 说明文件。' }
Invoke-ReleaseStep { gh release create $Tag $Package $Checksum --repo $Repo --verify-tag --title $Tag --notes-file $Notes --draft }
```

预发布额外使用 `--prerelease`，不暗示稳定可用。检查 draft 的安装 URL、资产名与 SHA 后才公开，例如授权后运行 `gh release edit $Tag --repo $Repo --draft=false`。不在发布阶段再 build/pack 一次；如果验收字节不再适合，退回候选阶段。

公开后用独立下载副本核对，而非只信上传命令退出 0：

```powershell
Invoke-ReleaseStep { gh release view $Tag --repo $Repo --json tagName,isDraft,isPrerelease,url,assets }
$Downloaded = Join-Path $Out 'downloaded'
New-Item -ItemType Directory -Path $Downloaded | Out-Null
Invoke-ReleaseStep { gh release download $Tag --repo $Repo --pattern "dsh-better-file-viewer-$Version.tgz" --dir $Downloaded }
$DownloadedPackage = Join-Path $Downloaded "dsh-better-file-viewer-$Version.tgz"
if ((Get-FileHash -LiteralPath $DownloadedPackage -Algorithm SHA256).Hash.ToLowerInvariant() -ne $Hash) { throw '线上安装包与验收包不一致。' }
```

还要用不依赖维护者登录的方式验证公开资产可下载；经已登录 gh 下载成功，不等于匿名安装可用。正式发布确认 `isDraft=false`，并按本次渠道核对 `isPrerelease`。

## 7. npm 与市场：分别授权、分别核验

### npm（2026-11-16 获准启用）

维护者明确要求将当前最新版发布到 npm，原包名保持 `dsh-better-file-viewer`，公开访问、正式版本使用 `latest`。第三方公开再分发许可见第 2 节；保留 Node >=24 与 rc3 宿主边界。React 和宿主模块由 DSH Client loader 提供，不新增会触发 npm 自动安装的宿主 peer；构建依赖仅留在 devDependencies。鉴权复用维护者已有 npm 登录，不保存凭据到仓库。发布前必须核对账号及远程版本；权限或网络错误不能当成版本不存在。

本次仅发布 npm，不自动创建 GitHub Release、推送 tag、更新市场或安装真实 Profile。发布候选的静态安装检查与真实宿主验收分别记录；既有 0.1.20 本地链接版的用户反馈和路由核验不冒充本次 tgz 的干净安装/冷启动验收，未测项保留披露。

```powershell
if ($Manifest.private) { throw '当前包为 private，不允许 npm 发布。' }
# 正式版本选 latest；SemVer 预发布须另外确认 next/beta 并同步 publishConfig，不能误标 latest。
Invoke-ReleaseStep { npm whoami --registry=https://registry.npmjs.org/ }
Invoke-ReleaseStep { npm publish $Package --access public --tag latest --registry=https://registry.npmjs.org/ }
# 此步骤成功（退出 0，输出 + 包名@版本）即完成 npm 上传；保存结果后结束本次发布。
```

**上传成功即交付，不等待下载。** 维护者于 2026-11-16 明确约定：从上传到实际下载可用可能需要几十分钟。npm 可能输出 `Your package is being processed`，即时查询可能返回 404，或暂时只显示 `0.0.0-stage` 占位版本。这不代表上传失败，不要重复 publish、改版本重发、删除占位包或强行修改 dist-tag。若上传退出状态不明，先核对 npm 记录，不能盲重试；认证/OTP 失败仍须停止并如实报告，不能当作上传成功。

状态必须拆分记录：**上传成功**（含命令结果、版本、目标标签和候选 SHA）／**registry 可见**／**可下载与完整性已核验**。本次完成条件仅为第一项，后两项可以明确写“npm 处理/同步中，尚未验证”；不自动等待、轮询或安排定时复查，不承诺固定生效时间。报告可以写“已发布（上传完成，分发处理中）”，不能写成“已可下载”或“线上字节已核验”。

以下是用户需要时**另行执行**的可选后续核验，不与上面的上传命令串成必需流水线，也不以其即时失败推翻上传成功：

```powershell
Invoke-ReleaseStep { npm view "dsh-better-file-viewer@$Version" name version dist.integrity dist.tarball --json --registry=https://registry.npmjs.org/ }
Invoke-ReleaseStep { npm view dsh-better-file-viewer dist-tags --json --registry=https://registry.npmjs.org/ }
# 可下载后，再用匿名下载副本比较 dist.integrity、SHA 和完整字节。
```

上传同一验收 tgz，不从目录重新隐式打包；上传后本地发布文档可继续更新，但不要因此重打包或覆盖已上传版本。不要把本插件的独立 fork 发布到官方 `@deepseek-ai` 命名空间。

### 插件市场

市场收录不等于上传了 GitHub 资产。单独按目标索引的**当前 schema**提交条目/PR，填真实、精确版本的资产 URL、仓库、图标、语言和兼容性信息；不要猜字段或在用户未授权时添加索引源。合并/生效后检查市场发现的版本与资产地址。PR 待审只能写“收录待审”，不能写“已上架”。

## 8. 回滚与交付记录

- 出问题先停止推广并记录具体版本/安装状态；按插件管理器支持的方式禁用本 bundle，或重装之前验收过且兼容的精确 tgz。重启仍由用户决定。
- 禁用本插件会撤销官方扩展注册并恢复 builtin 文件页，无需借用 Better Tasks 的“恢复六个原生包”步骤；不修改或复制还原官方安装文件。
- 不删除 Session、Workspace、Profile 其他插件、凭据、草稿、布局偏好或诊断数据来伪造回滚成功；不整份恢复旧 Profile 覆盖并发修改。
- 包已经公开后，用新版本修复并保留旧资产；npm 撤销/弃用、市场回退、资产删除是单独审核的外部操作。

每次交付保存一份已脱敏记录，至少包含：

```text
版本 / tag / source commit：
Node / pnpm / 确切 DSH 版本：
官方 vendor 基线 / editor 快照与授权范围：
候选 tgz 文件名 / SHA-256：
构建与测试结果：
包内容审计：
独立安装、冷启动和功能/视觉验收（含未测项）：
GitHub 状态、公开 URL、独立下载 SHA：
npm 上传结果 / registry 可见状态 / 下载完整性状态（三者分别记录，不等待分发）：
市场状态（未更新、待审也要如实写）：
真实 Profile 是否另行升级 / 回滚目标：
```

最终只在对应证据齐备后使用“已发布”“已安装”“用户实测通过”等措辞。发布与升级真实 Profile 是两件事；发布成功不自动触发重装或重启。
