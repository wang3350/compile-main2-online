# 部署到 Render（免费档）——5 分钟

这个文件夹是**可直接部署**的精简版本（不含 cloudflared、测试脚本、抓取留档）。

## 步骤

### 1. 上传到 GitHub

1. 解压本压缩包，得到 `server.js / game.js / data.js / package.json / render.yaml / public/` 等文件。
2. 打开 <https://github.com/new> 新建仓库（名字随意，Private 也可以），**不要**勾选 README。
3. 进入新仓库 →「Add file」→「Upload files」→ 把解压出来的**所有文件和 `public` 文件夹**一起拖进去 →「Commit changes」。

> 只用网页上传即可，不需要装 Git。

### 2. 在 Render 创建 Blueprint

1. 打开 <https://dashboard.render.com/blueprints> →「New Blueprint Instance」。
2. 连接你的 GitHub，选择刚才的仓库。
3. Render 会自动读取 `render.yaml`，点「Apply」。
4. 等 1–3 分钟，状态变成 **Live**，域名形如 `https://compile-main2-xxxx.onrender.com`。

### 3. 开局

双方都打开这个 `onrender.com` 地址：一方创建房间，把邀请链接发给另一方，两人都点「准备开始」即可。

## 需要注意

- **免费实例 15 分钟无访问会休眠**：再次打开需要 20–40 秒冷启动；休眠或重新部署都会**清空内存里的房间**，进行中的对局会丢失（本服务不使用数据库）。
- 不需要配置任何环境变量；Render 会自动注入 `PORT`，服务监听 `0.0.0.0`。
- 健康检查路径：`/healthz`。
- 如果以后绑定了自定义域名，可在 Render 的 Environment 里加 `PUBLIC_URL=https://你的域名`，界面顶部就会显示该地址。
- 代码更新：重新在 GitHub 提交，Render 会自动重新部署。
- 查看日志：Render 控制台 → 你的服务 → Logs。

## 本文件夹里有什么

```
server.js      HTTP + SSE 服务器（房间、座位、准备/结束投票、静态文件）
game.js        游戏引擎（轮抽、回合、编译、卡牌效果、胜负）
data.js        72 张卡牌 + 12 协议
public/        前端：对局界面、规则书、卡牌图鉴
package.json   启动脚本与 Node 版本要求
render.yaml    Render Blueprint（免费档、新加坡区、健康检查）
Dockerfile     备用：也可用 Docker 部署到别处
```
