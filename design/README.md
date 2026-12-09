# `design/` — TGWrapper Design System

## English / Русский — Slot Mapping Cheat Sheet

| File / Folder | Design Tool Slot / Назначение |
| :--- | :--- |
| `DESIGN.md` | **Design System Spec** — paste/upload as the primary design tokens & ruleset (YAML front matter + 8 canonical sections). / Спецификация дизайн-системы (токены, цвета, типографика, компоненты). |
| `INSTRUCTIONS.md` | **Additional Instructions** — copy-paste into the tool's prompt / custom instructions field. / Готовый промпт для поля «Дополнительные инструкции». |
| `assets/logos/` | **Brand Logos** — upload logo files from here when available. / Логотипы бренда. |
| `assets/fonts/` | **Local Fonts** — empty by design (system fonts only, zero external CDN). / Локальные шрифты (пусто: используются системные шрифты). |
| `assets/code/` | **Reference CSS** — CSS/token references only (never `.ts`/`.tsx`/`.js`). / Референсный CSS и токены. |
| `figma/` | **Figma Exports** — `.fig` / exported frames and specs. / Экспорты и макеты Figma. |

## Inventory of `design/assets/`

- `assets/logos/.gitkeep` (no raster/SVG logo in repo yet)
- `assets/fonts/.gitkeep` (system font stack enforced — zero external CDN fonts)
- `assets/code/.gitkeep` (framework is headless TypeScript; tokens defined in `DESIGN.md`)
