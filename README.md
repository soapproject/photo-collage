# 拼貼相片 · Photo Collage

> 原生 Windows 桌面拼貼相片工具 — Tauri 2 + React 19 + TypeScript

把多張照片拖進來,挑版型、調濾鏡、加文字,匯出指定解析度的 PNG。完全離線,所有運算在本機。

<img width="3839" height="2083" alt="image" src="https://github.com/user-attachments/assets/0a42f6b1-a0c6-49a0-af60-898f9c54449f" />

---

## ✨ 功能

### 照片
- 多檔拖拉匯入(從檔案總管直接拖到任一格)
- 每格獨立 **平移 / 縮放 / 裁切**(滑鼠拖曳 + 滾輪 + 滑桿)
- 90° 旋轉、水平 / 垂直翻轉
- 每格獨立 **邊框 + 陰影**(顏色 / 寬度 / 偏移 / 模糊)
- 7 個 **濾鏡微調**(亮度、對比、飽和度、色相、模糊、復古、灰階) + 8 個一鍵預設(原圖 / 黑白 / 復古 / 冷暖 / 高對比 / 柔和 / 褪色)

### 版型
- **17 種預設版型**:Single / Duo / Triptych / Grid (2×2~3×3) / Big-Left+2 / Magazine / Pinwheel 等
- **自由版型編輯**:加格子、刪格子、拖曳格子邊界調整比例、整格自由移動
- **格子內容互換** — 選中格子拖曳 ⇄ 把手到另一格,兩格照片與其縮放 / 濾鏡 / 邊框整包對調(版面不變)
- 拖曳邊界時自動 snap 到對齊輔助線(畫布中心 / 邊緣 / 其他格邊緣)

### 文字 / 藝術字
- **25 組樣式預設集** — 縮圖牆直接點就套用(沒選文字時點=新增一段已套好樣式的文字)
- 多文字圖層,雙擊原地編輯
- **21 種字型**,分成三組:
  - 系統(微軟正黑體、新細明體、標楷體、Segoe、Impact…)
  - 展示 — 內建 OFL 開源字型:粉圓體(中文)、Anton、Bebas Neue、Alfa Slab One、Bungee、Righteous
  - 手寫 — Lobster、Pacifico、Caveat、Comic Sans
- 完整樣式:大小、粗細、斜體、顏色、對齊、字距、行高、旋轉、透明度
- 效果:**漸層填色**(雙色 + 角度)、**多重描邊**(最多兩圈)、**立體浮雕**(顏色 / 厚度 / 方向)、陰影 / 發光、底色條
- 移至前 / 後、Delete 刪除

> 預覽(DOM)與匯出(Canvas)是兩套渲染,共用 `src/textStyle.ts` 的繪製順序規格,
> 漸層角度換算有單元測試(`npm test`)釘住,避免「預覽好看、匯出跑掉」。

### 畫布
- 7 種比例(1:1 / 4:3 / 3:4 / 16:9 / 9:16 / 3:2 / 2:3)
- 自訂寬高(64 ~ 8000 px)、寬高互換
- 即時尺寸顯示
- 圓角 / 間距 / 背景色
- 一鍵「回到預設畫布」

### 工作流
- **Undo / Redo**(Ctrl+Z / Ctrl+Y),100 步歷史,連續操作自動合併
- **記住上次設定** — 畫布(比例 / 寬高 / 間距 / 圓角 / 背景)、版型(含手動拖過的格子幾何)、
  自訂格線欄列、「全部顯示原圖」、圖形樣式,關掉重開直接接續,不用每次重調
- **PNG 匯出** — 走 Tauri 存檔對話框,直接照畫布尺寸輸出
- **GIF 匯出(動圖)** — 格子裡有 GIF / 動態 WebP / APNG 時出現「⤓ 匯出 GIF」:
  - 每個動圖照**自己原本的節奏**播,靜態照片停在畫面上;總長取各動圖循環的最小公倍數,
    整圈收尾不跳(超過 15 秒則用最長那個,會標示接縫處會跳一下)
  - 設定**檔案大小上限**(預設 10 MB),超過就自動縮解析度重壓 — 只縮尺寸,不跳幀、不改節奏
  - 全域調色盤 + 有序抖色:漸層不出現色帶、靜態區不閃爍
  - 匯出中可取消,完成後顯示實際尺寸 / 大小 / 幀數 / 秒數

> 設定存在 localStorage。Tauri 的 WebView2 以 bundle identifier 為 key 保留資料,
> 所以桌面版重開也還在;`tauri dev` 與打包版是不同 origin,兩邊各自獨立。
> 綁定當下照片的東西(濾鏡、邊框、陰影)刻意不記 — 重開後照片本來就不在了。

---

## 🚀 快速開始

