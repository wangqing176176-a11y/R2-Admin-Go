import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const rows = require("emoji-datasource-twitter/emoji.json");
const picker = structuredClone(require("@emoji-mart/data/sets/15/twitter.json"));
const index = {};
const normalize = value => value.toLowerCase().split("-").filter(part => part !== "fe0f").map(part => part.replace(/^0+(?=.)/, "")).join("-");
for (const row of rows) {
  for (const item of [row, ...Object.values(row.skin_variations || {})]) {
    if (item.has_img_twitter !== false) index[normalize(item.unified)] = [item.sheet_x, item.sheet_y];
  }
}
const cols = Math.max(...Object.values(index).map(([x]) => x)) + 1;
const rowsCount = Math.max(...Object.values(index).map(([,y]) => y)) + 1;
picker.sheet = { cols, rows: rowsCount };
for (const emoji of Object.values(picker.emojis)) {
  emoji.skins = emoji.skins.filter(skin => {
    const coords = index[normalize(skin.unified)];
    if (!coords) return false;
    [skin.x, skin.y] = coords;
    return true;
  });
}
fs.writeFileSync("public/emoji/picker.json", JSON.stringify(picker));
fs.writeFileSync("lib/emoji/sprites.json", JSON.stringify({cols, rows: rowsCount, index}));
fs.copyFileSync("node_modules/emoji-datasource-twitter/img/twitter/sheets-256/64.png", "public/emoji/twitter-16.png");
for (const locale of ["en", "zh", "ja", "de", "ru"]) {
  fs.copyFileSync(`node_modules/@emoji-mart/data/i18n/${locale}.json`, `public/emoji/${locale}.json`);
}
fs.copyFileSync("node_modules/emoji-datasource-twitter/LICENSE", "public/emoji/emoji-data-LICENSE.txt");
fs.copyFileSync("node_modules/emoji-mart/LICENSE", "public/emoji/emoji-mart-LICENSE.txt");
const zhTW = {
  search: "搜尋", search_no_results_1: "找不到表情", search_no_results_2: "沒有符合的表情",
  pick: "選擇表情…", add_custom: "新增自訂表情",
  categories: { activity: "活動", custom: "自訂", flags: "旗幟", foods: "食物與飲品",
    frequent: "最近使用", nature: "動物與自然", objects: "物品", people: "表情與人物",
    places: "旅行與地點", search: "搜尋結果", symbols: "符號" },
  skins: { choose: "選擇預設膚色", "1": "預設", "2": "淺色", "3": "較淺", "4": "中等", "5": "較深", "6": "深色" },
};
fs.writeFileSync("public/emoji/zh-TW.json", JSON.stringify(zhTW));
console.log({cols, rows:rowsCount, count:Object.keys(index).length});

fs.mkdirSync("public/emoji/categories", {recursive:true});
const categoryImages = {people:"1f600", nature:"1f431", foods:"1f34e", activity:"26bd", places:"2708-fe0f", objects:"1f4a1", symbols:"2764-fe0f", flags:"1f3f3-fe0f"};
for(const [category,code] of Object.entries(categoryImages)){
  fs.copyFileSync(`node_modules/emoji-datasource-twitter/img/twitter/64/${code}.png`,`public/emoji/categories/${category}.png`);
}
