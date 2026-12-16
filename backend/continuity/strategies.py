"""The nine reasoning workflows share the same plan vocabulary and validator."""
from collections import Counter
from dataclasses import asdict
from random import Random

from .planning import describe, shortlist, signature


METHODS = {
    "direct": ("Direct I/O", "Zero-shot plan choice in a single call."),
    "few": ("Direct Few-shot", "Worked examples precede direct selection."),
    "cot": ("Structured CoT", "Constraint focus and a concise decision summary."),
    "few-cot": ("Few-shot CoT", "Worked constraint examples plus structured selection."),
    "sc": ("CoT + Self-Consistency", "Three independent attempts and a vote."),
    "few-sc": ("Few-shot CoT + Self-Consistency", "Three independent few-shot attempts and a vote."),
    "tot": ("Tree of Thoughts", "Evaluate Direct, Split, Delay and Hold branches."),
    "react": ("ReAct", "Reason, act, observe, and select within a tool budget."),
    "reflect": ("ReAct + Reflection", "ReAct proposal reviewed against rules and revised."),
}

CRITERIA = (
    "Room capacity and working equipment",
    "Step-free route viability",
    "Invigilator availability and conflicts",
    "Preserve sections, minimize delay",
)
EXAMPLE_DIRECT = (
    "Example A: 60 students, choices 1=40 seats, 2=70 seats and two staff. Answer 2. "
    "Example B: computer exam, choices 1=working computer lab, 2=larger paper room. Answer 1."
)
EXAMPLE_COT = (
    "Example A: 60 students, options 1=80 seats with a broken lift, 2=two level rooms at one time. "
    "Seats are sufficient in both; only 2 has accessible routes and sufficient staff. Answer 2. "
    "Example B: options 1=working lab with staff, 2=larger lab with failed equipment. "
    "Equipment and staffing pass in 1; 2 fails even though it has more seats. Answer 1."
)


def compact(candidate):
    return " + ".join(f"{row.cohort}:{row.room}/{row.students}/{row.start}/{len(row.staff)}staff"
                      for row in candidate.plan) or "Hold all exams (zero seated)"


def score_label(candidate):
    grade = candidate.grade
    return f"{grade.seated}/{grade.total} seated · {grade.delay} student-min delay · {len(grade.issues)} violations"


