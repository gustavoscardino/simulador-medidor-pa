import { clinicalParameters as parameters } from "./clinicalParameters.js";
import type { PatientReadiness, ReadinessQuestion } from "./types.js";

/** Answers used when a case defines none, and always in the guided (tutorial) dialogue. */
export const defaultReadiness: PatientReadiness = { bladder: "empty", exerciseMinutes: 120, intakeMinutes: 120 };

export const readinessQuestionLabels: Record<ReadinessQuestion, string> = {
	"readiness-bladder": "bexiga vazia",
	"readiness-exercise": "exercício nos últimos 90 min",
	"readiness-intake": "café, álcool, alimento ou cigarro nos últimos 30 min",
};

/** Observation each question records, matching the checklist's item 6 actions. */
export const readinessObservationKeys: Record<ReadinessQuestion, string> = {
	"readiness-bladder": "check-readiness:bladder-checked",
	"readiness-exercise": "check-readiness:exercise-history-checked",
	"readiness-intake": "check-readiness:intake-history-checked",
};

export function readinessObservationValue(question: ReadinessQuestion, readiness: PatientReadiness): string | number {
	if (question === "readiness-bladder") return readiness.bladder;
	return question === "readiness-exercise" ? readiness.exerciseMinutes : readiness.intakeMinutes;
}

export interface ReadinessIssue {
	question: ReadinessQuestion;
	/** Short description of what the patient reported, for feedback and the debrief. */
	description: string;
	/** Additional waiting needed before measuring; 0 when waiting does not resolve it. */
	outstandingMs: number;
	/** What the professional should do about it. */
	resolution: string;
}

/** Preparation conditions from checklist item 6 that this patient does not meet. */
export function readinessIssues(readiness: PatientReadiness): ReadinessIssue[] {
	const issues: ReadinessIssue[] = [];
	const minute = 60_000;
	if (readiness.bladder === "full") {
		issues.push({ question: "readiness-bladder", description: "bexiga cheia", outstandingMs: 0, resolution: "orientar o paciente a esvaziar a bexiga antes da medida" });
	}
	if (readiness.exerciseMinutes < parameters.readiness.exerciseMinutes) {
		issues.push({
			question: "readiness-exercise",
			description: `${readiness.exerciseItem ?? "exercício"} há ${readiness.exerciseMinutes} min (mínimo ${parameters.readiness.exerciseMinutes} min)`,
			outstandingMs: (parameters.readiness.exerciseMinutes - readiness.exerciseMinutes) * minute,
			resolution: `aguardar ${parameters.readiness.exerciseMinutes - readiness.exerciseMinutes} min antes de medir`,
		});
	}
	if (readiness.intakeMinutes < parameters.readiness.intakeMinutes) {
		issues.push({
			question: "readiness-intake",
			description: `${readiness.intakeItem ?? "ingestão"} há ${readiness.intakeMinutes} min (mínimo ${parameters.readiness.intakeMinutes} min)`,
			outstandingMs: (parameters.readiness.intakeMinutes - readiness.intakeMinutes) * minute,
			resolution: `aguardar ${parameters.readiness.intakeMinutes - readiness.intakeMinutes} min antes de medir`,
		});
	}
	return issues;
}

/** The patient's spoken answer to one preparation question. */
export function readinessAnswer(question: ReadinessQuestion, readiness: PatientReadiness): string {
	if (question === "readiness-bladder") {
		return readiness.bladder === "empty"
			? "Está vazia, sim. Fui ao banheiro antes de entrar."
			: "Para falar a verdade, estou com bastante vontade de ir ao banheiro.";
	}
	if (question === "readiness-exercise") {
		return readiness.exerciseMinutes >= parameters.readiness.exerciseMinutes
			? "Não, não fiz exercício hoje. Estou parado há mais de duas horas."
			: `Fiz ${readiness.exerciseItem ?? "exercício"} há uns ${readiness.exerciseMinutes} minutos.`;
	}
	return readiness.intakeMinutes >= parameters.readiness.intakeMinutes
		? "Não. Não tomei café nem bebida alcoólica, não comi e não fumei nas últimas horas."
		: `Tomei ${readiness.intakeItem ?? "um café"} há uns ${readiness.intakeMinutes} minutos.`;
}
