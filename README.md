# CloudImporter · 云端导入器

给网易《我的世界》基岩版「跑路科技」JS 环境用的建筑导入站点。**网页版不需要任何插件**：在浏览器里把建筑文件解析成 BuilderMaster 蓝图，下载后放进 `resources/BuilderMaster/build/` 就能导入。

## 网页版（主入口）

https://wuxiaohax114514.github.io/cloud-importer/

纯前端，文件不上传。支持：

| 格式 | 来源 |
| --- | --- |
| `.schem` | WorldEdit / FAWE（Sponge v1/v2，含方块状态） |
| `.mcstructure` | 基岩版原生结构 |
| `.litematic` | Java 版 Litematica（多区域合并） |
| `.schematic` | 老版 MCEdit / WorldEdit（数字 ID → 现代 ID） |
| `.json` | BuilderMaster 蓝图 / 自定义 palette+blocks |

输出：BuilderMaster 自带格式 DBBuild

```json
{
  "format": "DBBuild", "version": 1, "name": "城堡",
  "size": [宽, 高, 深],
  "palette": [{ "id": "minecraft:stone", "states": {} }],
  "blocks": [[x, y, z, 调色板索引]]
}
```

空气会被丢弃，所以方块数通常比原文件少；认不出的方块单独计数并提示。

## 为什么不能“点一下就进存档”

网页跑在浏览器沙盒里，只能读写用户选中的文件，碰不到游戏存档目录，也没有浏览器接口能往游戏里写方块。能自动的部分都放在网页里了：解析、ID 转换、预览、蓝图生成；剩下“把文件挪进 build 目录”这一步需要本地文件权限。

## 旧版脚本（可选）

`CloudImporter.js` 是之前的游戏内脚本版本（`!ci` 面板，从 `library.json` 拉建筑），保留存档：

- 脚本：https://wuxiaohax114514.github.io/cloud-importer/CloudImporter.js
- 云端库浏览页：https://wuxiaohax114514.github.io/cloud-importer/library.html
- 库文件：https://wuxiaohax114514.github.io/cloud-importer/library.json

## 说明

解析器为本项目自写（NBT 读写、varint、litematic 位压缩解包、legacy 数字 ID 映射）。云端取建筑这个方向的思路参考了 proloader（AGPL-3.0），未使用其源码，也未采用它的登录与协议发包实现。