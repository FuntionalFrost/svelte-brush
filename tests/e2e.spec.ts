import { expect, test } from '@playwright/test';

test.describe('svelte-brush Studio, Docs & Native Demos', () => {
	test('home studio renders interactive canvas with zero page errors', async ({ page }) => {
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
		await page.getByRole('button', { name: /PixiJS v8 \(Live Native\)/i }).click();
		await expect(page.getByText(/PIXI\.Application/)).toBeVisible({ timeout: 20_000 });
		await expect(page.getByText('LIVE NATIVE ENGINE')).toBeVisible();
		await expect(page.locator('canvas')).toHaveCount(1);
		canvas = page.locator('canvas').first();
		await expect(canvas).toBeVisible();

		// 3. Switch to Babylon.js 9 native runtime + instanced Compute + Hybrid Pixi HUD overlay
		await page.getByRole('button', { name: /Babylon\.js 9 \(Live Native\)/i }).click();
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
});
