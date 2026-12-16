"""Each campus role owns an observation, decision, or feedback channel."""
from dataclasses import asdict
from time import perf_counter

from .domain import PREFERRED_SLOT, ROOMS, SLOTS, STAFF


class Trace:
    def __init__(self, sink=None):
        self.sink = sink
        self.events = []
        self.clock = 580
        self.start = perf_counter()

    def emit(self, kind, agent, title, detail, *, to=None, data=None):
        event = {
            "seq": len(self.events) + 1, "minute": self.clock, "kind": kind, "agent": agent,
            "title": title, "detail": detail, "to": to, "data": data or {},
            "elapsedMs": round((perf_counter() - self.start) * 1000, 2),
        }
        self.events.append(event)
        if self.sink is not None:
            self.sink(event)
        return event

    def tell(self, sender, recipient, title, detail, data=None):
        return self.emit("message", sender, title, detail, to=recipient, data=data)


class Facilities:
    def inspect(self, campus, trace, request=True):
        if request:
            trace.tell("coordinator", "facilities", "Request room offers", "Check availability, usable equipment and capacity.")
        offers = [{
            **asdict(room), "equipmentWorking": room.id not in campus.equipment_down,
            "reservedAt": [time for room_id, time in sorted(campus.reservations) if room_id == room.id],
        } for room in campus.rooms.values() if room.id not in campus.closed]
        out = ", ".join(f"{room['id']} {room['capacity']} seats" for room in offers) or "No rooms available"
        trace.emit("observation", "facilities", "Room inventory updated", out, data={"rooms": offers})
        trace.tell("facilities", "coordinator", "Room offers returned", out)
        return offers


class Accessibility:
    def inspect(self, campus, trace, rooms=None):
        trace.tell("coordinator", "access", "Request route audit", "Verify step-free travel from the arrival concourse.")
        targets = rooms if rooms is not None else list(campus.rooms)
        observations = {room: campus.route(room) for room in targets if room not in campus.closed}
        detail = "; ".join(f"{room} {'blocked' if route is None else str(route['minutes']) + ' min'}"
                           for room, route in observations.items())
        trace.emit("observation", "access", "Step-free routes audited", detail, data={"routes": observations})
        trace.tell("access", "coordinator", "Route audit returned", detail)
        return observations


class Staffing:
    def inspect(self, campus, trace):
        trace.tell("coordinator", "staffing", "Request staffing coverage", "Check available invigilators against simultaneous sittings.")
        available = [person for person in STAFF if person not in campus.staff_down]
        detail = f"{len(available)} invigilators available. Each started block of 40 students needs one."
        trace.emit("observation", "staffing", "Staff pool updated", detail, data={"staff": available})
        trace.tell("staffing", "coordinator", "Staffing capacity returned", detail)
        return available


class Review:
    def critique(self, proposal, alternatives, policies, trace):
        better = [item for item in alternatives if item.grade.valid and item.grade.priority > proposal.grade.priority]
        if proposal.grade.issues:
            detail = " ".join(proposal.grade.issues)
        elif better:
            detail = "A validated alternative improves coverage, delay or relocations under CC-05."
        else:
            detail = "The current proposal meets the constraints and available alternatives do not improve its objective."
        sources = [policy["id"] for policy in policies]
        trace.emit("reflection", "review", "Review of the provisional plan", detail,
                   data={"assessment": proposal.grade.public(), "policies": sources})
        trace.tell("review", "coordinator", "Revision requested" if better else "Review complete", detail)
        return better


class Registry:
    def inspect(self, campus, scenario, trace):
        campus.academic_windows = {cohort.id: cohort.deadline for cohort in scenario.cohorts}
        trace.tell("coordinator", "registry", "Check the academic timetable",
                   "Request approved sections and protected exam windows.")
        detail = ", ".join(f"{cohort.id} until {cohort.deadline // 60:02d}:{cohort.deadline % 60:02d}"
                           for cohort in scenario.cohorts)
        trace.tell("registry", "coordinator", "Academic windows issued", detail,
                   {"windows": campus.academic_windows})


class Infrastructure:
    def inspect(self, campus, trace, activate=False):
        affected = [room for room in campus.rooms.values() if room.equipment == "computer"
                    and room.id in campus.equipment_down and room.id not in campus.closed]
        if activate and affected and not campus.equipment_ready:
            room = max(affected, key=lambda item: item.capacity)
            campus.equipment_ready[room.id] = SLOTS[-1]
            campus.intervention("infrastructure", room.id, "Portable network kit commissioned", SLOTS[-1])
            trace.emit("intervention", "infrastructure", "Portable network kit commissioned",
                       f"The single backup kit restores {room.name} for the 10:30 exam window.",
                       data={"campus": campus.snapshot(), "policy": "CC-06"})
        detail = "; ".join(f"{room.id} {'ready at 10:30' if room.id in campus.equipment_ready else 'offline'}"
                           for room in affected) or "All monitored lab uplinks available."
        trace.tell("infrastructure", "facilities", "Lab readiness reconciled", detail)
        return detail


class Mobility:
    def inspect(self, campus, trace, activate=False):
        blocked = "south-shuttle" in campus.routes_down
        if activate and blocked and "south-shuttle" not in campus.routes_ready:
            campus.routes_ready["south-shuttle"] = SLOTS[-1]
            campus.intervention("mobility", "south-shuttle", "Accessible reserve shuttle dispatched", SLOTS[-1])
            trace.emit("intervention", "mobility", "Accessible reserve shuttle dispatched",
                       "Reserve service restores the South campus transfer route for the 10:30 sitting.",
                       data={"campus": campus.snapshot(), "policy": "CC-06"})
        detail = ("Reserve shuttle available for the 10:30 sitting." if "south-shuttle" in campus.routes_ready
                  else "South transfer suspended." if blocked else "South transfer operating on schedule.")
        trace.tell("mobility", "access", "Transfer route status issued", detail)
        return detail


class Communications:
    def inspect(self, campus, trace, activate=False):
        blocked = "portal" in campus.comms_down
        if activate and blocked and not campus.alternate_dispatch:
            campus.alternate_dispatch = True
            campus.intervention("communications", "alternate", "Alternate notification channel opened", PREFERRED_SLOT)
            trace.emit("intervention", "communications", "Alternate notification channel opened",
                       "SMS and email can cover 80 changed seats by 10:00 and 160 by 10:30.",
                       data={"campus": campus.snapshot(), "policy": "CC-07"})
        detail = ("Alternate delivery: 80 by 10:00, 160 cumulative by 10:30." if campus.alternate_dispatch
                  else "Notification channel unavailable." if blocked else "Primary student portal available.")
        trace.tell("communications", "coordinator", "Notification capacity issued", detail)
        return detail

    def dispatch(self, campus, scenario, proposal, trace):
        origins = {cohort.id: cohort.origin for cohort in scenario.cohorts}
        changed = [row for row in proposal.plan if row.room != origins[row.cohort] or row.start != PREFERRED_SLOT]
        count = sum(row.students for row in changed) if proposal.grade.valid else 0
        channel = "SMS + email" if "portal" in campus.comms_down else "Student portal"
        payload = {"count": count, "channel": channel, "simulated": True,
                   "cohorts": sorted({row.cohort for row in changed}) if count else []}
        if count:
            title = "Student notices queued"
            detail = f"{count} changed seats covered through {channel}. This is a simulated delivery."
        else:
            title = "No student notices released"
            detail = "No validated schedule changes required a notice."
        trace.emit("dispatch", "communications", title, detail, data=payload)
        return payload
