import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { SubMesh } from "@babylonjs/core/Meshes/subMesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { MultiMaterial } from "@babylonjs/core/Materials/multiMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import { MANNEQUIN_VERTEX_COUNT, assignClothingTriangles, planPatientClothing } from "./patientClothingRegions";

export interface PatientDressing {
	/** Applies the clothing materials to the posed mannequin. */
	dress(): void;
}

const colors = { shirt: "#293c55", jeans: "#3e5165", shoes: "#272a2f" } as const;

export function planPatientDressing(scene: Scene, patient: TransformNode): PatientDressing | null {
	const body = patient.getChildMeshes().find((mesh): mesh is Mesh => mesh instanceof Mesh && mesh.getTotalVertices() === MANNEQUIN_VERTEX_COUNT);
	const positions = body?.getVerticesData(VertexBuffer.PositionKind);
	const indices = body?.getIndices();
	const skin = body?.material;
	const plan = positions && planPatientClothing(positions);
	if (!body || !indices || !plan || !skin) return null;
	const triangles = assignClothingTriangles(indices, plan.regions);

	return {
		dress: () => {
			// Share the body's vertices and morph targets. Offset shells separated at
			// the imported mesh seams, revealing thin lines of skin through the cloth.
			const material = new MultiMaterial("patient-clothing", scene);
			material.subMaterials.push(skin);
			for (const [name, color] of Object.entries(colors)) {
				const garment = new StandardMaterial(`clothing-${name}-material`, scene);
				garment.diffuseColor = Color3.FromHexString(color);
				garment.specularColor.setAll(0.04);
				garment.backFaceCulling = false;
				garment.twoSidedLighting = true;
				material.subMaterials.push(garment);
			}

			const groups = [triangles.skin, triangles.shirt, triangles.jeans, triangles.shoes];
			body.setIndices(groups.flat());
			body.releaseSubMeshes();
			let start = 0;
			for (const [materialIndex, group] of groups.entries()) {
				if (group.length > 0) SubMesh.CreateFromIndices(materialIndex, start, group.length, body);
				start += group.length;
			}
			body.material = material;
		},
	};
}
