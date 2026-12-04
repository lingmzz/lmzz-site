# lmzz-site

`lmzz-top` 是一个藏着 9 个游戏的网页盲盒。打开首页会随机出现一种伪装页面。找到彩蛋后，可以从页边的「索引」重玩已收录的游戏，或选择「切换页面」去发现下一个。发现和通关记录保存在当前浏览器。[打开游戏合集](https://lmzz.top/)

## 游戏列表

| 游戏 | 入口参数 |
| --- | --- |
| [404 升维打砖块](./lmzz-top/games/breakout) | `?game=breakout` |
| [这里什么都没有](./lmzz-top/games/nothing) | `?game=nothing` |
| [卡在 99% 的加载条](./lmzz-top/games/loading99) | `?game=loading99` |
| [别碰我的光标](./lmzz-top/games/cursor) | `?game=cursor` |
| [同意所有 Cookie](./lmzz-top/games/cookie) | `?game=cookie` |
| [用户协议速降道](./lmzz-top/games/tos) | `?game=tos` |
| [修好 HTTPS 锁](./lmzz-top/games/ssl) | `?game=ssl` |
| [503 叠服务器机柜](./lmzz-top/games/stack) | `?game=stack` |
| [搜索框 3D 弹珠台](./lmzz-top/games/pinball) | `?game=pinball` |

## 本地运行

准备好 Git、Node.js 和 npm。游戏合集使用 Vite 和 Three.js，只需启动一个项目。

```bash
git clone https://github.com/lingmzz/lmzz-site.git
cd lmzz-site/lmzz-top
npm ci
npm run dev
```

用支持 WebGL 的浏览器打开终端显示的本地地址。想直接打开某个游戏时，在首页地址后加上表里的入口参数。

## 构建和预览

在 `lmzz-top` 目录运行以下命令。构建结果在 `dist/`，第二条命令可以在本地预览构建版。

```bash
npm run build
npm run preview
```
