"""Offline probe verification: no .env access or API requests."""
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

import gemini_probe


class GeminiProbeTests(unittest.TestCase):
    def setUp(self):
        self.key = "synthetic-secret-key"
        self.sdk = SimpleNamespace(Client=Mock())
        self.types = SimpleNamespace(HttpRetryOptions=lambda **kw: SimpleNamespace(**kw),
                                     HttpOptions=lambda **kw: SimpleNamespace(**kw),
                                     GenerateContentConfig=lambda **kw: SimpleNamespace(**kw))
        self.clients = [Mock(), Mock()]
        self.contexts = [Mock(), Mock()]
        for context, client in zip(self.contexts, self.clients):
            context.__enter__ = Mock(return_value=client)
            context.__exit__ = Mock(return_value=False)
            client.models.generate_content.return_value = SimpleNamespace(text="OK")
        self.sdk.Client.side_effect = self.contexts
        self.output = StringIO()

    def run_probe(self):
        with redirect_stdout(self.output):
            return gemini_probe.probe(self.key, "test-model", self.sdk, self.types)

    def test_exactly_two_requests_default_timeout_and_60000_ms(self):
        self.assertEqual(self.run_probe(), 0)
        self.assertEqual(self.sdk.Client.call_count, 2)
        options = [call.kwargs["http_options"] for call in self.sdk.Client.call_args_list]
        self.assertFalse(hasattr(options[0], "timeout"))
        self.assertEqual(options[1].timeout, 60_000)
        for option, client, context in zip(options, self.clients, self.contexts):
            self.assertEqual(option.retry_options.attempts, 1)
            client.models.generate_content.assert_called_once()
            request = client.models.generate_content.call_args.kwargs
            self.assertEqual(request["model"], "test-model")
            self.assertEqual(request["contents"], "Reply with the single word OK.")
            self.assertEqual(request["config"].max_output_tokens, 64)
            context.__exit__.assert_called_once()
        self.assertNotIn(self.key, self.output.getvalue())

    def test_failure_is_reported_without_crashing_or_skipping_second_request(self):
        self.clients[0].models.generate_content.side_effect = TimeoutError("synthetic timeout")
        self.assertEqual(self.run_probe(), 1)
        self.assertIn("FAILED: TimeoutError: synthetic timeout", self.output.getvalue())
        self.assertIn("SUCCESS: 'OK'", self.output.getvalue())
        self.clients[1].models.generate_content.assert_called_once()
        self.contexts[0].__exit__.assert_called_once()

    def test_client_creation_failure_still_attempts_second_client(self):
        self.sdk.Client.side_effect = [RuntimeError("synthetic client failure"), self.contexts[1]]
        self.assertEqual(self.run_probe(), 1)
        self.clients[0].models.generate_content.assert_not_called()
        self.clients[1].models.generate_content.assert_called_once()

    def test_provider_errors_and_response_text_redact_key_before_truncation(self):
        self.clients[0].models.generate_content.side_effect = RuntimeError(f"URL: https://example.invalid/?key={self.key}")
        self.clients[1].models.generate_content.return_value = SimpleNamespace(text=f"echo: {self.key}\x1b")
        self.assertEqual(self.run_probe(), 1)
        self.assertNotIn(self.key, self.output.getvalue())
        self.assertIn("[REDACTED]", self.output.getvalue())
        self.assertNotIn("\x1b", self.output.getvalue())

    def test_empty_response_does_not_count_as_success(self):
        self.clients[0].models.generate_content.return_value = SimpleNamespace(text=None)
        self.assertEqual(self.run_probe(), 1)
        self.assertIn("FAILED: empty response", self.output.getvalue())

    def test_main_requires_explicit_live_flag_before_reading_api_key(self):
        with patch.object(gemini_probe.os.environ, "get", wraps=gemini_probe.os.environ.get) as read_env:
            with redirect_stderr(StringIO()), self.assertRaises(SystemExit) as exc:
                gemini_probe.main([])
        self.assertEqual(exc.exception.code, 2)
        # argparse can inspect locale variables; it must never read our key.
        self.assertNotIn("GEMINI_API_KEY", [call.args[0] for call in read_env.call_args_list])


if __name__ == "__main__":
    unittest.main()