class Planner:
    def __init__(self, context):
        self.context = context
        self.trace = context.trace
        self.random = Random(context.seed)

    def decide(self, title, instruction, options, *, fallback=0, context=None, temperature=0.25):
        run = self.context
        run.metrics["steps"] += 1
        payload = {"options": options}
        if run.engine == "model":
            call = run.model.choose(instruction, context or run.evidence(), options,
                                    seed=run.seed * 97 + run.metrics["modelCalls"], temperature=temperature)
            run.metrics["modelCalls"] += 1
            run.metrics["outputTokens"] += call.tokens
            run.metrics["inputTokens"] += call.prompt_tokens
            index = call.index
            payload["returned"] = call.raw
            if index is None:
                run.metrics["invalidReplies"] += 1
        else:
            index = fallback
        payload["selected"] = index
        self.trace.emit("reasoning", "coordinator", title,
                        options[index] if index is not None else "Output did not match an offered choice.",
                        data=payload)
        return index

    def choose(self, options, *, mode, context=None, title="Select recovery plan", temperature=0.25):
        few = mode in {"few", "few-cot", "few-sc"}
        structured = mode in {"cot", "few-cot", "sc", "few-sc"}
        task = "Choose the best feasible exam recovery. Maximize students, then minimize delay and relocations."
        evidence = context or self.context.evidence()
        fallback = 0
        if structured:
            focus = self.decide(
                "Check the deciding constraint",
                "Choose the constraint most at risk in this situation. " +
                ("Example A: a broken lift makes route viability decisive. Example B: a staff absence makes invigilator coverage decisive." if few else ""),
                list(CRITERIA), fallback=self.context.critical_constraint(), context=evidence,
                temperature=temperature,
            )
            if focus is not None:
                evidence += f"\nPriority check: {CRITERIA[focus]}."
            task += " Check capacity/equipment, access, staffing and section timing before selecting."
            fallback = max(range(len(options)), key=lambda i: options[i].grade.priority)
        elif few:
            fallback = next((i for i, item in enumerate(options) if len(item.plan) <= 1 and item.grade.valid and item.plan), 0)
        if few:
            task += " " + (EXAMPLE_COT if structured else EXAMPLE_DIRECT)
        index = self.decide(title, task, [compact(item) for item in options],
                            fallback=fallback, context=evidence, temperature=temperature)
        chosen = options[index] if index is not None else next(item for item in options if not item.plan)
        if structured:
            self.context.metrics["steps"] += 1
            detail = f"{score_label(chosen)}. " + (" ".join(chosen.grade.issues) or "Capacity, access, staffing and timing checks passed.")
            self.trace.emit("reasoning", "coordinator", "Decision summary", detail,
                            data={"assessment": chosen.grade.public()})
        return chosen

    def independent_vote(self, options, mode):
        votes = []
        for attempt in range(1, 4):
            # No previous attempt is supplied to a later model call.
            order = list(options)
            self.random.shuffle(order)
            votes.append(self.choose(order, mode=mode, title=f"Independent attempt {attempt}", temperature=0.55))
        counts = Counter(signature(vote.plan) for vote in votes)
        winner = max(votes, key=lambda item: (counts[signature(item.plan)], item.grade.priority))
        self.context.metrics["steps"] += 1
        self.trace.emit("vote", "coordinator", "Aggregate independent attempts",
                        f"{counts[signature(winner.plan)]} of 3 attempts supported the selected plan. Ties use validation, coverage, delay, then relocations.",
                        data={"attempts": [describe(vote.plan) for vote in votes],
                              "counts": [{"plan": describe(vote.plan), "votes": count}
                                         for key, count in counts.items()
                                         for vote in [next(item for item in votes if signature(item.plan) == key)]]})
        return winner

    def tree(self, space):
        frontier = []
        for family in ("Direct", "Split", "Delay", "Hold"):
            children = [candidate for candidate in space if candidate.family == family]
            # The first child is the highest-coverage proposal before rule checks.
            # The other is a verified sibling, when a different sibling improves the branch.
            if not children:
                continue
            best = max(children, key=lambda candidate: candidate.grade.priority)
            beam = list(dict.fromkeys((children[0], best)))
            self.context.metrics["steps"] += len(beam)
            self.trace.emit("branch", "coordinator", f"Explore {family.lower()} branch",
                            " · ".join(score_label(item) for item in beam),
                            data={"family": family, "children": [
                                {"plan": describe(item.plan), "assessment": item.grade.public()} for item in beam
                            ]})
            frontier.append(best)
        ceiling = max(item.grade.priority for item in frontier)
        finalists = [item for item in frontier if item.grade.priority == ceiling]
        index = self.decide("Select strongest branch", "Pick the best validated branch. The options share the same objective value.",
                            [compact(item) for item in finalists], context="All finalists have equal priority.")
        return finalists[index if index is not None else 0]

    def react(self, options):
        run = self.context
        uncalled = {"rooms": "List room offers", "access": "Check step-free routes", "staff": "Check staffed capacity",
                    "policy": "Retrieve campus policies"}
        if run.scenario.extended:
            uncalled.update({"infrastructure": "Check staged lab backup", "mobility": "Check shuttle readiness",
                             "communications": "Check notification capacity", "registry": "Check academic start limits"})
        observations = []
        # The expanded catalog still uses at most four distinct tools per run.
        stop = "The four-tool observation budget was reached."
        while uncalled and len(observations) < 4:
            names = list(uncalled)
            preferred = run.first_tool() if not observations else {
                "rooms": "access", "access": "staff", "staff": "rooms", "policy": "access",
            }.get(observations[-1][0], "rooms")
            can_propose = bool(observations)
            offered = [uncalled[name] for name in names]
            if can_propose:
                offered.append("Propose a recovery plan")
            fallback = names.index(preferred) if preferred in names and len(observations) < 2 else len(names)
            if not can_propose and fallback == len(names):
                fallback = 0
            index = self.decide("Choose next ReAct action",
                                "Check the greatest remaining uncertainty, or propose a plan when evidence is sufficient.",
                                offered, fallback=fallback,
                                context=run.evidence(compact_view=True) + " Observed " + ", ".join(name for name, _ in observations))
            if index is None:
                if can_propose:
                    stop = "The action reply was invalid after at least one observation."
                    break
                index = fallback
                self.trace.emit("reasoning", "coordinator", "Default diagnostic selected",
                                "The first action response was invalid. Apply the configured diagnostic default.")
            if index == len(names):
                stop = "The coordinator elected to propose after obtaining evidence."
                break
            name = names[index]
            self.trace.emit("action", "coordinator", uncalled.pop(name), "Execute the chosen simulator tool.", data={"tool": name})
            response = run.tool(name)
            observations.append((name, response))
            self.trace.emit("observation", "coordinator", "ReAct observation recorded", response, data={"tool": name})
        self.trace.emit("loop", "coordinator", "ReAct tool loop ended", stop,
                        data={"toolsUsed": len(observations), "toolBudget": 4})
        evidence = run.evidence() + "\nTool observations: " + " | ".join(response for _, response in observations)
        if run.engine == "rules":
            inspected = {name for name, _ in observations}
            for index, option in enumerate(options):
                # Rule-mode mirrors incomplete inspection. The validator always checks every rule.
                if option.plan and not any(
                    ("step-free" in issue and "access" in inspected)
                    or ("equipment" in issue and "rooms" in inspected)
                    or ("invigilator" in issue and "staff" in inspected)
                    for issue in option.grade.issues
                ):
                    break
            else:
                index = 0
            chosen = self.decide("Propose recovery plan", "Choose a feasible recovery using your observations.",
                                 [compact(item) for item in options], fallback=index, context=evidence)
            return options[chosen]
        return self.choose(options, mode="direct", context=evidence, title="Propose recovery plan")

    def revise(self, proposal, alternatives, policies):
        better = self.context.review.critique(proposal, alternatives, policies, self.trace)
        if not better:
            return proposal
        self.context.metrics["revisions"] += 1
        finalists = sorted(better, key=lambda item: item.grade.priority, reverse=True)[:5]
        index = self.decide(
            "Revise using review feedback", "Use the review to choose the highest-priority feasible replacement.",
            [f"{compact(item)} ({score_label(item)})" for item in finalists],
            context="\n".join(proposal.grade.issues) or "Improve coverage, then delay, then relocations.",
        )
        revised = finalists[index] if index is not None else proposal
        self.trace.emit("revision", "coordinator", "Revision evaluated",
                        f"Violations {len(proposal.grade.issues)} → {len(revised.grade.issues)} · "
                        f"Seats {proposal.grade.seated} → {revised.grade.seated}",
                        data={"before": proposal.grade.public(), "after": revised.grade.public(),
                              "plan": [asdict(row) for row in revised.plan]})
        return revised

    def run(self, mode, space):
        options = shortlist(space)
        if mode in {"sc", "few-sc"}:
            return self.independent_vote(options, mode)
        if mode == "tot":
            return self.tree(space)
        if mode in {"react", "reflect"}:
            return self.react(options)
        return self.choose(options, mode=mode)
