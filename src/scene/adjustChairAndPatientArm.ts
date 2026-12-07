import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";

/**
 * Elevates the examination chair armrest to support the patient's arm
 * at heart level (3rd-5th intercostal space, ~1.06m - 1.09m above floor).
 */
export function raiseChairArmrest(chairRoot: TransformNode, deltaElevationY = 0.15): void {
	// The chair model hierarchy scales local units by 0.035 to world meters.
	const localDeltaZ = deltaElevationY / 0.035;

	// 1. Armrest pad cushion (chair_Object_11)
	const m11 = chairRoot.getChildMeshes().find(m => m.name.endsWith("Object_11")) as Mesh | undefined;
	if (m11) {
		const pos = m11.getVerticesData("position");
		if (pos) {
			m11.computeWorldMatrix(true);
			const wm = m11.getWorldMatrix().asArray();
			for (let i = 0; i < pos.length; i += 3) {
				const wz = pos[i] * wm[2] + pos[i + 1] * wm[6] + pos[i + 2] * wm[10] + wm[14];
				const wy = pos[i] * wm[1] + pos[i + 1] * wm[5] + pos[i + 2] * wm[9] + wm[13];
				// Armrest cushion is located on the patient's right side (wz < -1.40) and above seat frame (wy > 0.85)
				if (wz < -1.40 && wy > 0.85) {
					pos[i + 2] += localDeltaZ;
				}
			}
			m11.setVerticesData("position", pos);
			m11.refreshBoundingInfo();
		}
	}

	// 2. Armrest metal mounting plate (chair_Object_9)
	const m9 = chairRoot.getChildMeshes().find(m => m.name.endsWith("Object_9")) as Mesh | undefined;
	if (m9) {
		const pos = m9.getVerticesData("position");
		if (pos) {
			m9.computeWorldMatrix(true);
			const wm = m9.getWorldMatrix().asArray();
			for (let i = 0; i < pos.length; i += 3) {
				const wz = pos[i] * wm[2] + pos[i + 1] * wm[6] + pos[i + 2] * wm[10] + wm[14];
				const wy = pos[i] * wm[1] + pos[i + 1] * wm[5] + pos[i + 2] * wm[9] + wm[13];
				if (wz < -1.40 && wy > 0.80) {
					pos[i + 2] += localDeltaZ;
				}
			}
			m9.setVerticesData("position", pos);
			m9.refreshBoundingInfo();
		}
	}

	// 3. Armrest telescoping post and bracket (chair_Object_10)
	const m10 = chairRoot.getChildMeshes().find(m => m.name.endsWith("Object_10")) as Mesh | undefined;
	if (m10) {
		const pos = m10.getVerticesData("position");
		if (pos) {
			m10.computeWorldMatrix(true);
			const wm = m10.getWorldMatrix().asArray();
			for (let i = 0; i < pos.length; i += 3) {
				const wz = pos[i] * wm[2] + pos[i + 1] * wm[6] + pos[i + 2] * wm[10] + wm[14];
				const wy = pos[i] * wm[1] + pos[i + 1] * wm[5] + pos[i + 2] * wm[9] + wm[13];
				// Telescoping post: raise upper section while keeping lower vertices anchored in clamp collar (wy <= 0.72)
				if (wz < -1.40 && wy > 0.72) {
					pos[i + 2] += localDeltaZ;
				}
			}
			m10.setVerticesData("position", pos);
			m10.refreshBoundingInfo();
		}
	}
}

import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { MANNEQUIN_VERTEX_COUNT, RIGHT_ARM_FIRST_VERTEX, RIGHT_ARM_LAST_VERTEX, RIGHT_ARM_OUTER_VERTICES } from "./patientClothingRegions";

function smoothStep(value: number): number {
	const t = Math.max(0, Math.min(1, value));
	return t * t * (3 - 2 * t);
}

