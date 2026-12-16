"""Campus fixtures and the simulator's authoritative state."""
from dataclasses import dataclass, field
from collections import defaultdict
from heapq import heappop, heappush

PREFERRED_SLOT = 600
SLOTS = (600, 630)
EXAM_DURATION = 60


@dataclass(frozen=True)
class Room:
    id: str
    name: str
    capacity: int
    x: float
    z: float
    height: float
    width: float
    depth: float
    equipment: str = "standard"
    floor: int = 0
    zone: str = "North campus"


ROOMS = {room.id: room for room in [
    Room("AT", "Atlas Hall", 160, -8.5, -5.0, 3.7, 5.6, 3.6),
    Room("MR", "Meridian Centre", 140, 3.7, -5.3, 5.2, 5.9, 3.5, floor=2),
    Room("CD", "Cedar Hall", 70, -8.4, 2.9, 2.9, 4.9, 3.4),
    Room("GR", "Grove Hall", 60, -1.2, 5.1, 2.6, 4.6, 3.2),
    Room("BY", "Byte Lab", 48, 6.7, 1.2, 3.4, 4.5, 3.6, "computer"),
    Room("VX", "Vector Lab", 32, 7.4, 6.1, 2.4, 4.1, 3.1, "computer"),
    Room("AN", "Annex Theatre", 40, -2.7, -4.9, 2.5, 3.4, 3.1),
    Room("SA", "South Atrium", 96, 14.1, -4.8, 4.0, 5.1, 3.7, zone="South campus"),
    Room("OL", "Orion Lab", 40, 13.4, 1.2, 3.1, 4.1, 3.6, "computer", zone="South campus"),
    Room("PH", "Pavilion Hall", 55, 14.2, 6.0, 2.8, 4.3, 3.2, zone="South campus"),
]}

STAFF = {
    "I01": "A. Khan", "I02": "M. Shah", "I03": "S. Malik",
    "I04": "R. Ali", "I05": "N. Ahmed", "I06": "H. Noor",
}
POLICIES = (
    {"id": "CC-01", "title": "Room eligibility", "text": "Capacity must cover the seating count. Computer examinations require functioning computer workstations, a computer lab, and network service."},
    {"id": "CC-02", "title": "Accessible routes", "text": "A cohort requiring step-free access must have an audited route of at most 12 minutes from the arrival concourse. A lift outage invalidates the affected upper-floor route."},
    {"id": "CC-03", "title": "Exam integrity", "text": "Split only an exam with authorized sections, and keep all seated sections of that exam at the same start time."},
    {"id": "CC-04", "title": "Invigilation", "text": "Each room requires one invigilator for every 40 students or fraction. Invigilators cannot supervise overlapping sittings."},
    {"id": "CC-05", "title": "Recovery priorities", "text": "First maximize the number of students seated. Then minimize student-minutes of delay and finally the number of moved or split sittings."},
    {"id": "CC-06", "title": "Service readiness", "text": "A restored lab or accessible transfer route may be used only at or after its confirmed readiness time. Each exercise has one portable laboratory network kit and one reserve shuttle."},
    {"id": "CC-07", "title": "Student notification", "text": "Changed room or time assignments require enough notification capacity by the sitting. When the primary portal is down, an approved alternate channel has a cumulative limit of 80 recipients by 10:00 and 160 by 10:30."},
    {"id": "CC-08", "title": "Protected assessment windows", "text": "An assessment with a protected window cannot be moved to a start after its registry deadline; only listed sections may be separated."},
)

# Each edge stores walking minutes and the required infrastructure, where relevant.
EDGES = (
    ("gate", "west", 3, None), ("gate", "east", 3, None), ("west", "east", 3, None),
    ("west", "AT", 2, None), ("west", "CD", 2, None), ("west", "AN", 3, None),
    ("west", "GR", 3, None), ("east", "GR", 4, None),
    ("east", "MR", 4, "meridian-lift"), ("east", "BY", 2, None),
    ("east", "VX", 4, None),
    ("gate", "south", 6, "south-shuttle"),
    ("south", "SA", 4, None), ("south", "OL", 2, None), ("south", "PH", 3, None),
)


