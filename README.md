# 手勢聖誕樹

用手勢控制的 3D 聖誕樹網頁，以 React、TypeScript、Three.js 和 MediaPipe 製作。

- 直接玩：https://0315huifeng.github.io/gesture-christmas-tree/

## 手勢

| 手勢 | 效果 |
| --- | --- |
| 握拳或捏合 | 聚攏成樹 |
| 張開手掌 | 打散 |
| 張開手掌左右移動 | 旋轉 |
| 張開手掌靠近、遠離鏡頭 | 放大、縮小 |
| 食指繞圈 | 開始或停止下雪 |
| 張開手掌往上托起 | 雪花凝聚成雪人 |

沒有相機也能用按鈕、滑鼠拖曳和滾輪操作。建議使用 Chrome 或 Edge。

相機影像只在瀏覽器內分析，不會錄影或上傳。手勢模型會在開啟相機時從 Google 下載。

## 在自己的電腦執行

需要 Node.js 24。

```
npm install
npm run dev
```

Windows 安裝完套件後，也可以雙擊 `start.bat`。

## 發布

推送到 `main` 後，GitHub Actions 會自動建置並更新網站。
