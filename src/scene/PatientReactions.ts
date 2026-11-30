import type { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { MorphTarget } from "@babylonjs/core/Morph/morphTarget";
import { MorphTargetManager } from "@babylonjs/core/Morph/morphTargetManager";
import { MANNEQUIN_VERTEX_COUNT, isRightArmVertex, patientClothing } from "./patientClothingRegions";

/** Peak head turn toward the learner, in radians (about 29 degrees). */
const maxHeadYaw = 0.5;
/** Chest displacement at full inhalation, in metres of the mesh's own space. */
const breathForward = 0.006;
const breathUp = 0.002;
const breathPeriodMs = 4200;
/** The patient follows a learner closer than this, in metres. */
const lookRadius = 2.4;

const smoothstep = (edge0: number, edge1: number, value: number): number => {
	const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
	return t * t * (3 - 2 * t);
};

interface MorphedMesh {
	mesh: Mesh;
	manager: MorphTargetManager;
	breath: MorphTarget;
	headLeft: MorphTarget;
	headRight: MorphTarget;
}

/**
 * Small signs of life on the seated mannequin: slow breathing and the head turning
 * toward the learner. The mannequin has no skeleton, so both are morph targets
 * built from its own vertices (mesh space: +Z up, -Y forward). The measured right
 * arm never moves, so it stays inside the fitted cuff.
 */
export class PatientReactions {
	private _meshes: MorphedMesh[] = [];
	private _body: Mesh | null = null;
	private _pivot = Vector3.Zero();
	private _yaw = 0;
	private _lastUpdate = 0;
	private _startedAt = performance.now();

	public constructor(private _scene: Scene) {
		const patient = _scene.getTransformNodeByName("patient-root");
		const body = patient?.getChildMeshes().find((mesh): mesh is Mesh => mesh instanceof Mesh && mesh.getTotalVertices() === MANNEQUIN_VERTEX_COUNT);
		const positions = body?.getVerticesData(VertexBuffer.PositionKind);
		if (!body || !positions || body.morphTargetManager) return;
		this._body = body;

		// Neck pivot and torso centre, measured on the body's own vertices.
		let neckX = 0, neckY = 0, neckCount = 0, torsoY = 0, torsoCount = 0;
		for (let v = 0; v < positions.length / 3; v++) {
			if (isRightArmVertex(v)) continue;
			const x = positions[v * 3], y = positions[v * 3 + 1], z = positions[v * 3 + 2];
			if (Math.abs(x) > 0.1) continue;
			if (z > patientClothing.neckZ && z < patientClothing.neckZ + 0.04) { neckX += x; neckY += y; neckCount++; }
			if (z > 0.7 && z < 0.9) { torsoY += y; torsoCount++; }
		}
		if (!neckCount || !torsoCount) return;
		this._pivot.set(neckX / neckCount, neckY / neckCount, patientClothing.neckZ);
		const torsoCenterY = torsoY / torsoCount;

		const shirt = body.getChildMeshes(true).find((mesh): mesh is Mesh => mesh instanceof Mesh && mesh.name === "clothing-shirt");
		for (const mesh of [body, shirt]) {
			if (!mesh) continue;
			const source = mesh === body ? positions : mesh.getVerticesData(VertexBuffer.PositionKind);
			if (!source) continue;
			this._meshes.push(this._buildTargets(mesh, source, mesh === body, torsoCenterY));
		}
	}

	private _buildTargets(mesh: Mesh, source: ArrayLike<number>, isBody: boolean, torsoCenterY: number): MorphedMesh {
		const count = source.length / 3;
		const breath = new Float32Array(source.length);
		const left = new Float32Array(source.length);
		const right = new Float32Array(source.length);
		const pivot = this._pivot;
		for (let v = 0; v < count; v++) {
			const i = v * 3;
			const x = source[i], y = source[i + 1], z = source[i + 2];
			const fixedArm = isBody && isRightArmVertex(v);
			// Chest: front of the torso between the waist and the collarbones, away from both arms.
			const chest = fixedArm ? 0 : smoothstep(0.62, 0.8, z) * (1 - smoothstep(0.92, patientClothing.neckZ, z))
				* (1 - smoothstep(0.07, 0.12, Math.abs(x))) * Math.min(1, Math.max(0, (torsoCenterY - y) / 0.08));
			breath[i] = x;
			breath[i + 1] = y - breathForward * chest;
			breath[i + 2] = z + breathUp * chest;
			// Head and neck: rotate about the vertical axis, blending in over the neck.
			const head = fixedArm || Math.abs(x) > 0.12 ? 0 : smoothstep(patientClothing.neckZ, patientClothing.neckZ + 0.07, z);
			for (const [target, sign] of [[left, 1], [right, -1]] as const) {
				const angle = sign * maxHeadYaw * head;
				const dx = x - pivot.x, dy = y - pivot.y;
				target[i] = pivot.x + dx * Math.cos(angle) - dy * Math.sin(angle);
				target[i + 1] = pivot.y + dx * Math.sin(angle) + dy * Math.cos(angle);
				target[i + 2] = z;
			}
		}
		const manager = new MorphTargetManager(this._scene);
		const make = (name: string, data: Float32Array) => {
			const target = new MorphTarget(`${mesh.name}-${name}`, 0, this._scene);
			target.setPositions(data);
			manager.addTarget(target);
			return target;
		};
		const morphed = { mesh, manager, breath: make("breath", breath), headLeft: make("head-left", left), headRight: make("head-right", right) };
		mesh.morphTargetManager = manager;
		return morphed;
	}

	/** Advances breathing and eases the head toward the learner. Call once per frame. */
	public update(learner: Vector3 | null, now = performance.now()): void {
		const body = this._body;
		if (!body || !this._meshes.length) return;
		const dt = this._lastUpdate ? Math.max(0, Math.min(0.1, (now - this._lastUpdate) / 1000)) : 0;
		this._lastUpdate = now;

		const breath = 0.5 - 0.5 * Math.cos(((now - this._startedAt) / breathPeriodMs) * Math.PI * 2);
		let targetYaw = 0;
		if (learner) {
			const local = Vector3.TransformCoordinates(learner, Matrix.Invert(body.getWorldMatrix()));
			const dx = local.x - this._pivot.x;
			const dy = local.y - this._pivot.y;
			const angle = Math.atan2(dx, -dy);
			// Only a learner in front of the patient and within reach catches their attention.
			const worldDistance = Vector3.Distance(learner, Vector3.TransformCoordinates(this._pivot, body.getWorldMatrix()));
			if (worldDistance < lookRadius && Math.abs(angle) < Math.PI * 0.6) {
				targetYaw = Math.max(-maxHeadYaw, Math.min(maxHeadYaw, angle));
			}
		}
		this._yaw += (targetYaw - this._yaw) * Math.min(1, dt * 2.5);
		for (const morphed of this._meshes) {
			morphed.breath.influence = breath;
			morphed.headLeft.influence = Math.max(0, this._yaw) / maxHeadYaw;
			morphed.headRight.influence = Math.max(0, -this._yaw) / maxHeadYaw;
		}
	}

	public dispose(): void {
		for (const { mesh, manager } of this._meshes) {
			mesh.morphTargetManager = null;
			manager.dispose();
		}
		this._meshes = [];
		this._body = null;
	}
}
