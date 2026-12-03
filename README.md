# lmzz-site

四个用 Vite 和 Three.js 做的网页小游戏。每个项目都可以单独运行。

## 游戏列表

| 项目 | 玩法 |
| --- | --- |
| [lmzz-breakout](./lmzz-breakout) | 从一张假 404 页面进入 3D 打砖块。点进游戏后按空格发球，一共有 7 关。 |
| [lmzz-cursor](./lmzz-cursor) | 《别碰我的光标》。从空白页开始，移动光标和闪现，躲开追过来的界面元素。 |
| [lmzz-loading99](./lmzz-loading99) | 《卡在 99% 的加载条》。点击进度条进入 3D 跑酷，跳跃和下坠都能用来处理障碍。 |
| [lmzz-nothing](./lmzz-nothing) | 从一句「这里什么都没有」开始的 3D 解谜游戏，共 8 章。 |

## 本地运行

准备好 Git、Node.js 和 npm，再选一个项目启动。下面以打砖块为例。

```bash
git clone https://github.com/lingmzz/lmzz-site.git
cd lmzz-site/lmzz-breakout
npm ci
npm run dev
```

用支持 WebGL 的浏览器打开终端显示的本地地址。想玩另一个游戏时，进入它的项目目录，再运行 `npm ci` 和 `npm run dev`。

## 构建和预览

在任意一个项目目录运行以下命令。构建结果在该项目的 `dist/` 目录，第二条命令可以在本地预览构建版。

```bash
npm run build
npm run preview
```

`lmzz-breakout` 还提供了 `npm run publish:site`，供已有站点 SSH 权限的维护者发布该游戏。[查看发布脚本](./lmzz-breakout/scripts/publish-site.mjs)
