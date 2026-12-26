# demo — guoapp 站源模块骨架

可直接安装的模块骨架，改两处（`SITE` 配置 + `RE` 正则）就能适配真实站点。

| 文件 | 作用 |
| --- | --- |
| `manifest.json` | 清单：`id` / `hosts`（请求白名单）/ `capabilities` |
| `main.js` | 全部逻辑，导出 5 个同步函数 |
| `.github/workflows/module.yml` | 打 `v*` 标签即自动发版 |

## 待补

仓库缺少 `LICENSE`（上架要求 GPL-3.0，且须与 template 一致）：

```bash
curl -o LICENSE https://raw.githubusercontent.com/guoapp-modules/template/main/LICENSE
```

## 改法

1. `manifest.json`：`id` 改成仓库名（小写字母、数字、`_`、`-`，≤32 字符，须与文件夹/仓库同名）；`hosts` 只填模块自己要请求的域名；不写搜索就删掉 `capabilities`。
2. `main.js`：顶部 `SITE`（baseUrl、UA、每页条数）与 `RE`（照着真实 DOM 改正则）。
3. 其余逻辑不用动：抓 HTML → 正则抠字段 → 拼成宿主认得的标准对象。

## 本地调试

```bash
# 官方工具，访问真实站点并打印每个请求/响应
git clone https://github.com/Xanerix/guoapp && cd guoapp/native
go run ./cmd/moduletool -trace ./trace ../<模块目录> catalog
go run ./cmd/moduletool ../<模块目录> detail 1001
go run ./cmd/moduletool -raw ../<模块目录> play demo:1001 2
```

也可以打包 zip 后在应用内「我的 › 模块 › 手动 › 选择本地文件」安装，同 `id` 覆盖旧版本，不用重启。

## 发版

```bash
git tag v1.0.1 && git push origin main v1.0.1
```

CI 校验清单格式、仓库名与 `id` 一致、`main.js` 语法，并拒绝压缩/混淆代码（单行 ≤1000 字符），通过后自动出 Release。上架到应用内商店见 [guoapp-modules/index](https://github.com/guoapp-modules/index)。

## 硬约束

- 函数必须同步返回，不能 `async`。
- 运行环境是 goja：没有 `fetch`、`URL`、`Buffer`、`atob`，用 `host.*`。
- 只能请求 `hosts` 里的域名（播放地址不受此限）。
- 剧和分集的 `id` 会写进用户追剧/记录/下载，发布后不能改格式。
- 同一模块有多个互不共享变量的实例并发执行；跨调用状态用 `host.loadState` / `host.cacheSet`，读改写包在 `host.exclusive(fn)` 里。
- 出错就 `throw new Error("站点名 + 原因")`，宿主会显示给用户，不要静默返回空。
