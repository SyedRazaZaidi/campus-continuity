"""Executable exam constraints and a bounded, reviewable plan space."""
from dataclasses import asdict, dataclass, replace
from itertools import combinations, product
from math import ceil

from .domain import EXAM_DURATION, PREFERRED_SLOT, ROOMS, SLOTS, STAFF


@dataclass(frozen=True, order=True)
class Sitting:
    cohort: str
    sections: tuple[int, ...]
    room: str
    start: int
    students: int
    staff: tuple[str, ...] = ()


@dataclass(frozen=True)
class Assessment:
    issues: tuple[str, ...]
    seated: int
    total: int
    delay: int
    moves: int

    @property
    def valid(self):
        return not self.issues

    @property
    def priority(self):
        return (not self.issues, self.seated, -self.delay, -self.moves)

    def public(self):
        return {**asdict(self), "valid": not self.issues,
                "status": "Rejected" if self.issues else "Partial" if self.seated < self.total else "Validated"}


def overlaps(a, b):
    return abs(a - b) < EXAM_DURATION


def staff_conflict(first, second, campus):
    if overlaps(first.start, second.start):
        return True
    earlier, later = sorted((first, second), key=lambda row: row.start)
    route = campus.route(later.room, origin=earlier.room, step_free=False, start=later.start)
    available_minutes = later.start - earlier.start - EXAM_DURATION
    return route is None or route["minutes"] > available_minutes


def room_supports(room, equipment):
    return equipment == "standard" or room.equipment == equipment


def assess(plan, scenario, campus):
    cohorts = {cohort.id: cohort for cohort in scenario.cohorts}
    issues, represented, starts = [], set(), {}
    delay, moves, seated = 0, 0, 0
    changed = {}
    for index, sitting in enumerate(plan):
        cohort = cohorts[sitting.cohort]
        room = ROOMS[sitting.room]
        sections = [(cohort.id, section) for section in sitting.sections]
        if (not sections or len(set(sections)) != len(sections)
                or any(section < 0 or section >= len(cohort.sections) for section in sitting.sections)
                or len(represented.intersection(sections))):
            issues.append(f"{cohort.id} repeats or contains an invalid section. [CC-03]")
        elif sum(cohort.sections[section] for section in sitting.sections) != sitting.students:
            issues.append(f"{cohort.id} has an inconsistent section count. [CC-01]")
        represented.update(sections)
        if not cohort.may_split and len(sections) != len(cohort.sections):
            issues.append(f"{cohort.id} cannot be split. [CC-03]")
        if starts.setdefault(cohort.id, sitting.start) != sitting.start:
            issues.append(f"{cohort.id} sections have different start times. [CC-03]")
        if sitting.start > campus.academic_windows.get(cohort.id, cohort.deadline):
            issues.append(f"{cohort.id} is outside its protected start window. [CC-08]")
        if sitting.start not in SLOTS:
            issues.append(f"{cohort.id} uses a time outside the allowed slots. [CC-03]")
        if room.id in campus.closed or (room.id, sitting.start) in campus.reservations:
            issues.append(f"{room.name} is unavailable for the selected sitting. [CC-01]")
        if sitting.students > room.capacity:
            issues.append(f"{room.name} has {room.capacity} seats for {sitting.students} students. [CC-01]")
        if not room_supports(room, cohort.equipment) or (
            cohort.equipment == "computer" and not campus.equipment_works(room.id, sitting.start)
        ):
            issues.append(f"{room.name} lacks working equipment for {cohort.id}. [CC-01]")
        route = campus.route(room.id, start=sitting.start) if cohort.step_free else None
        if cohort.step_free and (route is None or route["minutes"] > 12):
            issues.append(f"{room.name} has no verified step-free route within 12 minutes. [CC-02]")
        if (len(set(sitting.staff)) < ceil(sitting.students / 40)
                or any(person not in STAFF or person in campus.staff_down for person in sitting.staff)):
            issues.append(f"{room.name} lacks enough available invigilators for {sitting.students} students. [CC-04]")
        for previous in plan[:index]:
            if overlaps(sitting.start, previous.start):
                if sitting.room == previous.room:
                    issues.append(f"{room.name} is double-booked. [CC-01]")
            if set(sitting.staff).intersection(previous.staff) and staff_conflict(sitting, previous, campus):
                issues.append("An invigilator is assigned to overlapping sittings or has insufficient transfer time. [CC-04]")
        seated += sitting.students
        delay += sitting.students * max(0, sitting.start - PREFERRED_SLOT)
        moves += sitting.room != cohort.origin
        if sitting.room != cohort.origin or sitting.start != PREFERRED_SLOT:
            changed[sitting.start] = changed.get(sitting.start, 0) + sitting.students
    notified = 0
    for start, count in sorted(changed.items()):
        notified += count
        capacity = campus.notification_capacity(start)
        if capacity is not None and notified > capacity:
            issues.append(f"{notified} changed seats need notices by {start // 60:02d}:{start % 60:02d}; channel capacity is {capacity}. [CC-07]")
    moves += len(plan) - len(starts)
    return Assessment(tuple(dict.fromkeys(issues)), seated,
                      sum(cohort.total for cohort in scenario.cohorts), delay, moves)


