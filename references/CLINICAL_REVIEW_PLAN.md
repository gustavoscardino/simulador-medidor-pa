# Supervisor Follow-up Plan

The nursing school supervisor reviewed the remaining work and agreed on the items below. Current status and validation evidence live in the [feature register](FEATURE_REGISTER.md).

1. **Professional introduction and patient identity.** Introduce Maria with her role, for example: “Olá, meu nome é Maria, eu sou enfermeira e vou medir sua pressão arterial. Pode me dizer seu nome completo e sua data de nascimento?” Add a surname to each patient and use it consistently in identification and dialogue. Spoken interaction remains a future possibility only and is out of the current scope.
2. **Systolic estimation clarification.** The supervisor was referring to the radial procedure in checklist step 14. The current case pressures remain the reference values.
3. **Radial estimate.** Following the supervisor's clarification for checklist item 14: palpate the radial pulse while inflating until it disappears, then open the valve and deflate slowly while palpating. At pulse return, close the valve and record the gauge pressure as the systolic estimate. Release all remaining air and wait 15–30 seconds before auscultation. The simulator uses 30 seconds. The optional extra 10 mmHg pump is a simulator affordance requested during implementation, not a detail in the supervisor's clarification.
4. **Stethoscope tube.** Shape the chestpiece tube with a gentle wave instead of a straight line, preserving reach and clearance during use.
5. **Final pressure response.** Remove the systolic and diastolic registration actions from the middle of measurement. Ask the learner to provide the result at the end. Choose the simplest workable response format during implementation. Remove the current feedback screen associated with the intermediate registrations and revise the debrief to use the learner’s final response.
6. **Cuffs and measuring tape in the room.** Restore the spare cuffs and measuring tape for visual representation. The simplified scenario still starts with the correct cuff selected and fitted, so these props do not add sizing or fitting actions to the learner workflow.

## Acceptance

- Dialogue identifies the professional as a nurse and each simulated patient has a surname.
- The case pressure values stay as configured.
- Pulse loss is followed by a clear cue to open the valve; one optional 10 mmHg increment is available as a simulator affordance. Closing the valve when the pulse returns captures the gauge reading. The learner then fully releases the cuff and waits 30 seconds.
- The chestpiece tube has a visible gentle curve and remains usable without crossing the patient’s arm.
- The learner gives a final pressure result once, with no intermediate reading entries. The final feedback and debrief reflect that response.
- Spare cuffs and a measuring tape are visible in the room while the scenario continues to begin with the cuff fitted.
