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
		'dist/src/index.js',
		'dist/types/index.d.ts',
		'dist/src/core/index.js',
		'dist/src/adapters/babylon.js',
		'dist/src/adapters/pixi.js',
		'dist/src/adapters/three.js',
		'dist/src/kit/index.svelte.js',
		'dist/src/rapier/index.js',
		'dist/types/rapier/index.d.ts',
		'dist/src/components/InstancedMesh.svelte',
		'dist/src/components/Html.svelte',
		'dist/src/components/Environment.svelte',
		'dist/src/components/PostProcess.svelte',
		'dist/src/components/Line.svelte',
		'dist/src/components/Grid.svelte',
		'dist/src/components/Audio.svelte'
	];

	for (const rel of requiredFiles) {
		const full = resolve(extractedPkgDir, rel);
		if (!existsSync(full)) {
			throw new Error(`Missing required file in packed tarball: ${rel}`);
		}
	}

	await import(pathToFileURL(resolve(extractedPkgDir, 'dist/src/core/shader.js')).href);
	await import(pathToFileURL(resolve(extractedPkgDir, 'dist/src/kit/index.svelte.js')).href);
	await import(pathToFileURL(resolve(extractedPkgDir, 'dist/src/rapier/index.js')).href);

	console.log(`test:pack verified ${requiredFiles.length} packed entries and ESM entrypoints.`);
} finally {
	rmSync(packDir, { recursive: true, force: true });
}
