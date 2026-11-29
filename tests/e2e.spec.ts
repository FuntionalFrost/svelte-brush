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

		// 1. Default: Three.js live native runtime
		await expect(page.getByText('LIVE NATIVE ENGINE')).toBeVisible({ timeout: 20_000 });
		await expect(page.getByText(/THREE\.WebGLRenderer/)).toBeVisible();
		let canvas = page.locator('canvas').first();
		await expect(canvas).toBeVisible();
		let box = await canvas.boundingBox();
		expect(box!.width).toBeGreaterThan(200);
		expect(box!.height).toBeGreaterThan(200);

		// 2. Switch to PixiJS v8 native runtime
		await page.getByRole('button', { name: /PixiJS v8 \(Live Native\)/i }).click();
		await expect(page.getByText(/PIXI\.Application/)).toBeVisible({ timeout: 20_000 });
		await expect(page.getByText('LIVE NATIVE ENGINE')).toBeVisible();
		canvas = page.locator('canvas').first();
		await expect(canvas).toBeVisible();

		// 3. Switch to Babylon.js 9 native runtime
		await page.getByRole('button', { name: /Babylon\.js 9 \(Live Native\)/i }).click();
		await expect(page.getByText(/BABYLON\.WebGPUEngine \/ Engine/)).toBeVisible({
			timeout: 20_000
		});
		await expect(page.getByText('LIVE NATIVE ENGINE')).toBeVisible();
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
