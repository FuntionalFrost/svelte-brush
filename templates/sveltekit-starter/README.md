# svelte-brush SvelteKit Starter

Minimal Svelte 5 + SvelteKit 3 + Tailwind CSS v4 starter project wired for **svelte-brush** (Universal Svelte Scene Graph).

## Quick Start

```bash
pnpm install
pnpm dev
```

## Using Native Engine Runtimes (Optional)

The default USSG adapters (`babylonAdapter`, `threeAdapter`, `pixiAdapter`) render out-of-the-box with zero external dependencies and switch to native GPU instances automatically when you install a backing runtime and pass it to `createBabylonAdapter({ runtime })`, `createThreeAdapter({ runtime })`, or `createPixiAdapter({ runtime })`:

```bash
# Install any combination of native engines:
pnpm add @babylonjs/core pixi.js three
pnpm add -D @types/three
```

```ts
import * as THREE from 'three';
import { createThreeAdapter } from 'svelte-brush/three';

const adapter = createThreeAdapter({ runtime: THREE });
```