def allocate_staff(plan, campus):
    available = [person for person in STAFF if person not in campus.staff_down]
    assigned = []
    for sitting in sorted(plan, key=lambda row: (row.start, -row.students, row.room)):
        occupied = {person for other in assigned if staff_conflict(other, sitting, campus) for person in other.staff}
        people = tuple(person for person in available if person not in occupied)
        assigned.append(replace(sitting, staff=people[:ceil(sitting.students / 40)]))
    return tuple(sorted(assigned))


def branches(cohort, campus):
    eligible = [room for room in campus.rooms.values()
                if room.id not in campus.closed and room_supports(room, cohort.equipment)]
    plans = [()]
    for start in SLOTS:
        rooms = [room for room in eligible if (room.id, start) not in campus.reservations]
        plans.extend((Sitting(cohort.id, tuple(range(len(cohort.sections))), room.id, start, cohort.total),)
                     for room in rooms if room.capacity >= cohort.total)
        if cohort.may_split and len(cohort.sections) == 2:
            for index, count in enumerate(cohort.sections):
                plans.extend((Sitting(cohort.id, (index,), room.id, start, count),)
                             for room in rooms if room.capacity >= count)
            plans.extend(
                tuple(Sitting(cohort.id, (index,), room.id, start, cohort.sections[index])
                      for index, room in enumerate(pair))
                for pair in product(rooms, repeat=2)
                if pair[0].id != pair[1].id
                and all(room.capacity >= size for room, size in zip(pair, cohort.sections))
            )
    return plans


def signature(plan):
    return tuple((row.cohort, row.sections, row.room, row.start) for row in sorted(plan))


def describe(plan):
    if not plan:
        return "Leave all affected sittings pending."
    return " • ".join(f"{row.cohort} → {ROOMS[row.room].name}, {row.students} seats, "
                      f"{row.start // 60:02d}:{row.start % 60:02d}, {len(row.staff)} staff" for row in plan)


@dataclass(frozen=True)
class Candidate:
    plan: tuple[Sitting, ...]
    grade: Assessment

    @property
    def family(self):
        if not self.plan:
            return "Hold"
        if any(row.start != PREFERRED_SLOT for row in self.plan):
            return "Delay"
        if len(self.plan) != len({row.cohort for row in self.plan}):
            return "Split"
        return "Direct"


def candidate_space(scenario, campus):
    candidates = []
    for parts in product(*(branches(cohort, campus) for cohort in scenario.cohorts)):
        plan = allocate_staff(tuple(row for part in parts for row in part), campus)
        if any(a.room == b.room and overlaps(a.start, b.start) for a, b in combinations(plan, 2)):
            continue
        candidates.append(Candidate(plan, assess(plan, scenario, campus)))
    return sorted(candidates, key=lambda item: (item.grade.seated, -item.grade.delay, -item.grade.moves),
                  reverse=True)


def shortlist(space, limit=6):
    """Expose diverse alternatives before validation so modes can detect real failures."""
    selected = {}
    for family in ("Direct", "Split", "Delay", "Hold"):
        match = next((candidate for candidate in space if candidate.family == family), None)
        if match is not None:
            selected[signature(match.plan)] = match
    best = max(space, key=lambda candidate: candidate.grade.priority)
    selected[signature(best.plan)] = best
    for item in sorted(space, key=lambda candidate: candidate.grade.priority, reverse=True):
        selected.setdefault(signature(item.plan), item)
        if len(selected) >= limit:
            break
    return sorted(selected.values(), key=lambda item: (item.grade.seated, -item.grade.delay, -item.grade.moves),
                  reverse=True)[:limit]
