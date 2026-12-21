# BondLab

BondLab is an interactive 3D molecule builder built with React, TypeScript, and React Three Fiber.  
It is designed for chemistry learning: build molecules, inspect bond behavior, and get instant feedback on identity, stability, and polarity.

## Features

- 3D molecule sandbox with draggable atoms.
- Expanded element set including `H`, `C`, `N`, `O`, `F`, `Cl`, `S`, `P`, `Na`, `K`, `Mg`, `Ca`, `Al`, `Fe`, and `Cu`.
- Bond building with chemistry constraints (single/double/triple bond order and valency limits).
- Geometry simulation with element-specific bond lengths, VSEPR angles, and planar double bonds, amides, and aromatic rings.
- Element symbols on every atom, readable from any side, so that similar colors (Na and Ca, F and Cl) can be told apart.
- Net dipole arrow beside polar molecules, crossed at the positive end and pointing to the negative end; not shown for nonpolar or unidentified structures and ionic formula units.
- Camera that backs off as a molecule outgrows the view and yields to manual zoom.
- Bond rotation interaction for rotatable single bonds (`Shift + drag`).
- Molecule identification from known structure templates plus fallback formula display.
- Stability scoring with bond energy and valency/geometry checks.
- Polarity classification (`polar`, `nonpolar`, or `unknown`) from geometry and electronegativity.
- Timed Challenge Mode with randomized target molecules.
- Theme toggle (light/dark), multilingual UI (`en`, `es`, `zh`, `fr`, `ja`), and persisted preferences.

## Quick Start

### Prerequisites

- Node.js
- npm

### Install and Run

```bash
npm install
npm run dev
```

The dev server runs on `http://localhost:3000`.

## Environment Variables

No environment variables are required for local frontend development.

The `.env.example` file only contains optional placeholders for deployment integrations.

## Scripts

- `npm run dev`: Start Vite dev server on port `3000`.
- `npm run build`: Build production assets into `dist/`.
- `npm run bundle:report`: Print built JS/CSS asset sizes from `dist/assets`.
- `npm run preview`: Preview the production build.
- `npm run lint`: Type-check with `tsc --noEmit`.
- `npm run test`: Run unit tests in `src/*.test.ts`.
- `npm run test:e2e`: Run Playwright browser-level tests in `e2e/`.
- `npm run verify`: Run `test`, `lint`, and `build` in sequence.
- `npm run clean`: Remove `dist/`.

## Controls

- Add atoms from the element panel.
- Build mode: click one atom, then another atom to create or upgrade a bond.
- Build mode: drag an atom to reposition it.
- Build mode: release a dragged atom near another atom to auto-create a bond.
- Build mode: click a bond to select it, then use explicit `Upgrade` / `Delete` actions.
- Build mode: `Shift + drag` on a single bond to rotate connected geometry.
- Delete mode (shortcut): click atoms or bonds to remove them quickly.
- Delete mode: press `Esc` to return to Build mode.
- Camera: drag background to orbit.
- Camera: scroll or pinch to zoom.
- Settings menu: show or hide atom symbols and the dipole arrow.

## Quick Tutorial

1. Add 2 atoms from the element panel.
2. Click atom A, then atom B, to create the first bond.
3. Click the bond once to select it.
4. Use the floating `Upgrade` button to change bond order.
5. Use `Delete` in the same action bar to remove only that selected bond.
6. Use Delete mode only when you want fast cleanup of multiple atoms/bonds.

## Known Molecules

The identifier includes a broad built-in template library spanning:

- introductory molecules (for example `H2O`, `CO2`, `NH3`, `CH4`);
- small organics and functional isomers (for example alcohols, acids, ethers, nitriles);
- selected inorganic and ionic compounds;
- larger biochemistry-themed structures and examples.

For the canonical list used by the app, see `src/identifier.ts`.

## Project Structure

- `src/components/`: UI and 3D scene components (`Scene`, `UI`, `AtomNode`, `BondNode`, `ChallengeMode`).
- `src/store.ts`: Zustand state and actions for atoms, bonds, and game/challenge state.
- `src/physics.ts`: Position simulation and transform synchronization.
- `src/identifier.ts`: Molecule template matching and formula fallback.
- `src/stability.ts`: Stability score and issue reporting.
- `src/polarity.ts`: Polarity calculation, including the net dipole vector.
- `src/dipoleArrow.ts`: Placement of the dipole arrow beside the molecule.
- `src/i18n.ts`: Localization strings and molecule name localization.

## Validation

Before submitting changes, run:

```bash
npm run verify
npm run test:e2e
```

Then manually verify:

- Add/remove atoms
- Create/upgrade/remove bonds
- Bond rotation
- Challenge mode flow