### 環境需求
- **Node** 24+
- **Rust** 1.95+(`winget install Rustlang.Rustup`)
- **Visual Studio Build Tools 2022** + Desktop development with C++ workload
- Windows 10/11(WebView2 內建)

### 開發
```powershell
npm install
npm run tauri:dev
```

第一次 `tauri:dev` 會編 ~389 個 Rust crate,大約 5–10 分鐘;之後增量很快。

### 打包成安裝檔
```powershell
npm run tauri:build
```

輸出在 `src-tauri/target/release/bundle/`:
- `msi/` — Windows MSI 安裝檔
- `nsis/` — NSIS .exe 安裝檔

---

## 🛠 技術棧

| 層 | 工具 |
|---|---|
| Desktop 殼 | Tauri 2(Rust) |
| 前端 | React 19 + TypeScript + Vite 8 |
| 匯出 | Canvas 2D API(自寫 exporter,不依賴 html-to-image) |
| 動圖 | WebCodecs `ImageDecoder` 拆幀 + `gifenc`(Web Worker 編碼) |
| 檔案存取 | tauri-plugin-dialog + 自訂 Rust 命令(base64 解碼 + std::fs::write) |
| 圖示 | @resvg/resvg-js 渲 SVG → tauri icon 生整套 |

---

## 📁 專案結構

```
photo-collage/
├─ src/                          React 前端
│  ├─ App.tsx                    主 shell + 狀態 + history
│  ├─ types.ts                   型別、字型、比例、濾鏡預設
│  ├─ layouts.ts                 17 種預設版型
│  ├─ resize.ts                  邊界 / 自由 resize 演算法
│  ├─ prefs.ts                   localStorage 偏好設定(載入時驗證 + 範圍夾限)
│  ├─ aspect.test.ts             畫布比例 chip 高亮容差的單元測試
│  ├─ textStyle.ts               文字繪製順序規格(DOM / Canvas 共用)
│  ├─ textStyle.test.ts          漸層角度、圖層順序、縮放的單元測試
│  ├─ textPresets.ts             25 組文字樣式預設集
│  ├─ fonts.css                  內建 OFL 字型的 @font-face
│  ├─ exportCanvas.ts            Canvas 匯出器(照片 / 變形 / 文字);PNG 與 GIF 共用
│  ├─ animation.ts               動圖偵測 + 按需取幀(ImageDecoder)
│  ├─ gifTimeline.ts             多動圖合成時間軸(LCM / 換幀點合併)+ 測試
│  ├─ gifExport.ts               GIF 匯出流程(調色盤 / 抽樣估大小 / 縮解析度重壓)
│  ├─ gif.worker.ts              GIF 編碼 worker(gifenc)
│  ├─ gifDither.ts               Bayer 有序抖色 + 測試
│  └─ components/
│     ├─ PhotoCell.tsx           單格 pan/zoom/crop/旋轉/翻轉/resize
│     ├─ LayoutPicker.tsx        版型 thumbnails
│     ├─ FilterPanel.tsx         濾鏡(預設 + 滑桿)
│     ├─ CellStylePanel.tsx      邊框 + 陰影
│     ├─ TextLayer.tsx           文字圖層(拖曳 + 編輯)
│     ├─ TextPaint.tsx           文字效果 DOM 渲染(畫布圖層與縮圖共用)
│     ├─ TextPanel.tsx           文字編輯器 + 樣式預設集縮圖牆
│     └─ Dropzone.tsx            初始拖拉區
├─ src-tauri/                    Rust + Tauri 設定
│  ├─ Cargo.toml
│  ├─ tauri.conf.json
│  ├─ icons/                     Windows / macOS / iOS / Android 整套
│  └─ src/
│     ├─ main.rs
│     └─ lib.rs                  save_png / save_gif 命令
├─ scripts/
│  └─ make-test-gifs.py          產生 GIF 匯出自測素材(輸出到 test-assets/,不進版控)
├─ public/
│  ├─ favicon.svg                Tab icon (master,也是 Tauri icon 的源檔)
│  └─ fonts/                     內建 OFL 字型 + OFL.txt 授權說明
```

---

## 🎨 自訂 icon

要換 icon 編輯 `public/favicon.svg`,然後跑:

```powershell
node -e "const fs=require('fs');const{Resvg}=require('@resvg/resvg-js');const svg=fs.readFileSync('public/favicon.svg');fs.writeFileSync('icon-1024.png',new Resvg(svg,{fitTo:{mode:'width',value:1024}}).render().asPng())"
npx @tauri-apps/cli icon icon-1024.png
rm icon-1024.png
```

之後 `npm run tauri:dev`(可能要 touch 一下 `src-tauri/build.rs` 強制 rebuild)。

---

## 📜 License

MIT

內建字型另循 **SIL Open Font License 1.1** — 清單與版權聲明見 `public/fonts/OFL.txt`。
