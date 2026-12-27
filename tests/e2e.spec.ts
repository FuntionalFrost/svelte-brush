import { expect, test } from '@playwright/test';

test.describe('svelte-brush Studio, Docs & Native Demos', () => {
	test('home studio renders interactive canvas with zero page errors', async ({ page }) => {
		test.setTimeout(60_000);
		const pageErrors: string[] = [];
		page.on('pageerror', (err) => pageErrors.push(err.message));

		await page.goto('/');
		await expect(page.getByRole('heading', { level: 1 })).toContainText(
			'Universal Svelte Scene Graph'
		);

		const canvas = page.locator('canvas').first();
		await expect(canvas).toBeVisible();
		const box = await canvas.boundingBox();
		expect(box).not.toBeNull();
		expect(box!.width).toBeGreaterThan(200);
		expect(box!.height).toBeGreaterThan(200);

		// Exercise single-pointer orbit, Shift+drag pan, and multi-touch pinch-zoom + two-finger pan
		const cx = box!.x + box!.width * 0.5;
		const cy = box!.y + box!.height * 0.5;
		await page.mouse.move(cx, cy);
		await page.mouse.down();
		await page.mouse.move(cx + 45, cy - 20, { steps: 4 });
		await page.mouse.up();

		await page.keyboard.down('Shift');
		await page.mouse.move(cx, cy);
		await page.mouse.down();
		await page.mouse.move(cx - 35, cy + 25, { steps: 4 });
		await page.mouse.up();
		await page.keyboard.up('Shift');

		await canvas.evaluate((el) => {
			const rect = el.getBoundingClientRect();
			const midX = rect.left + rect.width * 0.5;
			const midY = rect.top + rect.height * 0.5;
			const fire = (type: string, pointerId: number, clientX: number, clientY: number) =>
				el.dispatchEvent(
					new PointerEvent(type, {
						bubbles: true,
						cancelable: true,
						pointerId,
						pointerType: 'touch',
						clientX,
						clientY
					})
				);
			fire('pointerdown', 101, midX - 40, midY);
			fire('pointerdown', 102, midX + 40, midY);
			fire('pointermove', 101, midX - 80, midY - 18);
			fire('pointermove', 102, midX + 80, midY - 18);
			fire('pointerup', 102, midX + 80, midY - 18);
			fire('pointerup', 101, midX - 80, midY - 18);
		});

		// Upgrade to Live GPU and hot-switch across Babylon -> PixiJS -> Three.js
		await page.getByRole('button', { name: /Upgrade to Live GPU/i }).click();
		await expect(page.getByRole('button', { name: /Live GPU: ON/i })).toBeVisible({
			timeout: 20_000
		});

		await page.getByRole('tab', { name: /PixiJS/i }).click();
		await expect(page.locator('canvas').first()).toBeVisible();

		await page.getByRole('tab', { name: /Three\.js/i }).click();
		await expect(page.locator('canvas').first()).toBeVisible();

		expect(pageErrors).toEqual([]);
	});

	test('docs route renders primitives and starter template card cleanly', async ({ page }) => {
		const pageErrors: string[] = [];
		page.on('pageerror', (err) => pageErrors.push(err.message));

		await page.goto('/docs');
		await expect(page.getByText('Official SvelteKit 3 Starter Template')).toBeVisible();
		await expect(page.getByRole('link', { name: /Open Live Native Demos/i })).toBeVisible();

		expect(pageErrors).toEqual([]);
	});

	test('/demos mounts Three.js, PixiJS v8, and Babylon.js 9 native engines cleanly', async ({
		page
	}) => {
		const pageErrors: string[] = [];
		page.on('pageerror', (err) => pageErrors.push(err.message));

		await page.goto('/demos');
		await expect(page.getByRole('heading', { level: 1 })).toContainText(
			'Real Three.js, PixiJS & Babylon.js Runtimes'
		);

		// 1. Default: Three.js live native runtime + Pass-2 Hybrid Pixi HUD overlay canvas
		await expect(page.getByText('LIVE NATIVE ENGINE')).toBeVisible({ timeout: 20_000 });
		await expect(page.getByText(/THREE\.WebGLRenderer/)).toBeVisible();
		await expect(page.locator('canvas')).toHaveCount(2, { timeout: 10_000 });
		await expect(page.getByText('Instanced Ring')).toBeVisible();
		await expect(page.getByText('Draggable Beacon')).toBeVisible();
		let canvas = page.locator('canvas').first();
		await expect(canvas).toBeVisible();
		let box = await canvas.boundingBox();
		expect(box!.width).toBeGreaterThan(200);
		expect(box!.height).toBeGreaterThan(200);

		// Toggle Hybrid Pixi HUD off & back on cleanly
		await page.getByRole('button', { name: /Hybrid Pixi HUD: ON/i }).click();
		await expect(page.locator('canvas')).toHaveCount(1);
		await page.getByRole('button', { name: /Hybrid Pixi HUD: OFF/i }).click();
		await expect(page.locator('canvas')).toHaveCount(2, { timeout: 10_000 });

		// 2. Switch to PixiJS v8 native runtime
		await page.getByRole('tab', { name: /PixiJS v8 \(Live Native\)/i }).click();
		await expect(page.getByText(/PIXI\.Application/)).toBeVisible({ timeout: 20_000 });
		await expect(page.getByText('LIVE NATIVE ENGINE')).toBeVisible();
		await expect(page.locator('canvas')).toHaveCount(1);
		canvas = page.locator('canvas').first();
		await expect(canvas).toBeVisible();

		// 3. Switch to Babylon.js 9 native runtime + instanced Compute + Hybrid Pixi HUD overlay
		await page.getByRole('tab', { name: /Babylon\.js 9 \(Live Native\)/i }).click();
		await expect(page.getByText(/BABYLON\.WebGPUEngine \/ Engine/)).toBeVisible({
			timeout: 20_000
		});
		await expect(page.getByText('LIVE NATIVE ENGINE')).toBeVisible();
		await expect(page.locator('canvas')).toHaveCount(2, { timeout: 10_000 });
		await expect(page.getByText('Instanced Ring')).toBeVisible();
		canvas = page.locator('canvas').first();
		await expect(canvas).toBeVisible();
		box = await canvas.boundingBox();
		expect(box!.width).toBeGreaterThan(200);
		expect(box!.height).toBeGreaterThan(200);

		// Exercise physics impulse button
		await page.getByRole('button', { name: /Impulse Native RigidBodies/i }).click();

		expect(pageErrors).toEqual([]);
	});

	test('/examples renders interactive recipes with zero page errors', async ({ page }) => {
		test.setTimeout(90_000);
		const pageErrors: string[] = [];
		page.on('pageerror', (err) => pageErrors.push(err.message));

		await page.goto('/examples');
		await expect(page.getByRole('heading', { level: 1 })).toContainText('Real-World Scene Recipes');
		await expect(page.getByText(/Core · Click to Focus/i)).toBeVisible();

		// Exercise flyTo() camera presets on Recipe 1
		await page.getByRole('button', { name: /Front View/i }).click();
		await page.getByRole('button', { name: /Reset Camera/i }).click();

		await page.getByRole('button', { name: /2\. Hybrid 3D \+ Pixi HUD/i }).click();
		await expect(page.getByText(/Hybrid 3D Physics \+ Pass-2 PixiJS v8 HUD/i)).toBeVisible();

		await page.getByRole('button', { name: /3\. Instanced Swarm/i }).click();
		await expect(page.getByText(/GPU <Compute> \+ <InstancedMesh> Swarm/i)).toBeVisible();

		await page.getByRole('button', { name: /4\. Dual-Engine Parity/i }).click();
		await expect(page.locator('canvas')).toHaveCount(2);

		// Upgrade both Three.js and Babylon.js stages to Live GPU side-by-side
		await page.getByRole('button', { name: /Upgrade Both to Live GPU/i }).click();
		await expect(
			page.getByRole('button', { name: /Live GPU Active \(Three \+ Babylon\)/i })
		).toBeVisible({ timeout: 45_000 });
		await expect(page.locator('canvas')).toHaveCount(2);

		await page.getByRole('button', { name: /5\. 3D GPU Data Viz/i }).click();
		await expect(page.getByText(/3D GPU Data Viz \+ <Grid> \+ focusNode\(\)/i)).toBeVisible();
		await expect(page.getByRole('button', { name: /Peak Node · Focus/i })).toBeVisible();

		expect(pageErrors).toEqual([]);
	});

	test('/playground supports preset switching and Scene JSON round-trip', async ({ page }) => {
		const pageErrors: string[] = [];
		page.on('pageerror', (err) => pageErrors.push(err.message));

		await page.goto('/playground');
		await expect(page.getByRole('heading', { level: 1 })).toContainText('USSG Live Playground');
		await expect(page.locator('canvas').first()).toBeVisible();

		await page.getByRole('button', { name: /^Physics Lab$/i }).click();
		await page.getByRole('button', { name: /^3D Data Viz$/i }).click();
		await page
			.getByRole('button', { name: /Export JSON/i })
			.last()
			.click();
		await expect(page.getByLabel('Playground Scene JSON')).not.toHaveValue('');
		await page.getByRole('button', { name: /Apply JSON/i }).click();
		await expect(page.getByText(/Applied \d+ nodes cleanly/i)).toBeVisible();

		expect(pageErrors).toEqual([]);
	});

	test('mobile 390x844 layout has zero horizontal overflow and collapses Inspector across routes', async ({
		page
	}) => {
		const pageErrors: string[] = [];
		page.on('pageerror', (err) => pageErrors.push(err.message));

		await page.setViewportSize({ width: 390, height: 844 });

		for (const route of ['/', '/examples', '/playground', '/demos', '/docs']) {
			await page.goto(route);
			await page.waitForTimeout(250);
			const hasOverflow = await page.evaluate(
				() => document.documentElement.scrollWidth > window.innerWidth
			);
			expect(hasOverflow, `Expected zero horizontal overflow on ${route}`).toBe(false);

			if (route !== '/docs') {
				// Inspector auto-collapses on <640px showcase routes, leaving toggle visible
				await expect(page.getByRole('button', { name: /^Inspector$/i })).toBeVisible();
			}
		}

		expect(pageErrors).toEqual([]);
	});
});
