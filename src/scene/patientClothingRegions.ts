// Framework-free region plan for dressing sitting_mannequin.glb. Kept free of
// Babylon.js so tests can compile and run it directly under Node.
//
// The mannequin is a single 1464-vertex mesh with one grey material, so
// clothing is built as separate offset shells from subsets of its triangles.
// Coordinates are the mesh's own: +Z is up (feet 0, head about 1.25), -Y is
// forward and X is lateral. Classification must run on the ORIGINAL vertices,
// before posePatientRightArm moves the right arm.

export const MANNEQUIN_VERTEX_COUNT = 1464;

/** Right arm (shoulder to fingertips) in sitting_mannequin.glb, shared with the pose helper. */
export const RIGHT_ARM_FIRST_VERTEX = 1003;
export const RIGHT_ARM_LAST_VERTEX = 1338;
/** Outer deltoid/triceps vertices that join the right arm to the torso. */
export const RIGHT_ARM_OUTER_VERTICES: readonly number[] = [993, 994, 995, 996, 997, 998, 1424, 1443, 1444];

/** "bareArm" is the exposed part of an arm: no garment may reach it, so hems end exactly on the sleeve edge. */
export type ClothingRegion = "skin" | "shirt" | "jeans" | "shoes" | "bareArm";

export const clothingRegionCodes: Record<ClothingRegion, number> = { skin: 0, shirt: 1, jeans: 2, shoes: 3, bareArm: 4 };

export const armSideCodes = { none: 0, right: 1, left: 2 } as const;

export const patientClothing = {
	/** Above this height non-arm vertices are the bare neck and head (the head has no face). */
	neckZ: 0.985,
	/** Shirt hem; jeans start below it. */
	waistZ: 0.6,
	/** Below this height the feet get shoes. */
	ankleZ: 0.075,
	/** Upper arm vertices from here up are covered by the sleeve. */
	leftSleeveEdgeZ: 0.8,
	/**
	 * The measured right arm has the sleeve pulled up. The fitted cuff is centred
	 * near z 0.78 and is 13 cm tall, so its top edge reaches about z 0.85.
	 */
	rightSleeveEdgeZ: 0.86,
	/** Sleeve vertices below this height on the rolled right sleeve form a thicker roll (a short band above the hem). */
	rollTopZ: 0.92,
	/** Vertices on the left side whose mirror image lies this close to a right-arm vertex are left-arm. */
	mirrorToleranceM: 0.008,
	/** Outward offset of each cloth shell along vertex normals, in metres. */
	offsetM: { shirt: 0.006, jeans: 0.006, shoes: 0.008, roll: 0.008 },
	/** Jeans stay flush with the surface where the hands rest on the thighs. */
	handContactM: { flush: 0.012, full: 0.04 },
} as const;

export interface PatientClothingPlan {
	/** Region code per vertex (see clothingRegionCodes). */
	regions: Uint8Array;
	/** Arm each vertex belongs to (see armSideCodes). */
	arm: Uint8Array;
	/** 1 for vertices of the pulled-up right sleeve. */
	rolledSleeve: Uint8Array;
	/** Jeans offset multiplier per vertex, 0 against a resting hand and 1 away from it. */
	jeansClearance: Float32Array;
}

export function isRightArmVertex(index: number): boolean {
	return (index >= RIGHT_ARM_FIRST_VERTEX && index <= RIGHT_ARM_LAST_VERTEX) || RIGHT_ARM_OUTER_VERTICES.includes(index);
}

