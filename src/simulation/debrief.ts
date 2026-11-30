import { auscultatoryScenario } from "./auscultatoryScenario.js";
import { CONVERSATION_STEP_IDS, PRE_ESTABLISHED_STEP_IDS } from "./SimulationController.js";
import { defaultReadiness, readinessIssues, readinessObservationKeys, readinessQuestionLabels } from "./readiness.js";
import { READINESS_QUESTIONS } from "./types.js";
import type { CommunicationRecord, SessionState } from "./types.js";

export interface StepAssessment {
	stepId: string;
	checklistNumber: number;
	prompt: string;
	/** Rejected submissions while this step was active. */
	errors: number;
	lastFeedback: string;
}

export interface ReadingAssessment {
	recordedSystolic: number | null;
	recordedDiastolic: number | null;
	referenceSystolic: number;
	referenceDiastolic: number;
	persistentSounds: boolean;
}

/** The three preparation questions of checklist item 6, asked one by one in evaluation. */
export interface ReadinessAssessment {
	/** Labels of the questions never asked. */
	missing: string[];
	/** What the patient reported that did not meet the checklist, and whether it was handled. */
	findings: string[];
}

export interface DebriefReport {
	totalScore: number;
	physicalScore: number;
	communicationScore: number;
	physicalStepCount: number;
	flawlessStepCount: number;
	stepsWithErrors: StepAssessment[];
	readings: ReadingAssessment;
	communication: CommunicationRecord[];
	readiness: ReadinessAssessment;
}

// Scoring policy (formative, not clinically validated): each physical step is
// worth one point, losing half a point per rejected attempt; communication
// loses 25 points per omitted topic and 10 per mistimed one. Both halves weigh 50%.
const errorPenalty = 0.5;
const omittedCommunicationPenalty = 25;
const mistimedCommunicationPenalty = 10;
// Asking only some of the preparation questions loses 8 points per question left out.
const missingReadinessQuestionPenalty = 8;

function assessReadiness(session: SessionState): ReadinessAssessment {
	const asked = (question: typeof READINESS_QUESTIONS[number]) => session.observations[readinessObservationKeys[question]] !== undefined;
	const missing = READINESS_QUESTIONS.filter(question => !asked(question)).map(question => readinessQuestionLabels[question]);
	const handled = session.observations["check-readiness:interval-respected"] === true;
	const findings = readinessIssues(session.readiness ?? defaultReadiness).map(issue => {
		if (!asked(issue.question)) return `Não perguntado: o paciente tinha ${issue.description}. Sem essa pergunta, a pressão medida pode estar alterada.`;
		if (issue.outstandingMs === 0) return `Identificado: ${issue.description}. Conduta esperada: ${issue.resolution}.`;
		return handled
			? `Identificado: ${issue.description}. O repouso cobriu o intervalo antes da medida.`
			: `Identificado: ${issue.description}, mas a medida não aguardou o intervalo (${issue.resolution}).`;
	});
	return { missing, findings };
}

export function buildDebrief(session: SessionState): DebriefReport {
	const excluded = new Set([...CONVERSATION_STEP_IDS, ...PRE_ESTABLISHED_STEP_IDS]);
	const physicalSteps = auscultatoryScenario.filter(step =>
		!excluded.has(step.id) && session.steps[step.id]?.status === "completed");

	const assessments = physicalSteps.map(step => {
		const rejected = session.attempts.filter(attempt => attempt.stepId === step.id && !attempt.accepted);
		return {
			stepId: step.id,
			checklistNumber: step.checklistNumber,
			prompt: step.prompt,
			errors: rejected.length,
			lastFeedback: rejected.at(-1)?.feedback ?? "",
		};
	});
	const credit = assessments.reduce((sum, step) => sum + Math.max(0, 1 - errorPenalty * step.errors), 0);
	const physicalScore = assessments.length ? Math.round((credit / assessments.length) * 100) : 0;

	const communication = CONVERSATION_STEP_IDS
		.map(id => session.communicationRecords?.[id])
		.filter((record): record is CommunicationRecord => Boolean(record));
	let communicationScore = 100;
	const readiness = assessReadiness(session);
	for (const id of CONVERSATION_STEP_IDS) {
		const record = session.communicationRecords?.[id];
		const partialReadiness = id === "check-readiness" && readiness.missing.length > 0 && readiness.missing.length < READINESS_QUESTIONS.length;
		if (partialReadiness && record?.status !== "completed") {
			communicationScore -= missingReadinessQuestionPenalty * readiness.missing.length;
		} else if (!record || record.status === "omitted") communicationScore -= omittedCommunicationPenalty;
		else if (record.timing !== "ideal") communicationScore -= mistimedCommunicationPenalty;
	}
	communicationScore = Math.max(0, communicationScore);

	const { pressure, persistentSounds } = session.config;
	const observed = (key: string) => {
		const value = session.observations[key];
		return typeof value === "number" ? value : null;
	};

	return {
		totalScore: Math.round(physicalScore * 0.5 + communicationScore * 0.5),
		physicalScore,
		communicationScore,
		physicalStepCount: assessments.length,
		flawlessStepCount: assessments.filter(step => step.errors === 0).length,
		stepsWithErrors: assessments.filter(step => step.errors > 0),
		readings: {
			recordedSystolic: observed("identify-systolic:first-sound-recorded"),
			recordedDiastolic: observed(persistentSounds ? "persistent-sounds:muffling-recorded" : "identify-diastolic:sound-disappearance-recorded"),
			referenceSystolic: pressure.systolic,
			referenceDiastolic: pressure.diastolic,
			persistentSounds,
		},
		communication,
		readiness,
	};
}
