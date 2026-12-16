"""LangGraph orchestration with a single authoritative simulator per run."""
from dataclasses import asdict
from datetime import datetime, timezone
from time import perf_counter
from typing import TypedDict
from uuid import uuid4

from langgraph.graph import END, START, StateGraph

from .agents import Accessibility, Communications, Facilities, Infrastructure, Mobility, Registry, Review, Staffing, Trace
from .domain import Campus, STAFF
from .planning import Candidate, assess, candidate_space, describe, signature
from .strategies import Planner


class Run:
    def __init__(self, scenario, method, engine, seed, staged, use_memory, store, policies, model, scope, sink=None, support=True):
        self.id = uuid4().hex[:12]
        self.created = datetime.now(timezone.utc).isoformat()
        self.scenario, self.method, self.engine, self.seed = scenario, method, engine, seed
        self.staged, self.use_memory, self.scope = staged, use_memory, scope
        self.store, self.policies, self.model = store, policies, model
        self.campus, self.trace = Campus(extended=scenario.extended), Trace(sink)
        self.facilities, self.access, self.staffing, self.review = Facilities(), Accessibility(), Staffing(), Review()
        self.infrastructure, self.mobility = Infrastructure(), Mobility()
        self.registry, self.communications = Registry(), Communications()
        self.support, self.dispatch = support, None
        self.memory, self.episodes = {}, {}
        self.retrieved = []
        self.policy_hits = []
        self.space = []
        self.proposal = None
        self.before_review = None
        self.metrics = dict(steps=0, modelCalls=0, inputTokens=0, outputTokens=0,
                            invalidReplies=0, revisions=0, toolCalls=0)
        self.planner = Planner(self)

    def broadcast(self, incident):
        self.campus.apply(incident)
        snapshot = self.campus.snapshot()
        self.trace.emit("broadcast", "campus", incident.title, incident.detail, to="all",
                        data={"incident": asdict(incident), "campus": snapshot})
        self.memory[incident.kind] = {"title": incident.title, "targets": incident.targets,
                                      "revision": self.campus.revision}
        self.trace.emit("memory", "coordinator", "Short-term state updated",
                        f"{incident.title} is retained for later decisions in this run.",
                        data={"kind": "short-term", "entry": self.memory[incident.kind]})

    def evidence(self, compact_view=False):
        campus = self.campus
        cohorts = ", ".join(f"{c.id} {c.total} students ({'+'.join(map(str, c.sections))}), {c.equipment}, "
                            f"{'step-free' if c.step_free else 'any route'}" for c in self.scenario.cohorts)
        result = (f"Exams: {cohorts}. Starts 600 or 630 minutes, duration 60. "
                  f"Staff {len(STAFF) - len(campus.staff_down)}, 1 per 40. "
                  f"Closed {','.join(sorted(campus.closed)) or 'none'}. "
                  f"Lab equipment down {','.join(sorted(campus.equipment_down)) or 'none'}. "
                  f"Step-free route to MR {'blocked' if 'meridian-lift' in campus.routes_down else 'available'}.")
        if self.scenario.extended:
            limits = [f"{cohort.id} latest {cohort.deadline}" for cohort in self.scenario.cohorts if cohort.deadline < 630]
            notices = campus.notification_capacity(630)
            result += (f" Lab backups at 630: {','.join(campus.equipment_ready) or 'none'}."
                       f" South transfer available now: {'no' if 'south-shuttle' in campus.routes_down else 'yes'}, at 630: "
                       f"{'yes' if 'south-shuttle' not in campus.routes_down or campus.routes_ready else 'no'}."
                       f" Notification capacity by 600/630: {campus.notification_capacity(600)}/{notices}."
                       + (" " + ", ".join(limits) + "." if limits else ""))
        if not compact_view:
            rooms = [f"{room.id}:{room.capacity}{' lab' if room.equipment == 'computer' else ''}"
                     for room in campus.rooms.values() if room.id not in campus.closed]
            result += " Rooms: " + " ".join(rooms) + "."
            if campus.reservations:
                result += " Reservations: " + ", ".join(f"{room} at {start}" for room, start in sorted(campus.reservations)) + "."
        return result

    def critical_constraint(self):
        if self.campus.routes_down:
            return 1
        if self.campus.staff_down:
            return 2
        return 0

    def first_tool(self):
        if self.scenario.extended:
            if self.campus.comms_down:
                return "communications"
            if "south-shuttle" in self.campus.routes_down:
                return "mobility"
            if self.campus.equipment_down:
                return "infrastructure"
        if self.retrieved or self.campus.routes_down:
            return "access"
        if self.campus.staff_down:
            return "staff"
        return "rooms"

    def lookup(self, query):
        hits = self.policies.search(query)
        self.policy_hits = list({item["id"]: item for item in [*self.policy_hits, *hits]}.values())
        self.trace.emit("retrieval", "review", "Policy index searched",
                        " · ".join(f"{policy['id']} {policy['title']}" for policy in hits),
                        data={"query": query, "policies": hits})
        return hits

    def tool(self, name):
        self.metrics["toolCalls"] += 1
        if name == "rooms":
            offers = self.facilities.inspect(self.campus, self.trace)
            return "Room offers " + ", ".join(f"{r['id']} {r['capacity']}" +
                                              (" equipment down" if not r["equipmentWorking"] else "") for r in offers)
        if name == "access":
            routes = self.access.inspect(self.campus, self.trace)
            return "Routes " + ", ".join(f"{room} {str(route['minutes']) + ' min' if route else 'blocked'}"
                                         for room, route in routes.items())
        if name == "staff":
            return f"Staff {len(self.staffing.inspect(self.campus, self.trace))} available, 1 per 40 students."
        if name == "infrastructure":
            return self.infrastructure.inspect(self.campus, self.trace)
        if name == "mobility":
            return self.mobility.inspect(self.campus, self.trace)
        if name == "communications":
            return self.communications.inspect(self.campus, self.trace)
        if name == "registry":
            self.registry.inspect(self.campus, self.scenario, self.trace)
            return "Start limits " + ", ".join(f"{cohort} {time}" for cohort, time in self.campus.academic_windows.items())
        policies = self.lookup("room exam capacity equipment accessible step-free routes staff invigilation split")
        return "Policies " + ", ".join(f"{p['id']} {p['text']}" for p in policies)

    def show_proposal(self, title):
        self.trace.emit("proposal", "coordinator", title, describe(self.proposal.plan), data={
            "plan": [asdict(row) for row in self.proposal.plan], "assessment": self.proposal.grade.public(),
        })


