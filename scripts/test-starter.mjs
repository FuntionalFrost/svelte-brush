import { execFileSync } from 'node:child_process';
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const rootDir = process.cwd();
const packDirRel = '.tmp-starter-pack';
const packDir = resolve(rootDir, packDirRel);
const tmpRoot = mkdtempSync(resolve(tmpdir(), 'svelte-brush-starter-'));
const pnpmCmd = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';

rmSync(packDir, { recursive: true, force: true });
mkdirSync(packDir, { recursive: true });

try {
	execFileSync(pnpmCmd, ['pack', '--pack-destination', packDirRel], {
		cwd: rootDir,
		stdio: 'inherit',
		shell: process.platform === 'win32'
	});

	const tgzName = readdirSync(packDir).find((f) => f.endsWith('.tgz'));
	if (!tgzName) {
		throw new Error('Expected pnpm pack to produce a .tgz archive for starter verification');
	}

	const copiedTgz = resolve(tmpRoot, tgzName);
	cpSync(resolve(packDir, tgzName), copiedTgz);

	const starterSrc = resolve(rootDir, 'templates/sveltekit-starter');
	const starterDir = resolve(tmpRoot, 'starter');
	cpSync(starterSrc, starterDir, {
		recursive: true,
		filter: (src) =>
			!src.includes('node_modules') &&
			!src.includes('.svelte-kit') &&
			!src.includes('\\build') &&
			!src.includes('/build')
	});

	const pkgPath = resolve(starterDir, 'package.json');
	const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
	pkg.dependencies = {
		...pkg.dependencies,
		'svelte-brush': `file:../${tgzName}`
	};
	writeFileSync(pkgPath, JSON.stringify(pkg, null, '\t') + '\n');

	execFileSync(pnpmCmd, ['install', '--no-frozen-lockfile'], {
		cwd: starterDir,
		stdio: 'inherit',
		shell: process.platform === 'win32'
	});

	execFileSync(pnpmCmd, ['run', 'check'], {
		cwd: starterDir,
		stdio: 'inherit',
		shell: process.platform === 'win32'
	});

	execFileSync(pnpmCmd, ['run', 'build'], {
		cwd: starterDir,
		stdio: 'inherit',
		shell: process.platform === 'win32'
	});

	if (!existsSync(resolve(starterDir, 'build/index.html'))) {
		throw new Error('Expected starter build/index.html to be generated');
	}

	console.log('test:starter verified clean install, svelte-check, and static build.');
} finally {
	rmSync(packDir, { recursive: true, force: true });
	rmSync(tmpRoot, { recursive: true, force: true });
}
