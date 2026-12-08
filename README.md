# Fouled Reef

An interactive Three.js aquarium set in a polluted, 100 × 100 × 20 unit reef with bleached coral, rusted barrels, and mutant fish.

## Run locally

Use Node.js 20.19+ or 22.12+.

```sh
npm ci
npm run dev
```

Open the local URL Vite prints. Choose **Dive in** to swim. The reef stays active while you watch from the opening view.

| Control | Action |
| --- | --- |
| W / S | Swim forward / backward along your line of sight |
| A / D | Strafe left / right |
| Mouse | Look around |
| E / Q | Rise / sink |
| Esc | Release the mouse |
| ↺ | Return to the opening view |

On a touch screen, drag the scene to look around and use the on-screen swim buttons. The **Field guide** lists the fish, including solitary Slagjaw groupers, spiny Blisterbacks, and schooling Oilminnows, along with the reef crab and starfish.

Run `npm run build` to generate the production site in `dist/`.
