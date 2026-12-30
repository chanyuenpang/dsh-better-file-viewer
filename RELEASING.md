# Better file viewer 发布流程

维护者操作手册。以下命令在**完整源码检出目录**中执行，不在已安装的插件目录中执行。编写或更新本文不代表获准发布；上传资产、创建 tag、推送、npm 发布、更新市场及升级真实 Profile 均需相应授权。

## 1. 当前发布方式与参考

**从 0.1.27 起**：第 5 节的签名 Desktop 隔离冷启动是唯一发布验收。打包后将验收 tgz 的 SHA-256（仅小写十六进制）写入仓库根 `release.sha256`，与源码一并冻结。发布 GitHub Release 前核对草稿中的原包和校验文件。公开 Release 触发 `publish.yml`，由可信发布下载对应附件，核对提交中的 SHA-256 后上传原包到 npm。推 tag 本身不再触发发布。手动补发须选择同一 tag，确认未上传后才可启用 `publish=true`。不要本机发布或从目录重新打包。以下旧流程、旧版本记录与此冲突时以本段为准。

0.1.27 发布基线：

| 项目 | 当前约定 |
| --- | --- |
| 包与版本 | `dsh-better-file-viewer`，当前版本见 [package.json](<package.json>) |
| 主分发渠道 | npm 预构建包；历史 GitHub tgz 继续保留，安装方式见 [README](<README.md>) |
| npm | `private: false`，publishConfig 固定官方 registry、public 和 latest；必须上传已经审计的 tgz，`npm publish` 成功即完成本次发布；registry 可见与下载可用可能延迟几十分钟，另行记录，不作为完成门禁 |
| 运行基线 | DSH 0.4.0-rc.2，宿主要求 Node ^24.22.3 或 >=26.13.1。按第 5 节进行原生冷启动。 |
| 依赖 | 已有 [pnpm-lock.yaml](<pnpm-lock.yaml>)；packageManager 已固定 pnpm 11.28.5，发布记录仍须保存实际版本 |
| 构建与测试 | 提供 `build`、`test`、`vendor`、`test:host-contracts` scripts；`publish.yml` 在发布前自动跑完整构建与测试 |
| 集成形态 | 官方侧栏 `files` extension 与单例文件浏览器，不注册中央「文件」视图；按需纯内容标签；`changes-review` 保持原生，不改写 DSH 方法 |

