import { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { clinicalLayout } from "./clinicalLayout";

export interface SupplyProps {
	alcohol: TransformNode;
	cotton: TransformNode;
	tape: TransformNode;
}

function solid(scene: Scene, name: string, hex: string, specular = 0.08): StandardMaterial {
	const material = new StandardMaterial(name, scene);
	material.diffuseColor = Color3.FromHexString(hex);
	material.specularColor.setAll(specular);
	return material;
}

/** Flat label with exact Portuguese text, facing +Z toward the learner's work position. */
function labelPlane(scene: Scene, name: string, width: number, height: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): Mesh {
	const plane = CreatePlane(name, { width, height }, scene);
	const texture = new DynamicTexture(`${name}-texture`, { width: 512, height: Math.round(512 * height / width) }, scene, false);
	const size = texture.getSize();
	draw(texture.getContext() as unknown as CanvasRenderingContext2D, size.width, size.height);
	texture.update();
	const material = new StandardMaterial(`${name}-material`, scene);
	material.diffuseTexture = texture;
	material.emissiveColor = new Color3(0.55, 0.55, 0.55);
	material.specularColor.setAll(0);
	plane.material = material;
	// CreatePlane's front is local -Z; turn it toward +Z, where the learner stands.
	plane.rotation.y = Math.PI;
	plane.isPickable = false;
	return plane;
}

/**
 * Small visual props from the checklist: the 70% alcohol bottle and cotton
 * used to disinfect the stethoscope (item 2), and the measuring tape used to
 * size the cuff (item 9, a pre-established step in this simulator). The
 * alcohol and cotton are taken first, then wiped on the stethoscope; the tape is
 * scenery and is never pickable, so touching it cannot count as a wrong action.
 */
export function buildSupplyProps(scene: Scene, surfaces: { trayTopY: number; counterTopY: number }): SupplyProps {
	const { alcohol: alcoholSpot, cotton: cottonSpot, tape: tapeSpot } = clinicalLayout.supplyProps;
	// Their own target: soaking the cotton is the first half of item 2, not the stethoscope itself.
	const disinfection = { assetId: "disinfection-supplies", logicalTarget: "disinfection-supplies" };

	// --- Alcohol 70%: white bottle, blue flip cap, printed label.
	const alcohol = new TransformNode("alcohol-bottle-root", scene);
	alcohol.position.set(alcoholSpot[0], surfaces.trayTopY, alcoholSpot[1]);
	const bottleMaterial = solid(scene, "alcohol-bottle-material", "#f1f5f4", 0.25);
	const body = CreateCylinder("alcohol-bottle-body", { diameter: 0.044, height: 0.105, tessellation: 24 }, scene);
	body.parent = alcohol;
	body.position.y = 0.0525;
	body.material = bottleMaterial;
	const shoulder = CreateCylinder("alcohol-bottle-shoulder", { diameterBottom: 0.044, diameterTop: 0.022, height: 0.016, tessellation: 24 }, scene);
	shoulder.parent = alcohol;
	shoulder.position.y = 0.113;
	shoulder.material = bottleMaterial;
	const cap = CreateCylinder("alcohol-bottle-cap", { diameter: 0.026, height: 0.02, tessellation: 20 }, scene);
	cap.parent = alcohol;
	cap.position.y = 0.131;
	cap.material = solid(scene, "alcohol-cap-material", "#1d5fc4");
	const label = labelPlane(scene, "alcohol-bottle-label", 0.04, 0.05, (ctx, w, h) => {
		ctx.fillStyle = "#ffffff";
		ctx.fillRect(0, 0, w, h);
		ctx.fillStyle = "#1d5fc4";
		ctx.fillRect(0, 0, w, h * 0.2);
		ctx.fillRect(0, h * 0.86, w, h * 0.14);
		ctx.fillStyle = "#14325f";
		ctx.textAlign = "center";
		ctx.font = `bold ${Math.round(h * 0.17)}px Arial`;
		ctx.fillText("ÁLCOOL", w / 2, h * 0.47);
		ctx.font = `bold ${Math.round(h * 0.30)}px Arial`;
		ctx.fillText("70%", w / 2, h * 0.76);
	});
	label.parent = alcohol;
	label.position.set(0, 0.05, 0.0225);

	// --- Cotton: white dish holding a mound of cotton balls.
	const cotton = new TransformNode("cotton-dish-root", scene);
	cotton.position.set(cottonSpot[0], surfaces.trayTopY, cottonSpot[1]);
	const dish = CreateCylinder("cotton-dish-body", { diameterTop: 0.066, diameterBottom: 0.05, height: 0.016, tessellation: 28 }, scene);
	dish.parent = cotton;
	dish.position.y = 0.008;
	dish.material = solid(scene, "cotton-dish-material", "#e9eeee", 0.3);
	const cottonMaterial = solid(scene, "cotton-ball-material", "#fbfbf8", 0);
	// Fixed offsets keep the mound identical on every load and restart.
	const balls: [number, number, number][] = [[-0.016, 0.0, 0], [0.014, 0.004, 0.004], [0.0, 0.0, -0.016], [-0.004, 0.018, 0.012], [0.012, 0.0, -0.012], [-0.014, 0.012, -0.008]];
	balls.forEach(([x, z, lift], index) => {
		const ball = CreateSphere(`cotton-ball-${index}`, { diameter: 0.024, segments: 10 }, scene);
		ball.parent = cotton;
		ball.position.set(x, 0.021 + lift, z);
		ball.scaling.set(1, 0.85, 1);
		ball.material = cottonMaterial;
	});
	const cottonLabel = labelPlane(scene, "cotton-dish-label", 0.05, 0.014, (ctx, w, h) => {
		ctx.fillStyle = "#fbfbf8";
		ctx.fillRect(0, 0, w, h);
		ctx.fillStyle = "#264338";
		ctx.textAlign = "center";
		ctx.font = `bold ${Math.round(h * 0.7)}px Arial`;
		ctx.fillText("ALGODÃO", w / 2, h * 0.76);
	});
	cottonLabel.parent = cotton;
	cottonLabel.position.set(0, 0.0075, 0.0335);
	cottonLabel.rotation.x = -0.35;

	for (const node of [alcohol, cotton]) {
		for (const mesh of node.getChildMeshes()) {
			if (mesh.name.endsWith("label")) continue;
			mesh.isPickable = true;
			mesh.metadata = disinfection;
		}
	}

	// --- Measuring tape: yellow coil with an extended centimetre ribbon, on the counter.
	const tape = new TransformNode("measuring-tape-root", scene);
	tape.position.set(tapeSpot.x, surfaces.counterTopY, tapeSpot.z);
	tape.rotation.y = tapeSpot.rotationY;
	const coil = CreateCylinder("measuring-tape-coil", { diameter: 0.075, height: 0.014, tessellation: 36 }, scene);
	coil.parent = tape;
	coil.position.y = 0.007;
	coil.material = solid(scene, "measuring-tape-case-material", "#f2c40f", 0.2);
	const hub = CreateCylinder("measuring-tape-hub", { diameter: 0.026, height: 0.003, tessellation: 24 }, scene);
	hub.parent = tape;
	hub.position.y = 0.0155;
	hub.material = solid(scene, "measuring-tape-hub-material", "#3a3d40");
	const ribbon = CreateGround("measuring-tape-ribbon", { width: 0.2, height: 0.014 }, scene);
	ribbon.parent = tape;
	ribbon.position.set(0.137, 0.0012, 0.012);
	// Zero sits at the free tip and the numbers grow toward the case, readable from the learner's side.
	ribbon.rotation.y = Math.PI;
	const ribbonTexture = new DynamicTexture("measuring-tape-ribbon-texture", { width: 1024, height: 72 }, scene, false);
	const ribbonContext = ribbonTexture.getContext() as unknown as CanvasRenderingContext2D;
	ribbonContext.fillStyle = "#f6efc2";
	ribbonContext.fillRect(0, 0, 1024, 72);
	ribbonContext.fillStyle = "#1d1d1d";
	ribbonContext.font = "bold 22px Arial";
	ribbonContext.textAlign = "center";
	for (let cm = 0; cm <= 20; cm++) {
		const x = 12 + cm * 50;
		ribbonContext.fillRect(x, 0, 2, cm % 5 === 0 ? 30 : 18);
		if (cm % 5 === 0) ribbonContext.fillText(String(cm), x, 56);
	}
	ribbonTexture.update();
	const ribbonMaterial = new StandardMaterial("measuring-tape-ribbon-material", scene);
	ribbonMaterial.diffuseTexture = ribbonTexture;
	ribbonMaterial.emissiveColor = new Color3(0.4, 0.4, 0.4);
	ribbonMaterial.specularColor.setAll(0);
	ribbon.material = ribbonMaterial;
	for (const mesh of tape.getChildMeshes()) mesh.isPickable = false;

	return { alcohol, cotton, tape };
}
