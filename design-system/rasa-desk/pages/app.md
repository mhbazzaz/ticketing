# Rasa Desk app override

This page file overrides `MASTER.md` for the working desk.

## Why Master was not applied as generated

The `--design-system` run classified the query as **Event Management** and returned:

- Purple `#7C3AED` with orange CTA
- Inter + Playfair Display
- Vibrant & Block-based marketing style

That result does not fit this product:

- Rasa Desk is a Persian RTL help desk, not an event site
- Inter and Playfair have no Persian glyphs
- The product search for "help desk" returned no database match
- Taste and frontend-design guidance reject preset purple and Latin display pairing for this brief

Kept from UI UX Pro Max:

- App shell: sidebar, filterable queue, detail panel
- Density 8, subtle motion, RTL-safe layout
- Visible focus, 4.5:1 text, 44px targets, 16px body
- Lucide icons only

## Corrected system

**Style:** Dense operations workspace. One memorable surface: the lapis desk rail.

**Type**

- UI and headings: Estedad
- Reading and message bodies: Vazirmatn
- Body 16px, line-height 1.6

**Color**

| Role | Hex |
| --- | --- |
| Desk rail | `#13283F` |
| Ink | `#172033` |
| Text | `#2C3A4E` |
| Muted | `#5C6B7E` |
| Paper | `#FFFFFF` |
| Canvas | `#F2F4F6` |
| Brand | `#1C4E7A` |
| Tint | `#E7EEF4` |
| Edge | `#D5DCE4` |
| Urgent | `#B42318` |
| Waiting | `#8A5A12` |
| Resolved | `#1F6B4A` |

**Layout**

- Sidebar is the dark rail; work area stays light for long reading
- Inbox remains a queue, not a card grid
- Reports use a compact metric strip, not identical marketing cards
- Radius 8px; no gradients; no hover lift

**Motion**

- 150–200ms color/border only
- Sidebar open/close uses transform and a short grid transition
- Honor `prefers-reduced-motion`

**Themes**

- Light canvas stays the default desk
- Dark mode remaps paper, canvas, ink, and brand through the same tokens
- Persist the choice; otherwise follow the system preference
