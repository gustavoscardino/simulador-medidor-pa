// Optional integration check against a running Vite server and an isolated Chrome
// launched with --remote-debugging-port=9224 (override with INSTRUMENT_BROWSER_URL /
// INSTRUMENT_APP_URL). Covers the alcohol and cotton props and the
// stethoscope chestpiece on the cubital fossa.
import assert from "node:assert/strict";

const browserUrl = process.env.INSTRUMENT_BROWSER_URL ?? "http://127.0.0.1:9224";
const appUrl = process.env.INSTRUMENT_APP_URL ?? "http://127.0.0.1:3000";
const pages = await (await fetch(`${browserUrl}/json/list`)).json();
const page = pages.find(page => page.type === "page");
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(resolve => socket.addEventListener("open", resolve, { once: true }));
let sequence = 0;
const pending = new Map();
const errors = [];
socket.addEventListener("message", event => {
	const message = JSON.parse(event.data);
	if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails);
	const request = pending.get(message.id);
	if (!request) return;
	pending.delete(message.id);
	if (message.error) request.reject(new Error(JSON.stringify(message.error)));
	else request.resolve(message.result);
});
function send(method, params = {}) {
	return new Promise((resolve, reject) => {
		const id = ++sequence;
		pending.set(id, { resolve, reject });
		socket.send(JSON.stringify({ id, method, params }));
	});
}
async function evaluate(expression) {
	const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
	if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
	return result.result.value;
}
async function waitFor(expression, limit = 60000) {
	const deadline = Date.now() + limit;
	while (Date.now() < deadline) {
		if (await evaluate(expression)) return;
		await new Promise(resolve => setTimeout(resolve, 200));
	}
	throw new Error(`Timed out: ${expression}`);
}
const run = fn => evaluate(`(${fn.toString()})()`);

