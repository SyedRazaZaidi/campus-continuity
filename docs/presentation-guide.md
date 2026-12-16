# Presenting Campus Continuity

## The 20-second explanation

Campus Continuity simulates university exam recovery after a disruption. Nine specialized agents coordinate rooms, accessibility, staffing, deadlines, service restoration, and notifications. The planner considers alternative assignments and a deterministic validator checks the same rules on every proposal. The campus view and trace show what each decision changed.

## Start here

Open **Overview → Start guided demo → Focus view**. Select **Play all** and the replay switches between the campus and the messages, ending with the seating plan. Use **Pause** to hold the current event for discussion. For manual playback, use **Next**, **Back**, or the left and right arrow keys. Press **Esc** to leave focus view.

If the classroom computer cannot run WebGL, play the [offline video](../web/public/assets/campus-tour.mp4). It shows the same recorded run in about a minute. Pause the video at the lift outage and ask which group needs another room.

## Five-minute walkthrough

| Time | Open | Explain |
|---|---|---|
| 0:00–0:45 | Overview → Start guided demo | Atlas Hall closes. Select **Agent messages** and point to the nine outgoing envelopes. Each agent receives the same alert. Select one icon to see its job. |
| 0:45–2:00 | Next: First plan → Next: Lift outage | Follow the Coordinator’s requests and the agents’ replies. The provisional plan seats 70 students at Meridian Centre and 50 at Grove Hall. After the lift fails, Accessibility reports the blocked route. Select Campus map, Step-free access and Meridian Centre. Zoom to room shows the blocked route. Choose Show campus to return. |
| 2:00–2:50 | Next: Revision → Next: Result → See room assignments | Open Agent messages and replay the Revision step. Review sends a revision request to the Coordinator. The corrected plan seats all 120 students at 10:30. Show Cedar Hall and Grove Hall in the room cards, then point out the final staffing allocations. |
| 2:50–3:45 | Experiment Lab → Load recorded example → A/B difference | Both infrastructure runs use Tree of Thoughts, the same incident, and seed 31. Run A leaves the backup disabled and recovers 34 seats. Run B commissions the uplink for 10:30 and recovers 80. The B−A data tower shows the 46 seats gained at Byte Lab. |
| 3:45–5:00 | Analytics → Outcome quality and Method metrics | Across 216 local-model trials, ReAct + Reflection produced 24 valid plans out of 24 and matched the reference objective in 12. ReAct alone produced 10 valid plans out of 24 and matched the objective in 8. Validity concerns hard constraints. Objective match also considers whether any feasible plan achieves a better scheduling objective. |

Yellow envelopes show who sent the current message and who received it. Repeated animation illustrates one recorded event. The message counter comes from the trace. People, cars and boats provide campus scenery. The colored routes, seat counts and closed-room alerts come from the event data.

The recorded examples ship with the project. They can be replayed from a fresh runtime through the home-page guided demo and experiment lab.

## Explain the architecture

- **Environment and observation.** Incident events update the authoritative campus state. The Accessibility agent checks the step-free graph, Facilities checks rooms, and Staffing verifies invigilators against the requested windows.
- **Coordination and interventions.** Registry issues permitted time windows. Infrastructure, Mobility, and Communications can activate bounded simulated reserves. A successful intervention updates the environment and makes future assignments eligible.
- **Reasoning and validation.** LangGraph runs observation, service preparation, planning, optional staged adaptation, review, and validation. The model selects from explicit options. The validator checks each assignment and controls commitment and simulated dispatch.
- **Memory.** Current incident state is available throughout the run. Episodic recall can bring a route audit forward in a later run. The stored matched example records the difference in observation order.
- **Evidence.** The trace records messages, tool results, provisional decisions, feedback and the committed plan. The communication view animates the original sender and recipient, and the Three.js campus displays the same replay state. The benchmark CSV contains the measured trial results.

## Explain the nine methods

| Method | One sentence to say aloud |
|---|---|
| Direct I/O | The model chooses once from the given candidate plans. |
| Direct few-shot | The same direct choice includes two worked examples. |
| Structured CoT | The coordinator first selects a constraint to examine, then makes a plan choice with a concise decision summary. |
| Few-shot CoT | Two worked walkthroughs show how to go from a constraint to a plan. |
| CoT with self-consistency | Three independent plans vote after equivalent assignments are normalized. |
| Few-shot CoT with self-consistency | The three attempts also receive worked examples. |
| Tree of Thoughts | The planner compares direct, split, delayed, and hold branches using recorded validator scores. |
| ReAct | The planner chooses diagnostic tools and uses their observations before proposing a plan. |
| ReAct with reflection | A review can request one replacement plan based on observed policy violations and feasible improvements. |

## Questions you can answer from the evidence

**What does each 3D layer encode?** Site status uses categories. Seat-load tower height encodes venue capacity and the filled fraction encodes assigned seats. The access layer projects a route from the arrival gate. A/B difference displays Run B minus Run A for each room at the displayed replay position.

**What makes the comparison fair?** The benchmark uses eight incident snapshots, three fixed seeds, the same local model, and the same validator. The infrastructure support comparison uses the rule engine and holds scenario, seed, and reasoning method fixed while changing support activation.

**Why can a valid plan miss the reference objective?** A plan can respect every constraint and seat fewer students, delay more students, or make additional moves. The reference objective orders those trade-offs under the same rules.

**How should I explain Tree of Thoughts reaching 100%?** Its branch evaluator shares feasibility rules with the reference search. The result demonstrates the benefit of explicit, scored branches on this test suite.

**What is simulated?** The two campus zones, available staff, exam cohorts, service resources, and student notices are fixture data. The live observations, method calls, and saved metrics are generated by actual executions.
