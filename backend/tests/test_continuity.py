import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import httpx

from continuity.domain import Campus, ECON, HALL, LIFT, SCENARIOS
from continuity.model import ChatModel
from continuity.planning import Sitting, assess, candidate_space, staff_conflict
from continuity.storage import Policies, Store
from continuity.strategies import METHODS
from continuity.workflow import execute

os.environ["ANONYMIZED_TELEMETRY"] = "false"


class ContinuityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.directory = TemporaryDirectory()
        cls.addClassCleanup(cls.directory.cleanup)
        cls.store = Store(Path(cls.directory.name))
        cls.policies = Policies(Path(cls.directory.name))
        cls.model = ChatModel()
        cls.addClassCleanup(cls.model.client.close)

    def run_case(self, case="hall-closure", method="reflect", staged=False, memory=False,
                 scope="test", persist=False, support=True):
        return execute(SCENARIOS[case], method, "rules", 31, staged, memory, self.store,
                       self.policies, self.model, scope, persist=persist, support=support)

    def test_lift_invalidation_and_staffing_constraints(self):
        campus = Campus()
        campus.apply(HALL)
        rows = (Sitting(ECON.id, (0, 1), "MR", 600, 120, ("I01", "I02", "I03")),)
        scenario = SCENARIOS["hall-closure"]
        self.assertTrue(assess(rows, scenario, campus).valid)
        campus.apply(LIFT)
        self.assertIsNone(campus.route("MR"))
        self.assertIn("CC-02", assess(rows, scenario, campus).issues[0])
        split = (
            Sitting(ECON.id, (0,), "CD", 600, 70, ("I01", "I02")),
            Sitting(ECON.id, (1,), "GR", 600, 50, ("I01", "I03")),
        )
        self.assertIn("overlapping", " ".join(assess(split, scenario, campus).issues))
        self.assertTrue(staff_conflict(split[0], Sitting(ECON.id, (1,), "GR", 660, 50), campus))
        self.assertFalse(staff_conflict(split[0], Sitting(ECON.id, (1,), "GR", 675, 50), campus))

    def test_five_reference_optima_have_expected_coverage(self):
        expected = {
            "hall-closure": 120, "lift-outage": 100, "lab-outage": 28,
            "staff-shortage": 120, "multiple-closures": 50,
        }
        for name, seated in expected.items():
            with self.subTest(case=name):
                scenario = SCENARIOS[name]
                campus = Campus()
                for incident in scenario.incidents:
                    campus.apply(incident)
                reference = max(candidate_space(scenario, campus), key=lambda c: c.grade.priority)
                self.assertTrue(reference.grade.valid)
                self.assertEqual(reference.grade.seated, seated)

    def test_reflection_repairs_staged_incident_and_logs_two_channels(self):
        result = self.run_case(staged=True, scope="reflection", persist=True)
        self.assertEqual(result["assessment"]["seated"], 120)
        self.assertTrue(result["assessment"]["valid"])
        self.assertFalse(result["beforeReview"]["valid"])
        self.assertEqual(result["metrics"]["revisions"], 1)
        self.assertGreaterEqual(result["metrics"]["toolCalls"], 1)
        self.assertEqual(result["metrics"]["broadcasts"], 2)
        self.assertGreater(result["metrics"]["messages"], 0)
        self.assertEqual(self.store.get(result["id"])["id"], result["id"])

    def test_episodic_memory_changes_the_observation_order(self):
        first = self.run_case(staged=True, scope="memory", persist=True)
        without = self.run_case(memory=False, scope="memory")
        with_memory = self.run_case(memory=True, scope="memory")
        self.assertFalse(without["retrieved"])
        self.assertEqual(with_memory["retrieved"][0]["runId"], first["id"])
        titles = [event["title"] for event in with_memory["events"]]
        self.assertLess(titles.index("Route audit moved before room ranking"), titles.index("Request room offers"))

    def test_all_modes_complete_and_report_their_protocol(self):
        expected = {"tot": "branch", "sc": "vote", "few-sc": "vote", "react": "action", "reflect": "reflection"}
        for method in METHODS:
            with self.subTest(method=method):
                result = self.run_case(method=method)
                self.assertEqual(result["events"][-1]["kind"], "finish")
                if method in expected:
                    self.assertIn(expected[method], {event["kind"] for event in result["events"]})
                if not result["assessment"]["valid"]:
                    self.assertEqual(result["plan"], [])

    def test_timed_support_interventions_change_committed_coverage(self):
        expected = {
            "infrastructure-cascade": (34, 80, "infrastructure"),
            "south-transfer": (0, 82, "mobility"),
            "portal-outage": (76, 196, "communications"),
        }
        for case, (without, with_support, agent) in expected.items():
            with self.subTest(case=case):
                control = self.run_case(case=case, method="tot", support=False)
                enabled = self.run_case(case=case, method="tot")
                self.assertEqual(control["assessment"]["seated"], without)
                self.assertEqual(enabled["assessment"]["seated"], with_support)
                self.assertFalse(control["interventions"])
                self.assertEqual([item["agent"] for item in enabled["interventions"]], [agent])
                self.assertEqual(enabled["events"][-1]["kind"], "finish")
                if agent == "communications":
                    self.assertEqual(enabled["dispatch"]["count"], 120)
                    self.assertEqual(enabled["dispatch"]["channel"], "SMS + email")
                    self.assertEqual(next(row["start"] for row in enabled["plan"] if row["cohort"] == "LW318"), 600)
                else:
                    self.assertTrue(all(row["start"] == 630 for row in enabled["plan"]))

    def test_policy_search_returns_accessibility_source(self):
        result = self.policies.search("step-free route lift outage access")
        self.assertIn("CC-02", {doc["id"] for doc in result})

    def test_model_adapter_uses_choice_grammar_and_tracks_usage(self):
        model = ChatModel()
        self.addCleanup(model.client.close)
        model.client.close()
        model.url = "http://test/v1"
        model.backend = "llama.cpp"

        def respond(request):
            self.assertEqual(request.url.path, "/v1/chat/completions")
            self.assertIn(b'grammar', request.content)
            return httpx.Response(200, json={"choices": [{"message": {"content": "2"}}],
                                             "usage": {"prompt_tokens": 21, "completion_tokens": 2}})

        model.client = httpx.Client(transport=httpx.MockTransport(respond))
        choice = model.choose("Choose", "Context", ["first", "second"], seed=31)
        self.assertEqual((choice.index, choice.prompt_tokens, choice.tokens), (1, 21, 2))


if __name__ == "__main__":
    unittest.main()
