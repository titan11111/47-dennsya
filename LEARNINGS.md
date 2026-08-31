# LEARNINGS — 046-dennsya

## 2026-08-31 | iOS 75/25 運転台＋出荷（Day44）

- やったこと: ハーネス契約の4 id（`#game-shell` / `#game-stage` / `#screen-wrap` / `#control-deck`）に組み直し、下25%を運転台（速度計・ノッチ・込める／ゆるめ）にした。単一 HTML を `index.html` + `style.css` + `script.js` に分割。ミュートは localStorage、Audio は visibilitychange で復帰。
- 検証: `_tools/game-harness.sh 046-dennsya` → **PASS 14/14**（操作盤 25.0%／境界分離／deck fit／全ボタン48px以上／Canvas 1.00×・占有率100%／下余白8px／コンソール0）。証跡: `docs/harness-reports/046-dennsya-2026-08-31T11-48-06-089Z.md`。実機 iPhone の指感は未検証。
- 次: GitHub Pages / Slack / X Day44。
