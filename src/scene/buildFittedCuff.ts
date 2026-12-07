import { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { Ray } from "@babylonjs/core/Culling/ray";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";

/** Fitted fabric cuff aligned to the current mannequin's posed right upper arm. */
export function buildFittedCuff(scene: Scene, patient: TransformNode): Mesh {
	const body = patient.getChildMeshes().find(mesh => mesh.metadata?.patientBody || mesh.getTotalVertices() === 1464);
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
	const halfWidth = 0.060;
	const cuff = CreateCylinder("fitted-cuff-sleeve", {
		height: halfWidth * 2, diameter: radius * 2, subdivisions: 24,
		tessellation: 128, cap: Mesh.NO_CAP, sideOrientation: Mesh.DOUBLESIDE,
	}, scene);
	// Keep the lower edge clear of the bend and the upper edge clear of the shoulder.
	cuff.position.copyFrom(center).addInPlace(axis.scale(0.007));
	cuff.rotationQuaternion = Quaternion.Identity();
	Quaternion.FromUnitVectorsToRef(Vector3.Up(), axis, cuff.rotationQuaternion);
	cuff.computeWorldMatrix(true);
	const inverse = cuff.getWorldMatrix().clone().invert();
	const localArm = points(Array.from({ length: body.getTotalVertices() }, (_, index) => index))
		.map(point => Vector3.TransformCoordinates(point, inverse));
	const triangles: { corners: [Vector3, Vector3, Vector3]; low: number; high: number }[] = [];
	for (let i = 0; i < bodyIndices.length; i += 3) {
		const a = bodyIndices[i], b = bodyIndices[i + 1], c = bodyIndices[i + 2];
		const corners: [Vector3, Vector3, Vector3] = [localArm[a], localArm[b], localArm[c]];
		const low = Math.min(...corners.map(point => point.y));
		const high = Math.max(...corners.map(point => point.y));
		if (high < -halfWidth || low > halfWidth) continue;
		triangles.push({ corners, low, high });
	}

	// Follow the skin at every row around the full band, including the two hems.
	// A single ellipse measured in the middle can cross the skin near an edge.
	const fabricRadius = (y: number, direction: Vector3): number => {
		const ray = new Ray(new Vector3(0, y, 0), direction);
		let distance = Infinity;
		for (const { corners, low, high } of triangles) {
			if (y < low || y > high) continue;
			const hit = ray.intersectsTriangle(...corners);
			if (hit && hit.distance > 0) distance = Math.min(distance, hit.distance);
		}
		return Number.isFinite(distance) ? distance + 0.007 : radius;
	};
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
	// Sew the flap and label onto the same curved surface so neither sinks
	// into the fabric when the cuff is refit to a different contour.
	const makePatch = (name: string, centerY: number, height: number, halfAngle: number, clearance: number): Mesh => {
		const columns = 12, rows = 16;
		const points: number[] = [], uv: number[] = [], indices: number[] = [], normals: number[] = [];
		for (let row = 0; row <= rows; row++) {
			const y = centerY + (row / rows - 0.5) * height;
			for (let col = 0; col <= columns; col++) {
				const angle = (col / columns * 2 - 1) * halfAngle;
				const direction = new Vector3(Math.cos(angle), 0, Math.sin(angle));
				const radius = fabricRadius(y, direction) + clearance;
				points.push(direction.x * radius, y, direction.z * radius);
				uv.push(1 - col / columns, row / rows);
				if (row === rows || col === columns) continue;
				const corner = row * (columns + 1) + col;
				const nextRow = corner + columns + 1;
				indices.push(corner, nextRow, corner + 1, corner + 1, nextRow, nextRow + 1);
			}
		}
		VertexData.ComputeNormals(points, indices, normals);
		const patch = new Mesh(name, scene);
		const geometry = new VertexData();
		geometry.positions = points;
		geometry.indices = indices;
		geometry.normals = normals;
		geometry.uvs = uv;
		geometry.applyToMesh(patch);
		patch.parent = cuff;
		patch.isPickable = false;
		return patch;
	};

	const trim = new StandardMaterial("fitted-cuff-trim", scene);
	trim.diffuseColor = Color3.FromHexString("#10191e");
	trim.specularColor.setAll(0.02);
	trim.backFaceCulling = false;
	makePatch("fitted-cuff-velcro", 0, 0.105, 0.32, 0.003).material = trim;
	const tag = makePatch("fitted-cuff-artery-label", -0.015, 0.043, 0.28, 0.005);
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
	label.backFaceCulling = false;
	tag.material = label;
	cuff.computeWorldMatrix(true);
	return cuff;
}