class GraphState(TypedDict):
    run: Run


def observe(state: GraphState):
    run = state["run"]
    incidents = run.scenario.incidents[:1] if run.staged else run.scenario.incidents
    run.trace.emit("start", "campus", "Exam recovery run opened",
                   f"{run.scenario.name} · {sum(cohort.total for cohort in run.scenario.cohorts)} students affected.",
                   data={"campus": run.campus.snapshot()})
    for incident in incidents:
        run.broadcast(incident)
    return {}


def service_observations(run):
    if not run.scenario.extended:
        return
    run.infrastructure.inspect(run.campus, run.trace, activate=run.support)
    run.mobility.inspect(run.campus, run.trace, activate=run.support)
    run.communications.inspect(run.campus, run.trace, activate=run.support)


def prepare(state: GraphState):
    run = state["run"]
    run.registry.inspect(run.campus, run.scenario, run.trace)
    service_observations(run)
    return {}


def coordinate(state: GraphState):
    run = state["run"]
    if run.use_memory and any(cohort.step_free for cohort in run.scenario.cohorts):
        run.retrieved = run.store.lessons(run.scope, "route")
        if run.retrieved:
            run.trace.emit("memory", "coordinator", "Retrieved an earlier lift incident",
                           run.retrieved[0]["lesson"],
                           data={"kind": "episodic", "fromRuns": run.retrieved})
            run.trace.emit("action", "coordinator", "Route audit moved before room ranking",
                           "An earlier incident changed the order of this run's observations.", data={"tool": "access"})
            run.tool("access")
    run.facilities.inspect(run.campus, run.trace)
    run.staffing.inspect(run.campus, run.trace)
    run.space = candidate_space(run.scenario, run.campus)
    if run.memory:
        run.trace.emit("memory", "coordinator", "Planning from current incident state",
                       "Candidate generation uses the stored closures and availability for this revision.",
                       data={"kind": "short-term-read", "entries": run.memory})
    run.proposal = run.planner.run(run.method, run.space)
    run.show_proposal("Provisional recovery proposed")
    return {}