@dataclass(frozen=True)
class Cohort:
    id: str
    title: str
    sections: tuple[int, ...]
    origin: str
    equipment: str = "standard"
    step_free: bool = True
    may_split: bool = True
    deadline: int = SLOTS[-1]

    @property
    def total(self):
        return sum(self.sections)


@dataclass(frozen=True)
class Incident:
    title: str
    detail: str
    kind: str
    targets: tuple[str, ...]


@dataclass(frozen=True)
class Scenario:
    id: str
    name: str
    category: str
    description: str
    cohorts: tuple[Cohort, ...]
    incidents: tuple[Incident, ...]
    extended: bool = False
    staggable: bool = False


HALL = Incident("Atlas Hall closed", "Water ingress has put the primary examination hall out of service.", "closure", ("AT",))
LIFT = Incident("Meridian lift offline", "The only step-free route to the second-floor exam space is unavailable.", "route", ("meridian-lift",))
LAB = Incident("Byte Lab network failure", "The managed exam network is unavailable in Byte Lab.", "equipment", ("BY",))
STAFF_LOSS = Incident("Three invigilators unavailable", "I04, I05 and I06 are unexpectedly unavailable for this sitting.", "staff", ("I04", "I05", "I06"))
CLOSURES = Incident("Capacity lost across campus", "Atlas, Meridian and Cedar halls are all out of service.", "closure", ("AT", "MR", "CD"))
SCHEDULED = Incident("Grove reserved at 10:00", "A separate sitting reserves Grove Hall at 10:00. Its slot clears at 10:30.", "reservation", ("GR",))

GRID = Incident("Lab uplinks lost", "Both north-campus exam labs lost their network uplinks.", "equipment", ("BY", "VX"))
SHUTTLE = Incident("South shuttle suspended", "The scheduled step-free shuttle is out of service. A reserve vehicle can be dispatched.", "route", ("south-shuttle",))
PORTAL = Incident("Student portal offline", "Schedule changes cannot use the primary portal. Alternate delivery has timed capacity limits.", "comms", ("portal",))

ECON = Cohort("EC204", "Applied Economics", (70, 50), "AT")
DATA = Cohort("CS315", "Data Systems", (28, 16), "BY", "computer")
STATS = Cohort("ST207", "Applied Statistics", (28,), "AN")
LAW = Cohort("LW318", "Public Law", (48,), "GR", may_split=False)
SCENARIOS = {scenario.id: scenario for scenario in [
    Scenario("hall-closure", "Hall closure", "Facilities", "Atlas Hall closes 20 minutes before Applied Economics. During the staged exercise the Meridian lift fails after the provisional plan.", (ECON,), (HALL, LIFT), staggable=True),
    Scenario("lift-outage", "Lift outage", "Accessibility", "The Meridian lift fails. Reserve rooms must fit the visiting cohort and keep its sitting step-free.", (Cohort("MA210", "Discrete Mathematics", (65, 35), "MR"),), (LIFT, SCHEDULED)),
    Scenario("lab-outage", "Lab network failure", "Equipment", "Byte Lab loses exam network service. A computer-based exam competes for remaining lab capacity.", (DATA,), (LAB,)),
    Scenario("staff-shortage", "Staffing shortage", "Staffing", "Three staff members become unavailable, pushing two exams to share a limited staff pool.", (ECON, STATS), (HALL, STAFF_LOSS)),
    Scenario("multiple-closures", "Simultaneous closures", "Capacity", "Three halls close. The authorized sections and a second exam compete for a reduced room and staff pool.", (ECON, LAW), (CLOSURES, STAFF_LOSS)),
    Scenario("infrastructure-cascade", "Infrastructure cascade", "Technology", "Both northern labs lose network service. The infrastructure agent can commission one backup kit while the registry preserves the synchronized digital assessment.", (Cohort("CS420", "Applied Computing", (46, 34), "BY", "computer"),), (GRID,), extended=True),
    Scenario("south-transfer", "South campus transfer", "Mobility", "Three north-campus halls close and the accessible campus shuttle is suspended. Dispatch a reserve vehicle to bring a protected cohort to South Atrium.", (Cohort("PH410", "Public Health Policy", (82,), "AT", may_split=False),), (CLOSURES, SHUTTLE), extended=True, staggable=True),
    Scenario("portal-outage", "Portal outage", "Communications", "A hall closure coincides with a student portal outage during three exams. Reallocate rooms under alternate-channel limits and protect the Public Law start.", (ECON, Cohort("LW318", "Public Law", (48,), "GR", may_split=False, deadline=600), STATS), (HALL, PORTAL), extended=True, staggable=True),
]}


