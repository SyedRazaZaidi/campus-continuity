# Campus Continuity

## Technical report

Agent Based Modeling · Assignment 3 · University of Central Punjab

Department of Applied Computing & Technologies

By the Campus Continuity project team

![Cedar and Grove take the two sections after the lift outage](../evidence/campus-atlas.png)

### Does reflection improve exam scheduling?

In the 216-trial benchmark, 24 of 24 ReAct plans passed validation with reflection, up from 10 of 24 without review. Only 12 reviewed plans matched the best possible score. The staged example illustrates how an accessible, fully staffed timetable can still impose an avoidable delay.

### Problem and scope

Campus Continuity reallocates exams after a facility, accessibility, equipment, or staffing incident. It spans two campus zones and produces section, room, time and staff assignments, along with an auditable record of the decisions and students still awaiting a seat.

The validator checks section integrity, room capacity and availability, equipment, an accessible route of at most 12 minutes, overlapping bookings, staff transfer time, one invigilator per started block of 40 students, protected start deadlines, and notice capacity. The reference ranks valid plans by seated coverage, student-minutes of delay, then relocations and splits.

### Architecture and workflows

![Campus Continuity architecture](architecture.svg)

- **Coordinator** — Evaluates proposals and coordinates room, staffing, and access checks.
- **Facilities** — Observes closures, bookings and equipment, then offers rooms.
- **Accessibility** — Searches the step-free route graph and reports reachable rooms.
- **Staffing** — Reports the available pool and checks concurrent coverage.
- **Registry** — Issues approved exam sections and deadlines for protected assessments.
- **Infrastructure** — Deploys one reserve uplink and publishes the eligible sitting time.
- **Mobility** — Dispatches an accessible reserve shuttle and updates the transfer route.
- **Communications** — Activates bounded fallback delivery and queues notices for validated changes.
- **Review** — Retrieves policy references, critiques the provisional proposal, and requests a bounded revision.

Direct request–response and incident broadcasts are visible in the trace. LangGraph orchestrates observation, service readiness, proposal, staged adaptation, review and validated dispatch. Working memory stores incident state and feeds subsequent planning. SQLite stores earlier runs and lessons. Chroma retrieves source-tagged rules from the fictional policy collection.

### Reasoning methods and stopping rules

| Family | Versions | Decisions and limits |
| --- | --- | --- |
| Direct I/O | Zero-shot and few-shot | The zero-shot baseline selects a plan in one call. Few-shot adds two worked examples. In one, a working computer lab beats a larger room without computers. |
| Chain of Thought | CoT and few-shot CoT | Identify the constraint most at risk, choose a plan and log the checks. Few-shot CoT adds examples of access and equipment failures. |
| Self-consistency | CoT with or without examples | Run three independent CoT attempts with shuffled choices. Take one majority vote on the assignments. If all differ, break the tie by validity, seats, delay and moves, in that order. |
| Tree of Thoughts | Four plan families | Score up to two candidates in each family (direct, split, delay or hold). Keep the best in each family. The model chooses once among finalists tied for the highest score. |
| ReAct | Reason, act, observe | Call a tool and use its reply to choose the next check. Stop on a proposal, four distinct checks, no remaining tools or an invalid action after a check. An invalid first action triggers a default check. |
| Reflection | Review after ReAct | Review retrieves policy and compares the proposal with valid alternatives. If a better plan exists, the Coordinator gets one revision from up to five options. Final validation accepts or rejects the result. |

During a staged incident, the Coordinator rechecks the provisional plan against the latest campus state once. If it fails, methods without reflection replan once. Reflection instead allows the Review agent to request one revision. The final validator rejects any remaining violation and blocks dispatch.

### Comparative evaluation

We ran nine strategies on eight incident snapshots with three seeds each, yielding 216 real local-model runs. Every trial used Qwen2.5-0.5B-Instruct Q4_K_M via llama.cpp b13171. All incidents were applied before planning. Every trial used the same scoring rules with episodic recall off. The three expanded cases use enabled support. The two-worker benchmark used a shared local model server.

Correctness is the fraction matching the reference objective. Validity measures hard-constraint compliance. Coverage uses committed seats. Consistency is mean modal assignment frequency per case. Steps count model decisions, scored branch children, CoT summaries and voting aggregations. Calls and tokens are means per run.

| Method | Correct | Valid | Coverage | Consist. | Median | Steps | Calls | Tokens |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Direct I/O | 29.2% | 41.7% | 28.5% | 79.2% | 2.82 s | 1.0 | 1.0 | 346 |
| Direct few-shot | 37.5% | 37.5% | 37.5% | 95.8% | 3.13 s | 1.0 | 1.0 | 402 |
| Structured CoT | 33.3% | 45.8% | 30.3% | 83.3% | 6.36 s | 3.0 | 2.0 | 588 |
| Few-shot CoT | 37.5% | 37.5% | 37.5% | 95.8% | 4.48 s | 3.0 | 2.0 | 706 |
| CoT + self-consistency | 25.0% | 75.0% | 53.6% | 62.5% | 10.42 s | 10.0 | 6.0 | 1,766 |
| Few-shot CoT + self-consistency | 45.8% | 70.8% | 55.4% | 66.7% | 11.70 s | 10.0 | 6.0 | 2,119 |
| Tree of Thoughts | 100.0% | 100.0% | 84.3% | 100.0% | 1.29 s | 6.6 | 1.0 | 95 |
| ReAct | 33.3% | 41.7% | 30.3% | 87.5% | 4.34 s | 3.4 | 3.4 | 849 |
| ReAct + reflection | 50.0% | 100.0% | 79.6% | 87.5% | 3.16 s | 4.0 | 4.0 | 1,046 |

