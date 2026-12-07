import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const rootDir = process.cwd();
const packDir = resolve(rootDir, '.tmp-pack');
const pnpmCmd = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';

rmSync(packDir, { recursive: true, force: true });
mkdirSync(packDir, { recursive: true });

try {
	execFileSync(pnpmCmd, ['pack', '--pack-destination', '.tmp-pack'], {
		cwd: rootDir,
		stdio: 'inherit',
		shell: process.platform === 'win32'
	});

	const tgzName = readdirSync(packDir).find((f) => f.endsWith('.tgz'));
	if (!tgzName) {
		throw new Error('Expected pnpm pack to produce a .tgz archive in .tmp-pack');
	}

	const tgzPath = resolve(packDir, tgzName);
	execFileSync('tar', ['-xzf', tgzPath, '-C', packDir], { cwd: rootDir, stdio: 'pipe' });

	const extractedPkgDir = resolve(packDir, 'package');
	const requiredFiles = [
		'package.json',
		'dist/index.js',
		'dist/index.d.ts',
		'dist/core/index.js',
		'dist/adapters/babylon.js',
		'dist/adapters/pixi.js',
		'dist/adapters/three.js',
		'dist/kit/index.svelte.js',
		'dist/rapier/index.js',
		'dist/rapier/index.d.ts',
		'dist/components/InstancedMesh.svelte',
		'dist/components/Html.svelte',
		'dist/components/Environment.svelte',
		'dist/components/PostProcess.svelte',
		'dist/components/Line.svelte'
	];

	for (const rel of requiredFiles) {
		const full = resolve(extractedPkgDir, rel);
		if (!existsSync(full)) {
			throw new Error(`Missing required file in packed tarball: ${rel}`);
		}
	}

	await import(pathToFileURL(resolve(extractedPkgDir, 'dist/core/shader.js')).href);
	await import(pathToFileURL(resolve(extractedPkgDir, 'dist/kit/index.svelte.js')).href);
	await import(pathToFileURL(resolve(extractedPkgDir, 'dist/rapier/index.js')).href);

	console.log(`test:pack verified ${requiredFiles.length} packed entries and ESM entrypoints.`);
} finally {
	rmSync(packDir, { recursive: true, force: true });
}
