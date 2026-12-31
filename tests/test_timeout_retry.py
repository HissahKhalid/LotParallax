"""Provider request tests using test doubles, with no external API calls."""
import asyncio
import os
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from lotparallax.agents import recall


class TimeoutRetryTests(unittest.TestCase):
    def exercise(self, recover):
        attempts, pauses = [], []
        async def create(**kwargs):
            attempts.append(kwargs)
            if not recover or len(attempts) == 1:
                raise RuntimeError("APITimeoutError: details redacted")
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(
                tool_calls=[SimpleNamespace(function=SimpleNamespace(name="list_notice", arguments="{}"))]
            ))])
        async def pace():
            pass
        async def sleep(seconds):
            pauses.append(seconds)
        client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
        with (
            patch.dict(os.environ, {"LLM_MODEL": "test"}),
            patch.object(recall, "_pace", pace),
            patch.object(recall.asyncio, "sleep", sleep),
        ):
            if recover:
                self.assertEqual(asyncio.run(recall._ask(client, [], [])), ("list_notice", {}))
            else:
                with self.assertRaisesRegex(RuntimeError, "APITimeoutError"):
                    asyncio.run(recall._ask(client, [], []))
        self.assertEqual(len(attempts), 2)
        self.assertEqual(pauses, [5])

    def test_recover_once(self):
        self.exercise(True)

    def test_stop_after_second_timeout(self):
        self.exercise(False)

    def test_redacted_code(self):
        self.assertEqual(
            recall.provider_error_code(RuntimeError("APITimeoutError: details redacted")), "PROVIDER_TIMEOUT"
        )


if __name__ == "__main__":
    unittest.main()