唯一发布验证见[第 5 节](#native-gate)。以下版本、来源、构建、包审计与授权步骤用于确保发布对象正确，不是功能验收。

## 2. 发布前置门禁

以下任一项未满足，停止发布，不以跳过保护或“安装成功”代替验收。

- [ ] 确认这次是内部候选、GitHub 正式版还是预发布，以及是否允许升级真实安装。
- [ ] 核对 [第三方说明](<THIRD_PARTY_NOTICES.md>)、[主许可证](<LICENSE>)和[依赖许可证](<THIRD_PARTY_LICENSES.txt>)。现有说明已记录作者在 2026-11-13 对 super-json-editor 快照及编译插件的公开再分发授权；**不是仍未授权，也不意味着独立 editor 被改成 MIT**。快照变更时重新核对授权范围及其 [provenance](<vendor/super-json-editor/provenance.json>)。
- [ ] 保留官方代码来源、固定版本及完整许可证。原始 vendor 不就地改写；适配在构建期完成。更新官方基线属于单独的兼容性变更，不是常规发布动作。
- [ ] 选定新的 SemVer，同步 [package.json](<package.json>) 与 [DIAGNOSTIC_BUILD](<src/diagnostics.mjs>)，更新变更说明、安装 URL 和实际兼容性结论。
- [ ] 不为补文档重发或覆盖已发布的 0.1.12 资产。本流程面向后续新版本；发布后即使只改说明而重打包，也会改变字节和 SHA。
- [ ] 固定 Node、pnpm、锁文件及源码 commit。鉴权只检查状态，不输出 token、cookie、认证 URL、真实 Profile 或会话日志。
- [ ] 将源码、文档、生成产物按实际差异逐项审查入库，禁止 `git add .`。当前工作区可能有未跟踪的 `.claw`；它不是公共发布源或附件。

建议在独立、干净的源码检出或 worktree 制作候选。若维护者工作区已有大量待提交功能且本次未授权提交或推送，可使用独立临时 Git index，仅将明确列出的公共源码、vendor、测试、文档与生成构件保存为本地不可变 snapshot commit，并从其 archive 制作候选；保存 snapshot SHA 和 archive 校验，不改用户 index、HEAD 或分支，不含 `.claw`。候选文件须与用于构建的工作区文件逐一核对。此时第 3 节的源码冻结用该 snapshot commit，而非把脏工作区 HEAD 冒充完整来源。开发环境可能直接链接当前工作区，不能把“链接目录下能运行”当成最终 tgz 安装验收，也不要在发布过程中擅自重载用户正在使用的版本。

## 3. 构建与源码冻结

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
Invoke-ReleaseStep { pnpm run vendor }
Invoke-ReleaseStep { pnpm run build }
```

- 使用已安装目标 Desktop 随附 Node 与 pnpm。仓库自带的开发测试与合同脚本仅供排障，不是发布条件。
- [构建脚本](<scripts/build.mjs>)生成主入口、三个懒加载 chunk 和依赖许可证（0.4 起上游移除了可选的源码预览分块），并检查无私有 Harness UI 模块导入、不改写侧栏服务方法；插件自身通过官方类型注册和公开标签操作接入；[隔离适配](<scripts/fork-preview.mjs>)及[链接收集适配](<scripts/native-link-collector.mjs>)的固定上游锚点变更会使构建失败，不能移除断言硬过关。
- `pnpm run vendor` 会联网下载并写入 vendor，并非只读检查；在独立检出中恢复固定快照时使用。其 [脚本](<scripts/fetch-vendor.mjs>)校验固定版本 tgz 的 SHA-512。编辑器快照更新使用 [快照脚本](<scripts/snapshot-editor.mjs>)，另行审查来源、授权和文件哈希。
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
package/LICENSE
package/THIRD_PARTY_NOTICES.md
package/THIRD_PARTY_LICENSES.txt
```

检查 tgz 内的版本、exports、Client inject、图标/语言资源、DSH engines 及所有懒加载文件。禁止混入 `.git`、`.claw`、`.build`、本机参考下载、vendor 源码/原始压缩包、开发依赖目录、真实 Profile、会话/凭据/运行日志或备份。安装包应包含预构建浏览器代码，不应要求用户克隆源码构建。

<a id="native-gate"></a>
## 5. 唯一发布验证：目标原生 Desktop 可启动

适配完成，实际候选可在同版本官方签名 Desktop 上隔离冷启动，即可按授权发布。功能、外观和使用中发现的问题留给用户，不要求反馈、截图、几何测量、交互或测试矩阵。不要启动 Web、CLI、外部浏览器或操作真实窗口。静态测试、监听端口、boot 清单或磁盘文件均不能替代本次启动。

### 为 BFV 适配维护脚本

1. 使用 Better Tasks 同版本维护检出的 `docs/desktop-startup-gate.md` 和 `scripts/desktop-gate/`（[上游入口](https://github.com/chanyuenpang/dsh-better-tasks/tree/main/scripts/desktop-gate)）。在私有工作目录复制脚本和所需版本常量，保留 `OwnedDesktopJob.cs` 及运行器的签名、载体散列、协议、监听归属、隔离和清理检查。不得把当前读到的散列自动设为信任值。以实际 `Runtime.getVersion`、已安装包名与清单、非管理员身份及随附工具链为准。
2. `stage.mjs` 仍按已审查的 Tasks 清单核对主包和六包，保留真实依赖图和选用顺序；从选择中去掉 Cindy 和自动服务管理器，在全新隔离补丁显式禁用二者、CUA 及遥测。不复制真实配置、服务清单、凭据、用户数据或安装树。只带入审查过的依赖声明、锁和工作区设置。宿主、调试均仅限动态回环端口。
3. **在安装之前**将隔离 `dependencies['dsh-better-file-viewer']` 从 `link:` 换成 `file:` 加本次 tgz 的绝对路径，拒绝其余链接。核对归档 SHA-256、包名、版本、精确 `engines.dsh` 和 `exports['./client']`。用随附 pnpm 独立 store/cache、`--ignore-scripts` 安装。检查锁差异仅涉及 BFV，`isolated`、`autoInstallPeers: false`、六条 hoist 与七包均不变。真实路径须在隔离目录内。将 BFV 作为第八个资产追加到 `prepared.json`，`clientPath` 为 `client.js`，不是七包的 `lib/client.js`。`clientSha256` 取自验收归档内原始文件。四个懒加载文件核对包内字节，不打开预览。
4. `audit-native.mjs` 的预期集合为七包加 BFV。运行器以同一排除规则核对选择顺序。先执行离线 `verify`，人工复核准备结果，再执行原生运行器。下面为适配后的参数约定；所有路径、真实 GUI 保护端口和本次授权须重新取得。**只有明确允许本次官方同值登记**、用户及有效 `dsh:` 处理器精确指向签名 EXE 加 `"%1"`、无覆盖时才可传授权开关。任何差异立即停止，禁止主动写入或恢复注册表。

```powershell
# 在私有脚本根目录；$node 为已安装 Desktop 随附 Node，$tasks 为同版七包目录。
$stage = & $node scripts/desktop-gate/stage.mjs $tasks $Package $Hash
if ($LASTEXITCODE) { throw 'stage failed' }
$run = $stage[-1]
& $node scripts/desktop-gate/audit-native.mjs verify $run
if ($LASTEXITCODE) { throw 'offline mismatch' }
# 完成上述人工核对与授权检查后单独执行：
./scripts/desktop-gate/run-native-gate.ps1 -RunDirectory $run -ProductionPort $livePort `
  -AuthorizeSameValueProtocolRegistration -TimeoutSeconds 90
```

### 如何认定启动成功

仅启动已安装的官方程序。隔离 HOME、AppData、DSH_HOME、临时目录、会话和 Electron user-data；仅允许为观察器重载一次隔离渲染器。确认 `dsh-app://app/`、Desktop preload、live loader、侧栏、layout、Session、Workspace、conversation 及八个 Client 实际激活，BFV 初始化无错，运行构建号与候选一致。对八个实际 `dsh-app://app/plugins/…` 响应检查 200 和 SHA-256：按维护脚本去除 loader 的 source map / URL 包装，以原始客户端规范化末尾换行并加 `;\n` 计算预期可执行摘要，不能直接把 tgz 哈希当响应哈希。不得有加载失败、启动错误或原生侧栏重复接管。

`browser-result.json`（原生渲染器）与 `result.json` 均须 PASS；`ownedJobEmpty` 为真，`remainingListeners` 为空，`productionListenerUnchanged`、`protocolValuesUnchanged`、`carrierUnchanged` 均为真。失败也仅清理自己的 Job，禁止按名称杀进程、重启用户实例或修改真实安装。保存脱敏 `validation.json`，不公开原始日志、Registry 快照或真实路径。启动通过后直接使用同一归档发布；变更包内字节须重新冻结并启动验证。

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

维护者明确要求将当前最新版发布到 npm，原包名保持 `dsh-better-file-viewer`，公开访问、正式版本使用 `latest`。第三方公开再分发许可见第 2 节；保留精确的目标宿主版本。React 和宿主模块由 DSH Client loader 提供，不新增会触发 npm 自动安装的宿主 peer；构建依赖仅留在 devDependencies。鉴权复用维护者已有 npm 登录，不保存凭据到仓库。发布前必须核对账号及远程版本；权限或网络错误不能当成版本不存在。

各渠道独立授权并分别记录；开发链接版不能替代本次 tgz 的干净安装/冷启动验收，未测项保留披露。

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
构建结果：
包内容审计：
原生冷启动、激活与响应摘要、隔离清理（功能和外观留给用户）：
GitHub 状态、公开 URL、独立下载 SHA：
npm 上传结果 / registry 可见状态 / 下载完整性状态（三者分别记录，不等待分发）：
市场状态（未更新、待审也要如实写）：
真实 Profile 是否另行升级 / 回滚目标：
```

最终只在对应证据齐备后使用“已发布”“已安装”“用户实测通过”等措辞。发布与升级真实 Profile 是两件事；发布成功不自动触发重装或重启。

## 6.1 npm 发布路径（2026-12-25 起）

npm 发布走 GitHub Actions 可信发布（OIDC），不使用 npm token，也不要用本机 `npm publish`。workflow 为 `.github/workflows/publish.yml`，在 `main`：

- 推送 `v<package.json version>` tag：先验证，再正式发布。**已有 tag 不要移动**（例如 `v0.1.23` 指向早于 workflow 的提交）；需要重发新版本时升版本号。
- 手动运行（workflow_dispatch）：默认只验证；显式选 `publish=true` 才发布。

发布前 workflow 跑的门禁：tag 与版本号一致 → `pnpm install --frozen-lockfile --ignore-scripts` → 关闭换行转换并恢复检出 → `pnpm run vendor` → `pnpm run build` → `git diff --exit-code`（构建产物必须与提交逐字节一致）→ `pnpm test` → `pnpm run test:host-contracts` → npm OIDC 预检 → `npm publish --provenance`。

**发版步骤**：

```bash
# 1. 代码已提交在 main，版本号、DIAGNOSTIC_BUILD、变更说明已同步
# 2. 只验证一次
gh workflow run publish.yml --repo chanyuenpang/dsh-better-file-viewer --ref main -f publish=false
gh run watch <run-id> --repo chanyuenpang/dsh-better-file-viewer
# 3. 按第 5 节做原生 Desktop 冷启动门禁（是否必须见第 7 节的“待定”）
# 4. 打 tag 正式发布
git tag -a v<版本> -m "Release <版本>" && git push origin v<版本>
#    或在 main 上手动运行并选 publish=true：
#    gh workflow run publish.yml --repo chanyuenpang/dsh-better-file-viewer --ref main -f publish=true
# 5. 等运行结束，日志里必须有 "+ dsh-better-file-viewer@<版本>"
# 6. 核对 registry（约 12 MB 的包，发布后本例等了约 8 分钟才可见）
npm view dsh-better-file-viewer dist-tags.latest dist.integrity
# 7. 从 registry 干净安装一次：新目录里 npm install dsh-better-file-viewer@<版本>，核对入口与 chunk 文件齐全
# 8. 按第 6 节更新 GitHub Release
```

**npm 可信发布连接的规矩**：连接为 GitHub Actions · `chanyuenpang/dsh-better-file-viewer` · `publish.yml`。新建后是 *Pending validation*，必须在页面给出的期限内（约两天）成功发一次，否则 *Expired*、CI 的 OIDC 交换被拒。在 npm 上新建、修改、删除连接每次都要账号本人过两步验证，**等页面回到包的 Settings 页并看到连接在列表里**才算存上。

**本机 npm token 只是备用**：npm 已明示 2027 年 1 月起吊销绕过两步验证的 token，不要依赖它发版。

## 7. 0.1.23 的 npm 发布记录（2026-12-25）

- npm 发布改由 `.github/workflows/publish.yml` 通过 GitHub Actions 可信发布（OIDC + provenance）完成：运行 [51779219040](https://github.com/chanyuenpang/dsh-better-file-viewer/actions/runs/51779219040)，在 `main` 的 `f645c8d` 上手动触发并选择发布，产物为 `+ dsh-better-file-viewer@0.1.23`。工作流跑了第 3–4 节的构建（vendor → build → 构建产物与提交逐字节一致 → `test` → `test:host-contracts`）。
- **这一版没有做第 5 节的原生 Desktop 冷启动门禁**：维护者于 2026-12-25 决定直接发布，本文据此记录，不把该门禁记为已通过。GitHub Release `v0.1.23` 的附件早于本次（2026-12-18）发布，本次没有改动它。
- **以后发版要不要补这项门禁：待定。** 补的话需要：从 Better Tasks 同版本检出复制 `scripts/desktop-gate/` 到私有目录并为本仓库适配（stage 清单加 BFV、隔离补丁里禁用 Cindy 与自动服务管理器等）、同版本的七包目录、签名的已安装 Desktop，以及“同值协议登记”授权；然后先跑离线 `verify`，再跑原生运行器，`result.json` 与 `browser-result.json` 都须 PASS。
- registry：`dsh-better-file-viewer@0.1.23`，`latest`，integrity `sha512-mHZ3ViFEhG8vuVQjpDs/5XUhzZ2OWzGFDYJryjFAZk9Wc2fV1hxDSq6rIexEYU8u8sOUw5jMMIkJGoWHy+z8qg==`，shasum `7040fd212150907b1af3989e071ff40a8be442dc`，发布于 `2026-12-25T11:47:36Z`。从 registry 干净安装到新目录：16 个文件齐全，`index.js` 与 `client.js` 语法检查通过；未在 DSH 中加载验证。

## 8. 0.1.24 的发布记录（2026-12-27）

- **门禁已补做**：第 7 节“待定”的原生 Desktop 冷启动门禁在本次发版执行并通过，流程按第 5 节（Better Tasks 的 `scripts/desktop-gate/` 私有副本适配：Tasks 七包 + BFV 作为第八个资产，Cindy 与自动服务管理器显式禁用）。安装版 Desktop `0.3.0-rc.5`（`DeepSeek Harness.exe` `D7A480E6…`、`resources/app.asar` `DCBA596D…`，签名有效），随附 Node 24.22.3 / pnpm 11.28.5。候选 tgz SHA-256 `ef50e3aee92ba4ca1f220ebf5271d730bd7e4c6a8e42027820e85dc9a28392de`；运行 `run-20261227T100340Z-c16bbf`：渲染器 `dsh-app://app/`，105 个 Client 激活，8/8 实际响应摘要匹配，浏览器错误 0，Job 已空、残留监听 0，协议登记、真实监听与载体未变。198 项测试与 rc.5 宿主合同检查通过。
- 源码：`09f7c8a`（main），annotated tag `v0.1.24`。基于 `cb0bd9e`（0.1.23 + 可信发布 workflow），与 12-25 离线候选相比只改了 README/RELEASING 的候选措辞；主入口与四个分块逐字节一致。
- npm：tag 推送触发 [publish.yml 运行 52092332515](https://github.com/chanyuenpang/dsh-better-file-viewer/actions/runs/52092332515)，构建产物与提交逐字节一致，OIDC 交换成功，`+ dsh-better-file-viewer@0.1.24` 于 `2026-12-27T10:07:35Z`，provenance 已入 transparency log。registry 已可见：`latest` → `0.1.24`，integrity `sha512-dzWFNZXVgCL/72KZzOKdqv03PM1KZI0qvL+OwagB307OfAOxOr29Bj5PPLTbIMWRwTFejh0MVMc6B64ZOnGNZA==`，shasum `e974a48037d14b109de12d3a3a86b30b1f87645d`。从 registry 干净安装到新目录：16 个文件齐全，`client.js` 与门禁归档一致，入口语法检查通过（npm 包内 `package.json` 仅多出被 pnpm pack 剥离的 `packageManager` 字段）。
- GitHub Release [`v0.1.24`](https://github.com/chanyuenpang/dsh-better-file-viewer/releases/tag/v0.1.24)：先 draft 上传同一 tgz 与 `SHA256SUMS.txt`，核对资产名与服务端 digest 后公开；匿名下载副本 SHA-256 与验收包一致（本机网络加速器无法连接 `release-assets.githubusercontent.com`，核验改用 DoH 解析的真实 IP 直连完成）。
- 未执行：真实 Profile 升级或重启（另行授权）；功能与外观验收留给用户。

## 9. 0.1.25 的发布记录（2026-12-28）

- 目标：官方 npm `latest` 与 `next` 均已指向 **0.4.0-rc.1**，本机签名 Desktop 也已自动更新到该版（`DeepSeek Harness.exe` `F6516787…`、`resources/app.asar` `B641E389…`，`app-update.yml` 不变）。适配内容见 `b8271b2` 提交说明：`WorkspaceLocation`、`remote:workspaceFiles`、上游移除源码预览分块。2026-12-27 晚另一会话已完成源码适配、打包并在本机恢复（候选 tgz `5af8a5c1…`）；本轮补做：把三条停留在 0.3 锚点的测试（isolation/wheel-zoom）更新到 0.4 锚点（198/198 通过），文档改为发布态，`publishConfig.tag` 按本文第 7 节“正式版本使用 latest”从临时的 `next` 改回 `latest`（next-only 不推 latest 的前提已不成立：0.4.0-rc.1 就是官方 latest）。
- 原生门禁（第 5 节）：`run-20261228T023916Z-2b21e2`，Tasks 0.5.5 七包 + BFV 0.1.25（`e240938d7ff4e016f7d45b3d287155db460b5a4efac3491ec52616f9fd983551`）8/8 响应匹配，107 个 Client 激活，零错误，Job 清空、残留监听 0，协议登记/真实监听/载体未变。随附 Node 24.22.3 / pnpm 11.28.5；重建产物与提交逐字节一致。
- 源码：`b8271b2`（main），annotated tag `v0.1.25`。
- npm：tag 推送触发 [publish.yml 运行 52211228294](https://github.com/chanyuenpang/dsh-better-file-viewer/actions/runs/52211228294)，产物一致、测试与合同通过，OIDC 交换成功，`+ dsh-better-file-viewer@0.1.25` 于 `2026-12-28T02:42:25Z` 以 `latest` 发布，provenance 已入 transparency log。registry 可见性与干净安装见下方补记。
- GitHub Release [`v0.1.25`](https://github.com/chanyuenpang/dsh-better-file-viewer/releases/tag/v0.1.25)：draft 上传同一 tgz 与 `SHA256SUMS.txt`，服务端 digest 一致后公开；匿名下载副本 SHA-256 一致（仍需 DoH 解析真实 IP 直连绕过本机加速器）。
- 真实 Profile：仍引用 12-27 的候选归档 `5af8a5c1…`（`.local/dsh-releases/bfv-0.1.25/`），与发布版只差 `package.json` 的 publishConfig 与 README/RELEASING，代码逐字节相同；是否换成发布版归档由维护者决定。
## 10. 0.1.26 的发布记录（2026-12-30，rc.2 Web 门禁依据）

- **目标与依据**：官方 npm `latest`=`next` 推进到 0.4.0-rc.2，本机 Desktop 仍为 rc.1（稳定通道已发布 rc.2 安装包，但日常 DSH 不能由本任务重启）。维护者 2026-12-30 决定按参考仓库 Cindy 的流程（`tools/verify-dsh-release.mjs`：精确版本 DSH 装进一次性运行时，全新 home/profile 原生 `plugin add`、合成、回环 Web 激活）先行发布，第 5 节的 Desktop 原生冷启动待本机升级后补做。验证器为 `.local/rc2-release-20261230/verify-web-rc2.mjs`（照 Cindy 工具改写），证据在 `.local/rc2-release-20261230/web-gate/`。
- **源码**：`a24d58a`（tag `v0.1.26`，基于候选提交 `85c37e3` 的 rc.2 重固定 + 发布态文档）。npm 由 main `118fce7` 的可信发布工作流构建：tag 推送触发的运行 [52689062987](https://github.com/chanyuenpang/dsh-better-file-viewer/actions/runs/52689062987) 在 `pnpm install --frozen-lockfile` 失败——pnpm 11 的 `minimumReleaseAge` 拒绝了锁里两个发布不满一天的 rc.2 工具依赖，本地能过只因有一份未跟踪的 `pnpm-workspace.yaml` 写了精确版本的排除；把该文件提交后以 `workflow_dispatch publish=true` 重跑 [52690104451](https://github.com/chanyuenpang/dsh-better-file-viewer/actions/runs/52690104451) 成功（产物一致、198 测试、合同、OIDC），`+ dsh-better-file-viewer@0.1.26` 于 `2026-12-30T05:54Z` 以 `latest` 发布，provenance 入 transparency log。tag 未移动。
- **rc.2 Web 门禁**（发布归档 `8ccc8cd28139f00f384f1fae1d5ab9fa206bbe60d95b568ebee0f9bd2ea0fc95`）：Node 24.22.3，`@deepseek-ai/dsh@0.4.0-rc.2` 全新 home/Web profile，原生 `plugin add`，合成列出 bundle，15 个安装文件与归档一致，无 profile 本地 DSH 核心 SDK，回环 Web 启动后页面列出本模块，Host 无插件树错误。**未证明 Desktop 渲染器已启动**。
- registry：`latest` → 0.1.26，integrity `sha512-8Zqwa8Ik70hySd3bGWiKkF5Dgbx31yrQ9pUT4VN5xjBcAPzbTwTya3XG0JkXdNEtSdedD/ebKgvOP9FL3SGcOw==`，shasum `aa043803a0868577c205adc9d5a67b0ebac37cc9`；干净安装 15 文件，JS 与归档逐字节一致，四份文本文件仅 CRLF（CI 检出换行）。
- GitHub Release [`v0.1.26`](https://github.com/chanyuenpang/dsh-better-file-viewer/releases/tag/v0.1.26)：draft 上传同一 tgz 与 `SHA256SUMS.txt`，服务端 digest 一致后公开；匿名下载副本（DoH 直连）SHA-256 一致。
- 真实 Profile：仍为 rc.1 Desktop + Viewer 0.1.25（候选归档），未改动。下次本机升级到 rc.2 后补做第 5 节门禁并在此追加结果。- **Desktop 门禁已于 2026-12-30 补做**：维护者把本机 Desktop 升级到 rc.2（载体 `DeepSeek Harness.exe` `FB6A8253…`、`app.asar` `D2BE2659…`，签名有效）后，同一份 0.1.26 归档（`8ccc8cd2…`）与 Tasks 0.5.7 七包在已安装 rc.2 上隔离冷启动 `run-20261230T074522Z-88ee3e` PASS：8/8 响应匹配、107 个 Client 激活、零错误，Job 清空、残留监听 0，协议登记/真实监听/载体未变（加 services-manager 启用态 `run-20261230T074659Z-ea3fb8` 9/9 PASS）。脱敏证据 `.local/rc2-release-20261230/desktop-gate/`。
- **正式 Profile 已切到 0.1.26**（维护者授权）：备份 `%LOCALAPPDATA%\DSH-Profile-Backups\20261230-rc2-before-restore`（6 份配置 + 9 份旧归档）后，用 Desktop 随附 pnpm 在 Profile 目录把 Viewer / Tasks / 六个 fork 换到 rc.2 归档（+9 −9），安装字节与归档一致，bundles 列表与 cordis 配置不变；Host 热加载后 `list_bundles` 的 `incompatible-version` 消失，无需重启。归档放在 `.local/dsh-releases/bfv-0.1.26/`。
