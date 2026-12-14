import type { ScenarioConfig } from "./types.js";

export interface PatientCase {
	id: string;
	description: string;
	config: ScenarioConfig;
}

// The current room model supports the patient's right arm at heart level.
// Keep every single-arm fixture on that arm until bilateral scene poses exist.
// These are not the bilateral first-assessment workflow.
// Fictional engineering fixtures, not diagnoses or clinically validated case histories.
// Ana's pressure matches the PDF example; other numbers exercise configurable behavior.
export const patientCases: PatientCase[] = [
	{
		id: "ana-standard", description: "Manguito adulto; desaparecimento dos sons.",
		config: {
			patient: { name: "Ana Silva", voiceProfile: "female", dateOfBirth: "1980-05-12", armCircumferenceCm: 30 },
			pressure: { systolic: 118, diastolic: 66 }, persistentSounds: false, arm: "direito",
		},
	},
	{
		id: "bruno-large-cuff", description: "Braço de maior circunferência e valores maiores; tomou café há 10 minutos.",
		config: {
			patient: { name: "Bruno Santos", voiceProfile: "male", dateOfBirth: "1965-09-23", armCircumferenceCm: 40 },
			pressure: { systolic: 158, diastolic: 94 }, persistentSounds: false, arm: "direito",
			readiness: { bladder: "empty", exerciseMinutes: 180, intakeMinutes: 10, intakeItem: "um café" },
		},
	},
	{
		id: "clara-small-cuff", description: "Manguito adulto pequeno e valores de pressão menores.",
		config: {
			patient: { name: "Clara Oliveira", voiceProfile: "female", dateOfBirth: "1997-02-08", armCircumferenceCm: 24 },
			pressure: { systolic: 96, diastolic: 58 }, persistentSounds: false, arm: "direito",
		},
	},
	{
		id: "diego-persistent", description: "Sons persistentes até zero; registro do abafamento; caminhou há 45 minutos.",
		config: {
			patient: { name: "Diego Costa", voiceProfile: "male", dateOfBirth: "1988-11-19", armCircumferenceCm: 33 },
			pressure: { systolic: 126, diastolic: 72 }, persistentSounds: true, arm: "direito",
			readiness: { bladder: "empty", exerciseMinutes: 45, exerciseItem: "uma caminhada rápida", intakeMinutes: 120 },
		},
	},
	{
		id: "elisa-infant-cuff", description: "Circunferência de 21 cm; manguito infantil conforme a Tabela 1 de 2026.",
		config: {
			patient: { name: "Elisa Almeida", voiceProfile: "female", dateOfBirth: "2001-06-04", armCircumferenceCm: 21 },
			pressure: { systolic: 110, diastolic: 70 }, persistentSounds: false, arm: "direito",
		},
	},
];

export const defaultConfig: ScenarioConfig = structuredClone(patientCases[0].config);