Reference seating by case — Hall closure 120 / 120, Lift outage 100 / 100, Lab network failure 28 / 44, Staffing shortage 120 / 148, Simultaneous closures 50 / 168, Infrastructure cascade 80 / 80, South campus transfer 82 / 82, Portal outage 196 / 196.

### Correct plans out of three per incident

| Method | Hall closure | Lift outage | Lab outage | Staff shortage | Multiple closures | Infrastructure cascade | South campus transfer | Portal outage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Direct I/O · zero-shot | 2 | 0 | 2 | 0 | 0 | 0 | 1 | 2 |
| Direct I/O · few-shot | 0 | 3 | 0 | 0 | 0 | 3 | 3 | 0 |
| Structured CoT | 2 | 0 | 2 | 0 | 0 | 2 | 0 | 2 |
| Few-shot CoT | 0 | 3 | 0 | 0 | 0 | 3 | 3 | 0 |
| CoT + SC | 1 | 1 | 0 | 1 | 0 | 1 | 2 | 0 |
| Few-shot CoT + SC | 0 | 0 | 1 | 2 | 2 | 1 | 2 | 3 |
| Tree of Thoughts | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 |
| ReAct | 3 | 0 | 2 | 0 | 0 | 2 | 1 | 0 |
| ReAct + reflection | 3 | 0 | 1 | 0 | 0 | 2 | 3 | 3 |

SC means self-consistency. The best possible mean coverage was 84.3%. Several closures left only 50 of 168 students with a seat even in the reference plan. A correct answer may therefore be partial.

**Examples and voting**

Few-shot examples raised direct matches from 7 to 9 of 24. Voting reduced CoT matches from 8 to 6. With examples, voting raised matches from 9 to 11 but tripled model calls from two to six.

**Reflection and cost**

Review repaired 14 invalid proposals. Correct plans rose from 8 to 12 of 24 at a cost of about 198 extra tokens per run. All three lift plans met the rules but missed the best score.

**Why the tree scored 100%**

The tree scores branches with the reference rules before the model chooses among top finalists. This gives it a built-in advantage. Its perfect score applies to this search procedure.

**Limits of the comparison**

We tested one small model on eight simulated cases with three seeds. Methods used different tools. Two workers shared a server, so caching and scheduling affected runtimes.

### Matched support controls

Tree of Thoughts with the rule engine, fixed incident snapshots and matched starting conditions. Only support activation changes.

| Exercise | Seats off | Seats on | Observed action |
| --- | ---: | ---: | --- |
| Infrastructure cascade | 34 | 80 | Portable network kit commissioned |
| South campus transfer | 0 | 82 | Accessible reserve shuttle dispatched |
| Portal outage | 76 | 196 | Alternate notification channel opened |

### Demonstration and verification

[Staged run a5efecc96b43](../evidence/hall-closure-model.json) used ReAct with reflection and seed 31. The 37 events include two broadcasts and 11 direct messages.

![Broadcast of the Atlas Hall closure to all nine agents](../evidence/communication-flow.png)

| Time | Events | Phase | Recorded action |
| --- | --- | --- | --- |
| 09:40 | 01–12 | Observation | Water damage closes Atlas Hall. The Coordinator records the alert in working memory and rules out Atlas. Registry sets a 10:30 deadline. Facilities returns six rooms and Staffing reports six available invigilators. |
| 09:40 | 13–22 | ReAct proposal | The Coordinator checks staffing once. Six invigilators are available, so it proposes a 10:00 start with two per room. It assigns 70 students to Meridian Centre and 50 to Grove Hall. |
| 09:48 | 23–28 | Adaptation | A second alert records the lift failure. The Coordinator requests a route audit. Accessibility reports that Meridian is blocked. Cedar and Grove are five and six minutes away. The first plan now fails the access check. |
| 09:48 | 29–37 | Reflection | Review cites access rule CC-02 and requests a revision. The Coordinator moves 70 students to Cedar and keeps 50 at Grove, both at 10:30. Violations fall from one to zero. Communications queues 120 simulated notices. |

![Inspection of Meridian Centre after the lift outage](../evidence/room-inspection.png)

![Validated room and staff assignments](../evidence/console-view.png)

The approved plan incurred 120 × 30 = 3,600 student-minutes of delay. The reference could seat all students at 10:00. This staged run is separate from the 216 fixed-snapshot trials.

### Memory and verification

The fixed-snapshot control (cf886998658f) and recall run (e30776b5cae6) used the same model, method, scenario and seed. The [control](../evidence/memory-control.json) requested rooms at event 8. The [recall run](../evidence/memory-recall.json) retrieved the previous lesson at event 8, changed the order of checks at event 9 and requested a route audit at event 10, before the first room request at event 13. Both seated 120 students at 10:00.

The five-step replay and offline video follow the same recorded events. Envelopes animate real sender and recipient fields. Pedestrians and vehicles are scenery. Room labels and routes reflect recorded state.

Eight automated tests cover all nine strategies, timed interventions, the matched support controls, constraint validation, model usage, policy retrieval, and both memory mechanisms. Browser checks verified eight routes, WebGL orbit and room selection, support comparison, protocol search, archive replay, and mobile navigation.

### Limitations

The scenarios use a fictional campus and pre-authorized sections. The reference searches the simulated plan space, and the model selects from generated candidates. The experiment varies workflow and tool access by design. Timings include local scheduling, prompt caching and shared inference contention, so interpret them as measured wall-clock values on this environment.

For commands and verification, see the [README](../README.md), [raw measurements](../evidence/benchmark-model.csv), [full trial results](../evidence/benchmark-model.json) and [presentation guide](presentation-guide.md).
