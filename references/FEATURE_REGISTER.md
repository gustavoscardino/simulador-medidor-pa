# Feature and Task Register

This is the single source of truth for planned work, open review, and feature status. Keep entries actionable and brief. Put implementation details in code and durable design constraints in the relevant spec. Add evidence only when it changes status or guides follow-up.

## Scope

- Portuguese guided simulator for single-arm auscultatory blood-pressure measurement.
- Patient is seated, arm supported at heart level, and cuff fitted before the learner starts.
- Patient dialogue remains available on demand and does not block physical steps.
- The 26-step workflow and conditional sound branch follow the supplied checklist. Clinical values and scoring remain subject to specialist review.

## Open work

| ID | Area | Status | Next action |
| --- | --- | --- | --- |
| R1 | XR interaction and reach | Open | Walk through both hands, grabs, fingertip controls, dialogue, pressure board, and arm access on the target headset. Record device/browser and fix verified reach, occlusion, or accidental activation issues. |
| R2 | Equipment and patient visuals | Open | The lower cuff rim meets checklist step 12 using the posed elbow joint as a crease estimate. Check the wrist taper, finger spacing and radial pulse target from above and in front in XR. Review cuff fit, gauge readability and attachment, bulb hose path, chestpiece contact at the inner elbow when starting from different head directions, and patient silhouette from learner viewpoints in XR. Check palm support on the inset armrest, the short underarm fold and reach to the bulb on the front table in XR. The stethoscope tube clears the visible forearm from the desktop measurement station. Check clearance while moving in XR. |
| R3 | Dialogue and voice | Open | Add each patient's surname and use it in identification and dialogue. Check dialogue panel readability, comfort, close/skip targeting, and patient response timing on the target headset. Spoken interaction is deferred. |
| R4 | Measurement audio | Open | Complete the pressure-phase and persistent-sounds walkthrough, including headset audibility and stop/reset behavior. Confirm the fixed 72 bpm beat assumption with the clinical reviewer. |
| R5 | Clinical model approval | Open | Record the supervisor's decisions on procedural content and scoring after the agreed workflow and pressure-value updates are ready for review. |
| R6 | Room and character scope | Deferred | Revisit a replacement patient model or room expansion only if the current model/layout blocks validation or the project explicitly resumes that scope. |

## Revisão de fidelidade clínica

O [plano de revisão](CLINICAL_REVIEW_PLAN.md) descreve as propostas e os critérios de aceitação.

| ID | Proposta | Status |
| --- | --- | --- |
| R7 | Apresentação profissional e sobrenomes | Maria se apresenta como enfermeira e os cinco pacientes informam nome e sobrenome. Falas e legendas atualizadas. Validação em headset pendente em R3. |
| R8 | Conversa com menos cliques | Adiado. A interação por fala ficou como possibilidade futura e não é viável para o escopo atual. |
| R9 | Radial systolic estimate | Implemented per the supervisor's item 14 clarification: palpate during inflation until the pulse disappears, open the valve directly on the gray cue to start slow deflation without a separate confirmation, close it at pulse return to capture the gauge pressure, then fully release and wait 30 seconds. One optional +10 mmHg increment is a simulator affordance. Physical headset validation remains open. |
| R10 | Visibilidade do manômetro e início pela pera | No desktop, painel verde ao lado do braço e a primeira compressão da pera inicia a insuflação após a palpação. Pendente no headset físico: verificar visibilidade simultânea do painel, mostrador e braço, além do alcance dos controles. |
| R11 | Manguitos e fita métrica como representação | Feito no desktop: os sete manguitos avulsos da Tabela 1 e a fita métrica estão na bancada, ao lado da mesa de materiais, sem ação e sem seleção (não clicáveis); o manguito correto continua pré-ajustado. Pendente conferir visibilidade e alcance no headset físico. |
| R12 | Curvatura das mangueiras do esfigmomanômetro | Mangueira da pera cai em direção ao tampo e acompanha pegada e soltura em simulação no Chromium. O tubo curto do manômetro tem conexão visível no manguito. Pendente conferir a folga e a passagem pelo braço, apoio e mesa durante o uso no headset físico. |
| R13 | Registro final da medida | Feito no desktop: sem registros durante a ausculta; as etapas de escuta se completam quando a deflação passa pelos sons (sem aviso no modo avaliação). Liberar o ar antes de 20 mmHg abaixo do desaparecimento conta como erro. Depois de liberar o ar, o estudante escolhe uma vez a pressão medida entre seis opções (painel e quadro XR); fala ao paciente, prontuário e debrief usam essa resposta. Pendente: confirmar o formato (múltipla escolha) com a supervisora e testar a escolha no headset. |
| R14 | Curva do tubo do estetoscópio | Feito no desktop: duas ondas suaves (cerca de 1,2 cm para cada lado), nulas nas pontas, sobre a curva anterior. Pendente conferir a folga junto ao braço com o movimento no headset. |
| R15 | Systolic estimation clarification | Done. The supervisor clarified that item 14 means palpate the radial pulse, inflate until it disappears, slowly deflate, identify the pressure where it returns, then deflate fully and wait 15–30 seconds. Implemented under R9; the optional single +10 mmHg increment is a separate simulator affordance. |

## Recently completed

| Area | Current behavior |
| --- | --- |
| Scenario and guidance | 26-step single-arm flow, conditional persistent-sounds branch, shared in-room guidance, reset, menu return, and formative debrief are implemented. In XR the debrief appears above the clipboard, facing the learner at completion. Physical headset readability and comfort remain open. |
| Communication | Non-blocking patient dialogue with recorded timing and debrief feedback. |
| Instruments | Fitted cuff and connected sphygmomanometer, visible pressure response, bulb/valve controls, carried-bulb XR interaction, and listening confirmation via the placed chestpiece are implemented. Tutorial target arrows share one compact size, with clearance for the cotton and alignment to the cuff-mounted dial. |
| Preparation | Supply interactions and target arrows are implemented. The room representation is being revised to show spare cuffs and a measuring tape while keeping the fitted cuff preselected. |
| Layout | Shared positions live in `src/scene/clinicalLayout.ts`; current station/equipment placement has desktop walkthrough evidence. |

## Working rules

- Add new user-reported tasks here once, with an ID, status, and a concrete next action.
- Update the existing row when scope or status changes. Do not copy the same task into a second tracker.
- Use `IMPLEMENTATION_PLAN.md` for stable workflow decisions and source mapping, not task status or chronological progress.
- Use `CLINICAL_ROOM_VISUAL_SPEC.md` for visual conventions and current layout pointers, not implementation tracking.
- Keep clinical decisions distinct from engineering validation. A passing test does not imply clinical approval.
- Close a task when its acceptance evidence is recorded. Keep only concise unresolved follow-up in this table.

## References

- [Implementation plan](IMPLEMENTATION_PLAN.md)
- [Clinical room visual specification](CLINICAL_ROOM_VISUAL_SPEC.md)
- Current layout source: `src/scene/clinicalLayout.ts`
- Scenario source: `src/simulation/auscultatoryScenario.ts`
