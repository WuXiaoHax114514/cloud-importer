# CloudImporter · 云端导入器

给网易《我的世界》基岩版「跑路科技」JS 环境用的云端取建筑小工具：把云端的建筑 JSON 直接下载进 `BuilderMaster/build/`，放置交给 BuilderMaster。

## 它做什么

- 聊天栏 `!ci` 打开面板，列出云端建筑库
- 点一个建筑 → 下载 → 校验是不是合法蓝本 JSON → 存成 `BuilderMaster/build/<建筑名>.json`
- BuilderMaster 在线时可按提示直接接着导入
- `!ci <url>` 直接下某个直链，`!ci lib` 刷新库，`!ci help` 看帮助

## 它不做什么

- 不连服务器、不需要手机号 / Cookie / 授权，不发任何游戏命令
- 不解析方块，放置全部由 BuilderMaster 负责
- 只接受 BuilderMaster 的 JSON 骨架，`.schem` / `.mcstructure` 这类二进制暂不支持

## 安装

1. 把 `CloudImporter.js` 放进存档 `resources/script/`，与 `BuilderMaster.js` 同目录
2. 重进世界
3. 聊天栏输入 `!ci`

## 库格式

`library.json`：

```json
{
  "items": [
    {
      "name": "建筑名",
      "url": "https://…/house.json",
      "size": 20480,
      "author": "作者",
      "note": "备注"
    }
  ]
}
```

`url` 必须是建筑 JSON 的直链，其余字段只用于展示。

## 站点

- 浏览页：https://wuxiaohax114514.github.io/cloud-importer/
- 云端库：https://wuxiaohax114514.github.io/cloud-importer/library.json
- 脚本：https://wuxiaohax114514.github.io/cloud-importer/CloudImporter.js

## 说明

脚本与网页均为本项目自写。云端取建筑这个方向的思路参考了 proloader（AGPL-3.0），但没有使用其源码，也没有采用它的登录与协议发包实现。