/**
 * Re-poses the seated mannequin's right arm so that the forearm and hand
 * are supported horizontally on the elevated armrest at heart level.
 *
 * In sitting_mannequin.glb (1464 vertices), vertices 1003 through 1338 comprise
 * the entire right arm from upper arm/shoulder down to fingertips. The right leg
 * and pelvis (vertices 700-960) are completely separate in topology and are left
 * 100% untouched. All mesh triangles are fully preserved to keep the mannequin
 * watertight with smooth shading and zero holes or tearing.
 */
export function posePatientRightArm(patientRoot: TransformNode): void {
	const childMeshes = patientRoot.getChildMeshes();
	for (const mesh of childMeshes) {
		if (!(mesh instanceof Mesh)) continue;
		const pos = mesh.getVerticesData("position");
		if (!pos) continue;

		const origPos = Float32Array.from(pos);
		const origIndices = mesh.getIndices();

		// Displacement vectors from original resting-on-lap pose to elevated armrest pose
		const dxElbow = -0.220;
		const dyElbow = -0.010;
		const dzElbow = +0.105;

		const dxHand = -0.235;
		const dyHand = +0.010;
		// The wrist and palm need more lift than the elbow to rest on the pad.
		const dzHand = +0.313;

		let modified = false;

		// Total vertices in mesh
		const totalVerts = pos.length / 3;

		// Outer shoulder / tricep vertices in sitting_mannequin.glb that connect seamlessly with the arm
		const outerArmIndices = new Set(RIGHT_ARM_OUTER_VERTICES);

		for (let v = 0; v < totalVerts; v++) {
			// Restrict displacement strictly to the right arm vertex group (1003..1338) and outer deltoid/tricep.
			// This prevents any accidental movement of thigh, knee, or torso geometry.
			const isArm = (totalVerts === MANNEQUIN_VERTEX_COUNT)
				? ((v >= RIGHT_ARM_FIRST_VERTEX && v <= RIGHT_ARM_LAST_VERTEX) || outerArmIndices.has(v))
				: (origPos[v * 3] <= -0.11 && origPos[v * 3 + 2] >= 0.45 && origPos[v * 3 + 2] <= 1.05 && origPos[v * 3 + 1] >= -0.28);

			if (!isArm) continue;
			modified = true;

			const i = v * 3;
			const y = origPos[i + 1];
			const z = origPos[i + 2];

			// Blend across the joint so neighboring elbow vertices move together
			// as the forearm rises, including those on opposite sides of the bend.
			const upper = smoothStep((0.98 - z) / 0.34);
			const forearm = Math.max(0, Math.min(1, (0.10 - y) / 0.34))
				* smoothStep((0.68 - z) / 0.08);

			// Ease the oversized cross section just above the elbow into the
			// narrower upper arm. Center the taper on the source arm, not the cuff.
			const taper = smoothStep((z - 0.61) / 0.065) * smoothStep((0.77 - z) / 0.08)
				* smoothStep((y + 0.025) / 0.07);
			// Restore volume across the upper arm, including the skin under the
			// band, and blend into the shoulder and elbow over several mesh rows.
			const upperArmVolume = smoothStep((z - 0.68) / 0.09) * smoothStep((0.93 - z) / 0.11);
			pos[i] += dxElbow * upper + (dxHand - dxElbow) * forearm
				+ (origPos[i] + 0.19) * (0.18 * upperArmVolume - 0.18 * taper);
			pos[i + 1] += dyElbow * upper + (dyHand - dyElbow) * forearm
				+ (y - 0.108) * 0.18 * upperArmVolume - (y - 0.095) * 0.12 * taper;
			pos[i + 2] += dzElbow * upper + (dzHand - dzElbow) * forearm;
		}

		if (modified) {
			mesh.setVerticesData("position", pos);

			// Recompute smooth vertex normals so lighting across the reposed arm is seamless
			if (origIndices) {
				const normals = mesh.getVerticesData("normal") ?? new Float32Array(pos.length);
				VertexData.ComputeNormals(pos, origIndices, normals);
				mesh.setVerticesData("normal", normals);
			}

			mesh.refreshBoundingInfo();
		}
	}
}
