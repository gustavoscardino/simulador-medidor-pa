export type StepStatus = "pending" | "active" | "completed" | "skipped";
export type ActionValue = string | number | boolean | string[] | MeasurementRecord | PressureResult;

/** The pressure the learner reports once, at the end of auscultation (checklist items 19–22). */
export interface PressureResult {
	systolic: number;
	diastolic: number;
	/** Present (0) when the sounds persisted to zero: systolic/muffling/zero. */
	zero?: 0;
}

export interface MeasurementRecord {
	systolic: number;
	diastolic: number;
	zero?: 0;
	dateTime: string;
	arm: "esquerdo" | "direito";
	position: "sentado";
	professional: string;
	performed: boolean;
}

export interface InteractionEvent {
	type: string;
	target: string;
	value?: ActionValue;
}

export type ValidationRule =
	| "equals" | "materials" | "patient-name" | "patient-birth"
	| "exercise" | "intake" | "start-timer" | "rest" | "circumference"
	| "cuff" | "offset" | "pulse-disappearance" | "systolic"
	| "release-start-timer" | "estimation-wait" | "inflate" | "deflation"
	| "inflate-stop" | "heard-systolic" | "heard-diastolic" | "heard-zero" | "air-release" | "final-result"
	| "readings" | "documentation" | "chestpiece";

// Only equality has a literal expected value; other rules derive requirements from state.
export type ActionCondition =
	| { rule: "equals"; expected: string | number | boolean }
	| { rule: Exclude<ValidationRule, "equals">; expected?: never };

export type ActionDefinition = ActionCondition & {
	type: string;
	target: string;
	prompt: string;
	feedback: string;
};

export interface StepDefinition {
	id: string;
	checklistNumber: number;
	prompt: string;
	prerequisites: string[];
	targets: string[];
	completionConditions: ActionDefinition[];
	source: string;
}

/** "tutorial" shows the next step and target; "evaluation" hides them. */
export type GuidanceMode = "tutorial" | "evaluation";

/**
 * What the patient answers when asked about the checklist's preparation conditions
 * (item 6). Minutes count back from the start of the session.
 */
export interface PatientReadiness {
	bladder: "empty" | "full";
	/** Minutes since the last exercise, walk or physiotherapy. */
	exerciseMinutes: number;
	/** What the patient did, used in the answer when it was recent (for example "uma caminhada rápida"). */
	exerciseItem?: string;
	/** Minutes since the last coffee, alcohol, food or tobacco. */
	intakeMinutes: number;
	/** What the patient had, used in the answer when it was recent (for example "um café"). */
	intakeItem?: string;
}

export interface ScenarioConfig {
	patient: { name: string; dateOfBirth: string; armCircumferenceCm: number; voiceProfile?: "female" | "male" };
	pressure: { systolic: number; diastolic: number };
	persistentSounds: boolean;
	arm: "esquerdo" | "direito";
	/** Case-specific preparation answers, used only by the unguided (evaluation) dialogue. */
	readiness?: PatientReadiness;
}

/** The three preparation questions the unguided dialogue asks one by one. */
export const READINESS_QUESTIONS = ["readiness-bladder", "readiness-exercise", "readiness-intake"] as const;
export type ReadinessQuestion = typeof READINESS_QUESTIONS[number];
export type SpokenDialogueTopic = "identify-patient" | "check-readiness" | "explain-and-rest" | "inform-patient";
export type DialogueTopic = SpokenDialogueTopic | ReadinessQuestion;

export interface Attempt {
	timestamp: number;
	stepId: string | null;
	event: InteractionEvent;
	accepted: boolean;
	feedback: string;
	/** A pressure reading that was recorded but lies outside the tolerance around the case reference. */
	inaccurate?: boolean;
}

export type CommunicationTiming = "ideal" | "late" | "early" | "omitted";

export interface CommunicationRecord {
	stepId: string;
	title: string;
	status: "completed" | "omitted";
	timing: CommunicationTiming;
	physicalStepAtExecution: string | null;
	feedback: string;
}

export interface SessionState {
	config: ScenarioConfig;
	currentStepId: string | null;
	actionIndex: number;
	steps: Record<string, { status: StepStatus; reason?: string }>;
	observations: Record<string, ActionValue>;
	instruments: { cuffPressure: number; cuffAttached: boolean; selectedCuff: string | null };
	timerStartedAt: number | null;
	attempts: Attempt[];
	completed: boolean;
	communicationRecords?: Record<string, CommunicationRecord>;
	/** Preparation answers in effect for this session. */
	readiness?: PatientReadiness;
}
