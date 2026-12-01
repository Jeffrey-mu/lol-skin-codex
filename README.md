# 符文之地皮肤图鉴 · SKIN CODEX

一个参考「1 in 100 Billion」收集玩法做的英雄联盟皮肤收集小游戏。

![游戏预览](assets/preview.jpg)

打开 `index.html` 就能玩，不需要构建：

```bash
open index.html
# 或者
python3 -m http.server 8080
```

> 如果浏览器限制 `file://` 下的脚本，起一个静态服务器即可。

## 玩法

- **海克斯宝箱**：单抽 / 十连，随机获得一款英雄联盟官方皮肤。
- **图鉴**：收录当前数据版本的全部 **1,972 款皮肤**、173 位英雄。
- **稀有度**：普通 / 稀有 / 史诗 / 传说 / 神话 / 至臻，使用 Riot 客户端数据中的皮肤稀有度分类。
- **重复分解**：重复皮肤自动转为橙色精粹，可在皮肤详情里合成指定皮肤。
- **收藏**：收藏喜欢的皮肤，按稀有度、英雄、系列、拥有状态筛选和搜索。
- **成就**：收藏、开箱、稀有度、英雄数量等 15 项里程碑。
- 进度保存在浏览器 `localStorage`，键名 `lol-skin-codex-v1`；关于弹窗里可以重置。

## 数据

数据由 `scripts/fetch-data.mjs` 生成：

```bash
node scripts/fetch-data.mjs
```

- **Data Dragon**（Riot 官方静态数据）：英雄名称、皮肤 ID/名称、官方原画、加载图。
- **CommunityDragon**（Riot 客户端游戏数据镜像）：皮肤稀有度、限定标记、皮肤系列、中文描述。

当前数据版本：**16.23.1**，共 **1,972** 款非基础皮肤（不含 7,142 个炫彩）。  
「至臻」档位包含客户端的 Ultimate / Transcendent / Exalted 三类顶级皮肤。

### 图片比例

所有图片都按原图比例显示：

- 皮肤卡、十连小卡、最近获得：Data Dragon `loading`，比例 `308 / 560`。
- 首页展示、单抽翻牌：Data Dragon `centered`，比例 `16 / 9`。
- 皮肤详情：Data Dragon `splash`，比例 `1215 / 717`。

容器使用对应的 `aspect-ratio`，图片使用 `object-fit: contain`，PC 和移动端都不会裁切原画。

## 免责声明

这是非官方粉丝作品，与 Riot Games 没有关联。英雄联盟、皮肤名称、原画等素材版权归 Riot Games 所有。抽卡概率是玩法设计，不代表 Riot 官方掉落率。