def adapt(state: GraphState):
    run = state["run"]
    run.trace.clock += 8
    for incident in run.scenario.incidents[1:]:
        run.broadcast(incident)
    service_observations(run)
    run.access.inspect(run.campus, run.trace)
    run.space = candidate_space(run.scenario, run.campus)
    run.proposal = Candidate(run.proposal.plan, assess(run.proposal.plan, run.scenario, run.campus))
    issues = run.proposal.grade.issues
    run.trace.emit("adaptation", "coordinator", "Reassessed after new evidence",
                   " ".join(issues) if issues else "The provisional assignments still pass the current checks.",
                   data={"assessment": run.proposal.grade.public(), "revision": run.campus.revision})
    if issues and run.method != "reflect":
        run.proposal = run.planner.run(run.method, run.space)
        run.show_proposal("Provisional plan updated after incident")
    return {}


def review(state: GraphState):
    run = state["run"]
    run.before_review = run.proposal.grade.public()
    if run.method == "reflect":
        issues = " ".join(run.proposal.grade.issues)
        hits = run.lookup(issues or "exam priorities room allocations capacity staff and split time")
        run.proposal = run.planner.revise(run.proposal, run.space, hits)
        if run.metrics["revisions"]:
            run.show_proposal("Reviewed recovery plan")
    return {}


def finalize(state: GraphState):
    run = state["run"]
    grade = run.proposal.grade
    if "route" in run.memory and "meridian-lift" in run.campus.routes_down:
        run.episodes["route"] = (
            "A Meridian lift outage removed the only verified step-free route. "
            "Request a current route audit before ranking rooms for any step-free cohort."
        )
        run.trace.emit("memory", "coordinator", "Recorded an episodic lesson",
                       run.episodes["route"], data={"kind": "episodic-write"})
    if grade.issues:
        detail = "Proposal rejected by validation. No invalid room or staff assignment was committed."
        applied = []
    else:
        detail = f"{grade.seated} of {grade.total} students seated. {grade.total - grade.seated} require follow-up."
        applied = [asdict(row) for row in run.proposal.plan]
    run.dispatch = run.communications.dispatch(run.campus, run.scenario, run.proposal, run.trace)
    run.trace.emit("finish", "campus", grade.public()["status"] + " · run ended", detail,
                   data={"plan": applied, "assessment": grade.public(), "campus": run.campus.snapshot(),
                         "stop": "validator accepted proposal" if not grade.issues else "validator rejected proposal"})
    return {}


def build_graph():
    graph = StateGraph(GraphState)
    graph.add_node("observe", observe)
    graph.add_node("prepare", prepare)
    graph.add_node("coordinate", coordinate)
    graph.add_node("adapt", adapt)
    graph.add_node("review", review)
    graph.add_node("finalize", finalize)
    graph.add_edge(START, "observe")
    graph.add_edge("observe", "prepare")
    graph.add_edge("prepare", "coordinate")
    graph.add_conditional_edges("coordinate", lambda state: "adapt" if state["run"].staged else "review",
                                {"adapt": "adapt", "review": "review"})
    graph.add_edge("adapt", "review")
    graph.add_edge("review", "finalize")
    graph.add_edge("finalize", END)
    return graph.compile()


GRAPH = build_graph()


def execute(scenario, method, engine, seed, staged, use_memory, store, policies, model, scope, persist=True, sink=None, support=True):
    run = Run(scenario, method, engine, seed, staged, use_memory, store, policies, model, scope, sink, support)
    GRAPH.invoke({"run": run})
    grade = run.proposal.grade
    best = max(run.space, key=lambda choice: choice.grade.priority).grade
    run.metrics["runtimeMs"] = round((perf_counter() - run.trace.start) * 1000, 2)
    run.metrics["messages"] = sum(event["kind"] == "message" for event in run.trace.events)
    run.metrics["broadcasts"] = sum(event["kind"] == "broadcast" for event in run.trace.events)
    applicable = grade.valid and grade.priority == best.priority
    result = {
        "id": run.id, "created": run.created, "scenario": scenario.id, "method": method, "engine": engine,
        "model": model.name if engine == "model" else None, "seed": seed, "staged": staged,
        "assessment": grade.public(), "beforeReview": run.before_review, "metrics": run.metrics,
        "optimal": applicable, "reference": best.public(), "events": run.trace.events, "campus": run.campus.snapshot(),
        "plan": [asdict(row) for row in run.proposal.plan] if grade.valid else [],
        "decisionKey": signature(run.proposal.plan), "policies": run.policy_hits, "retrieved": run.retrieved,
        "pendingStudents": grade.total - (grade.seated if grade.valid else 0),
        "interventions": run.campus.interventions, "dispatch": run.dispatch, "support": support,
    }
    if persist:
        store.save(result, scope, run.episodes)
    return result