/** Returns null when the mesh is not the expected mannequin, so callers can skip dressing it. */
export function planPatientClothing(positions: ArrayLike<number>): PatientClothingPlan | null {
	const count = positions.length / 3;
	if (count !== MANNEQUIN_VERTEX_COUNT) return null;
	const c = patientClothing;
	const rightIndices: number[] = [];
	for (let v = 0; v < count; v++) if (isRightArmVertex(v)) rightIndices.push(v);

	// The mesh is only roughly symmetric, so the left arm is every left-side
	// vertex that sits within a few millimetres of a mirrored right-arm vertex.
	const isLeftArm = new Uint8Array(count);
	for (let v = 0; v < count; v++) {
		const x = positions[v * 3];
		if (x <= 0) continue;
		for (const r of rightIndices) {
			if (Math.hypot(x + positions[r * 3], positions[v * 3 + 1] - positions[r * 3 + 1], positions[v * 3 + 2] - positions[r * 3 + 2]) <= c.mirrorToleranceM) {
				isLeftArm[v] = 1;
				break;
			}
		}
	}

	const regions = new Uint8Array(count);
	const arm = new Uint8Array(count);
	const rolledSleeve = new Uint8Array(count);
	const restingHandVertices: number[] = [];
	for (let v = 0; v < count; v++) {
		const z = positions[v * 3 + 2];
		const right = isRightArmVertex(v);
		const left = isLeftArm[v] === 1;
		if (right || left) {
			arm[v] = right ? armSideCodes.right : armSideCodes.left;
			const edge = right ? c.rightSleeveEdgeZ : c.leftSleeveEdgeZ;
			if (z >= edge) {
				regions[v] = clothingRegionCodes.shirt;
				if (right && z < c.rollTopZ) rolledSleeve[v] = 1;
			} else {
				regions[v] = clothingRegionCodes.bareArm;
				if (z < c.waistZ) restingHandVertices.push(v);
			}
		} else if (z > c.neckZ) regions[v] = clothingRegionCodes.skin;
		else if (z >= c.waistZ) regions[v] = clothingRegionCodes.shirt;
		else if (z > c.ankleZ) regions[v] = clothingRegionCodes.jeans;
		else regions[v] = clothingRegionCodes.shoes;
	}

	const jeansClearance = new Float32Array(count).fill(1);
	for (let v = 0; v < count; v++) {
		if (regions[v] !== clothingRegionCodes.jeans && regions[v] !== clothingRegionCodes.shoes) continue;
		let nearest = Infinity;
		for (const h of restingHandVertices) {
			nearest = Math.min(nearest, Math.hypot(
				positions[v * 3] - positions[h * 3], positions[v * 3 + 1] - positions[h * 3 + 1], positions[v * 3 + 2] - positions[h * 3 + 2]));
		}
		const { flush, full } = c.handContactM;
		jeansClearance[v] = Math.min(1, Math.max(0, (nearest - flush) / (full - flush)));
	}
	return { regions, arm, rolledSleeve, jeansClearance };
}

export interface ClothingTriangles {
	/** Triangle corner indices into the source vertex array, three per triangle. */
	shirt: number[];
	jeans: number[];
	shoes: number[];
}

/**
 * Assigns every triangle to at most one cloth shell. A triangle that touches
 * several regions goes to the garment that wins by priority (shirt, then jeans,
 * then shoes), so hems end on the next vertex ring instead of leaving bare
 * bands at the waist, collar and ankles. Triangles that touch an exposed arm
 * stay bare, so sleeves stop exactly at their edge (and never reach the cuff).
 * Triangles that only touch skin, or mix shoes with skin, stay bare too.
 */
export function assignClothingTriangles(indices: ArrayLike<number>, regions: Uint8Array): ClothingTriangles {
	const { shirt, jeans, shoes, skin, bareArm } = clothingRegionCodes;
	const result: ClothingTriangles = { shirt: [], jeans: [], shoes: [] };
	for (let t = 0; t < indices.length; t += 3) {
		const corners = [indices[t], indices[t + 1], indices[t + 2]];
		const codes = corners.map(corner => regions[corner]);
		if (codes.includes(bareArm)) continue;
		if (codes.includes(shirt)) result.shirt.push(...corners);
		else if (codes.includes(jeans)) result.jeans.push(...corners);
		else if (!codes.includes(skin)) result.shoes.push(...corners);
	}
	return result;
}