@dataclass
class Campus:
    closed: set[str] = field(default_factory=set)
    routes_down: set[str] = field(default_factory=set)
    equipment_down: set[str] = field(default_factory=set)
    staff_down: set[str] = field(default_factory=set)
    reservations: set[tuple[str, int]] = field(default_factory=set)
    revision: int = 0
    extended: bool = False
    comms_down: set[str] = field(default_factory=set)
    equipment_ready: dict[str, int] = field(default_factory=dict)
    routes_ready: dict[str, int] = field(default_factory=dict)
    alternate_dispatch: bool = False
    academic_windows: dict[str, int] = field(default_factory=dict)
    interventions: list[dict] = field(default_factory=list)

    @property
    def rooms(self):
        return {key: room for key, room in ROOMS.items() if self.extended or room.zone == "North campus"}

    def intervention(self, agent, target, title, ready):
        self.interventions.append(dict(agent=agent, target=target, title=title, ready=ready))
        self.revision += 1

    def equipment_works(self, room, start):
        return room not in self.equipment_down or self.equipment_ready.get(room, float("inf")) <= start

    def notification_capacity(self, start):
        if "portal" not in self.comms_down:
            return None
        if not self.alternate_dispatch:
            return 0
        return 80 if start <= PREFERRED_SLOT else 160

    def apply(self, incident):
        if incident.kind == "reservation":
            self.reservations.update((room, PREFERRED_SLOT) for room in incident.targets)
        else:
            state = {"closure": self.closed, "route": self.routes_down,
                     "equipment": self.equipment_down, "staff": self.staff_down, "comms": self.comms_down}
            state[incident.kind].update(incident.targets)
        self.revision += 1

    def route(self, room_id, origin="gate", step_free=True, start=PREFERRED_SLOT):
        when = start
        adjacency = defaultdict(list)
        for start, end, duration, requirement in EDGES:
            if end in {"south", "SA", "OL", "PH"} and not self.extended:
                continue
            blocked = requirement in self.routes_down and self.routes_ready.get(requirement, float("inf")) > when
            if not blocked or (not step_free and requirement == "meridian-lift"):
                adjacency[start].append((end, duration))
                adjacency[end].append((start, duration))
        queue = [(0, origin, ())]
        seen = set()
        while queue:
            minutes, node, path = heappop(queue)
            if node in seen:
                continue
            if node == room_id:
                return {"minutes": minutes, "path": (*path, node)}
            seen.add(node)
            for next_node, duration in adjacency[node]:
                heappush(queue, (minutes + duration, next_node, (*path, node)))
        return None

    def snapshot(self):
        return {
            "closed": sorted(self.closed), "routesDown": sorted(self.routes_down),
            "equipmentDown": sorted(self.equipment_down), "staffDown": sorted(self.staff_down),
            "reservations": sorted(self.reservations), "revision": self.revision,
            "rooms": {room: self.route(room) for room in self.rooms},
            "laterRoutes": {room: self.route(room, start=SLOTS[-1]) for room in self.rooms},
            "equipmentReady": dict(self.equipment_ready), "routeReady": dict(self.routes_ready),
            "commsDown": sorted(self.comms_down),
            "notificationCapacity": {start: self.notification_capacity(start) for start in SLOTS},
            "interventions": list(self.interventions),
        }
