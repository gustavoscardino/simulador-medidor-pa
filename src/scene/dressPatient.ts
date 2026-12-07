import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import { MANNEQUIN_VERTEX_COUNT, assignClothingTriangles, patientClothing, planPatientClothing, type PatientClothingPlan } from "./patientClothingRegions";
import { poseRightArmNormals } from "./patientArmPose";

export interface PatientDressing {
	/** Builds the cloth shells from the mannequin's current (posed) vertices. */
	dress(): Mesh[];
}

const colors = { shirt: "#293c55", jeans: "#3e5165", shoes: "#272a2f" };

function findBody(patient: TransformNode): Mesh | undefined {
	return patient.getChildMeshes().find((mesh): mesh is Mesh => mesh instanceof Mesh && mesh.getTotalVertices() === MANNEQUIN_VERTEX_COUNT);
}

/**
 * Plans clothing for the seated mannequin: dark blue short-sleeve T-shirt (the
 * measured right sleeve pulled up above the cuff), jeans and shoes. The head
 * stays bare and faceless. Call this BEFORE posePatientRightArm, which moves
 * the arm vertices the plan classifies, then call dress() after posing.
 * Returns null for any model other than the expected mannequin.
 */
export function planPatientDressing(scene: Scene, patient: TransformNode): PatientDressing | null {
	const body = findBody(patient);
	const original = body?.getVerticesData(VertexBuffer.PositionKind);
	const plan = original ? planPatientClothing(original) : null;
	const originalNormals = body?.getVerticesData(VertexBuffer.NormalKind);
	if (!body || !original || !plan || !originalNormals) return null;
	// posePatientRightArm recomputes every normal with Babylon's winding convention,
	// which points them into this mirrored glTF mesh. Keep the file's outward normals
	// so the shells grow away from the body instead of sinking into it, turned with the
	// posed arm so the sleeve still grows away from it.
	const outward = poseRightArmNormals(original, originalNormals);
	return { dress: () => buildShells(scene, body, plan, outward) };
}

function material(scene: Scene, name: string, hex: string): StandardMaterial {
	const result = new StandardMaterial(name, scene);
	result.diffuseColor = Color3.FromHexString(hex);
	result.specularColor.setAll(0.04);
	result.backFaceCulling = false;
	result.twoSidedLighting = true;
	return result;
}

function buildShells(scene: Scene, body: Mesh, plan: PatientClothingPlan, originalNormals: Float32Array): Mesh[] {
	const positions = body.getVerticesData(VertexBuffer.PositionKind);
	const indices = body.getIndices();
	if (!positions || !indices) return [];
	const triangles = assignClothingTriangles(indices, plan.regions);
	const normals = Array.from(positions, () => 0);
	VertexData.ComputeNormals(positions, indices, normals);
	// Match the imported outward winding after the measured arm is repositioned.
	const alignment = normals.reduce((sum, value, index) => sum + value * originalNormals[index], 0);
	const normalSign = alignment < 0 ? -1 : 1;
	const { offsetM } = patientClothing;
	const garments = [
		{ name: "clothing-shirt", corners: triangles.shirt, color: colors.shirt, offset: (v: number) => (plan.rolledSleeve[v] ? offsetM.roll : offsetM.shirt) },
		{ name: "clothing-jeans", corners: triangles.jeans, color: colors.jeans, offset: (v: number) => offsetM.jeans * plan.jeansClearance[v] },
		{ name: "clothing-shoes", corners: triangles.shoes, color: colors.shoes, offset: () => offsetM.shoes },
	];

	const shells: Mesh[] = [];
	for (const garment of garments) {
		if (garment.corners.length === 0) continue;
		// Compact the used vertices and push each one out along its normal.
		const remap = new Map<number, number>();
		const shellPositions: number[] = [];
		const shellNormals: number[] = [];
		const shellIndices: number[] = [];
		for (const corner of garment.corners) {
			let local = remap.get(corner);
			if (local === undefined) {
				local = remap.size;
				remap.set(corner, local);
				const push = garment.offset(corner);
				for (let axis = 0; axis < 3; axis++) {
					shellPositions.push(positions[corner * 3 + axis] + normals[corner * 3 + axis] * normalSign * push);
					shellNormals.push(normals[corner * 3 + axis] * normalSign);
				}
			}
			shellIndices.push(local);
		}
		const mesh = new Mesh(garment.name, scene);
		const data = new VertexData();
		data.positions = shellPositions;
		data.normals = shellNormals;
		data.indices = shellIndices;
		data.applyToMesh(mesh);
		// Same transform as the body: the shell shares its coordinate space and winding.
		mesh.parent = body;
		mesh.material = material(scene, `${garment.name}-material`, garment.color);
		mesh.isPickable = false;
		mesh.checkCollisions = false;
		shells.push(mesh);
	}
	return shells;
}
