# photo-collage — 給 agent 的工作守則

Tauri 2 + React 19 + TS 的 Windows 桌面拼貼工具。功能總覽與專案結構看 `README.md`;
這份只記「動手前必須知道、從程式碼不容易看出來」的事。

## 指令

| 用途 | 指令 |
|---|---|
| 單元測試(vitest,node 環境,只測純函式) | `npm test` |
| 型別 + 打包前端 | `npm run build`(= `tsc -b && vite build`) |
| Lint | `npm run lint` |
| Rust 檢查 | `cd src-tauri && cargo check` |
| 前端 dev(瀏覽器可開,127.0.0.1:5173) | `npm run dev` |
| 桌面 dev | `npm run tauri:dev` |

宣稱完成前四項(test / build / lint / cargo check)都要綠。

## 架構上的不變式

- **預覽與匯出是兩套渲染**:預覽是 DOM(`PhotoCell` / `TextLayer` / `ShapeLayer`),匯出是
  `src/exportCanvas.ts` 讀 DOM 的 rect、`style.transform`、`style.filter`、computed style 後用 Canvas 重畫。
  改了預覽的視覺(新樣式、新效果),匯出端一定要跟著改,否則「預覽好看、匯出跑掉」。
  文字的繪製順序規格在 `src/textStyle.ts`,兩邊共用。
- **格子順序**:`stage.querySelectorAll('.cell')` 的順序 = `cellStates` 的 index。匯出靠這個對應每格的照片。
- **照片兩個 URL**:`Photo.src` 是長邊 ≤800 的 JPEG 縮圖(預覽用),`fullSrc` 是原檔(匯出 / 選中格用)。
  **動圖例外**:`Photo.animation` 有值時不做縮圖(`src === fullSrc`),否則預覽只剩第一幀。
- **GIF 匯出**(`gifExport.ts`):時間軸純函式在 `gifTimeline.ts`(LCM 總長、換幀點 <20ms 合併);
  全域調色盤 + Bayer 抖色在 worker(`gif.worker.ts` / `gifDither.ts`);先抽 8 幀試壓估大小再正式壓。
  設計與取捨見 `docs/superpowers/specs/2026-12-06-gif-export-design.md`。
  「超標時犧牲解析度、不跳幀不改節奏」是使用者明確的決定,不要改成降幀率。
  匯出期間有全畫面遮罩 + capture 階段攔鍵盤(因為逐幀讀 DOM);新增快捷鍵或浮層時別繞過它。
- **偏好設定**:`src/prefs.ts`,localStorage key `photo-gallery.<name>.v1`,載入時一律驗證 + 夾限。
  綁照片的東西(濾鏡、邊框)刻意不記。
- **存檔**:前端把 data URL 交給 Rust 命令(`save_png` / `save_gif`,`src-tauri/src/lib.rs`)跳對話框寫檔;
  非 Tauri(瀏覽器 dev)時改走 `<a download>`。
- `tauri.conf.json` 設 `dragDropEnabled: false`,檔案拖放走 HTML5 drop 事件。

## 自己驗證(不要等使用者回報)

改匯出或互動相關的東西,用 dev server + 瀏覽器自動化實際跑一遍:

1. `python scripts/make-test-gifs.py test-assets`:產生已知節奏 / 顏色的 GIF、動態 WebP、APNG(`test-assets/` 已 gitignore,
   Vite 會直接 serve `/test-assets/...`)。需要 Pillow。真實素材可另抓公有領域 GIF 放同一夾。
2. 匯入:chrome-devtools 的 `upload_file` 對 dropzone 無效(找不到 multiple input)。改在頁面內
   `fetch('/test-assets/x.gif')` → `new File` → `DataTransfer` → 對 `.dropzone` dispatch `drop` 事件。
3. 匯出結果:DEV 模式下 `window.__photoCollageLastGif = { blob, width, height, frames, totalMs, summary }`。
   用 `ImageDecoder` 解回來,逐幀取樣格子位置的顏色,對照 `gifTimeline` 推算的應有幀。
4. 陷阱:
   - 第一次觸發 worker 時 Vite 會預打包 `gifenc` 並**整頁重載**(log: `optimized dependencies changed`),
     那次結果作廢,重跑即可。
   - `vite preview` 預設綁 `localhost` 不是 `127.0.0.1`。
   - 布局選擇會存 localStorage,換 isolatedContext 才是乾淨狀態。
   - 測快捷鍵要對 `document.body` dispatch;直接對 `window` dispatch 會繞過 capture 攔截(真實按鍵不會)。
   - 閒置時 dispatch Ctrl+Z 會真的復原匯入,後續步驟會找不到格子。
   - Tauri 存檔對話框無法自動化,`save_*` 命令只能靠 `cargo check` + 人工點一次。

## 慣例

- Commit 訊息中文,前綴 `feat:` / `fix:` / `refactor:` / `docs:` / `chore:`;發版 commit 用 `v0.1.x: 摘要`。
- 版本號要同時改三處:`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`
  (然後讓 lock 檔跟上)。發版由使用者決定,不要自行 bump。
- 新功能先寫 spec(`docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md`)再動手;在 feature 分支上做。
- 檔案是 LF 存、Git 在 Windows 上會提示 CRLF 轉換,屬正常。
- 套件大版本(TypeScript 7、vitest 5、@types/node 26)尚未升級,升級請另開分支。
