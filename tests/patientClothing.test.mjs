import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";

const output = mkdtempSync(join(tmpdir(), "bp-patient-clothing-"));
after(() => rmSync(output, { recursive: true, force: true }));
execFileSync(process.execPath, ["node_modules/typescript/bin/tsc", "--ignoreConfig", "--target", "ES2022", "--module", "ESNext", "--moduleResolution", "bundler", "--strict", "--skipLibCheck", "--outDir", output, "src/scene/patientClothingRegions.ts"]);
writeFileSync(join(output, "package.json"), '{"type":"module"}');
const clothing = await import(pathToFileURL(join(output, "patientClothingRegions.js")).href);
const { planPatientClothing, assignClothingTriangles, patientClothing, clothingRegionCodes, armSideCodes, isRightArmVertex } = clothing;

// Read the mannequin straight from the GLB: one mesh, POSITION accessor 0, indices accessor 3.
const glb = readFileSync("assets/Models/sitting_mannequin.glb");
const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
const binary = glb.subarray(20 + glb.readUInt32LE(12) + 8);
const view = (accessorIndex, Type, componentsPerElement) => {
	const accessor = json.accessors[accessorIndex];
	const bufferView = json.bufferViews[accessor.bufferView];
	const start = binary.byteOffset + (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
	return new Type(binary.buffer.slice(start, start + accessor.count * componentsPerElement * Type.BYTES_PER_ELEMENT));
};
const positions = view(0, Float32Array, 3);
const indices = view(3, Uint32Array, 1);
const z = vertex => positions[vertex * 3 + 2];
const plan = planPatientClothing(positions);
const shells = assignClothingTriangles(indices, plan.regions);

// Vertex rings that buildFittedCuff wraps its cuff around (right upper arm).
const cuffVertices = [1022, 1023, 1028, 1038, 1039, 1040, 1041, 1042, 1045, 1025, 1026, 1027, 1029, 1032, 1037, 1043, 1044, 1046];

test("only the expected mannequin is dressed", () => {
	assert.ok(plan, "mannequin plan exists");
	assert.equal(planPatientClothing(new Float32Array(300)), null);
	assert.equal(plan.regions.length, 1464);
});

test("head and neck stay bare and faceless", () => {
	for (let v = 0; v < 1464; v++) {
		if (plan.arm[v] === armSideCodes.none && z(v) > patientClothing.neckZ) assert.equal(plan.regions[v], clothingRegionCodes.skin, `vertex ${v} above the neck`);
	}
});

test("the pulled-up right sleeve leaves the cuff ring bare and clear of cloth", () => {
	for (const v of cuffVertices) assert.equal(plan.regions[v], clothingRegionCodes.bareArm, `cuff vertex ${v}`);
	const clothed = new Set([...shells.shirt, ...shells.jeans, ...shells.shoes]);
	for (const v of cuffVertices) assert.equal(clothed.has(v), false, `cuff vertex ${v} must not belong to any garment`);
	const lowestRightSleeve = Math.min(...[...new Set(shells.shirt)].filter(isRightArmVertex).map(z));
	const cuffTopZ = 0.78 + 0.065; // ring centre plus half of the 13 cm cuff
	assert.ok(lowestRightSleeve > cuffTopZ, `sleeve edge ${lowestRightSleeve.toFixed(3)} must stay above the cuff top ${cuffTopZ}`);
});

test("both arms are found, sleeves are short and forearms and hands stay bare", () => {
	const count = side => plan.arm.reduce((total, value) => total + (value === side ? 1 : 0), 0);
	assert.ok(count(armSideCodes.right) > 300, "right arm vertices");
	assert.ok(count(armSideCodes.left) > 250, "left arm vertices found by mirroring");
	const clothed = new Set([...shells.shirt, ...shells.jeans, ...shells.shoes]);
	const edgeOf = side => (side === armSideCodes.right ? patientClothing.rightSleeveEdgeZ : patientClothing.leftSleeveEdgeZ);
	for (let v = 0; v < 1464; v++) {
		if (plan.arm[v] !== armSideCodes.none && z(v) < edgeOf(plan.arm[v])) {
			assert.equal(clothed.has(v), false, `arm vertex ${v} below its sleeve edge must stay bare`);
		}
	}
	const clothedLeftArm = [...clothed].filter(v => plan.arm[v] === armSideCodes.left);
	assert.ok(clothedLeftArm.length > 0, "the left arm wears a short sleeve");
	assert.ok(Math.min(...clothedLeftArm.map(z)) >= patientClothing.leftSleeveEdgeZ, "left sleeve stops at its edge");
	assert.ok(Math.min(...clothedLeftArm.map(z)) < patientClothing.rightSleeveEdgeZ, "left sleeve is longer than the pulled-up right one");
});

test("garments never overlap and jeans/shoes avoid the torso and head", () => {
	const key = (list, t) => `${list[t]}_${list[t + 1]}_${list[t + 2]}`;
	const seen = new Set();
	for (const list of [shells.shirt, shells.jeans, shells.shoes]) {
		assert.equal(list.length % 3, 0);
		for (let t = 0; t < list.length; t += 3) {
			const id = key(list, t);
			assert.equal(seen.has(id), false, `triangle ${id} assigned twice`);
			seen.add(id);
		}
	}
	assert.ok(shells.shirt.length > 0 && shells.jeans.length > 0 && shells.shoes.length > 0, "all three garments exist");
	for (const v of shells.jeans) assert.ok(z(v) < patientClothing.waistZ + 0.1, `jeans vertex ${v} too high`);
	for (const v of shells.shoes) assert.ok(z(v) <= patientClothing.ankleZ + 1e-6, `shoe vertex ${v} too high`);
});

test("skin and clothing cover the original triangles without adding holes or overlaps", () => {
	const key = (list, start) => `${list[start]}_${list[start + 1]}_${list[start + 2]}`;
	const triangleKeys = list => Array.from({ length: list.length / 3 }, (_, i) => key(list, i * 3)).sort();
	assert.deepEqual(triangleKeys([shells.skin, shells.shirt, shells.jeans, shells.shoes].flat()), triangleKeys(indices));
});