try {
	await send("Runtime.enable");
	await send("Page.enable");
	await send("Emulation.setDeviceMetricsOverride", { width: 1100, height: 700, deviceScaleFactor: 1, mobile: false });
	await send("Page.navigate", { url: appUrl });
	await waitFor("!!document.querySelector('#start-button')");
	await run(async () => { window.testApp = (await import(document.querySelector('script[src*="/src/main.ts"]').src)).app; });
	await evaluate("document.querySelector('#patient-select').value = 'ana-standard'; document.querySelector('#start-button').click()");
	await waitFor("testApp.getSimulationSnapshot() !== null && !testApp._loading");
	// Keep the learner away from the patient so the spoken conversation never starts by itself.
	await run(() => {
		testApp._scene.activeCamera.position.set(3, 1.6, 3);
		testApp.getInteractionManager()._dialogueAudio.getClip = () => undefined;
	});

	// --- Props exist, alcohol/cotton are the disinfection target; spare cuffs and tape are scenery (R11).
	assert.deepEqual(await run(() => {
		const scene = testApp._scene;
		const alcohol = scene.getMeshByName("alcohol-bottle-body");
		const cotton = scene.getMeshByName("cotton-dish-body");
		const tape = scene.getMeshByName("measuring-tape-coil");
		const cuffSet = scene.getTransformNodeByName("cuff-set");
		const spareCuffs = cuffSet?.getChildTransformNodes(true) ?? [];
		const sceneryPickable = [...(cuffSet?.getChildMeshes() ?? []), ...(scene.getTransformNodeByName("measuring-tape-root")?.getChildMeshes() ?? [])].some(mesh => mesh.isPickable);
		const tray = scene.getMeshByName("tray").getBoundingInfo().boundingBox;
		const inside = mesh => {
			mesh.computeWorldMatrix(true);
			const center = mesh.getBoundingInfo().boundingBox.centerWorld;
			return center.x > tray.minimumWorld.x && center.x < tray.maximumWorld.x && center.z > tray.minimumWorld.z && center.z < tray.maximumWorld.z;
		};
		return {
			alcohol: alcohol.metadata.logicalTarget, cotton: cotton.metadata.logicalTarget,
			alcoholPickable: alcohol.isPickable, cottonPickable: cotton.isPickable, tapePresent: Boolean(tape),
			spareCuffs: spareCuffs.length, sceneryPickable,
			alcoholOnTray: inside(alcohol), cottonOnTray: inside(cotton),
			labels: ["alcohol-bottle-label", "cotton-dish-label"].every(name => !!scene.getMeshByName(name)),
		};
	}), { alcohol: "disinfection-supplies", cotton: "disinfection-supplies", alcoholPickable: true, cottonPickable: true, tapePresent: true, spareCuffs: 7, sceneryPickable: false, alcoholOnTray: true, cottonOnTray: true, labels: true });

	// --- Item 2 in two parts: soak the cotton, then wipe the chestpiece and the earpieces in order.
	const state = () => evaluate("testApp.getSimulationSnapshot().currentStepId + ':' + testApp.getCurrentSimulationAction().type");
	const touch = name => evaluate(`testApp.getInteractionManager().handleMeshInteraction(testApp._scene.getMeshByName("${name}"))`);
	assert.equal(await state(), "initial-hand-hygiene:hand-hygiene-performed");
	assert.equal(await touch("alcohol-bottle-body"), false, "the alcohol is not the first step");
	assert.equal(await state(), "initial-hand-hygiene:hand-hygiene-performed");
	assert.equal(await evaluate("testApp.getInteractionManager().executeActiveActionFromScene()"), true);
	assert.equal(await state(), "disinfect-stethoscope:chestpiece-disinfected");
	const suppliesArrow = await run(() => {
		const manager = testApp.getInteractionManager();
		const cotton = testApp._scene.getTransformNodeByName("cotton-dish-root");
		cotton.computeWorldMatrix(true);
		const bounds = cotton.getHierarchyBoundingVectors(true, mesh => mesh.isEnabled());
		return { target: manager._targetLerpPosition.asArray(), cotton: cotton.getAbsolutePosition().asArray(), top: bounds.max.y };
	});
	assert.ok(Math.hypot(suppliesArrow.target[0] - suppliesArrow.cotton[0], suppliesArrow.target[2] - suppliesArrow.cotton[2]) < 0.01,
		"Before the cotton is soaked, the disinfection arrow should point to the cotton dish");
	assert.ok(Math.abs(suppliesArrow.target[1] - suppliesArrow.top - 0.01) < 0.005,
		"The cotton arrow should sit just above the cotton balls");
	await run(() => {
		const button = testApp._scene.getMeshByName("restart-panel-tutorial");
		const manager = testApp.getInteractionManager();
		manager.handleMeshInteraction(button);
		manager.handleMeshInteraction(button);
	});
	await waitFor("testApp.getSimulationSnapshot().currentStepId === 'initial-hand-hygiene'");
	assert.equal(await state(), "initial-hand-hygiene:hand-hygiene-performed", "Restarting from the wall panel resets the task");
	const resetHygieneArrow = await run(() => {
		const manager = testApp.getInteractionManager();
		const sanitizer = testApp._scene.getTransformNodeByName("sanitizer-root");
		const bounds = sanitizer.getHierarchyBoundingVectors(true, mesh => mesh.isEnabled());
		return { target: manager._arrowRoot.getAbsolutePosition().asArray(), centerX: (bounds.min.x + bounds.max.x) / 2, centerZ: (bounds.min.z + bounds.max.z) / 2, top: bounds.max.y };
	});
	assert.ok(Math.hypot(resetHygieneArrow.target[0] - resetHygieneArrow.centerX, resetHygieneArrow.target[2] - resetHygieneArrow.centerZ) < 0.01,
		"A wall-panel restart should point to the first task's hand-hygiene dispenser");
	assert.ok(Math.abs(resetHygieneArrow.target[1] - resetHygieneArrow.top - 0.01) < 0.005,
		"The restarted hygiene arrow should sit just above the dispenser");
	assert.equal(await evaluate("testApp.getInteractionManager().executeActiveActionFromScene()"), true);
	assert.equal(await state(), "disinfect-stethoscope:chestpiece-disinfected");
	const restartedSuppliesArrow = await run(() => {
		const manager = testApp.getInteractionManager();
		const cotton = testApp._scene.getTransformNodeByName("cotton-dish-root");
		cotton.computeWorldMatrix(true);
		const bounds = cotton.getHierarchyBoundingVectors(true, mesh => mesh.isEnabled());
		return { target: manager._targetLerpPosition.asArray(), cotton: cotton.getAbsolutePosition().asArray(), top: bounds.max.y };
	});
	assert.ok(Math.hypot(restartedSuppliesArrow.target[0] - restartedSuppliesArrow.cotton[0], restartedSuppliesArrow.target[2] - restartedSuppliesArrow.cotton[2]) < 0.01,
		"After a wall-panel restart, the disinfection arrow should return to the cotton dish");
	assert.ok(Math.abs(restartedSuppliesArrow.target[1] - restartedSuppliesArrow.top - 0.01) < 0.005,
		"After a wall-panel restart, the cotton arrow should remain close to its target");
	assert.equal(await touch("stethoscope_Object_7"), false, "wiping needs the soaked cotton first");
	assert.equal(await touch("alcohol-bottle-body"), true);
	const chestpieceArrow = await run(() => {
		const manager = testApp.getInteractionManager();
		const bell = testApp._scene.getMeshByName("stethoscope_Object_7");
		bell.computeWorldMatrix(true);
		const bounds = bell.getBoundingInfo().boundingBox;
		const tray = testApp._scene.getMeshByName("tray").getBoundingInfo().boundingBox;
		return { target: manager._arrowRoot.getAbsolutePosition().asArray(), top: bounds.maximumWorld.y, trayTop: tray.maximumWorld.y };
	});
	assert.ok(Math.abs(chestpieceArrow.target[1] - chestpieceArrow.top - 0.01) < 0.005,
		"After soaking the cotton, the arrow should move just above the chestpiece");
	assert.equal(await evaluate("testApp.getInteractionManager()._cottonReady"), true);
	assert.equal(await state(), "disinfect-stethoscope:chestpiece-disinfected", "taking the cotton is not the disinfection itself");
	assert.equal(await touch("stethoscope_Object_9"), false, "the earpieces come after the chestpiece");
	assert.equal(await touch("stethoscope_Object_7"), true);
	assert.equal(await state(), "disinfect-stethoscope:earpieces-disinfected");
	assert.equal(await run(() => {
		const scene = testApp._scene;
		const bell = scene.getMeshByName("stethoscope_Object_7");
		const camera = scene.activeCamera;
		const originalPosition = camera.position.clone();
		const originalRotation = camera.rotation.clone();
		const center = bell.getBoundingInfo().boundingBox.centerWorld;
		const offset = center.clone();
		const visible = [[0.35, 0.18, 0.2], [-0.35, 0.18, 0.2], [0, 0.55, 0.12]].every(view => {
			camera.position.copyFrom(center.add(offset.fromArray(view)));
			camera.setTarget(center);
			scene.render();
			return scene.getActiveMeshes().contains(bell);
		});
		camera.position.copyFrom(originalPosition);
		camera.rotation.copyFrom(originalRotation);
		return visible;
	}), true, "the wiped tabletop chestpiece stays in the render list across viewpoints");
	const earpieceArrow = await run(() => {
		const manager = testApp.getInteractionManager();
		const earpiece = testApp._scene.getMeshByName("stethoscope_Object_9");
		earpiece.computeWorldMatrix(true);
		const bounds = earpiece.getBoundingInfo().boundingBox;
		const tray = testApp._scene.getMeshByName("tray").getBoundingInfo().boundingBox;
		return { target: manager._arrowRoot.getAbsolutePosition().asArray(), top: bounds.maximumWorld.y, trayTop: tray.maximumWorld.y };
	});
	assert.ok(earpieceArrow.target[1] - earpieceArrow.trayTop < 0.10, JSON.stringify(earpieceArrow));
	assert.ok(Math.abs(earpieceArrow.target[1] - earpieceArrow.top - 0.01) < 0.005,
		"The earpiece arrow should clear the earpiece without floating above it");
	assert.equal(await touch("stethoscope_Object_11"), true);
	assert.equal(await state(), "prepare-materials:materials-gathered");
	assert.equal(await evaluate("testApp.getInteractionManager()._cottonReady"), false, "the cotton is used up");
	assert.equal(await evaluate("testApp.getSimulationSnapshot().attempts.filter(attempt => !attempt.accepted).length"), 0, "guided hints are not recorded as errors");

	// --- Walk the procedure up to the chestpiece placement.
	const advance = () => run(() => {
		const manager = testApp.getInteractionManager();
		const snapshot = testApp.getSimulationSnapshot();
		const step = snapshot.currentStepId;
		const type = testApp.getCurrentSimulationAction()?.type;
		if (["identify-patient", "check-readiness", "explain-and-rest", "inform-patient"].includes(step)) return testApp.completeSpokenDialogue(step);
		if (type === "estimation-wait-finished") {
			const button = testApp._scene.getMeshByName("xr-guidance-confirm-action");
			if (!button?.isEnabled(false) || !manager.handleMeshInteraction(button)) {
				throw new Error(`Shared interval button failed (enabled=${button?.isEnabled(false)}, guidance=${manager._getConfirmationLabel(type)}, slate=${testApp._scene.getTransformNodeByName("xr-guidance-slate-root")?.isEnabled(false)})`);
			}
			return true;
		}
		if (type === "pulse-disappeared" && snapshot.instruments.cuffPressure < snapshot.config.pressure.systolic) return manager._dispatchInflationIncrement();
		// Deflation runs at 2 mmHg/s; jump simulated time to the pressure each reading needs.
		const { systolic, diastolic } = snapshot.config.pressure;
		// Listening completes by itself once the deflation passes each sound; the air is
		// released after listening 20–30 mmHg past the disappearance.
		const target = { "first-sound-heard": systolic - 4, "sounds-disappeared": diastolic - 2, "remaining-air-released": diastolic - 22 }[type];
		const current = testApp._simulation.getCuffPressure();
		if (target !== undefined && current > target) {
			testApp.advanceSimulatedTime((current - target) / 2 * 1000);
			// Apply the jump now, as the render loop would.
			testApp._simulation.advancePressure(testApp.getSimulatedTime());
		}
		if (type === "first-sound-heard" || type === "sounds-disappeared") {
			manager.updatePressureDisplay(testApp._simulation.getCuffPressure());
			if (testApp.getCurrentSimulationAction()?.type === type) throw new Error(`Listening step ${type} did not complete`);
			return true;
		}
		if (type === "remaining-air-released") {
			if (!manager.executeActiveActionFromScene()) throw new Error("Air release failed");
			if (testApp.getSimulationSnapshot().attempts.at(-1).inaccurate) throw new Error("Release after the confirmation window was flagged");
			return true;
		}
		if (type === "pressure-result-reported") {
			// Answer on the XR slate with the choice matching the case.
			const buttons = [...document.querySelectorAll(".result-choice")];
			const index = buttons.findIndex(button => button.textContent.startsWith(`${systolic}/${diastolic} `));
			const choice = testApp._scene.getMeshByName(`xr-result-choice-${index}`);
			if (index < 0 || !choice?.isEnabled() || !manager.handleMeshInteraction(choice)) throw new Error("Final result choice failed");
			if (testApp.getSimulationSnapshot().attempts.at(-1).inaccurate) throw new Error("Correct result was flagged");
			return true;
		}
		if (type === "measurement-documented") return manager.handleMeshInteraction(testApp._scene.getMeshByName("Clipboard_blinn1_0"));
		return manager.executeActiveActionFromScene();
	});
	for (let guard = 0; guard < 120; guard++) {
		const action = await evaluate("testApp.getCurrentSimulationAction()?.type");
		if (action === "chestpiece-placed") break;
		if (action === "cubital-artery-palpated") {
			assert.ok(await run(() => {
				const manager = testApp.getInteractionManager();
				const anchor = manager._cubitalFossa();
				const tip = manager._arrowRoot.position;
				return Math.hypot(tip.x - anchor.x, tip.z - anchor.z) < 0.001 && tip.y > anchor.y;
			}), "palpation cue shares the elbow contact point");
		}
		if (action === "cuff-fitted") {
			assert.ok(await run(() => {
				const scene = testApp._scene;
				const cuff = scene.getMeshByName("fitted-cuff-sleeve");
				const arrow = testApp.getInteractionManager()._arrowRoot.position;
				const inverse = cuff.computeWorldMatrix(true).clone().invert();
				const local = arrow.constructor.TransformCoordinates(arrow, inverse);
				return local.x > 0 && local.y < -0.03;
			}), "the cue points at the exposed cuff fabric toward the elbow");
		}
		await advance();
	}
	assert.equal(await evaluate("testApp.getCurrentSimulationAction()?.type"), "chestpiece-placed");
	assert.equal(await evaluate(`(() => {
		const manager = testApp.getInteractionManager();
		const anchor = manager._cubitalFossa();
		const tip = manager._arrowRoot.position;
		const up = new tip.constructor(0, 1, 0);
		const scene = testApp._scene;
		const Ray = scene.activeCamera.getForwardRay().constructor;
		const skin = scene.pickWithRay(new Ray(tip.add(up.scale(0.1)), up.scale(-1), 0.25),
			mesh => mesh.isEnabled() && mesh.isPickable && mesh.name.startsWith("patient_"));
		return Math.hypot(tip.x - anchor.x, tip.z - anchor.z) < 0.001
			&& skin?.pickedPoint && Math.abs(tip.y - skin.pickedPoint.y - 0.012) < 0.001;
	})()`), true, "the compact chestpiece placement arrow clears the arm");

	assert.equal(await evaluate("testApp.getInteractionManager()._chestpiece.isVisible"), false, "no chestpiece before it is placed");

	assert.equal(await evaluate("testApp.getInteractionManager().executeActiveActionFromScene()"), true);
	assert.equal(await run(() => {
		const manager = testApp.getInteractionManager();
		const scene = testApp._scene;
		const camera = scene.activeCamera;
		const root = scene.getTransformNodeByName("stethoscope-chestpiece-root");
		const contact = root.getAbsolutePosition();
		const rotation = camera.rotation.clone();
		try {
			for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
				camera.rotation.set(0, yaw, 0);
				camera.getViewMatrix(true);
				// Recompute without the session cache, as on first entry in XR.
				if (manager._cubitalFossaPosition().subtract(contact).length() > 0.001) return false;
			}
			return true;
		} finally {
			camera.rotation.copyFrom(rotation);
			camera.getViewMatrix(true);
		}
	}), true, "the elbow target coincides with the chestpiece regardless of initial viewing direction");
	const placement = await run(() => {
		const scene = testApp._scene;
		const root = scene.getTransformNodeByName("stethoscope-chestpiece-root");
		const cuff = scene.getMeshByName("fitted-cuff-sleeve");
		const body = scene.meshes.find(mesh => mesh.metadata?.patientBody);
		cuff.computeWorldMatrix(true);
		const cuffCenter = cuff.getAbsolutePosition();
		const down = new root.position.constructor(0, -1, 0);
		const hit = scene.pickWithRay(new (testApp._scene.activeCamera.getForwardRay().constructor)(root.getAbsolutePosition().add(new root.position.constructor(0, 0.05, 0)), down, 0.2), mesh => mesh === body);
		return {
			visible: testApp.getInteractionManager()._chestpiece.isVisible,
			enabled: root.isEnabled(),
			distanceFromCuff: +root.getAbsolutePosition().subtract(cuffCenter).length().toFixed(3),
			heightAboveArm: hit?.pickedPoint ? +(root.getAbsolutePosition().y - hit.pickedPoint.y).toFixed(3) : null,
			tube: !!scene.getMeshByName("stethoscope-chestpiece-tube")?.isEnabled(),
			pickable: scene.getMeshByName("stethoscope-chestpiece-diaphragm").isPickable,
		};
	});
	assert.equal(placement.visible && placement.enabled && placement.tube, true, "chestpiece and tube are shown");
	assert.equal(placement.pickable, false, "chestpiece must not intercept picks");
	assert.ok(placement.distanceFromCuff > 0.08 && placement.distanceFromCuff < 0.16, `chestpiece sits just below the cuff (${placement.distanceFromCuff} m)`);
	assert.ok(placement.heightAboveArm !== null && Math.abs(placement.heightAboveArm) < 0.001, `chestpiece rests on the arm skin (${placement.heightAboveArm} m)`);

	// --- It stays through auscultation and leaves once the air is released.
	for (let guard = 0; guard < 200 && !(await evaluate("testApp.getSimulationSnapshot().completed")); guard++) {
		const action = await evaluate("testApp.getCurrentSimulationAction()?.type");
		const visible = await evaluate("testApp.getInteractionManager()._chestpiece.isVisible");
		if (["rapid-inflation-increment", "inflation-stopped", "deflation-started", "first-sound-heard", "sounds-disappeared", "remaining-air-released"].includes(action)) {
			assert.equal(visible, true, `chestpiece stays during ${action}`);
		}
		await advance();
	}
	assert.equal(await evaluate("testApp.getSimulationSnapshot().completed"), true);
	assert.ok(await run(() => {
		const scene = testApp._scene;
		const camera = scene.activeCamera;
		const towardDebrief = scene.getTransformNodeByName("xr-guidance-slate-root").getAbsolutePosition().subtract(camera.position).normalize();
		return towardDebrief.constructor.Dot(towardDebrief, camera.getForwardRay().direction) > 0.99;
	}), "accepting the clipboard entry turns the desktop camera toward the debrief");

	assert.equal(await evaluate("testApp.getInteractionManager()._arrowRoot.isEnabled()"), false, "the final arrow clears when the record is accepted");
	assert.equal(await evaluate("testApp.getInteractionManager()._chestpiece.isVisible"), false, "chestpiece leaves after auscultation");
	// Once the cuff is off, everything used with it is put away, so nothing is left on the stand.
	const cuffEquipment = `["fitted-cuff-sleeve"].map(name => testApp._scene.getMeshByName(name)?.isEnabled())
		.concat(["sphygmo-root", "measurement-stand", "xr-pressure-board-root"].map(name => testApp._scene.getTransformNodeByName(name)?.isEnabled()))`;
	assert.deepEqual(await evaluate(cuffEquipment), [false, false, false, false], "cuff, gauge, stand and pressure board are put away");

	// --- A reset removes the visual completely and restores the props.
	await run(() => testApp.resetSession("tutorial"));
	assert.equal(await evaluate('!testApp._scene.getTransformNodeByName("stethoscope-chestpiece-root") && !testApp._scene.getMeshByName("stethoscope-chestpiece-tube")'), true);
	assert.equal(await evaluate('!!testApp._scene.getMeshByName("alcohol-bottle-body") && !!testApp._scene.getMeshByName("cotton-dish-body")'), true);
	assert.equal(await evaluate("testApp.getSimulationSnapshot().currentStepId"), "initial-hand-hygiene");
	assert.deepEqual(await evaluate(`["fitted-cuff-sleeve"].map(name => testApp._scene.getMeshByName(name)?.isEnabled())
		.concat(["sphygmo-root", "measurement-stand"].map(name => testApp._scene.getTransformNodeByName(name)?.isEnabled()))`), [true, true, true], "a reset brings the cuff equipment back");

	assert.deepEqual(errors, [], "no page exceptions");
	console.log("Supply props check passed: alcohol/cotton as disinfection target, spare cuffs and tape as scenery, listening without registrations and one final result, chestpiece on the cubital fossa during auscultation, cuff equipment put away after removal, removal and reset, no page exceptions.");
} finally {
	socket.close();
}
