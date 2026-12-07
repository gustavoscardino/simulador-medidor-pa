import { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Ray } from "@babylonjs/core/Culling/ray";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";

/** Fitted fabric cuff aligned to the current mannequin's posed right upper arm. */
export function buildFittedCuff(scene: Scene, patient: TransformNode): Mesh {
	const body = patient.getChildMeshes().find(mesh => mesh.getTotalVertices() === 1464);
	const positions = body?.getVerticesData("position");
	const bodyIndices = body?.getIndices();
	if (!body || !positions || !bodyIndices) throw new Error("Braço do paciente não encontrado para posicionar o manguito.");
	body.computeWorldMatrix(true);
	// Complete cross sections inspected on sitting_mannequin.glb. The pose helper
	// modifies these vertices before this function runs; use their final world positions.
	const ring = [1022, 1023, 1028, 1038, 1039, 1040, 1041, 1042, 1045];
	const lowerRing = [1025, 1026, 1027, 1029, 1032, 1037, 1043, 1044, 1046];
	const points = (indices: number[]) => indices.map(index => Vector3.TransformCoordinates(Vector3.FromArray(positions, index * 3), body.getWorldMatrix()));
	const centerOf = (vertices: Vector3[]) => {
		const min = vertices.reduce((a, b) => Vector3.Minimize(a, b), new Vector3(Infinity, Infinity, Infinity));
		const max = vertices.reduce((a, b) => Vector3.Maximize(a, b), new Vector3(-Infinity, -Infinity, -Infinity));
		return min.add(max).scale(0.5);
	};
	const vertices = points(ring);
	const center = centerOf(vertices);
	const axis = center.subtract(centerOf(points(lowerRing))).normalize();
	const radius = Math.max(...vertices.map(point => {
		const delta = point.subtract(center);
		return delta.subtract(axis.scale(Vector3.Dot(delta, axis))).length();
	})) + 0.002;
	const halfWidth = 0.065;
	const cuff = CreateCylinder("fitted-cuff-sleeve", {
		height: halfWidth * 2, diameter: radius * 2, subdivisions: 24,
		tessellation: 128, cap: Mesh.NO_CAP, sideOrientation: Mesh.DOUBLESIDE,
	}, scene);
	cuff.position.copyFrom(center);
	cuff.rotationQuaternion = Quaternion.Identity();
	Quaternion.FromUnitVectorsToRef(Vector3.Up(), axis, cuff.rotationQuaternion);
	cuff.computeWorldMatrix(true);
	const inverse = cuff.getWorldMatrix().clone().invert();
	const localArm = points(Array.from({ length: body.getTotalVertices() }, (_, index) => index))
		.map(point => Vector3.TransformCoordinates(point, inverse));
	const angles = 64;
	const angleOf = (step: number) => (step / angles) * Math.PI * 2;

	/**
	 * A smooth oval band around the arm between local heights yMin and yMax (the cuff's
	 * up axis runs toward the shoulder), with a clearance per row. Real fabric bands are
	 * roomy ovals, not skin-tight copies of every bump: measure the skin on a grid, wrap
	 * each row in an oval, then smooth around and along the band. Rays that slip through
	 * the gap between arm and torso and hit the torso are discarded as outliers.
	 */
	const armBand = (yMin: number, yMax: number, rows: number, clearanceAt: (row: number) => number) => {
		const triangles: [Vector3, Vector3, Vector3][] = [];
		for (let i = 0; i < bodyIndices.length; i += 3) {
			const corners: [Vector3, Vector3, Vector3] = [localArm[bodyIndices[i]], localArm[bodyIndices[i + 1]], localArm[bodyIndices[i + 2]]];
			if (corners.every(point => point.y < yMin) || corners.every(point => point.y > yMax)) continue;
			triangles.push(corners);
		}
		const skinDistance = (y: number, angle: number): number => {
			const ray = new Ray(new Vector3(0, y, 0), new Vector3(Math.cos(angle), 0, Math.sin(angle)));
			let distance = Infinity;
			for (const [a, b, c] of triangles) {
				const hit = ray.intersectsTriangle(a, b, c);
				if (hit && hit.distance > 0) distance = Math.min(distance, hit.distance);
			}
			return Number.isFinite(distance) ? distance : radius;
		};
		const rowY = (row: number) => yMin + ((yMax - yMin) * row) / (rows - 1);
		const skin = Array.from({ length: rows }, (_, row) => {
			const measured = Array.from({ length: angles }, (_, step) => skinDistance(rowY(row), angleOf(step)));
			const median = [...measured].sort((a, b) => a - b)[Math.floor(angles / 2)];
			return measured.map(distance => Math.min(distance, median * 1.35));
		});
		let grid = skin.map((distances, row) => {
		// Oval through the row's extents along the band's two cross axes.
		const ax = Math.max(...distances.map((d, step) => Math.abs(d * Math.cos(angleOf(step)))));
		const az = Math.max(...distances.map((d, step) => Math.abs(d * Math.sin(angleOf(step)))));
		return distances.map((d, step) => {
			const c = Math.cos(angleOf(step)), s = Math.sin(angleOf(step));
			const oval = 1 / Math.sqrt((c * c) / (ax * ax) + (s * s) / (az * az));
				return Math.max(oval, d) + clearanceAt(row);
			});
		});
		const smoothAround = (values: number[]) => values.map((_, step) => {
			let sum = 0;
			for (let k = -3; k <= 3; k++) sum += values[(step + k + angles) % angles];
			return sum / 7;
		});
		grid = grid.map(smoothAround);
		grid = grid.map((values, row) => values.map((_, step) => {
			let sum = 0, count = 0;
			for (let k = -2; k <= 2; k++) {
				const r = row + k;
				if (r < 0 || r >= rows) continue;
				sum += grid[r][step];
				count++;
			}
			return sum / count;
		}));
		// Smoothing must never pull the fabric into the skin.
		grid = grid.map((values, row) => values.map((value, step) => Math.max(value, skin[row][step] + 0.003)));
		/** Radius of the band at height y and in the given direction (bilinear on the grid). */
		return (y: number, direction: Vector3): number => {
			const angle = (Math.atan2(direction.z, direction.x) + Math.PI * 2) % (Math.PI * 2);
			const a = (angle / (Math.PI * 2)) * angles;
			const a0 = Math.floor(a) % angles, a1 = (a0 + 1) % angles, ta = a - Math.floor(a);
			const r = Math.min(rows - 1, Math.max(0, ((y - yMin) / (yMax - yMin)) * (rows - 1)));
			const r0 = Math.floor(r), r1 = Math.min(rows - 1, r0 + 1), tr = r - r0;
			const at = (row: number) => grid[row][a0] * (1 - ta) + grid[row][a1] * ta;
			return at(r0) * (1 - tr) + at(r1) * tr;
		};
	};

	// The cuff: the air bladder makes it about 8 mm thick over the skin.
	const fabricRadius = armBand(-halfWidth, halfWidth, 13, () => 0.008);
	const cloth = cuff.getVerticesData("position")!;
	const indices = cuff.getIndices()!;
	for (let i = 0; i < cloth.length; i += 3) {
		const direction = new Vector3(cloth[i], 0, cloth[i + 2]).normalize();
		const distance = fabricRadius(cloth[i + 1], direction);
		cloth[i] = direction.x * distance;
		cloth[i + 2] = direction.z * distance;
	}
	const normals: number[] = [];
	VertexData.ComputeNormals(cloth, indices, normals);
	cuff.setVerticesData("position", cloth);
	cuff.setVerticesData("normal", normals);
	cuff.refreshBoundingInfo();

	const hoseX = fabricRadius(-halfWidth, Vector3.Right());
	cuff.metadata = { assetId: "fitted-cuff-sleeve", logicalTarget: "cuff", arm: "direito", hosePorts: [[hoseX, -halfWidth, -0.009], [hoseX, -halfWidth, 0.009]] };
	cuff.isPickable = true;
	const fabric = new StandardMaterial("fitted-cuff-fabric", scene);
	fabric.diffuseColor = Color3.White();
	fabric.specularColor.setAll(0.035);
	const texture = new DynamicTexture("fitted-cuff-weave", { width: 1024, height: 512 }, scene, false);
	const context = texture.getContext();
	context.fillStyle = "#202a30";
	context.fillRect(0, 0, 1024, 512);
	context.fillStyle = "#29343a";
	for (let x = 0; x < 1024; x += 5) context.fillRect(x, 0, 1, 512);
	context.fillStyle = "#182227";
	for (let y = 0; y < 512; y += 5) context.fillRect(0, y, 1024, 1);
	context.fillStyle = "#6e7d81";
	for (let x = 0; x < 1024; x += 14) {
		context.fillRect(x, 14, 7, 2);
		context.fillRect(x, 496, 7, 2);
	}
	texture.update();
	fabric.diffuseTexture = texture;
	cuff.material = fabric;
	const trim = new StandardMaterial("fitted-cuff-trim", scene);
	trim.diffuseColor = Color3.FromHexString("#10191e");
	trim.specularColor.setAll(0.02);
	// Rounded hems give the band visible thickness at both edges.
	for (const [name, y] of [["fitted-cuff-hem-top", halfWidth], ["fitted-cuff-hem-bottom", -halfWidth]] as const) {
		const path = Array.from({ length: angles + 1 }, (_, step) => {
			const direction = new Vector3(Math.cos(angleOf(step)), 0, Math.sin(angleOf(step)));
			return direction.scale(fabricRadius(y, direction) - 0.001).add(new Vector3(0, y, 0));
		});
		const hem = CreateTube(name, { path, radius: 0.0045, tessellation: 10, cap: Mesh.NO_CAP }, scene);
		hem.parent = cuff;
		hem.material = trim;
		hem.isPickable = false;
	}

	// Rolled-up shirt sleeve above the cuff: the sleeve must not sit under the cuff, and
	// the mannequin's coarse rings cannot place a hem there, so build it as a band that
	// starts just above the cuff and slips under the shirt's shoulder at the top.
	const sleeveBottom = halfWidth + 0.012;
	const sleeveTop = sleeveBottom + 0.065;
	const sleeveRows = 10;
	// Roomy at the hem, then hugging the skin so the top slips under the shirt's shoulder.
	const sleeveRadius = armBand(sleeveBottom, sleeveTop, sleeveRows, row => 0.010 - 0.009 * (row / (sleeveRows - 1)));
	const sleeve = CreateCylinder("clothing-sleeve-right", {
		height: sleeveTop - sleeveBottom, diameter: radius * 2, subdivisions: sleeveRows - 1,
		tessellation: angles, cap: Mesh.NO_CAP, sideOrientation: Mesh.DOUBLESIDE,
	}, scene);
	const sleeveCloth = sleeve.getVerticesData("position")!;
	for (let i = 0; i < sleeveCloth.length; i += 3) {
		const y = sleeveCloth[i + 1] + (sleeveBottom + sleeveTop) / 2;
		const direction = new Vector3(sleeveCloth[i], 0, sleeveCloth[i + 2]).normalize();
		const distance = sleeveRadius(y, direction);
		sleeveCloth[i] = direction.x * distance;
		sleeveCloth[i + 2] = direction.z * distance;
	}
	const sleeveNormals: number[] = [];
	VertexData.ComputeNormals(sleeveCloth, sleeve.getIndices()!, sleeveNormals);
	sleeve.setVerticesData("position", sleeveCloth);
	// The shirt shell is lit through the mannequin's mirrored normals; flip these to match its shade.
	const flipNormals = (mesh: Mesh, normals?: number[]) => {
		const values = normals ?? Array.from(mesh.getVerticesData("normal") ?? []);
		mesh.setVerticesData("normal", values.map(value => -value));
	};
	flipNormals(sleeve, sleeveNormals);
	sleeve.parent = cuff;
	sleeve.position.y = (sleeveBottom + sleeveTop) / 2;
	const shirtMaterial = scene.getMaterialByName("clothing-shirt-material") ?? (() => {
		const material = new StandardMaterial("clothing-sleeve-material", scene);
		material.diffuseColor = Color3.FromHexString("#1c2b5e");
		material.specularColor.setAll(0.04);
		return material;
	})();
	sleeve.material = shirtMaterial;
	sleeve.isPickable = false;
	// The roll at the hem.
	const rollPath = Array.from({ length: angles + 1 }, (_, step) => {
		const direction = new Vector3(Math.cos(angleOf(step)), 0, Math.sin(angleOf(step)));
		return direction.scale(sleeveRadius(sleeveBottom, direction)).add(new Vector3(0, sleeveBottom + 0.004, 0));
	});
	const roll = CreateTube("clothing-sleeve-right-roll", { path: rollPath, radius: 0.007, tessellation: 12, cap: Mesh.NO_CAP }, scene);
	roll.parent = cuff;
	roll.material = shirtMaterial;
	roll.isPickable = false;
	flipNormals(roll);
	// The sleeve belongs to the shirt: keep it on the body when the cuff is removed.
	sleeve.setParent(body);
	roll.setParent(body);
	const flap = CreateBox("fitted-cuff-velcro", { width: 0.004, height: 0.105, depth: 0.033 }, scene);
	flap.parent = cuff;
	flap.position.x = fabricRadius(0, Vector3.Right()) + 0.001;
	flap.material = trim;
	flap.isPickable = false;
	const tag = CreatePlane("fitted-cuff-artery-label", { width: 0.032, height: 0.043 }, scene);
	tag.parent = cuff;
	tag.position.set(fabricRadius(-0.015, Vector3.Right()) + 0.0032, -0.015, 0);
	tag.rotation.y = -Math.PI / 2;
	tag.isPickable = false;
	const labelTexture = new DynamicTexture("fitted-cuff-label-texture", { width: 256, height: 320 }, scene, false);
	const labelContext = labelTexture.getContext() as unknown as CanvasRenderingContext2D;
	labelContext.fillStyle = "#e8eeeb";
	labelContext.fillRect(0, 0, 256, 320);
	labelContext.fillStyle = "#183c35";
	labelContext.textAlign = "center";
	labelContext.font = "bold 34px Arial";
	labelContext.fillText("ARTÉRIA", 128, 65);
	labelContext.font = "bold 100px Arial";
	labelContext.fillText("↓", 128, 195);
	labelContext.font = "26px Arial";
	labelContext.fillText("BRAÇO DIREITO", 128, 274);
	labelTexture.update();
	const label = new StandardMaterial("fitted-cuff-label", scene);
	label.diffuseTexture = labelTexture;
	label.specularColor.setAll(0);
	tag.material = label;
	cuff.computeWorldMatrix(true);
	return cuff;
}
