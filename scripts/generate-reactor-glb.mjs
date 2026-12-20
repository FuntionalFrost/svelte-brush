import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Generates a valid glTF 2.0 binary (.glb) containing an octahedron crystal mesh
 * (`QuantumCoreReactor` / `IcosahedronCore`) with PBR metallic material and two
 * real keyframe animation clips (`IdleSpin` and `PulseHover`).
 */
function buildReactorGlb() {
	// Octahedron (8 triangles, 24 non-indexed vertices for crisp flat normals)
	const top = [0, 0.72, 0];
	const bot = [0, -0.72, 0];
	const e0 = [0.62, 0, 0.62];
	const e1 = [-0.62, 0, 0.62];
	const e2 = [-0.62, 0, -0.62];
	const e3 = [0.62, 0, -0.62];

	const tris = [
		[top, e0, e1],
		[top, e1, e2],
		[top, e2, e3],
		[top, e3, e0],
		[bot, e1, e0],
		[bot, e2, e1],
		[bot, e3, e2],
		[bot, e0, e3]
	];

	const positions = new Float32Array(tris.length * 9);
	const normals = new Float32Array(tris.length * 9);
	const indices = new Uint16Array(tris.length * 3);

	let minX = Infinity,
		minY = Infinity,
		minZ = Infinity;
	let maxX = -Infinity,
		maxY = -Infinity,
		maxZ = -Infinity;

	for (let t = 0; t < tris.length; t++) {
		const [a, b, c] = tris[t];
		const ux = b[0] - a[0],
			uy = b[1] - a[1],
			uz = b[2] - a[2];
		const vx = c[0] - a[0],
			vy = c[1] - a[1],
			vz = c[2] - a[2];
		let nx = uy * vz - uz * vy;
		let ny = uz * vx - ux * vz;
		let nz = ux * vy - uy * vx;
		const len = Math.hypot(nx, ny, nz) || 1;
		nx /= len;
		ny /= len;
		nz /= len;

		for (let k = 0; k < 3; k++) {
			const v = tris[t][k];
			const idx = t * 3 + k;
			positions[idx * 3] = v[0];
			positions[idx * 3 + 1] = v[1];
			positions[idx * 3 + 2] = v[2];
			normals[idx * 3] = nx;
			normals[idx * 3 + 1] = ny;
			normals[idx * 3 + 2] = nz;
			indices[idx] = idx;

			if (v[0] < minX) minX = v[0];
			if (v[1] < minY) minY = v[1];
			if (v[2] < minZ) minZ = v[2];
			if (v[0] > maxX) maxX = v[0];
			if (v[1] > maxY) maxY = v[1];
			if (v[2] > maxZ) maxZ = v[2];
		}
	}

	// Keyframe times (0, 0.5, 1.0, 1.5, 2.0)
	const times = new Float32Array([0, 0.5, 1.0, 1.5, 2.0]);
	// Y-axis 360-deg spin quaternions
	const spinQuats = new Float32Array([
		0,
		0,
		0,
		1,
		0,
		Math.SQRT1_2,
		0,
		Math.SQRT1_2,
		0,
		1,
		0,
		0,
		0,
		-Math.SQRT1_2,
		0,
		Math.SQRT1_2,
		0,
		0,
		0,
		1
	]);
	// Smooth vertical hover + slight pulse
	const hoverTrans = new Float32Array([0, 0.0, 0, 0, 0.24, 0, 0, 0.0, 0, 0, -0.18, 0, 0, 0.0, 0]);

	// Pack BIN buffer with 4-byte alignment
	const chunks = [
		Buffer.from(positions.buffer),
		Buffer.from(normals.buffer),
		Buffer.from(indices.buffer),
		Buffer.from(times.buffer),
		Buffer.from(spinQuats.buffer),
		Buffer.from(hoverTrans.buffer)
	];
	const offsets = [];
	let byteOffset = 0;
	const paddedChunks = chunks.map((buf) => {
		offsets.push({ offset: byteOffset, length: buf.byteLength });
		const pad = (4 - (buf.byteLength % 4)) % 4;
		byteOffset += buf.byteLength + pad;
		return pad ? Buffer.concat([buf, Buffer.alloc(pad)]) : buf;
	});
	const binBuffer = Buffer.concat(paddedChunks);

	const gltf = {
		asset: { version: '2.0', generator: 'svelte-brush-ussg' },
		scene: 0,
		scenes: [{ name: 'USSGReactorScene', nodes: [0] }],
		nodes: [{ name: 'QuantumCoreReactor', mesh: 0 }],
		meshes: [
			{
				name: 'IcosahedronCore',
				primitives: [
					{
						attributes: { POSITION: 0, NORMAL: 1 },
						indices: 2,
						material: 0,
						mode: 4
					}
				]
			}
		],
		materials: [
			{
				name: 'ReactorCrystalMat',
				pbrMetallicRoughness: {
					baseColorFactor: [0.22, 0.74, 0.97, 1.0],
					metallicFactor: 0.75,
					roughnessFactor: 0.22
				},
				emissiveFactor: [0.06, 0.42, 0.72]
			}
		],
		buffers: [{ byteLength: binBuffer.byteLength }],
		bufferViews: [
			{ buffer: 0, byteOffset: offsets[0].offset, byteLength: offsets[0].length, target: 34962 },
			{ buffer: 0, byteOffset: offsets[1].offset, byteLength: offsets[1].length, target: 34962 },
			{ buffer: 0, byteOffset: offsets[2].offset, byteLength: offsets[2].length, target: 34963 },
			{ buffer: 0, byteOffset: offsets[3].offset, byteLength: offsets[3].length },
			{ buffer: 0, byteOffset: offsets[4].offset, byteLength: offsets[4].length },
			{ buffer: 0, byteOffset: offsets[5].offset, byteLength: offsets[5].length }
		],
		accessors: [
			{
				bufferView: 0,
				componentType: 5126,
				count: positions.length / 3,
				type: 'VEC3',
				min: [minX, minY, minZ],
				max: [maxX, maxY, maxZ]
			},
			{ bufferView: 1, componentType: 5126, count: normals.length / 3, type: 'VEC3' },
			{ bufferView: 2, componentType: 5123, count: indices.length, type: 'SCALAR' },
			{
				bufferView: 3,
				componentType: 5126,
				count: times.length,
				type: 'SCALAR',
				min: [0],
				max: [2.0]
			},
			{ bufferView: 4, componentType: 5126, count: times.length, type: 'VEC4' },
			{ bufferView: 5, componentType: 5126, count: times.length, type: 'VEC3' }
		],
		animations: [
			{
				name: 'IdleSpin',
				samplers: [{ input: 3, interpolation: 'LINEAR', output: 4 }],
				channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }]
			},
			{
				name: 'PulseHover',
				samplers: [{ input: 3, interpolation: 'LINEAR', output: 5 }],
				channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }]
			}
		]
	};

	const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
	const jsonPad = (4 - (jsonRaw.byteLength % 4)) % 4;
	const jsonChunk = jsonPad
		? Buffer.concat([jsonRaw, Buffer.from(' '.repeat(jsonPad), 'utf8')])
		: jsonRaw;

	const totalLength = 12 + 8 + jsonChunk.byteLength + 8 + binBuffer.byteLength;
	const header = Buffer.alloc(12);
	header.write('glTF', 0, 4, 'ascii');
	header.writeUInt32LE(2, 4);
	header.writeUInt32LE(totalLength, 8);

	const jsonHeader = Buffer.alloc(8);
	jsonHeader.writeUInt32LE(jsonChunk.byteLength, 0);
	jsonHeader.writeUInt32LE(0x4e4f534a, 4); // JSON

	const binHeader = Buffer.alloc(8);
	binHeader.writeUInt32LE(binBuffer.byteLength, 0);
	binHeader.writeUInt32LE(0x004e4942, 4); // BIN

	return Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binBuffer]);
}

const outPath = resolve(process.cwd(), 'static/assets/models/core-reactor.glb');
const glb = buildReactorGlb();
writeFileSync(outPath, glb);
console.log(`Generated ${outPath} (${glb.byteLength} bytes)`);
