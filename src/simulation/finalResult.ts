import type { PressureResult, ScenarioConfig } from "./types.js";

export type { PressureResult };

/**
 * Offsets (systolic, diastolic) of the answer choices around the case reference. They
 * mimic common listening errors: reading a few mmHg early or late, missing the first
 * beat, or taking muffling for disappearance. The first one is the reference itself.
 */
const choiceOffsets: [number, number][] = [[0, 0], [6, 4], [-6, -4], [12, 2], [-10, 8], [4, -10]];

/** A stable, patient-specific order, so the correct answer is not always in the same place. */
function seededOrder<T>(items: T[], seed: string): T[] {
	let hash = 2166136261;
	for (const char of seed) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
	const result = [...items];
	for (let i = result.length - 1; i > 0; i--) {
		hash = Math.imul(hash ^ (hash >>> 15), 2246822507) >>> 0;
		const j = hash % (i + 1);
		[result[i], result[j]] = [result[j], result[i]];
	}
	return result;
}

/** Six answer choices for the final pressure response, one of them the case reference. */
export function pressureResultChoices(config: ScenarioConfig): PressureResult[] {
	const { systolic, diastolic } = config.pressure;
	const choices = choiceOffsets.map(([ds, dd]) => {
		const s = Math.max(40, systolic + ds);
		const d = Math.max(20, Math.min(s - 10, diastolic + dd));
		return config.persistentSounds ? { systolic: s, diastolic: d, zero: 0 as const } : { systolic: s, diastolic: d };
	});
	return seededOrder(choices, `${config.patient.name}-${systolic}-${diastolic}`);
}

export function formatPressureResult(result: PressureResult): string {
	return result.zero === 0 ? `${result.systolic}/${result.diastolic}/0 mmHg` : `${result.systolic}/${result.diastolic} mmHg`;
}

/** Observation keys where the reported result is stored, by sound branch. */
export const pressureResultKeys = ["confirm-disappearance:pressure-result-reported", "persistent-sounds:pressure-result-reported"];

export function reportedPressureResult(observations: Record<string, unknown>): PressureResult | null {
	for (const key of pressureResultKeys) {
		const value = observations[key];
		if (value && typeof value === "object" && "systolic" in value && "diastolic" in value) return value as PressureResult;
	}
	return null;
}
